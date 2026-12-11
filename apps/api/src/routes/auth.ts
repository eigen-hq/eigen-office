import type { Context } from 'hono';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  confirmEmailLoginInputSchema,
  emailLoginCodeInputSchema,
  discoverSsoInputSchema,
  startEmailLoginInputSchema,
  MAIL_OAUTH_PROVIDERS,
  signOutAccountInputSchema,
  switchAccountInputSchema,
  type AuthProviders,
  type EmailLoginResult,
  type LoginError,
  type LoginProvider,
  type SignedInAccount,
  type SignOutResult,
  type SsoLogin,
} from '@slider/shared';
import { emailVerifiedFalse, type IdTokenClaims } from '../auth/id-token';
import type { InstanceGate } from '../auth/instance-gate';
import {
  buildAuthorizeUrl,
  createPkce,
  mapMicrosoftError,
  MicrosoftAuthError,
  microsoftNotConfigured,
  type MicrosoftErrorKind,
} from '../auth/microsoft';
import { browserKey, readSignedCookie, removeCookie, writeSignedCookie } from '../auth/cookies';
import { DEFAULT_LOGIN_RETURN_TO, loginErrorPath } from '../auth/login-paths';
import {
  currentSession,
  endAllSessions,
  endOtherAccount,
  endSession,
  otherAccounts,
  companyLoginOnly,
  startSession,
  switchAccount,
} from '../auth/session';
import { optionalViewerMiddleware, viewerMiddleware, type OptionalViewerEnv } from '../auth/viewer';
import { workspaceSsoClient } from '../auth/workspace-sso';
import type { AppDeps } from '../deps';
import { ApiError, notFound } from '../http/errors';
import { assertWithinLimit, clientAddress, fixedWindow } from '../http/rate-limit';
import { readJson } from '../http/validate';
import { hasLogin } from '../config';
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
import {
  inviteTokenFromPath,
  linkIdentity,
  normalizeEmail,
  signInWithCompanySso,
  signInWithIdentity,
  type IdentityInput,
} from '../services/accounts';
import {
  EMAIL_LOGIN_TTL_MS,
  redeemEmailCode,
  redeemEmailLogin,
  sendEmailLogin,
  signInWithEmail,
} from '../services/email-login';
import {
  anyWorkspaceSso,
  companyLoginRequired,
  findSsoForEmail,
  findSsoForWorkspace,
  getRole,
  joinByDomain,
  listWorkspaces,
} from '../services/workspaces';

/**
 * Short-lived cookies that carry PKCE state, nonce and `returnTo` from `/login` to `/callback`.
 * `Path=/` and told apart by name only, so production can use `__Host-` names (../auth/cookies).
 */
export const MS_OAUTH_COOKIE = 'slider_ms_oauth';
export const OIDC_COOKIE = 'slider_oidc';
export const GOOGLE_COOKIE = 'slider_google';
/** A workspace's company login (BER-162); the workspace is in the cookie. */
export const SSO_COOKIE = 'slider_sso';
/**
 * Company-login lookups per client address and hour: each says whether a domain has one. A whole
 * company behind one NAT may sign in at once when it rolls its login out.
 */
export const SSO_DISCOVERIES_PER_HOUR = 600;
/** Company-login starts per client address and hour: each fetches the workspace's discovery. */
export const SSO_LOGINS_PER_HOUR = 600;
/**
 * This browser's key for login links by mail (BER-168): a link only works where it was asked
 * for (`services/email-login`).
 */
export const EMAIL_LOGIN_COOKIE = 'slider_email_login';
/** Login links per address and hour: anyone can type a stranger's address. */
const EMAIL_LOGIN_MAILS_PER_ADDRESS = 5;
/** Login links per client address and hour; a company behind one NAT signs in now and then. */
const EMAIL_LOGIN_MAILS_PER_CLIENT = 30;
/**
 * Login codes typed per address and hour (`/auth/email/code`), whichever browser asked: past
 * them the open links of the browser trying are used up.
 */
