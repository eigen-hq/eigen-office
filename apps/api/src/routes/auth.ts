import type { Context } from 'hono';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  MAIL_OAUTH_PROVIDERS,
  type AuthProviders,
  type LoginError,
  type LoginProvider,
  type SignOutResult,
} from '@slider/shared';
import { readSignedCookie, removeCookie, writeSignedCookie } from '../auth/cookies';
import { createPkce } from '../auth/pkce';
import { DEFAULT_LOGIN_RETURN_TO, loginErrorPath } from '../auth/login-paths';
import { currentSession, endAllSessions, startSession } from '../auth/session';
import { optionalViewerMiddleware, type OptionalViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { notFound } from '../http/errors';
import { calendarOAuthConfigured, mailOAuthConfigured } from '../mail/oauth';
import { finishMailOAuth, isMailOAuthState } from '../services/mail-oauth';
import { applyProfile, profileOf } from '../services/managed-accounts';
import {
  endProviderSessions,
  LogoutTokenError,
  sessionIdToken,
  verifyLogoutToken,
} from '../auth/managed-session';
import { OidcError, type OidcTokens } from '../auth/oidc';
import { signInWithIdentity } from '../services/accounts';

/**
 * Short-lived cookie that carries PKCE state, nonce and `returnTo` from `/login` to `/callback`.
 * `Path=/` and told apart by name only, so production can use `__Host-` names (../auth/cookies).
 */
const OIDC_COOKIE = 'slider_oidc';
const COOKIE_MAX_AGE = 10 * 60;
/** Where a return path falls back to: the import page. */
const DEFAULT_RETURN_TO = '/neu';

const oauthStateSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  nonce: z.string().optional(),
  returnTo: z.string(),
});
type OAuthState = z.infer<typeof oauthStateSchema>;

/**
 * Only same-origin paths – `//evil.com` or absolute URLs would make this an open redirect. URL
 * parsing drops tabs and newlines (`/\t/evil.com` → `//evil.com`), so control characters are out.
 */
export const safeReturnTo = (value: string | undefined, fallback = DEFAULT_RETURN_TO): string =>
  value &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.includes('\\') &&
  // eslint-disable-next-line no-control-regex
  !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : fallback;

/**
 * Login: the platform's OIDC provider runs the accounts (`OIDC_MANAGED`) – `/auth/oidc/login` →
 * provider → `/auth/oidc/callback`, a session cookie and a redirect to `returnTo`; failures go to
 * `/login?error=<LoginError>`. Microsoft's and Google's callbacks only bring mailboxes and
 * calendars back (`services/mail-oauth`): their registered redirect URIs.
 */
