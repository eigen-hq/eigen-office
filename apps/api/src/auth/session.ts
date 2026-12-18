import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, ne, or } from 'drizzle-orm';
import type { Context } from 'hono';
import { PRODUCT_NAME } from '@slider/shared';
import { sessions, users, type SessionRow, type UserRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { markActive } from '../services/users';
import { readCookie, removeCookie, writeCookie } from './cookies';
import { managedSessionColumns, managedSessionHolds } from './managed-session';
import type { OidcTokens } from './oidc';

/**
 * Login sessions (BER-129). The cookie carries 256 random bits; the database only knows their
 * SHA-256, so neither a database dump nor a log line can be replayed as a cookie. In production
 * the browser sees it as `__Host-slider_session` (see ./cookies).
 */
export const SESSION_COOKIE = 'slider_session';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Sliding expiry, but at most one write per session and day. */
const RENEW_AFTER_MS = DAY_MS;
/**
 * However often it is used, a session ends this long after its login: a cookie that leaked (an
 * old laptop, a shared computer) stops working at some point. Then the browser signs in anew.
 */
export const SESSION_MAX_AGE_MS = 90 * DAY_MS;

/** 256 random bits, URL-safe – for session cookies, magic links and invite links. */
export const newSecretToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const ttlMs = (deps: AppDeps) => deps.config.auth.sessionTtlDays * DAY_MS;

/** When a session used `now` expires: the sliding TTL, capped by {@link SESSION_MAX_AGE_MS}. */
const expiryFrom = (deps: AppDeps, createdAt: Date, now: Date) =>
  new Date(Math.min(now.getTime() + ttlMs(deps), createdAt.getTime() + SESSION_MAX_AGE_MS));

/**
 * The cookie is set when a session comes to this browser and never again: it lives as long as a
 * session ever can ({@link SESSION_MAX_AGE_MS}), the server alone says when one ends.
 */
function setSessionCookie(c: Context, deps: AppDeps, token: string): void {
  writeCookie(c, deps.config, SESSION_COOKIE, token, {
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE_MS / 1000,
  });
}

const accountBlocked = () =>
  new ApiError(
    403,
    'account_blocked',
    `Dieses Konto wurde von der Person gesperrt, die ${PRODUCT_NAME} hier betreibt.`,
  );

/**
 * A new session for `userId`: its token (to hand out once) and when it expires. A blocked
 * account (BER-167) never gets one – the logins refuse it before with `account_blocked`, this is
 * the last line.
 */
export async function createSession(
  deps: AppDeps,
  userId: string,
  userAgent: string | undefined,
  /** A managed login's tokens (`OIDC_MANAGED`): the session lives no longer than the provider's. */
  oidc?: OidcTokens,
): Promise<{ token: string; now: Date; expiresAt: Date }> {
  const [user] = await deps.db
    .select({ blockedAt: users.blockedAt })
    .from(users)
    .where(eq(users.id, userId));
  if (user?.blockedAt) throw accountBlocked();
  const token = newSecretToken();
  const now = deps.clock.now();
  const expiresAt = expiryFrom(deps, now, now);
  await deps.db.insert(sessions).values({
    id: crypto.randomUUID(),
    userId,
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    userAgent: userAgent?.slice(0, 500) ?? null,
    ...(oidc ? await managedSessionColumns(deps, oidc) : {}),
  });
  await markActive(deps.db, userId, now);
  return { token, now, expiresAt };
}

/**
 * Signs `userId` in on this browser (see {@link createSession}): the session this browser had
 * before ends – not the desktop app's, whose pages' cookie only carries a copy.
 */
export async function startSession(
  c: Context,
  deps: AppDeps,
  userId: string,
  { oidc }: { oidc?: OidcTokens } = {},
): Promise<void> {
  const previous = readCookie(c, deps.config, SESSION_COOKIE);
  if (previous) {
    await deps.db
      .delete(sessions)
      .where(
        and(
          eq(sessions.tokenHash, hashToken(previous)),
          or(isNull(sessions.userAgent), ne(sessions.userAgent, DESKTOP_USER_AGENT)),
        ),
      );
  }
  const { token } = await createSession(deps, userId, c.req.header('user-agent'), oidc);
  setSessionCookie(c, deps, token);
}

/**
 * The desktop app's sessions (`routes/desktop-login`): held by the app itself, outside any cookie
 * – its pages' cookie only carries a copy.
 */
export const DESKTOP_USER_AGENT = `${PRODUCT_NAME} Desktop`;

/** Ends the session of `token` – the desktop app's, which holds it outside any cookie. */
export async function endSessionToken(deps: AppDeps, token: string): Promise<void> {
  await deps.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export interface LoadSessionOptions {
  /**
   * Only look: never renew, never set or drop the cookie. For checks on a response that is
   * already being sent (the live stream), where a cookie write would throw.
   */
  readOnly?: boolean;
}

/**
 * The signed-in user, or `null`; renews the session (and its cookie) at most once a day, but
 * never past {@link SESSION_MAX_AGE_MS} after its login.
 */
export async function loadSessionUser(
  c: Context,
  deps: AppDeps,
  { readOnly = false }: LoadSessionOptions = {},
): Promise<UserRow | null> {
  const token = readCookie(c, deps.config, SESSION_COOKIE);
  if (!token) return null;
  const now = deps.clock.now();
  const [row] = await deps.db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, now),
        // Sessions from before the cap may still expire later: they end on time all the same.
        gt(sessions.createdAt, new Date(now.getTime() - SESSION_MAX_AGE_MS)),
        // Blocking deletes the sessions too; this also ends one that slipped in meanwhile.
        isNull(users.blockedAt),
      ),
    );
  // Accounts run by the provider: a session lives no longer than the provider's (asked every few
  // minutes, `auth/managed-session`). Not on a look only – that answer is being sent already.
  const holds =
    !row ||
    readOnly ||
    (await managedSessionHolds(deps, row.session, row.session.userAgent === DESKTOP_USER_AGENT));
  if (!row || !holds) {
    // Expired, logged out elsewhere or unknown: drop the stale cookie.
    if (!readOnly) removeCookie(c, deps.config, SESSION_COOKIE);
    return null;
  }
  if (readOnly) return row.user;
  if (now.getTime() - row.session.lastSeenAt.getTime() >= RENEW_AFTER_MS) {
    const expiresAt = expiryFrom(deps, row.session.createdAt, now);
    await deps.db
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt })
      .where(eq(sessions.id, row.session.id));
    await markActive(deps.db, row.user.id, now);
  }
  return row.user;
}

/** „Abmelden“: ends the session in use on this browser – its row and its cookie. */
export async function endAllSessions(c: Context, deps: AppDeps): Promise<void> {
  const token = readCookie(c, deps.config, SESSION_COOKIE);
  if (token) await deps.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  removeCookie(c, deps.config, SESSION_COOKIE);
}

/** The session in use on this browser, as stored – `null` without one. */
export async function currentSession(c: Context, deps: AppDeps): Promise<SessionRow | null> {
  const token = readCookie(c, deps.config, SESSION_COOKIE);
  if (!token) return null;
  const [row] = await deps.db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)));
  return row ?? null;
}