const EMAIL_LOGIN_CODES_PER_ADDRESS = 10;
/**
 * Login codes typed per address and day: a new link each hour gives ten tries more, and five
 * links an hour would add up to thousands a month. Past them only the link in the mail signs in.
 */
const EMAIL_LOGIN_CODES_PER_ADDRESS_DAILY = 30;
/** Login codes typed per client address and hour; a company behind one NAT signs in now and then. */
const EMAIL_LOGIN_CODES_PER_CLIENT = 60;
const COOKIE_MAX_AGE = 10 * 60;
/** Where a return path falls back to: the import page. */
const DEFAULT_RETURN_TO = '/neu';
/** The account page (`/konto`): shows `?linkError=` after a failed "Verbinden". */
const ACCOUNT_PATH = '/konto';

const oauthStateSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  nonce: z.string().optional(),
  returnTo: z.string(),
  /**
   * `login` signs someone in (BER-129); `connect` links the login to the account that is already
   * signed in (`userId`). Cookies from before BER-129 are `connect`.
   */
  mode: z.enum(['login', 'connect']).default('connect'),
  userId: z.string().optional(),
  /** Company login (BER-162): whose. */
  workspaceId: z.string().optional(),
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
 * `email` claim or UPN; only the UPN is vouched for by the directory (its domain is verified).
 * In the personal-accounts tenant it is only the address the account was registered with: it
 * signs in, but its domain counts for no company workspace (`vouchesForDomain`).
 * Microsoft's own word wins where the app registration asks for it (optional claim `xms_edov`,
 * „email domain owner verified“): false makes the address unverified – a guest's or an
 * unconfirmed one – true vouches for the `email` claim too.
 */
function microsoftIdentity(
  claims: IdTokenClaims,
  inviteToken: string | null,
): IdentityInput | null {
  if (typeof claims.tid !== 'string' || typeof claims.oid !== 'string') return null;
  const upn =
    typeof claims.preferred_username === 'string' && claims.preferred_username.includes('@')
      ? claims.preferred_username
      : null;
  const email = upn ?? (typeof claims.email === 'string' ? claims.email : null);
  const edov = claims.xms_edov;
  const ownerVerified =
    edov === true || edov === 'true' || edov === '1' || edov === 1
      ? true
      : edov === false || edov === 'false' || edov === '0' || edov === 0
        ? false
        : null;
  return {
    provider: 'microsoft',
    subject: `${claims.tid}:${claims.oid}`,
    email,
    emailVerified: email !== null && (ownerVerified ?? upn !== null),
    name: typeof claims.name === 'string' ? claims.name : null,
    inviteToken,
  };
}

/**
 * Login (BER-129).
 * - Microsoft: `/login` → Microsoft → `/callback`. Signed out it signs in; signed in it links the
 *   login to the current account.
 * - Google and OIDC: the same for Google and the configured SSO provider; signed in with
 *   `intent=connect` they link the provider to the account instead.
 * Every login ends in a session cookie and a redirect to `returnTo`; failures go to
 * `/login?error=<LoginError>`.
 */