export function authRoutes(deps: AppDeps) {
  const { config } = deps;
  const viewer = optionalViewerMiddleware(deps);

  const toWeb = (c: Context, path: string) => {
    const url = new URL(path, config.webOrigin);
    // Belt and braces against open redirects: never leave the web app's origin.
    const target = url.origin === new URL(config.webOrigin).origin ? url : new URL('/', url.origin);
    return c.redirect(target.toString(), 302);
  };

  const loginFailed = (c: Context, error: LoginError, returnTo?: string) =>
    toWeb(c, loginErrorPath(error, returnTo));

  const writeState = (c: Context, payload: OAuthState) =>
    writeSignedCookie(
      c,
      config,
      OIDC_COOKIE,
      Buffer.from(JSON.stringify(payload)).toString('base64url'),
      { sameSite: 'Lax', maxAge: COOKIE_MAX_AGE },
    );

  const readState = async (c: Context) => {
    const raw = await readSignedCookie(c, config, OIDC_COOKIE);
    removeCookie(c, config, OIDC_COOKIE);
    return raw ? parseState(raw) : null;
  };

  /**
   * Where the browser goes after signing out here – the provider's sign-out, so its session ends
   * too and the login page doesn't sign straight back in; back to the login page (`?abgemeldet`),
   * which then waits for a click. `null` without a provider (the dev login).
   */
  const providerSignOut = async (c: Context): Promise<string | null> => {
    if (!deps.oidc) return null;
    const row = await currentSession(c, deps);
    const back = new URL('/login?abgemeldet=1', config.webOrigin).toString();
    try {
      return await deps.oidc.endSessionUrl(row ? await sessionIdToken(deps, row) : null, back);
    } catch (error) {
      deps.log.warn('Provider sign-out unavailable', error);
      return null;
    }
  };

  /** Mail OAuth comes back through a login's registered redirect URI; nothing else does. */
  const mailOnlyCallback = (c: Context<OptionalViewerEnv>) =>
    isMailOAuthState(c.req.query('state'))
      ? finishMailOAuth(deps, c)
      : loginFailed(c, 'failed', DEFAULT_LOGIN_RETURN_TO);

  return (
    new Hono<OptionalViewerEnv>()
      .get('/auth/providers', (c) => {
        const providers: LoginProvider[] = deps.oidc
          ? [
              {
                id: 'oidc',
                label: deps.oidc.config.label,
                kind: 'redirect',
                loginUrl: '/api/auth/oidc/login',
              },
            ]
          : [];
        return c.json<AuthProviders>({
          providers,
          devLogin: config.auth.devLogin,
          desktop: config.desktop ?? false,
          mailOAuth: MAIL_OAUTH_PROVIDERS.filter((id) => mailOAuthConfigured(config, id)),
          calendarOAuth: MAIL_OAUTH_PROVIDERS.filter((id) => calendarOAuthConfigured(config, id)),
          managed: config.auth.managed != null,
        });
      })

      .post('/auth/logout', async (c) => {
        const redirectTo = await providerSignOut(c);
        await endAllSessions(c, deps);
        return c.json<SignOutResult>({ redirectTo });
      })

      // The provider ended a session (OIDC Back-Channel Logout 1.0): a signed logout token,
      // posted by the provider's server – no cookie, no origin. Ours of it end at once.
      .post('/auth/oidc/backchannel-logout', async (c) => {
        c.header('Cache-Control', 'no-store');
        if (!config.auth.managed || !deps.oidc) throw notFound();
        const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
        const token = form['logout_token'];
        if (typeof token !== 'string') return c.json({ error: 'invalid_request' }, 400);
        try {
          const named = await verifyLogoutToken(deps, token);
          const ended = await endProviderSessions(deps, named);
          deps.log.info(`Back-channel logout: ${ended} session(s) ended`);
        } catch (error) {
          if (!(error instanceof LogoutTokenError || error instanceof OidcError)) throw error;
          deps.log.warn(`Back-channel logout refused: ${error.message}`);
          return c.json({ error: 'invalid_request' }, 400);
        }
        return c.body(null, 200);
      })

      // ── Mailboxes and calendars (Microsoft, Google) ──────────────────────
      .get('/auth/microsoft/callback', viewer, mailOnlyCallback)
      .get('/auth/google/callback', viewer, mailOnlyCallback)

      // ── The platform's login ─────────────────────────────────────────────
      .get('/auth/oidc/login', async (c) => {
        const client = deps.oidc;
        if (!client) throw notFound('Die Anmeldung per SSO ist nicht eingerichtet.');
        const returnTo = safeReturnTo(c.req.query('returnTo'), DEFAULT_LOGIN_RETURN_TO);
        const pkce = await createPkce();
        let url: string;
        try {
          url = await client.authorizeUrl(pkce);
        } catch (error) {
          deps.log.warn('oidc discovery failed', error);
          return loginFailed(c, 'failed', returnTo);
        }
        await writeState(c, {
          state: pkce.state,
          verifier: pkce.verifier,
          nonce: pkce.nonce,
          returnTo,
        });
        return c.redirect(url, 302);
      })

      .get('/auth/oidc/callback', async (c) => {
        const client = deps.oidc;
        const saved = await readState(c);
        const query = c.req.query();
        const returnTo = saved?.returnTo ?? DEFAULT_LOGIN_RETURN_TO;
        const fail = (error: LoginError) => loginFailed(c, error, returnTo);
        if (!client || !saved?.nonce || !query['state'] || query['state'] !== saved.state) {
          return fail('failed');
        }
        if (query['error']) {
          deps.log.warn(`oidc login failed: ${query['error']} ${query['error_description'] ?? ''}`);
          return fail(query['error'] === 'access_denied' ? 'denied' : 'failed');
        }
        if (!query['code']) return fail('failed');

        let tokens: OidcTokens;
        try {
          tokens = await client.exchangeCodeForTokens(query['code'], saved.verifier, saved.nonce);
        } catch (error) {
          deps.log.warn('oidc token exchange failed', error);
          return fail('failed');
        }
        const { claims } = tokens;
        // The provider runs the accounts: its addresses count as vouched for, whatever
        // `email_verified` says – it created them (Keycloak leaves accounts it made unverified).
        if (typeof claims.email !== 'string' || !claims.email.includes('@')) {
          return fail('no_email');
        }
        const signIn = await signInWithIdentity(deps, {
          subject: claims.sub,
          email: claims.email,
          name:
            typeof claims.name === 'string'
              ? claims.name
              : typeof claims.preferred_username === 'string'
                ? claims.preferred_username
                : null,
        });
        if (!signIn.ok) return fail(signIn.error);
        // The session lives no longer than the provider's (`auth/managed-session`).
        await applyProfile(deps, signIn.user.id, profileOf(claims));
        await startSession(c, deps, signIn.user.id, { oidc: tokens });
        return toWeb(c, returnTo);
      })
  );
}

function parseState(raw: string): OAuthState | null {
  try {
    const parsed = oauthStateSchema.safeParse(JSON.parse(Buffer.from(raw, 'base64url').toString()));
    return parsed.success ? { ...parsed.data, returnTo: safeReturnTo(parsed.data.returnTo) } : null;
  } catch {
    return null;
  }
}
