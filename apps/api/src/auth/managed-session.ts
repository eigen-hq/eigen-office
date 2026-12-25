import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { sessions, userIdentities, users } from '../db/schema';
import type { SessionRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { applyProfile, profileOf } from '../services/managed-accounts';
import { decodeJwtPayload } from './id-token';
import { OidcError, OidcSessionEnded, type OidcTokens } from './oidc';
import { decryptToken, encryptToken } from './token-crypto';

/**
 * Sessions of accounts run by the OIDC provider (`OIDC_MANAGED`) live no longer than the
 * provider's own session – the provider decides how long a sign-in lasts, for every app alike.
 * Two ways tell us it ended, as best practice pairs them:
 * - every {@link CHECK_EVERY_MS} a request trades the session's refresh token at the provider
 *   ({@link managedSessionHolds}). `invalid_grant` – logged out, locked, removed, idle too long –
 *   ends that session; a provider that can't be reached says nothing about the person, so the
 *   session goes on and the next request asks again. A new ID token's groups and name apply.
 * - the provider's back-channel logout names the session (`sid`) or the person (`sub`) right
 *   away ({@link endProviderSessions}, `POST /auth/oidc/backchannel-logout`) – immediate, but a
 *   message lost while Eigen Office restarts is never sent again; the check catches that.
 * The desktop app's sessions carry no tokens: retiring the person (SCIM) ends them.
 */

/** How often a session asks the provider whether it still holds. */
const CHECK_EVERY_MS = 5 * 60_000;

const TOKENS_PURPOSE = 'oidc-session-tokens';

interface StoredTokens {
  sub: string;
  idToken: string;
  refreshToken: string | null;
  /** The last access token and when it ends (ms): for calls made as the person (E-529). */
  accessToken?: string | null;
  accessExpiresAt?: number | null;
}

/** An access token this close to its end is not handed out any more. */
const ACCESS_MARGIN_MS = 60_000;

/** The columns a new session of a managed login gets (`sessions.oidc_*`). */
export async function managedSessionColumns(
  deps: Pick<AppDeps, 'config' | 'clock'>,
  tokens: OidcTokens,
): Promise<Pick<SessionRow, 'oidcSid' | 'oidcTokens' | 'oidcCheckedAt'>> {
  const stored: StoredTokens = {
    sub: tokens.claims.sub,
    idToken: tokens.idToken,
    refreshToken: tokens.refreshToken,
    accessToken: tokens.accessToken ?? null,
    accessExpiresAt: tokens.accessExpiresAt ?? null,
  };
  return {
    oidcSid: typeof tokens.claims['sid'] === 'string' ? tokens.claims['sid'] : null,
    oidcTokens: await encryptToken(deps.config.secret, JSON.stringify(stored), TOKENS_PURPOSE),
    oidcCheckedAt: deps.clock.now(),
  };
}

async function readTokens(deps: Pick<AppDeps, 'config'>, row: Pick<SessionRow, 'oidcTokens'>) {
  if (!row.oidcTokens) return null;
  try {
    return JSON.parse(
      await decryptToken(deps.config.secret, row.oidcTokens, TOKENS_PURPOSE),
    ) as StoredTokens;
  } catch {
    return null;
  }
}

/** The ID token of a session, to name it when signing out at the provider. */
export async function sessionIdToken(
  deps: Pick<AppDeps, 'config'>,
  row: Pick<SessionRow, 'oidcTokens'>,
): Promise<string | null> {
  return (await readTokens(deps, row))?.idToken ?? null;
}

/**
 * Whether a session of a managed instance still holds. Sessions without tokens: the desktop
 * app's hold (`desktop`); any other is from before the provider ran the accounts and ends.
 * Only one request per session asks the provider in each window – across tabs and API
 * instances, by claiming the check in the database.
 */
export async function managedSessionHolds(
  deps: AppDeps,
  row: SessionRow,
  desktop: boolean,
): Promise<boolean> {
  const client = deps.oidc;
  if (!deps.config.auth.managed || !client) return true;
  if (!row.oidcTokens) return desktop;
  const now = deps.clock.now();
  if (row.oidcCheckedAt && now.getTime() - row.oidcCheckedAt.getTime() < CHECK_EVERY_MS) {
    return true;
  }
  const due = new Date(now.getTime() - CHECK_EVERY_MS);
  const [claimed] = await deps.db
    .update(sessions)
    .set({ oidcCheckedAt: now })
    .where(
      and(
        eq(sessions.id, row.id),
        or(isNull(sessions.oidcCheckedAt), lt(sessions.oidcCheckedAt, due)),
      ),
    )
    .returning({ id: sessions.id });
  // Another request is asking right now: the session holds until it hears otherwise.
  if (!claimed) return true;
  try {
    await refreshSession(deps, row.id, row.userId);
    return true;
  } catch (error) {
    if (error instanceof OidcSessionEnded) return false;
    // Unreachable or confused: says nothing about the person – ask again next window.
    if (error instanceof OidcError) deps.log.warn('Managed session check failed', error);
    else throw error;
    return true;
  }
}

/** The refresh running for a session, in this process. */
const refreshing = new Map<string, Promise<StoredTokens | null>>();

/**
 * The one way a session's tokens are refreshed – the check above and an access token for a call
 * made as the person alike. One at a time per session (Eigen Office runs one API process per
 * instance), read from the row first: a refresh token another refresh just rotated is never sent
 * again, and the new one is saved before anyone reads it. `null`: none to read (no provider
 * client, tokens that do not decrypt). The provider ending the session ({@link OidcSessionEnded})
 * deletes it and is thrown; an {@link OidcError} says nothing about the person.
 */
function refreshSession(
  deps: AppDeps,
  sessionId: string,
  userId: string,
): Promise<StoredTokens | null> {
  const running = refreshing.get(sessionId);
  if (running) return running;
  const work = (async () => {
    const client = deps.oidc;
    if (!client) return null;
    const [row] = await deps.db
      .select({ oidcTokens: sessions.oidcTokens })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    if (!row) throw new OidcSessionEnded('The session is gone');
    const stored = await readTokens(deps, row);
    if (!stored?.refreshToken) return stored;
    let next;
    try {
      next = await client.refresh(stored.refreshToken, stored.sub);
    } catch (error) {
      if (error instanceof OidcSessionEnded) {
        await deps.db.delete(sessions).where(eq(sessions.id, sessionId));
        deps.log.info(`Managed session of ${userId} ended at the provider`);
      }
      throw error;
    }
    const updated: StoredTokens = {
      sub: stored.sub,
      idToken: next.idToken ?? stored.idToken,
      refreshToken: next.refreshToken,
      accessToken: next.accessToken,
      accessExpiresAt: next.accessExpiresAt,
    };
    await deps.db
      .update(sessions)
      .set({
        oidcTokens: await encryptToken(deps.config.secret, JSON.stringify(updated), TOKENS_PURPOSE),
        oidcCheckedAt: deps.clock.now(),
      })
      .where(eq(sessions.id, sessionId));
    if (next.claims) await applyProfile(deps, userId, profileOf(next.claims));
    return updated;
  })().finally(() => refreshing.delete(sessionId));
  refreshing.set(sessionId, work);
  return work;
}

/** `userId`'s current sessions that hold the provider's tokens (browser sign-ins). */
const withProviderTokens = (userId: string, now: Date) =>
  and(eq(sessions.userId, userId), isNotNull(sessions.oidcTokens), gt(sessions.expiresAt, now));

/**
 * The person's username at the login provider, as their latest sign-in's ID token says it, else
 * their address – a name to show (the platform's quarantine), never a proof of who asks.
 */
export async function providerUsername(
  deps: Pick<AppDeps, 'config' | 'db' | 'clock'>,
  userId: string,
): Promise<string | null> {
  const [latest] = await deps.db
    .select({ oidcTokens: sessions.oidcTokens })
    .from(sessions)
    .where(withProviderTokens(userId, deps.clock.now()))
    .orderBy(desc(sessions.lastSeenAt))
    .limit(1);
  const token = latest && (await sessionIdToken(deps, latest));
  if (token) {
    try {
      const username = decodeJwtPayload(token)['preferred_username'];
      if (typeof username === 'string' && username) return username;
    } catch {
      // Not readable: the address.
    }
  }
  const [user] = await deps.db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return user?.email ?? null;
}

/** Whether `userId` has a session that holds the provider's tokens (a browser sign-in). */
export async function holdsProviderSession(deps: AppDeps, userId: string): Promise<boolean> {
  const [row] = await deps.db
    .select({ id: sessions.id })
    .from(sessions)
    .where(withProviderTokens(userId, deps.clock.now()))
    .limit(1);
  return row !== undefined;
}

/**
 * A current access token of `userId` at the login provider, from their latest session that holds
 * tokens – for calls made as them (eigen-platform's MCP gateway, E-529). `null` when there is
 * none: not signed in in a browser (the desktop app's sessions carry no tokens), or the provider
 * gave no refresh token. An {@link OidcError} – the provider unreachable – is thrown.
 */
export async function personAccessToken(deps: AppDeps, userId: string): Promise<string | null> {
  if (!deps.config.auth.managed || !deps.oidc) return null;
  const now = deps.clock.now();
  const rows = await deps.db
    .select({ id: sessions.id, oidcTokens: sessions.oidcTokens })
    .from(sessions)
    .where(withProviderTokens(userId, now))
    .orderBy(desc(sessions.lastSeenAt))
    .limit(3);
  const fresh = (tokens: StoredTokens | null) =>
    tokens?.accessToken &&
    tokens.accessExpiresAt &&
    tokens.accessExpiresAt - ACCESS_MARGIN_MS > now.getTime()
      ? tokens.accessToken
      : null;
  let silent: OidcError | null = null;
  for (const row of rows) {
    const stored = await readTokens(deps, row);
    const kept = fresh(stored);
    if (kept) return kept;
    if (!stored?.refreshToken) continue;
    try {
      const made = fresh(await refreshSession(deps, row.id, userId));
      if (made) return made;
    } catch (error) {
      // That sign-in is over, or its refresh failed just now: perhaps another still holds.
      if (error instanceof OidcSessionEnded) continue;
      if (!(error instanceof OidcError)) throw error;
      silent = error;
    }
  }
  if (silent) throw silent;
  return null;
}

/**
 * The provider's back-channel logout: ends our sessions of its session `sid`, or – when it names
 * only the person – all of that person's (the desktop app's too). Returns how many ended.
 */
export async function endProviderSessions(
  deps: AppDeps,
  { sid, sub }: { sid: string | null; sub: string | null },
): Promise<number> {
  if (sid) {
    const ended = await deps.db
      .delete(sessions)
      .where(eq(sessions.oidcSid, sid))
      .returning({ id: sessions.id });
    return ended.length;
  }
  if (!sub) return 0;
  const owners = await deps.db
    .select({ userId: userIdentities.userId })
    .from(userIdentities)
    .where(and(eq(userIdentities.provider, 'oidc'), eq(userIdentities.subject, sub)));
  if (owners.length === 0) return 0;
  const ended = await deps.db
    .delete(sessions)
    .where(
      inArray(
        sessions.userId,
        owners.map((owner) => owner.userId),
      ),
    )
    .returning({ id: sessions.id });
  return ended.length;
}

const BACKCHANNEL_EVENT = 'http://schemas.openid.net/event/backchannel-logout';
/** Algorithms a logout token may be signed with – never `none`, never HMAC with a public key. */
const ALGORITHMS: Record<string, { name: string; hash: string; namedCurve?: string }> = {
  RS256: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
  RS384: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' },
  RS512: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
  PS256: { name: 'RSA-PSS', hash: 'SHA-256' },
  ES256: { name: 'ECDSA', hash: 'SHA-256', namedCurve: 'P-256' },
  ES384: { name: 'ECDSA', hash: 'SHA-384', namedCurve: 'P-384' },
};
/** How old a logout token may be (its `iat`). */
const LOGOUT_TOKEN_MAX_AGE_S = 5 * 60;

export class LogoutTokenError extends Error {}

/**
 * A token signed by the login provider with one of its keys (`jwks_uri`), from it (`iss`), for
 * us (`aud`): its claims – the rest each kind checks itself. Comes from anyone who can reach us,
 * so the signature is what counts: an allowed asymmetric algorithm only, never `none` or HMAC.
 */
async function verifiedClaims(
  deps: AppDeps,
  token: string,
  fail: (message: string) => Error,
): Promise<Record<string, unknown>> {
  const client = deps.oidc;
  if (!client) throw fail('No OIDC provider');
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  if (!headerPart || !payloadPart || !signaturePart) throw fail('Malformed token');
  let header: { alg?: unknown; kid?: unknown };
  try {
    header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as typeof header;
  } catch {
    throw fail('Malformed header');
  }
  const algorithm = typeof header.alg === 'string' ? ALGORITHMS[header.alg] : undefined;
  if (!algorithm) throw fail(`Algorithm ${String(header.alg)} not allowed`);
  const verifyWith = async (refetch: boolean) => {
    if (refetch) client.forgetSigningKeys();
    const keys = (await client.signingKeys()).filter(
      (key) =>
        (header.kid === undefined || (key as { kid?: unknown }).kid === header.kid) &&
        ((key as { use?: unknown }).use ?? 'sig') === 'sig',
    );
    for (const jwk of keys) {
      try {
        const key = await crypto.subtle.importKey(
          'jwk',
          jwk,
          algorithm.namedCurve
            ? { name: algorithm.name, namedCurve: algorithm.namedCurve }
            : { name: algorithm.name, hash: algorithm.hash },
          false,
          ['verify'],
        );
        const ok = await crypto.subtle.verify(
          algorithm.name === 'RSA-PSS'
            ? { name: 'RSA-PSS', saltLength: 32 }
            : algorithm.name === 'ECDSA'
              ? { name: 'ECDSA', hash: algorithm.hash }
              : { name: algorithm.name },
          key,
          Buffer.from(signaturePart, 'base64url'),
          new TextEncoder().encode(`${headerPart}.${payloadPart}`),
        );
        if (ok) return true;
      } catch {
        // A key of another kind: try the next.
      }
    }
    return false;
  };
  // A key we don't know yet (the provider rotated): ask for the keys once more.
  if (!(await verifyWith(false)) && !(await verifyWith(true))) throw fail('Bad signature');
  const claims = decodeJwtPayload(token);
  const issuer = client.config.issuer.replace(/\/+$/, '');
  if (typeof claims['iss'] !== 'string' || claims['iss'].replace(/\/+$/, '') !== issuer) {
    throw fail('Wrong issuer');
  }
  const aud = claims['aud'];
  if (!(Array.isArray(aud) ? aud : [aud]).includes(client.config.clientId)) {
    throw fail('Wrong audience');
  }
  return claims;
}

/**
 * Checks a back-channel logout token (OIDC Back-Channel Logout 1.0, 2.6): signed by the
 * provider, for us (`verifiedClaims`), recent, the logout event, no nonce, `sid` or `sub`.
 */
export async function verifyLogoutToken(
  deps: AppDeps,
  token: string,
): Promise<{ sid: string | null; sub: string | null }> {
  const claims = await verifiedClaims(deps, token, (message) => new LogoutTokenError(message));
  const iat = claims['iat'];
  const now = deps.clock.now().getTime() / 1000;
  if (typeof iat !== 'number' || Math.abs(now - iat) > LOGOUT_TOKEN_MAX_AGE_S) {
    throw new LogoutTokenError('Too old');
  }
  const events = claims['events'];
  if (!events || typeof events !== 'object' || !(BACKCHANNEL_EVENT in events)) {
    throw new LogoutTokenError('No logout event');
  }
  if ('nonce' in claims) throw new LogoutTokenError('Nonce in a logout token');
  const sid = typeof claims['sid'] === 'string' ? claims['sid'] : null;
  const sub = typeof claims['sub'] === 'string' ? claims['sub'] : null;
  if (!sid && !sub) throw new LogoutTokenError('Neither sid nor sub');
  return { sid, sub };
}

/** Clock skew allowed on an access token's `exp` and `nbf`. */
const ACCESS_TOKEN_SKEW_S = 60;

/**
 * The person an access token of the login provider names – on eigen-platform, the token its MCP
 * gateway passes on for the person who asks (RFC 8693 token exchange, `aud` our client;
 * eigen-platform#413): signed by the provider, for us, not expired, its `sub` one of our
 * people's sign-ins. `null` for anything else – never a username header.
 */
export async function personOfAccessToken(
  deps: AppDeps,
  token: string,
): Promise<typeof users.$inferSelect | null> {
  let claims: Record<string, unknown>;
  try {
    claims = await verifiedClaims(deps, token, (message) => new Error(message));
  } catch {
    return null;
  }
  // Only an access token another client got for us: Keycloak (the platform's, E-235) marks ID,
  // refresh and logout tokens by `typ`, a logout token also by `events`, and an ID token of ours
  // (the browser holds one as `id_token_hint`) names Office as `azp`. With `MCP_TOKEN_CLIENT`
  // only that client's (the cell's MCP gateway, eigen-platform#413). Not `nonce`: Keycloak may
  // copy it into access tokens.
  if ('events' in claims) return null;
  if (claims['azp'] === deps.oidc?.config.clientId) return null;
  const only = deps.config.mcpTokenClient;
  if (only && claims['azp'] !== only) return null;
  if (typeof claims['typ'] === 'string' && claims['typ'].toLowerCase() !== 'bearer') return null;
  const now = deps.clock.now().getTime() / 1000;
  const { exp, nbf, sub } = claims;
  if (typeof exp !== 'number' || exp + ACCESS_TOKEN_SKEW_S < now) return null;
  if (typeof nbf === 'number' && nbf - ACCESS_TOKEN_SKEW_S > now) return null;
  if (typeof sub !== 'string' || !sub) return null;
  const [found] = await deps.db
    .select({ user: users })
    .from(userIdentities)
    .innerJoin(users, eq(users.id, userIdentities.userId))
    .where(
      and(
        eq(userIdentities.provider, 'oidc'),
        eq(userIdentities.subject, sub),
        isNull(users.blockedAt),
      ),
    );
  return found?.user ?? null;
}