export function authRoutes(deps: AppDeps, gate: InstanceGate) {
  const viewer = optionalViewerMiddleware(deps);
  const { config } = deps;

  const toWeb = (c: Context, path: string) => {
    const url = new URL(path, config.webOrigin);
    // Belt and braces against open redirects: never leave the web app's origin.
    const target = url.origin === new URL(config.webOrigin).origin ? url : new URL('/', url.origin);
    return c.redirect(target.toString(), 302);
  };

  /** `path` of the web app with these query parameters set, as path and query. */
  const withQuery = (path: string, params: Record<string, string>) => {
    const url = new URL(path, config.webOrigin);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    return url.pathname + url.search;
  };

  /**
   * Linking Microsoft to the signed-in account failed: to /konto with `?linkError=`, like the
   * Google and SSO connects – the only page that explains it for everyone.
   */
  const connectFailed = (c: Context, returnTo: string, kind: LoginError) => {
    const back = new URL(returnTo, config.webOrigin);
    return linkFailed(c, back.pathname === ACCOUNT_PATH ? returnTo : ACCOUNT_PATH, kind);
  };

  /** {@link startSession} refused: the address's workspace allows its company login alone. */
  const companyOnly = (error: unknown) =>
    error instanceof ApiError && error.code === 'sso_required';

  const loginFailed = (c: Context, error: LoginError, returnTo?: string) =>
    toWeb(c, loginErrorPath(error, returnTo));

  /** Signs the account in on this browser – refused where only the company login may. */
  const loggedIn = async (
    c: Context,
    userId: string,
    returnTo: string,
    companyLogin = false,
    oidc?: OidcTokens,
  ) => {
    try {
      await startSession(c, deps, userId, { companyLogin, oidc });
    } catch (error) {
      if (!companyOnly(error)) throw error;
      return loginFailed(c, 'sso_required', returnTo);
    }
    return toWeb(c, returnTo);
  };

  const writeState = (c: Context, name: string, payload: OAuthState) =>
    writeSignedCookie(c, config, name, Buffer.from(JSON.stringify(payload)).toString('base64url'), {
      sameSite: 'Lax',
      maxAge: COOKIE_MAX_AGE,
    });

  const readState = async (c: Context, name: string) => {
    const raw = await readSignedCookie(c, config, name);
    removeCookie(c, config, name);
    return raw ? parseState(raw) : null;
  };

  const OIDC_PROVIDERS = {
    google: {
      client: () => deps.google,
      cookie: GOOGLE_COOKIE,
      notConfigured: 'Die Anmeldung mit Google ist nicht eingerichtet.',
    },
    oidc: {
      client: () => deps.oidc,
      cookie: OIDC_COOKIE,
      notConfigured: 'Die Anmeldung per SSO ist nicht eingerichtet.',
    },
  } satisfies Record<OidcProviderId, unknown>;

  /**
   * `/login` of an OIDC provider. Signed out it signs in; signed in with `intent=connect` it links
   * the provider to the current account (/konto).
   */
  const oidcLogin = (id: OidcProviderId) => async (c: Context<OptionalViewerEnv>) => {
    const provider = OIDC_PROVIDERS[id];
    const client = provider.client();
    if (!client) throw notFound(provider.notConfigured);
    const current = c.var.viewer;
    // Managed accounts have the provider's login alone: nothing to link.
    const connect =
      c.req.query('intent') === 'connect' && current?.kind === 'owner' && !config.auth.managed;
    const returnTo = safeReturnTo(c.req.query('returnTo'), DEFAULT_LOGIN_RETURN_TO);
    const pkce = await createPkce();
    let url: string;
    try {
      url = await client.authorizeUrl(pkce);
    } catch (error) {
      deps.log.warn(`${id} discovery failed`, error);
      return connect ? linkFailed(c, returnTo, 'failed') : loginFailed(c, 'failed', returnTo);
    }
    await writeState(c, provider.cookie, {
      state: pkce.state,
      verifier: pkce.verifier,
      nonce: pkce.nonce,
      returnTo,
      mode: connect ? 'connect' : 'login',
      userId: connect ? current.author.id : undefined,
    });
    return c.redirect(url, 302);
  };

  const oidcCallback = (id: OidcProviderId) => async (c: Context<OptionalViewerEnv>) => {
    // „Mit Google anmelden“ for a mailbox comes back through the login's redirect URI too.
    if (id === 'google' && isMailOAuthState(c.req.query('state'))) return finishMailOAuth(deps, c);
    const provider = OIDC_PROVIDERS[id];
    const client = provider.client();
    const saved = await readState(c, provider.cookie);
    const query = c.req.query();
    const returnTo = saved?.returnTo ?? DEFAULT_LOGIN_RETURN_TO;
    const connect = saved?.mode === 'connect';
    const fail = (error: LoginError) =>
      connect ? linkFailed(c, returnTo, error) : loginFailed(c, error, returnTo);
    if (!client || !saved?.nonce || !query['state'] || query['state'] !== saved.state) {
      return fail('failed');
    }
    if (query['error']) {
      deps.log.warn(`${id} login failed: ${query['error']} ${query['error_description'] ?? ''}`);
      return fail(query['error'] === 'access_denied' ? 'denied' : 'failed');
    }
    if (!query['code']) return fail('failed');

    let tokens: OidcTokens;
    try {
      tokens = await client.exchangeCodeForTokens(query['code'], saved.verifier, saved.nonce);
    } catch (error) {
      deps.log.warn(`${id} token exchange failed`, error);
      return fail('failed');
    }
    const { claims } = tokens;
    const managed = id === 'oidc' && config.auth.managed != null;
    const identity = oidcIdentity(id, claims, inviteTokenFromPath(returnTo), managed);
    if (!identity.ok) return fail(identity.error);

    if (connect) {
      if (managed) return fail('failed');
      const current = c.var.viewer;
      if (current?.kind !== 'owner' || current.author.id !== saved.userId) return fail('failed');
      const linked = await linkIdentity(deps, current.author.id, identity.value);
      if (!linked.ok) return fail(linked.error);
      return toWeb(c, returnTo);
    }
    const signIn = await signInWithIdentity(deps, identity.value);
    if (!signIn.ok) return loginFailed(c, signIn.error, returnTo);
    if (!managed) return loggedIn(c, signIn.user.id, returnTo);
    // The session lives no longer than the provider's (`auth/managed-session`).
    await applyProfile(deps, signIn.user.id, profileOf(claims));
    return loggedIn(c, signIn.user.id, returnTo, false, tokens);
  };

  /**
   * Managed accounts: where the browser goes after signing out here – the provider's sign-out,
   * so its session ends too and the login page doesn't sign straight back in; back to the
   * login page (`?abgemeldet`), which then waits for a click. `null` otherwise.
   */
  const providerSignOut = async (c: Context): Promise<string | null> => {
    if (!config.auth.managed || !deps.oidc) return null;
    const row = await currentSession(c, deps);
    const back = new URL('/login?abgemeldet=1', config.webOrigin).toString();
    try {
      return await deps.oidc.endSessionUrl(row ? await sessionIdToken(deps, row) : null, back);
    } catch (error) {
      deps.log.warn('Provider sign-out unavailable', error);
      return null;
    }
  };

  /** Linking from /konto failed: back there with `?linkError=`. */
  const linkErrorPath = (returnTo: string, error: LoginError) =>
    withQuery(returnTo, { linkError: error });
  const linkFailed = (c: Context, returnTo: string, error: LoginError) =>
    toWeb(c, linkErrorPath(returnTo, error));

  /** A rate limit per hour. */
  const hourly = (limit: number) =>
    fixedWindow({ limit, windowMs: 60 * 60_000, clock: deps.clock });

  const ssoDiscoveryLimit = hourly(SSO_DISCOVERIES_PER_HOUR);
  const ssoLoginLimit = hourly(SSO_LOGINS_PER_HOUR);

  const emailLoginAddressLimit = hourly(EMAIL_LOGIN_MAILS_PER_ADDRESS);
  const emailLoginClientLimit = hourly(EMAIL_LOGIN_MAILS_PER_CLIENT);
  /** Codes typed per address and hour: a guess hits one in a million. */
  const emailCodeLimit = hourly(EMAIL_LOGIN_CODES_PER_ADDRESS);
  const emailCodeClientLimit = hourly(EMAIL_LOGIN_CODES_PER_CLIENT);
  const emailCodeDailyLimit = fixedWindow({
    limit: EMAIL_LOGIN_CODES_PER_ADDRESS_DAILY,
    windowMs: 24 * 60 * 60_000,
    clock: deps.clock,
  });

  /** A mailed link used (by itself or its code): signs in, or creates the account. */
  const signInByMail = async (
    c: Context,
    link: { email: string; inviteToken: string | null; returnTo: string },
  ) => {
    const target = safeReturnTo(link.returnTo, DEFAULT_LOGIN_RETURN_TO);
    const refused = (error: LoginError) =>
      c.json<EmailLoginResult>({ redirectTo: loginErrorPath(error, target), newAccount: false });
    // A link mailed before „Nur Firmen-Login“ went on: refused before it makes an account, joins
    // the workspace or adds „E-Mail“ to the logins.
    if (await companyLoginRequired(deps, link.email)) return refused('sso_required');
    const signIn = await signInWithEmail(deps, link);
    if (!signIn.ok) return refused(signIn.error);
    try {
      await startSession(c, deps, signIn.user.id);
    } catch (error) {
      if (!companyOnly(error)) throw error;
      return refused('sso_required');
    }
    return c.json<EmailLoginResult>({ redirectTo: target, newAccount: signIn.created });
  };

  return (
    new Hono<OptionalViewerEnv>()
      .get('/auth/providers', async (c) => {
        const providers: LoginProvider[] = [];
        const managed = config.auth.managed != null;
        if (config.microsoft && !managed) {
          providers.push({
            id: 'microsoft',
            label: 'Weiter mit Microsoft',
            kind: 'redirect',
            loginUrl: '/api/auth/microsoft/login',
          });
        }
        if (deps.google && !managed) {
          providers.push({
            id: 'google',
            label: 'Weiter mit Google',
            kind: 'redirect',
            loginUrl: '/api/auth/google/login',
          });
        }
        if (deps.oidc) {
          providers.push({
            id: 'oidc',
            label: deps.oidc.config.label,
            kind: 'redirect',
            loginUrl: '/api/auth/oidc/login',
          });
        }
        return c.json<AuthProviders>({
          providers,
          devLogin: config.auth.devLogin,
          desktop: config.desktop ?? false,
          // No instance admin yet: whoever typed in the setup token signs up, to claim it.
          signup: config.auth.devLogin || (await gate.claimed()) ? config.auth.signup : 'open',
          needsSetup: !config.auth.devLogin && !hasLogin(config),
          setupPending: await gate.setupPending(c),
          sso: !managed && (await anyWorkspaceSso(deps)),
          emailLogin: !managed && deps.mailer.configured,
          mailOAuth: MAIL_OAUTH_PROVIDERS.filter((id) => mailOAuthConfigured(config, id)),
          calendarOAuth: MAIL_OAUTH_PROVIDERS.filter((id) => calendarOAuthConfigured(config, id)),
          managed,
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

      // ── More accounts on one browser ─────────────────────────────────────
      .get('/auth/accounts', viewerMiddleware(deps), async (c) => {
        const accounts = await otherAccounts(c, deps);
        return c.json<SignedInAccount[]>(
          await Promise.all(
            accounts.map(async (user) => ({
              user: { id: user.id, name: user.name, email: user.email, color: user.color },
              workspaces: (await listWorkspaces(deps, user.id)).map(
                ({ id, name, logoUrl, role }) => ({ id, name, logoUrl, role }),
              ),
            })),
          ),
        );
      })

      // „Abmelden“ of the account in use only: another one signed in here takes over.
      // `viewer`: a page loaded for another account than the browser is on (`account_changed`)
      // must not sign that one out.
      .post('/auth/accounts/logout', viewer, async (c) => {
        const { userId } = await readJson(c, signOutAccountInputSchema, undefined, {
          allowEmpty: true,
        });
        let redirectTo: string | null = null;
        if (!userId) {
          redirectTo = await providerSignOut(c);
          await endSession(c, deps);
        } else if (!(await endOtherAccount(c, deps, userId))) {
          throw notFound('Dieses Konto ist hier nicht mehr angemeldet.');
        }
        return c.json<SignOutResult>({ redirectTo });
      })

      .post('/auth/accounts/switch', viewerMiddleware(deps), async (c) => {
        const { userId } = await readJson(c, switchAccountInputSchema);
        if (!(await switchAccount(c, deps, userId))) {
          throw notFound('Dieses Konto ist hier nicht mehr angemeldet. Bitte melde dich neu an.');
        }
        return c.body(null, 204);
      })

      // ── Microsoft ────────────────────────────────────────────────────────
      .get('/auth/microsoft/login', viewer, async (c) => {
        const microsoft = config.microsoft;
        if (!microsoft) {
          const error = microsoftNotConfigured();
          return c.json(error.toBody(), 503);
        }
        const current = c.var.viewer;
        const signedIn = current?.kind === 'owner' && c.req.query('intent') !== 'login';
        const pkce = await createPkce();
        await writeState(c, MS_OAUTH_COOKIE, {
          state: pkce.state,
          verifier: pkce.verifier,
          nonce: pkce.nonce,
          returnTo: safeReturnTo(
            c.req.query('returnTo'),
            signedIn ? ACCOUNT_PATH : DEFAULT_LOGIN_RETURN_TO,
          ),
          mode: signedIn ? 'connect' : 'login',
          userId: signedIn ? current.author.id : undefined,
        });
        return c.redirect(buildAuthorizeUrl(microsoft, pkce), 302);
      })

      .get('/auth/microsoft/callback', viewer, async (c) => {
        // „Mit Microsoft anmelden“ for a mailbox: the same registered redirect URI.
        if (isMailOAuthState(c.req.query('state'))) return finishMailOAuth(deps, c);
        const saved = await readState(c, MS_OAUTH_COOKIE);
        const query = c.req.query();
        const mode = saved?.mode ?? 'connect';
        const returnTo = saved?.returnTo ?? ACCOUNT_PATH;
        const fail = (kind: MicrosoftErrorKind | LoginError) =>
          mode === 'login' ? loginFailed(c, kind, returnTo) : connectFailed(c, returnTo, kind);

        if (!saved || !query['state'] || query['state'] !== saved.state) return fail('failed');
        if (query['error']) {
          deps.log.warn(
            `Microsoft login failed: ${query['error']} ${query['error_description'] ?? ''}`,
          );
          return fail(mapMicrosoftError(query['error'], query['error_description']));
        }
        const code = query['code'];
        if (!code || !deps.microsoft.configured) return fail('failed');

        let claims: IdTokenClaims;
        try {
          claims = await deps.microsoft.exchangeLogin(code, saved.verifier, saved.nonce ?? '');
        } catch (error) {
          deps.log.warn('Microsoft login failed', error);
          return fail(error instanceof MicrosoftAuthError ? error.kind : 'failed');
        }

        if (mode === 'connect') {
          // Signed in: the Microsoft account becomes a login of this account.
          const current = c.var.viewer;
          if (current?.kind !== 'owner' || (saved.userId && saved.userId !== current.author.id)) {
            return fail('failed');
          }
          const identity = microsoftIdentity(claims, null);
          if (!identity) return fail('failed');
          const linked = await linkIdentity(deps, current.author.id, identity);
          if (!linked.ok) return fail(linked.error);
          return toWeb(c, returnTo);
        }

        const identity = microsoftIdentity(claims, inviteTokenFromPath(returnTo));
        if (!identity) return loginFailed(c, 'failed', returnTo);
        const signIn = await signInWithIdentity(deps, identity);
        if (!signIn.ok) return loginFailed(c, signIn.error, returnTo);
        return loggedIn(c, signIn.user.id, returnTo);
      })

      // ── Google and generic OpenID Connect ────────────────────────────────
      .get('/auth/google/login', viewer, oidcLogin('google'))
      .get('/auth/google/callback', viewer, oidcCallback('google'))
      .get('/auth/oidc/login', viewer, oidcLogin('oidc'))
      .get('/auth/oidc/callback', viewer, oidcCallback('oidc'))

      // ── Company login of a workspace (BER-162) ───────────────────────────
      /** The address typed on the login page → its workspace's company login, if any. */
      .post('/auth/sso/discover', async (c) => {
        assertWithinLimit(
          c,
          ssoDiscoveryLimit.hit(clientAddress(c)),
          'Zu viele Anmeldeversuche. Bitte versuch es später noch einmal.',
        );
        const { email } = await readJson(c, discoverSsoInputSchema);
        const found = await findSsoForEmail(deps, email);
        if (!found) {
          throw notFound('Für diese Adresse gibt es keinen Firmen-Login. Melde dich anders an.');
        }
        const loginUrl = `/api/auth/sso/login?${new URLSearchParams({ workspace: found.workspace.id })}`;
        return c.json<SsoLogin>({ loginUrl });
      })
      .get('/auth/sso/login', async (c) => {
        const returnTo = safeReturnTo(c.req.query('returnTo'), DEFAULT_LOGIN_RETURN_TO);
        // A browser navigation: back to the login page rather than a bare 429.
        const hit = ssoLoginLimit.hit(clientAddress(c));
        if (!hit.allowed) {
          c.header('Retry-After', String(hit.retryAfterS));
          return loginFailed(c, 'rate_limited', returnTo);
        }
        const found = await findSsoForWorkspace(
          deps,
          // `organisation`: links from before the rename to Workspace.
          c.req.query('workspace') ?? c.req.query('organisation') ?? '',
        );
        if (!found) return loginFailed(c, 'sso_unavailable', returnTo);
        const pkce = await createPkce();
        let url: string;
        try {
          url = await workspaceSsoClient(
            config,
            found.sso,
            deps.clock,
            deps.ssoNetwork,
          ).authorizeUrl(pkce);
        } catch (error) {
          deps.log.warn(`SSO discovery of workspace ${found.workspace.id} failed`, error);
          return loginFailed(c, 'failed', returnTo);
        }
        await writeState(c, SSO_COOKIE, {
          state: pkce.state,
          verifier: pkce.verifier,
          nonce: pkce.nonce,
          returnTo,
          mode: 'login',
          workspaceId: found.workspace.id,
        });
        return c.redirect(url, 302);
      })
      .get('/auth/sso/callback', async (c) => {
        const saved = await readState(c, SSO_COOKIE);
        const query = c.req.query();
        const returnTo = saved?.returnTo ?? DEFAULT_LOGIN_RETURN_TO;
        if (
          !saved?.nonce ||
          !saved.workspaceId ||
          !query['state'] ||
          query['state'] !== saved.state
        ) {
          return loginFailed(c, 'failed', returnTo);
        }
        if (query['error']) {
          deps.log.warn(`SSO login failed: ${query['error']} ${query['error_description'] ?? ''}`);
          return loginFailed(c, query['error'] === 'access_denied' ? 'denied' : 'failed', returnTo);
        }
        // Checked again: the domain or the plan may have changed since the login started.
        const found = await findSsoForWorkspace(deps, saved.workspaceId);
        if (!found?.workspace.joinDomain) return loginFailed(c, 'sso_unavailable', returnTo);
        if (!query['code']) return loginFailed(c, 'failed', returnTo);

        let claims: IdTokenClaims;
        try {
          claims = await workspaceSsoClient(
            config,
            found.sso,
            deps.clock,
            deps.ssoNetwork,
          ).exchangeCode(query['code'], saved.verifier, saved.nonce);
        } catch (error) {
          deps.log.warn(`SSO token exchange of workspace ${found.workspace.id} failed`, error);
          return loginFailed(c, 'failed', returnTo);
        }
        const identity = oidcIdentity('oidc', claims, inviteTokenFromPath(returnTo));
        if (!identity.ok) return loginFailed(c, identity.error, returnTo);
        const signIn = await signInWithCompanySso(
          deps,
          { ...identity.value, provider: 'sso', subject: `${found.workspace.id}:${claims.sub}` },
          found.workspace.joinDomain,
        );
        if (!signIn.ok) return loginFailed(c, signIn.error, returnTo);
        // Into the workspace right away – unless an admin removed them (then it needs an
        // invitation) or it is full: they are signed in all the same.
        if (!(await getRole(deps.db, found.workspace.id, signIn.user.id))) {
          await joinByDomain(deps, signIn.user, found.workspace.id).catch((error: unknown) => {
            deps.log.info(`SSO sign-in did not join workspace ${found.workspace.id}`, error);
          });
        }
        return loggedIn(c, signIn.user.id, returnTo, true);
      })

      // ── E-Mail (login link, BER-168) ─────────────────────────────────────
      // The same answer whether the address has an account: only its mailbox learns that.
      .post('/auth/email/start', async (c) => {
        if (!deps.mailer.configured) {
          throw notFound('Die Anmeldung per E-Mail ist auf diesem Server nicht eingerichtet.');
        }
        const input = await readJson(c, startEmailLoginInputSchema);
        assertWithinLimit(
          c,
          emailLoginClientLimit.hit(clientAddress(c)),
          'Zu viele Anmeldelinks angefordert. Bitte versuch es später noch einmal.',
        );
        // No mail for an address whose workspace allows its company login alone (the login page
        // goes there first; this is for anything else asking) – asked within the limit, as it
        // may ask the domain's DNS.
        if (await companyLoginRequired(deps, input.email)) throw companyLoginOnly();
        // Kept across requests, so a link mailed earlier still works here.
        const browser = await browserKey(c, config, EMAIL_LOGIN_COOKIE, EMAIL_LOGIN_TTL_MS / 1000);
        const returnTo = safeReturnTo(input.returnTo, DEFAULT_LOGIN_RETURN_TO);
        // Over the address's limit nothing is sent and the answer stays the same: the links
        // already mailed still work.
        if (emailLoginAddressLimit.hit(normalizeEmail(input.email)).allowed) {
          const sent = await sendEmailLogin(deps, {
            email: input.email,
            returnTo,
            inviteToken: inviteTokenFromPath(returnTo),
            browser,
          });
          if (!sent) {
            throw new ApiError(
              503,
              'mail_failed',
              'Die Mail konnte gerade nicht verschickt werden. Bitte versuch es gleich noch einmal.',
            );
          }
        }
        return c.body(null, 204);
      })

      .post('/auth/email/confirm', async (c) => {
        const { token } = await readJson(c, confirmEmailLoginInputSchema);
        const link = await redeemEmailLogin(
          deps,
          token,
          await readSignedCookie(c, config, EMAIL_LOGIN_COOKIE),
        );
        return signInByMail(c, link);
      })

      // The mail's code, typed where the link was asked for (it opened in another browser).
      .post('/auth/email/code', async (c) => {
        const { code } = await readJson(c, emailLoginCodeInputSchema);
        const browser = await readSignedCookie(c, config, EMAIL_LOGIN_COOKIE);
        assertWithinLimit(
          c,
          emailCodeClientLimit.hit(clientAddress(c)),
          'Zu viele Versuche. Bitte warte etwas und fordere dann einen neuen Link an.',
        );
        return signInByMail(
          c,
          await redeemEmailCode(
            deps,
            code,
            browser,
            (email) => emailCodeLimit.hit(email).allowed,
            (email) => emailCodeDailyLimit.hit(email).allowed,
          ),
        );
      })
  );
}

type OidcProviderId = 'google' | 'oidc';

/**
 * The identity of an OIDC login. Google: subject = `sub`, the address must be verified
 * (`email_verified === true`); the Workspace domain (`hd`) is not required. Generic OIDC: only
 * an explicit `email_verified: false` is refused, as some providers leave the claim out.
 */
function oidcIdentity(
  id: OidcProviderId,
  claims: IdTokenClaims,
  inviteToken: string | null,
  /**
   * The provider runs the accounts (`OIDC_MANAGED`): its addresses count as vouched for, whatever
   * `email_verified` says – it created them (Keycloak leaves accounts it made unverified).
   */
  managed = false,
): { ok: true; value: IdentityInput } | { ok: false; error: LoginError } {
  if (typeof claims.email !== 'string' || !claims.email.includes('@')) {
    return { ok: false, error: 'no_email' };
  }
  const verified =
    managed || (id === 'google' ? claims.email_verified === true : !emailVerifiedFalse(claims));
  if (!verified) return { ok: false, error: 'email_unverified' };
  return {
    ok: true,
    value: {
      provider: id,
      subject: claims.sub,
      email: claims.email,
      emailVerified: true,
      name:
        typeof claims.name === 'string'
          ? claims.name
          : typeof claims.preferred_username === 'string'
            ? claims.preferred_username
            : null,
      inviteToken,
    },
  };
}

function parseState(raw: string): OAuthState | null {
  try {
    const parsed = oauthStateSchema.safeParse(JSON.parse(Buffer.from(raw, 'base64url').toString()));
    return parsed.success ? { ...parsed.data, returnTo: safeReturnTo(parsed.data.returnTo) } : null;
  } catch {
    return null;
  }
}
