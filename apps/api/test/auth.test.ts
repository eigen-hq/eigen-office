import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  authProvidersSchema,
  DESKTOP_SECRET_HEADER,
  type AuthProviders,
  type CloudSession,
  type MeResponse,
} from '@slider/shared';
import { providerUsername } from '../src/auth/managed-session';
import { createSession, DESKTOP_USER_AGENT, SESSION_MAX_AGE_MS } from '../src/auth/session';
import { signInWithIdentity } from '../src/services/accounts';
import type { Config, OidcConfig } from '../src/config';
import { encryptToken } from '../src/auth/token-crypto';
import {
  decks,
  googleConnections,
  instanceSettings,
  mailAccounts,
  microsoftConnections,
  nextcloudConnections,
  pushSubscriptions,
  sessions,
  userIdentities,
  users,
  workspaceMembers,
  workspaces,
} from '../src/db/schema';
import { silentLogger } from '../src/logger';
import { retireFileConnections } from '../src/services/retired-connections';
import { appToolsOf, callAppTool, forgetAppTools } from '../src/services/app-tools';
import { deleteMailAccount, listMailAccounts, loginFor } from '../src/services/mail';
import { OAUTH_MAILBOX_GONE } from '../src/mail/sign-in-needed';
import {
  CELL_MAIL_AWAY,
  CELL_MAIL_SCOPE,
  cellAddressOf,
  hasCellMailbox,
} from '../src/mail/cell-mailbox';
import type { MailServers } from '../src/mail/servers';
import { companyWorkspaceOf, devOwnerCompany } from '../src/services/managed-accounts';
import { purgeStaleRows } from '../src/services/retention';
import { getRole, membership } from '../src/services/workspaces/roles';
import type { FetchLike } from '../src/sources/safe-fetch';
import {
  createReadyDeck,
  createTestContext,
  fakeJwt,
  sessionCookieFrom,
  signedInUser,
  testConfig,
  type TestContext,
} from './helpers';

const DAY_MS = 24 * 60 * 60 * 1000;
const ISSUER = 'https://sso.example.com/application/o/slider';
const OIDC: OidcConfig = {
  issuer: ISSUER,
  clientId: 'slider',
  clientSecret: 'oidc-secret',
  label: 'Mit Firmen-SSO anmelden',
  scopes: 'openid profile email',
  redirectUri: 'http://localhost:5173/api/auth/oidc/callback',
};
/** The platform's accounts (`OIDC_MANAGED`): the only real login. */
const MANAGED = { adminGroup: 'cell-admins', scimToken: 'scim-token-scim-token-scim-token-1' };

let ctx: TestContext;
afterEach(() => ctx.cleanup());

const authConfig = (auth: Partial<Config['auth']> = {}): Partial<Config> => ({
  auth: { ...testConfig().auth, devLogin: false, ...auth },
});

const location = (res: Response) => new URL(res.headers.get('location') ?? '');
const me = async (cookie?: string) => {
  const res = await ctx.request('/api/me', { cookie });
  return { status: res.status, body: (await res.json()) as MeResponse };
};

// ── Fake identity providers (no network) ─────────────────────────────────────

interface FakeIdp {
  fetch: FetchLike;
  /** Claims of the next ID token; `nonce` defaults to the one of the login. */
  claims: Record<string, unknown>;
  nonce: string;
}

function fakeOidc(claims: Record<string, unknown> = {}): FakeIdp {
  const idp: FakeIdp = {
    nonce: '',
    claims: {
      iss: ISSUER,
      aud: 'slider',
      sub: 'oidc-user-1',
      email: 'anna@firma.de',
      email_verified: true,
      name: 'Anna Becker',
      ...claims,
    },
    fetch: async (input) => {
      const url = String(input);
      if (url === `${ISSUER}/.well-known/openid-configuration`) {
        return Response.json({
          issuer: ISSUER,
          authorization_endpoint: 'https://sso.example.com/authorize',
          token_endpoint: 'https://sso.example.com/token',
        });
      }
      if (url === 'https://sso.example.com/token') {
        return Response.json({
          id_token: fakeJwt({
            exp: Math.floor(Date.now() / 1000) + 300,
            nonce: idp.nonce,
            ...idp.claims,
          }),
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    },
  };
  return idp;
}

/** Runs a redirect login: `/login` → (fake provider) → `/callback`. */
async function redirectLogin(
  provider: 'oidc',
  idp: FakeIdp,
  { returnTo = '/', cookie = '', tamper = {} as Record<string, string> } = {},
) {
  const start = await ctx.request(
    `/api/auth/${provider}/login?returnTo=${encodeURIComponent(returnTo)}`,
    { cookie },
  );
  expect(start.status).toBe(302);
  const authorize = location(start);
  idp.nonce = authorize.searchParams.get('nonce') ?? '';
  const stateCookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const params = new URLSearchParams({
    state: authorize.searchParams.get('state') ?? '',
    code: 'the-code',
    ...tamper,
  });
  return ctx.request(`/api/auth/${provider}/callback?${params.toString()}`, {
    cookie: [stateCookie, cookie].filter(Boolean).join('; '),
  });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('GET /api/auth/providers', () => {
  it("lists the platform's login – none under the dev login", async () => {
    ctx = await createTestContext({ config: authConfig({ oidc: OIDC, managed: MANAGED }) });
    const body = authProvidersSchema.parse(await (await ctx.request('/api/auth/providers')).json());
    expect(body).toEqual({
      providers: [
        {
          id: 'oidc',
          label: 'Mit Firmen-SSO anmelden',
          kind: 'redirect',
          loginUrl: '/api/auth/oidc/login',
        },
      ],
      devLogin: false,
      desktop: false,
      managed: true,
    });
    await ctx.cleanup();
    ctx = await createTestContext();
    expect(await (await ctx.request('/api/auth/providers')).json()).toEqual({
      providers: [],
      devLogin: true,
      desktop: false,
      managed: false,
    });
  });
});

describe('sessions', () => {
  it('answers 401 to anonymous callers (no guests), signs in with the cookie, renews at most daily, expires and logs out', async () => {
    ctx = await createTestContext({ config: authConfig() });
    expect((await me()).status).toBe(401);
    expect(await (await ctx.request('/api/workspaces')).json()).toMatchObject({
      error: { code: 'unauthorized' },
    });

    // Every registered private API route must authenticate, including newly added routes.
    // Public login/contact endpoints, OAuth for AI apps and short-lived bearer-capability endpoints
    // are separate.
    const publicRoute = (method: string, route: string) =>
      /^\/api\/(?:auth\/|oauth\/|site-live(?:\/|$)|contact$|csp-report$|health$)/.test(route) ||
      // Cloud: what a link shows – read only, to whoever holds its token (`cloud.test.ts`).
      (method === 'GET' && route.startsWith('/api/cloud/public/:token')) ||
      // A calendar's feed: read only, to the app that holds its secret address (`calendars.test.ts`).
      (method === 'GET' && route === '/api/calendar-feed/:file') ||
      // LiveKit's webhook: signed with the key pair it shares with the server (`calls.test.ts`).
      (method === 'POST' && route === '/api/calls/livekit') ||
      // SCIM: the login provider's bearer token (`SCIM_TOKEN`), not there without it (404).
      route.startsWith('/api/scim/v2/') ||
      (method === 'POST' &&
        /^\/api\/live\/:key(?:\/leave|\/text\/:elementId(?:\/leave)?)?$/.test(route));
    const privateRoutes = new Map(
      ctx.app.routes
        .filter(
          (route) =>
            /^(GET|POST|PUT|PATCH|DELETE)$/.test(route.method) &&
            route.path.startsWith('/api/') &&
            !publicRoute(route.method, route.path),
        )
        .map((route) => [`${route.method} ${route.path}`, route]),
    );
    expect(privateRoutes.size).toBeGreaterThan(100);
    for (const route of privateRoutes.values()) {
      const url = route.path.replace(
        /:([A-Za-z0-9_]+)(?:\{([^}]+)\})?/g,
        (_match, name: string, pattern: string | undefined) =>
          // A list of words stands for its first; a real pattern (a picture's number) for a sample.
          pattern && /^[\w.|-]+$/.test(pattern)
            ? pattern.split('|')[0]!
            : name === 'picture'
              ? '1.jpg'
              : name === 'part'
                ? 'file'
                : '00000000-0000-4000-8000-000000000001',
      );
      const response = await ctx.request(url, {
        method: route.method,
        headers: { 'Tus-Resumable': '1.0.0' },
      });
      expect(response.status, `${route.method} ${route.path} must require a session`).toBe(401);
      if (route.method === 'GET')
        expect(
          (await ctx.request(url, { method: 'HEAD', headers: { 'Tus-Resumable': '1.0.0' } }))
            .status,
          `HEAD ${route.path}`,
        ).toBe(401);
    }

    const { user, cookie } = await signedInUser(ctx, {
      name: 'Robert Hofmann',
      email: 'robert@example.org',
    });
    const first = await ctx.request('/api/me', { cookie });
    expect(first.status).toBe(200);
    expect(sessionCookieFrom(first)).toBeNull(); // fresh: no renewal yet
    const body = (await first.json()) as MeResponse;
    expect(body.viewer).toMatchObject({ kind: 'owner', author: { id: user.id } });
    expect(body.user).toMatchObject({
      email: 'robert@example.org',
      isInstanceAdmin: false,
    });
    expect(body.workspaces).toEqual([
      expect.objectContaining({ name: 'Mein Workspace', role: 'admin', memberCount: 1 }),
    ]);

    // Only the hash is stored.
    const [row] = await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie).not.toContain(row?.tokenHash ?? '-');

    ctx.clock.advance(2 * DAY_MS);
    const renewed = await ctx.request('/api/me', { cookie });
    expect(renewed.status).toBe(200);
    // Renewed on the server only: the cookie is set once and lives as long as a session ever
    // can – an answer on its way never puts its account back over one switched to meanwhile.
    expect(sessionCookieFrom(renewed)).toBeNull();
    const [after] = await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(after!.expiresAt.getTime()).toBeGreaterThan(row!.expiresAt.getTime());
    expect(sessionCookieFrom(await ctx.request('/api/me', { cookie }))).toBeNull();

    const logout = await ctx.request('/api/auth/logout', { method: 'POST', cookie });
    // Own accounts: no provider to sign out at – the page goes on its own way.
    expect(await logout.json()).toEqual({ redirectTo: null });
    expect(logout.headers.getSetCookie().join()).toMatch(/slider_session=;/);
    expect(await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id))).toEqual(
      [],
    );
    expect((await me(cookie)).status).toBe(401);

    // Unused for 31 days: expired.
    const idle = await signedInUser(ctx, { name: 'R', email: 'r2@example.org' });
    ctx.clock.advance(31 * DAY_MS);
    expect((await me(idle.cookie)).status).toBe(401);

    // The desktop app signs in to this server like Figma (BER-201): its local server starts, the
    // browser asks for a code, the app trades it once with the verifier only it knows.
    const cloud = await createTestContext({ config: authConfig(), instanceAdmin: true });
    const dataDir = await mkdtemp(path.join(tmpdir(), 'slider-desktop-'));
    let offline = false;
    const local = await createTestContext({
      // The desktop's dev login: its one person.
      config: { desktop: true, cloudUrl: 'http://cloud.test', dataDir },
      cloudFetch: async (url, init) => {
        if (offline) throw new TypeError('fetch failed');
        // A self-hosted Slider (the same server under another address), a page that is no
        // Slider, and one that is not there.
        const at = ['http://cloud.test', 'http://localhost:7'].find((s) => url.startsWith(s));
        if (at) return cloud.request(url.slice(at.length), init);
        if (url.startsWith('http://127.0.0.1:5')) return new Response('nope', { status: 404 });
        throw new TypeError('fetch failed');
      },
    });
    try {
      const status = async () => (await local.request('/api/desktop/cloud')).json();
      expect(await status()).toEqual({ server: 'http://cloud.test', account: null, sync: null });
      const start = async () => {
        const { url } = (await (
          await local.request('/api/desktop/cloud/start', { method: 'POST' })
        ).json()) as { url: string };
        const page = new URL(url);
        expect(page.origin + page.pathname).toBe('http://cloud.test/desktop-anmelden');
        return {
          challenge: page.searchParams.get('challenge') ?? '',
          state: page.searchParams.get('state') ?? '',
        };
      };
      const desktop = await signedInUser(cloud, { name: 'Dana Desk', email: 'dana@example.org' });
      // Dana's team on the server: its one workspace.
      await cloud.deps.db
        .insert(workspaceMembers)
        .values({ workspaceId: cloud.workspaceId, userId: desktop.user.id, role: 'member' });
      const teamSpace = { id: cloud.workspaceId };
      const askCode = async (challenge: string, cookie?: string) =>
        cloud.request('/api/auth/desktop/code', { method: 'POST', cookie, json: { challenge } });
      const first = await start();
      // Signed out: no code (the instance gate answers before the login does).
      expect(await (await askCode(first.challenge)).json()).not.toHaveProperty('code');
      const { code } = (await (await askCode(first.challenge, desktop.cookie)).json()) as {
        code: string;
      };
      const finish = (state: string) =>
        local.request('/api/desktop/cloud/finish', { method: 'POST', json: { code, state } });
      expect((await finish('not-started')).status).toBe(404);
      expect(await (await finish(first.state)).json()).toMatchObject({
        server: 'http://cloud.test',
        account: { name: 'Dana Desk', email: 'dana@example.org', color: expect.any(String) },
      });
      expect(await status()).toMatchObject({ account: { name: 'Dana Desk' } });
      // The token is kept sealed, and only this app's session has it.
      const stored = JSON.parse(await readFile(path.join(dataDir, 'cloud.json'), 'utf8')) as {
        token: string;
      };
      expect(stored.token).toMatch(/^slenc3:/);
      const sessionsOf = async () =>
        (await cloud.deps.db.select().from(sessions).where(eq(sessions.userId, desktop.user.id)))
          .map((row) => row.userAgent)
          .sort();
      expect(await sessionsOf()).toHaveLength(2);
      expect(await sessionsOf()).toContain(DESKTOP_USER_AGENT);
      // Reaching 127.0.0.1 is not enough: another browser has no page cookie, a page rebound
      // to 127.0.0.1 (DNS rebinding) names its own host. The health check stays open.
      const stranger = { headers: { cookie: 'other=1' } };
      expect((await local.request('/api/workspaces', stranger)).status).toBe(403);
      expect((await local.request('/api/health', stranger)).status).toBe(200);
      expect((await local.request('http://evil.test:47821/api/workspaces')).status).toBe(403);
      expect((await local.request('http://127.0.0.1:47821/api/workspaces')).status).toBe(200);
      // Electron alone gets the token, for the server's pages in its tabs.
      expect((await local.request('/api/desktop/cloud/session')).status).toBe(403);
      const session = async () =>
        (await (
          await local.request('/api/desktop/cloud/session', {
            headers: { [DESKTOP_SECRET_HEADER]: local.deps.config.secret },
          })
        ).json()) as CloudSession;
      expect(
        (
          await cloud.request('/api/workspaces', {
            cookie: `slider_session=${(await session()).token}`,
          })
        ).status,
      ).toBe(200);
      // Signed in, both hold the same workspaces (BER-201): this machine's first one goes into
      // the account's.
      const pass = () => local.request('/api/desktop/cloud/sync', { method: 'POST' });
      await pass();
      expect(await status()).toMatchObject({ sync: { state: 'idle' } });
      const ids = await session();
      expect(Object.values(ids.workspaces)).toEqual([teamSpace.id]);
      expect(ids.decks).toEqual({});
      // Offline it says so; with the connection back it goes on.
      offline = true;
      await pass();
      expect(await status()).toMatchObject({ sync: { state: 'offline' } });
      offline = false;
      await pass();
      expect(await status()).toMatchObject({ sync: { state: 'idle' } });
      // Taken once; never without the verifier; never after five minutes.
      const trade = (body: { code: string; verifier: string }) =>
        cloud.request('/api/auth/desktop/token', { method: 'POST', json: body });
      const someVerifier = 'v'.repeat(43);
      expect(await (await trade({ code, verifier: someVerifier })).json()).toMatchObject({
        error: { code: 'invalid_code' },
      });
      const second = await start();
      const late = (await (await askCode(second.challenge, desktop.cookie)).json()) as {
        code: string;
      };
      expect((await trade({ code: late.code, verifier: someVerifier })).status).toBe(400);
      expect((await trade({ code: `${late.code}x`, verifier: someVerifier })).status).toBe(400);
      cloud.clock.advance(6 * 60_000);
      expect(
        (
          await local.request('/api/desktop/cloud/finish', {
            method: 'POST',
            json: { code: late.code, state: second.state },
          })
        ).status,
      ).toBe(400);
      // „Abmelden“ forgets the account here and ends the app's session there – the browser stays,
      // and what was made on this machine too.
      const [here] = (await (await local.request('/api/workspaces')).json()) as { id: string }[];
      const kept = await local.request(
        `/api/workspaces/${here?.id}/cloud/files?${new URLSearchParams({ name: 'Nur hier.txt' })}`,
        { method: 'POST', body: 'nur hier', headers: { 'content-type': 'text/plain' } },
      );
      expect(kept.status, await kept.clone().text()).toBeLessThan(300);
      const { node: madeHere } = (await kept.json()) as { node: { id: string } };
      expect(
        await (await local.request('/api/desktop/cloud', { method: 'DELETE' })).json(),
      ).toEqual({ server: 'http://cloud.test', account: null, sync: null });
      expect(await sessionsOf()).toHaveLength(1);
      expect(await sessionsOf()).not.toContain(DESKTOP_USER_AGENT);
      expect(await (await local.request('/api/workspaces')).json()).toHaveLength(1);
      expect(await (await local.request(`/api/cloud/nodes/${madeHere.id}/content`)).text()).toBe(
        'nur hier',
      );
      // Signed in again: the same account, the same workspaces.
      const again = await start();
      const { code: againCode } = (await (
        await askCode(again.challenge, desktop.cookie)
      ).json()) as { code: string };
      await local.request('/api/desktop/cloud/finish', {
        method: 'POST',
        json: { code: againCode, state: again.state },
      });
      await pass();
      expect(Object.values((await session()).workspaces)).toEqual([teamSpace.id]);
      // A copy only looked into holds nothing of its own: it goes when one signs out.
      await cloud.deps.db
        .insert(workspaces)
        .values({ id: 'zweiter', name: 'Zweiter', slug: 'zweiter' });
      await cloud.deps.db
        .insert(workspaceMembers)
        .values({ workspaceId: 'zweiter', userId: desktop.user.id, role: 'member' });
      await pass();
      const spaces = async () =>
        (await (await local.request('/api/workspaces')).json()) as { id: string; name: string }[];
      const copy = (await spaces()).find((one) => one.name === 'Zweiter');
      for (const part of ['cloud', 'chat', 'calendars', 'todos', 'mail/accounts', 'cloud/agents'])
        await local.request(`/api/workspaces/${copy?.id}/${part}`);
      // Another server, like Bitwarden: typed as an address, checked to be a Slider before the
      // browser opens – and only once signed out.
      const startAt = (server: string) =>
        local.request('/api/desktop/cloud/start', { method: 'POST', json: { server } });
      expect((await startAt('http://localhost:7')).status).toBe(409);
      // Off the desktop there is no such route.
      expect((await cloud.request('/api/desktop/cloud')).status).toBe(404);
      await local.request('/api/desktop/cloud', { method: 'DELETE' });
      expect(copy).toBeDefined();
      expect((await spaces()).map((one) => one.id)).toEqual([here?.id]);
      const refusal = async (server: string) => {
        const answer = await startAt(server);
        return [
          answer.status,
          ((await answer.json()) as { error: { message: string } }).error.message,
        ];
      };
      expect(await refusal('http://slider.firma.de')).toEqual([
        400,
        'Der Eigen-Office-Server muss über https:// erreichbar sein.',
      ]);
      expect(await refusal('http://127.0.0.1:5')).toEqual([
        400,
        'Unter 127.0.0.1:5 läuft kein Eigen Office.',
      ]);
      expect(await refusal('https://weg.test')).toEqual([502, 'weg.test ist nicht erreichbar.']);
      const selfHosted = (await (await startAt('http://localhost:7/egal?x=1')).json()) as {
        url: string;
      };
      const page = new URL(selfHosted.url);
      expect(page.origin + page.pathname).toBe('http://localhost:7/desktop-anmelden');
      // Not before the sign-in is done.
      expect(await status()).toMatchObject({ server: 'http://cloud.test' });
      const { code: hostedCode } = (await (
        await askCode(page.searchParams.get('challenge') ?? '', desktop.cookie)
      ).json()) as { code: string };
      expect(
        await (
          await local.request('/api/desktop/cloud/finish', {
            method: 'POST',
            json: { code: hostedCode, state: page.searchParams.get('state') },
          })
        ).json(),
      ).toMatchObject({ server: 'http://localhost:7', account: { name: 'Dana Desk' } });
      // Signed out, the server stays for the next „Anmelden“ – across restarts too.
      expect(
        await (await local.request('/api/desktop/cloud', { method: 'DELETE' })).json(),
      ).toMatchObject({ server: 'http://localhost:7', account: null });
      expect(JSON.parse(await readFile(path.join(dataDir, 'cloud.json'), 'utf8'))).toEqual({
        server: 'http://localhost:7',
      });
    } finally {
      await local.cleanup();
      await cloud.cleanup();
      await rm(dataDir, { recursive: true, force: true });
    }
  }, 60_000);

  it('ends a session 90 days after its login, however often it is used – old sessions too', async () => {
    ctx = await createTestContext({ config: authConfig() });
    const { user, cookie } = await signedInUser(ctx, { name: 'R', email: 'robert@example.org' });
    const [created] = await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id));
    const deadline = created!.createdAt.getTime() + SESSION_MAX_AGE_MS;
    // Used every few days: it slides, but never past its 90 days.
    for (let day = 5; day < 90; day += 5) {
      ctx.clock.advance(5 * DAY_MS);
      const res = await ctx.request('/api/me', { cookie });
      expect(res.status).toBe(200);
      const [row] = await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id));
      expect(row!.expiresAt.getTime()).toBeLessThanOrEqual(deadline);
    }
    // Day 85: still in; day 90 and a bit: out, and the stale cookie goes.
    ctx.clock.advance(5 * DAY_MS + 1000);
    const late = await ctx.request('/api/me', { cookie });
    expect(late.status).toBe(401);
    expect(late.headers.getSetCookie().join()).toMatch(/slider_session=;/);
    await purgeStaleRows(ctx.deps);
    expect(await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, user.id))).toEqual(
      [],
    );

    // Sessions from before the cap end on time too, and the hourly job deletes them.
    const old = await signedInUser(ctx, { name: 'O', email: 'old@example.org' });
    // Renewed the old way: valid for another 30 days, but its login is 91 days ago.
    const now = ctx.clock.now().getTime();
    await ctx.deps.db
      .update(sessions)
      .set({
        createdAt: new Date(now - 91 * DAY_MS),
        expiresAt: new Date(now + 29 * DAY_MS),
      })
      .where(eq(sessions.userId, old.user.id));
    expect((await me(old.cookie)).status).toBe(401);
    await purgeStaleRows(ctx.deps);
    expect(
      await ctx.deps.db.select().from(sessions).where(eq(sessions.userId, old.user.id)),
    ).toEqual([]);
  });
});

describe('OIDC login', () => {
  it("signs in with code + PKCE + nonce, lands on returnTo, replaces its own session (never the desktop app's) and rejects forged, foreign, replayed or expired logins", async () => {
    const idp = fakeOidc();
    ctx = await createTestContext({
      config: authConfig({ oidc: OIDC, managed: MANAGED }),
      fetch: idp.fetch,
    });
    const start = await ctx.request('/api/auth/oidc/login?returnTo=%2Fdecks');
    expect(Object.fromEntries(location(start).searchParams)).toMatchObject({
      client_id: 'slider',
      response_type: 'code',
      scope: 'openid profile email',
      code_challenge_method: 'S256',
      redirect_uri: OIDC.redirectUri,
    });

    const res = await redirectLogin('oidc', idp, { returnTo: '/decks' });
    expect(res.headers.get('location')).toBe('http://localhost:5173/decks');
    const cookie = sessionCookieFrom(res);
    expect(cookie).toBeTruthy();
    const { body } = await me(cookie ?? '');
    expect(body.user).toMatchObject({ name: 'Anna Becker', email: 'anna@firma.de' });

    // The same identity signs into the same account again – over its own session, which ends:
    // one account per browser. Not the desktop app's: its token is only copied into its pages'
    // cookie, signing in there must not end it.
    const again = await redirectLogin('oidc', idp, { cookie: cookie ?? '' });
    expect((await me(sessionCookieFrom(again) ?? '')).body.user?.id).toBe(body.user?.id);
    expect((await me(cookie ?? '')).status).toBe(401);
    const app = await createSession(ctx.deps, body.user?.id ?? '', DESKTOP_USER_AGENT);
    const appCookie = `slider_session=${app.token}`;
    await redirectLogin('oidc', idp, { cookie: appCookie });
    expect((await me(appCookie)).body.user?.id).toBe(body.user?.id);

    const cases: [Record<string, unknown>, Record<string, string>, string][] = [
      [{}, { state: 'forged' }, 'failed'],
      [{ aud: 'someone-else' }, {}, 'failed'],
      [{ iss: 'https://evil.example.com' }, {}, 'failed'],
      [{ nonce: 'old-nonce' }, {}, 'failed'],
      [{ exp: 1_000 }, {}, 'failed'],
      [{ email: undefined }, {}, 'no_email'],
      [{}, { error: 'access_denied' }, 'denied'],
    ];
    const base = idp.claims;
    for (const [claims, tamper, error] of cases) {
      idp.claims = { ...base, ...claims };
      const failed = await redirectLogin('oidc', idp, { tamper });
      expect(failed.headers.get('location')).toBe(`http://localhost:5173/login?error=${error}`);
      expect(sessionCookieFrom(failed)).toBeNull();
    }
  });
});

describe('accounts run by the OIDC provider (OIDC_MANAGED)', () => {
  const managedContext = async (idp: FakeIdp, more: Partial<Config> = {}) => {
    ctx = await createTestContext({
      config: {
        env: 'production',
        ...authConfig({ oidc: OIDC, managed: MANAGED }),
        ...more,
      },
      fetch: idp.fetch,
    });
  };
  const role = async (userId: string) =>
    (
      await ctx.deps.db.select().from(workspaceMembers).where(eq(workspaceMembers.userId, userId))
    ).map((row) => row.role);

  it('signs in with the provider alone: no sign-up rules, its addresses trusted, its groups make admins – on a platform one workspace', async () => {
    // Keycloak leaves accounts it made unverified; no admin yet doesn't matter.
    const idp = fakeOidc({ email_verified: false, groups: ['cell-admins', 'vertrieb'] });
    await managedContext(idp, { platform: true });
    const providers = (await (await ctx.request('/api/auth/providers')).json()) as AuthProviders;
    expect(providers).toMatchObject({ managed: true });
    expect(providers.providers.map((p) => p.id)).toEqual(['oidc']);

    const anna = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const annaMe = (await me(anna)).body;
    expect(annaMe.user).toMatchObject({ name: 'Anna Becker', email: 'anna@firma.de' });
    const annaId = annaMe.user?.id ?? '';
    // No company name from the platform: guessed from the first address's domain.
    expect(annaMe.workspaces?.map((w) => w.name)).toEqual(['Firma']);
    // On eigen-platform: the company's workspace is the only one.
    expect(annaMe.limits).toEqual({
      companyWorkspace: annaMe.workspaces?.[0]?.id,
      platform: true,
    });
    const [annaRow] = await ctx.deps.db.select().from(users).where(eq(users.id, annaId));
    expect(annaRow?.isInstanceAdmin).toBe(true);
    expect(await role(annaId)).toEqual(['admin']);

    // A second person lands in the same company workspace, as member.
    idp.claims = {
      ...idp.claims,
      sub: 'oidc-user-2',
      email: 'ben@firma.de',
      name: 'Ben',
      groups: ['vertrieb'],
    };
    const ben = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const benMe = (await me(ben)).body;
    expect(benMe.workspaces?.map((w) => w.id)).toEqual(annaMe.workspaces?.map((w) => w.id));
    expect(await role(benMe.user?.id ?? '')).toEqual(['member']);

    // A token without the groups claim changes no role; one without the admin group demotes,
    // and name and address follow the provider.
    idp.claims = {
      ...idp.claims,
      sub: 'oidc-user-1',
      email: 'anna.becker@firma.de',
      name: 'Anna B.',
    };
    delete idp.claims['groups'];
    await redirectLogin('oidc', idp);
    expect(await role(annaId)).toEqual(['admin']);
    idp.claims = { ...idp.claims, groups: ['vertrieb'] };
    await redirectLogin('oidc', idp);
    const [demoted] = await ctx.deps.db.select().from(users).where(eq(users.id, annaId));
    expect(demoted).toMatchObject({
      isInstanceAdmin: false,
      name: 'Anna B.',
      email: 'anna.becker@firma.de',
    });
    expect(await role(annaId)).toEqual(['member']);
  });

  it("binds a session to the provider's: checked every few minutes, signed out there too, ended by its back-channel logout", async () => {
    const keys = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    const jwk = {
      ...(await crypto.subtle.exportKey('jwk', keys.publicKey)),
      kid: 'k1',
      use: 'sig',
    };
    const idp = fakeOidc({
      groups: ['cell-admins'],
      sid: 'kc-session-1',
      preferred_username: 'anna',
    });
    let refreshes = 0;
    let denyRefresh = false;
    // Access tokens with the cell's mail scope and audience (a person with a mailbox, E-446).
    let mailScope = false;
    let jwksReads = 0;
    // The cell's MCP gateway for other apps' tools (access.appTools), and the tokens traded for it.
    const GATEWAY = 'https://mcp.cell.test/mcp';
    const exchanges: string[] = [];
    const gatewayCalls: string[] = [];
    let gatewayRefuses = false;
    const base = idp.fetch;
    idp.fetch = async (input, init) => {
      const url = String(input);
      if (url === GATEWAY) {
        const rpc = JSON.parse(String(init?.body)) as {
          id?: number;
          method: string;
          params?: { name?: string };
        };
        gatewayCalls.push(`${rpc.method} ${new Headers(init?.headers).get('authorization')}`);
        if (gatewayRefuses) return new Response(null, { status: 401 });
        if (rpc.id === undefined) return new Response(null, { status: 202 });
        if (rpc.params?.name === 'forgejo_nope')
          return Response.json({
            jsonrpc: '2.0',
            id: rpc.id,
            error: { code: -32602, message: 'Unknown tool' },
          });
        const result =
          rpc.method === 'initialize'
            ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'gw' } }
            : rpc.method === 'tools/list'
              ? {
                  tools: [
                    {
                      name: 'forgejo_list_issues',
                      description: 'Issues',
                      inputSchema: { type: 'object' },
                      annotations: { readOnlyHint: true },
                    },
                    { name: 'forgejo_create_issue', inputSchema: { type: 'object' } },
                  ],
                }
              : { content: [{ type: 'text', text: '#1 Bug' }], structuredContent: { issues: [1] } };
        return Response.json({ jsonrpc: '2.0', id: rpc.id, result });
      }
      if (
        url === 'https://sso.example.com/token' &&
        new URLSearchParams(String(init?.body ?? '')).get('grant_type') ===
          'urn:ietf:params:oauth:grant-type:token-exchange'
      ) {
        const params = new URLSearchParams(String(init?.body ?? ''));
        // The person's access token, for the gateway's scope alone – no audience.
        exchanges.push(
          `${params.get('subject_token')} ${params.get('scope')} ${params.has('audience')}`,
        );
        return Response.json({ access_token: `gateway-${exchanges.length}`, expires_in: 300 });
      }
      if (url === `${ISSUER}/.well-known/openid-configuration`) {
        return Response.json({
          issuer: ISSUER,
          authorization_endpoint: 'https://sso.example.com/authorize',
          token_endpoint: 'https://sso.example.com/token',
          end_session_endpoint: 'https://sso.example.com/logout',
          jwks_uri: 'https://sso.example.com/jwks',
        });
      }
      if (url === 'https://sso.example.com/jwks') {
        jwksReads += 1;
        return Response.json({ keys: [jwk] });
      }
      const params = new URLSearchParams(String(init?.body ?? ''));
      if (url === 'https://sso.example.com/token' && params.get('grant_type') === 'refresh_token') {
        refreshes += 1;
        if (denyRefresh) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        return Response.json({
          id_token: fakeJwt({
            ...idp.claims,
            exp: Math.floor(ctx.clock.now().getTime() / 1000) + 300,
          }),
          refresh_token: `refresh-${refreshes}`,
          access_token: mailScope
            ? fakeJwt({
                scope: `openid ${CELL_MAIL_SCOPE}`,
                aud: ['slider', 'cell-mail'],
                preferred_username: 'anna',
                exp: Math.floor(ctx.clock.now().getTime() / 1000) + 300,
              })
            : `access-${refreshes}`,
          expires_in: 300,
        });
      }
      if (url !== 'https://sso.example.com/token') return base(input, init);
      // The test's clock runs ahead: the ID token's expiry follows it.
      const exp = Math.floor(ctx.clock.now().getTime() / 1000) + 300;
      return Response.json({
        id_token: fakeJwt({ exp, nonce: idp.nonce, ...idp.claims }),
        refresh_token: 'refresh-0',
      });
    };
    await managedContext(idp);
    const signLogout = async (claims: Record<string, unknown>, alg = 'RS256') => {
      const head = Buffer.from(JSON.stringify({ alg, kid: 'k1', typ: 'logout+jwt' })).toString(
        'base64url',
      );
      const body = Buffer.from(
        JSON.stringify({
          iss: ISSUER,
          aud: 'slider',
          iat: Math.floor(ctx.clock.now().getTime() / 1000),
          jti: crypto.randomUUID(),
          events: { 'http://schemas.openid.net/event/backchannel-logout': {} },
          ...claims,
        }),
      ).toString('base64url');
      const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        keys.privateKey,
        new TextEncoder().encode(`${head}.${body}`),
      );
      return `${head}.${body}.${Buffer.from(signature).toString('base64url')}`;
    };
    const backchannel = (token: string) =>
      ctx.request('/api/auth/oidc/backchannel-logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ logout_token: token }).toString(),
      });

    const cookie = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const [session] = await ctx.deps.db.select().from(sessions);
    expect(session).toMatchObject({ oidcSid: 'kc-session-1' });
    expect(session?.oidcTokens).not.toContain('refresh-0');

    // Within five minutes nothing asks; after them one request does – and the new token's groups apply.
    expect((await me(cookie)).status).toBe(200);
    expect(refreshes).toBe(0);
    ctx.clock.advance(6 * 60_000);
    idp.claims = { ...idp.claims, groups: [] };
    expect((await me(cookie)).status).toBe(200);
    expect(refreshes).toBe(1);
    expect(
      (await ctx.deps.db.select().from(users).where(eq(users.email, 'anna@firma.de')))[0]
        ?.isInstanceAdmin,
    ).toBe(false);
    // The provider turns the next one down (logged out, locked, idle): the session ends.
    ctx.clock.advance(6 * 60_000);
    denyRefresh = true;
    expect((await me(cookie)).status).toBe(401);
    expect(await ctx.deps.db.select().from(sessions)).toEqual([]);

    // Signing out here sends the browser to the provider's sign-out, naming its session.
    denyRefresh = false;
    const again = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const out = (await (
      await ctx.request('/api/auth/logout', { method: 'POST', cookie: again })
    ).json()) as {
      redirectTo: string;
    };
    const target = new URL(out.redirectTo);
    expect(target.origin + target.pathname).toBe('https://sso.example.com/logout');
    expect(Object.fromEntries(target.searchParams)).toMatchObject({
      client_id: 'slider',
      post_logout_redirect_uri: 'http://localhost:5173/login?abgemeldet=1',
    });
    expect(target.searchParams.get('id_token_hint')).toBeTruthy();

    // The provider's back-channel logout ends the session it names at once; unsigned, forged or
    // stale tokens change nothing.
    const third = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const forged = (await signLogout({ sid: 'kc-session-1' })).replace(/\.[^.]+$/, '.AAAA');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ iss: ISSUER, aud: 'slider', sid: 'kc-session-1' })).toString('base64url')}.`;
    const stale = await signLogout({
      sid: 'kc-session-1',
      iat: Math.floor(ctx.clock.now().getTime() / 1000) - 3600,
    });
    const nonce = await signLogout({ sid: 'kc-session-1', nonce: 'n' });
    for (const token of [forged, none, stale, nonce])
      expect((await backchannel(token)).status).toBe(400);
    expect((await me(third)).status).toBe(200);
    expect((await backchannel(await signLogout({ sid: 'kc-session-1' }))).status).toBe(200);
    expect((await me(third)).status).toBe(401);

    // On eigen-platform its MCP gateway calls for a person with the provider's token for us
    // (eigen-platform#413): signed, ours, not expired, a known sign-in – never a username header.
    const exp = Math.floor(ctx.clock.now().getTime() / 1000) + 300;
    const mcp = (headers: Record<string, string>) =>
      ctx.request('/api/mcp', {
        method: 'POST',
        headers: { Accept: 'application/json, text/event-stream', ...headers },
        json: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
      });
    // Exchanged for us by the gateway's client: no logout event, its own `azp`.
    const bearer = async (claims: Record<string, unknown>) => ({
      Authorization: `Bearer ${await signLogout({ sub: 'oidc-user-1', exp, events: undefined, azp: 'cell-mcp', typ: 'Bearer', ...claims })}`,
    });
    expect((await mcp(await bearer({}))).status).toBe(401);
    ctx.deps.config.platform = true;
    expect((await mcp(await bearer({}))).status).toBe(200);
    // A `nonce` copied into the access token is no ID token.
    expect((await mcp(await bearer({ nonce: 'n' }))).status).toBe(200);
    // `MCP_TOKEN_CLIENT`: only the cell's MCP gateway's tokens.
    ctx.deps.config.mcpTokenClient = 'cell-mcp';
    expect((await mcp(await bearer({}))).status).toBe(200);
    expect((await mcp(await bearer({ azp: 'other-client' }))).status).toBe(401);
    expect((await mcp(await bearer({ azp: undefined }))).status).toBe(401);
    ctx.deps.config.mcpTokenClient = null;
    for (const refused of [
      await bearer({ aud: 'other-app' }),
      await bearer({ exp: exp - 3600 }),
      await bearer({ sub: 'nobody' }),
      // An ID token (the browser has ours), a logout token, one issued to Office itself.
      await bearer({ nonce: 'n', typ: 'ID' }),
      await bearer({ events: { 'http://schemas.openid.net/event/backchannel-logout': {} } }),
      await bearer({ azp: 'slider' }),
      { Authorization: `Bearer ${none}` },
      { 'X-Auth-Request-Preferred-Username': 'anna@firma.de' },
    ])
      expect((await mcp(refused)).status).toBe(401);
    // Made-up keys from anyone: the provider's keys are read again at most once a minute, once
    // for a burst.
    const unknownKey = `${Buffer.from('{"alg":"RS256","kid":"made-up"}').toString('base64url')}.e30.AAAA`;
    const burst = () =>
      Promise.all(Array.from({ length: 5 }, () => mcp({ Authorization: `Bearer ${unknownKey}` })));
    const readsBefore = jwksReads;
    expect((await burst()).map((response) => response.status)).toEqual(Array(5).fill(401));
    expect(jwksReads).toBe(readsBefore);
    ctx.clock.advance(61_000);
    await burst();
    expect(jwksReads).toBe(readsBefore + 1);

    // The other way (access.appTools, E-529): Office uses other apps of the cell as the
    // person – their access token traded for one of the gateway – and only with a browser sign-in.
    ctx.deps.config.appTools = { url: GATEWAY, scope: 'cell-app-tools' };
    denyRefresh = false;
    forgetAppTools();
    const [anna] = await ctx.deps.db.select().from(users).where(eq(users.email, 'anna@firma.de'));
    const annaId = anna?.id ?? '';
    await ctx.deps.db.delete(sessions).where(eq(sessions.userId, annaId));
    await expect(appToolsOf(ctx.deps, annaId)).rejects.toMatchObject({ code: 'not_signed_in' });
    await redirectLogin('oidc', idp);
    const tools = await appToolsOf(ctx.deps, annaId);
    expect(tools.map((tool) => tool.name)).toEqual(['forgejo_list_issues', 'forgejo_create_issue']);
    expect(exchanges).toEqual([`access-${refreshes} cell-app-tools false`]);
    expect(gatewayCalls[0]).toBe('initialize Bearer gateway-1');
    expect(await callAppTool(ctx.deps, annaId, 'forgejo_list_issues')).toEqual({
      content: [{ type: 'text', text: '#1 Bug' }],
      structuredContent: { issues: [1] },
    });
    // A call the app cannot run is that call's failure, not a refusal of the person.
    expect(await callAppTool(ctx.deps, annaId, 'forgejo_nope')).toEqual({
      content: [{ type: 'text', text: 'Unknown tool' }],
      isError: true,
    });
    // A token the gateway turns down is traded once more, then the refusal stands.
    gatewayRefuses = true;
    await expect(callAppTool(ctx.deps, annaId, 'forgejo_list_issues')).rejects.toMatchObject({
      code: 'refused',
    });
    expect(exchanges).toHaveLength(2);
    gatewayRefuses = false;
    // Signed out: what was traded for them is used no more.
    await ctx.deps.db.delete(sessions).where(eq(sessions.userId, annaId));
    await expect(callAppTool(ctx.deps, annaId, 'forgejo_list_issues')).rejects.toMatchObject({
      code: 'not_signed_in',
    });
    ctx.deps.config.appTools = null;

    // People's own mailboxes on the cell (needs.mailboxes, E-446): there by itself once the
    // person's token carries the mail scope and audience – once, signed in with that very token
    // on the cell's own server, no password; it stays; without a browser sign-in it waits quietly.
    ctx.deps.config.cellMailboxes = {
      imapHost: 'mail.cell.test',
      imapPort: 993,
      smtpHost: 'mail.cell.test',
      smtpPort: 465,
      domain: 'cell.test',
    };
    let sharedWithAnna: string[] | null = [];
    let sharedAsked = 0;
    ctx.deps.mailServers = {
      fetch: () => Promise.reject(new Error('offline')),
      sharedOf: async () => (sharedAsked++, sharedWithAnna),
    } as unknown as MailServers;
    await redirectLogin('oidc', idp);
    const company = (await companyWorkspaceOf(ctx.deps.db)) ?? '';
    expect(await listMailAccounts(ctx.deps, annaId, company)).toEqual([]);
    // The chats' hint that an admin makes it: only what a token tells – an opaque one tells nothing,
    // one without the scope that there is none.
    expect(await hasCellMailbox(ctx.deps, annaId)).toBeNull();
    expect(
      cellAddressOf(
        fakeJwt({ scope: 'openid', aud: ['slider'], preferred_username: 'anna' }),
        'cell.test',
      ),
    ).toBeNull();
    mailScope = true;
    ctx.clock.advance(10 * 60_000 + 1000);
    const [box] = await listMailAccounts(ctx.deps, annaId, company);
    expect(await hasCellMailbox(ctx.deps, annaId)).toBe(true);
    expect(box).toMatchObject({ signIn: 'cell', address: 'anna@cell.test', name: 'Anna Becker' });
    ctx.clock.advance(10 * 60_000 + 1000);
    expect(await listMailAccounts(ctx.deps, annaId, company)).toHaveLength(1);
    const [boxRow] = await ctx.deps.db
      .select()
      .from(mailAccounts)
      .where(eq(mailAccounts.userId, annaId));
    expect(await loginFor(ctx.deps, boxRow!)).toMatchObject({
      username: 'anna@cell.test',
      imapHost: 'mail.cell.test',
      password: '',
      accessToken: expect.stringMatching(/\./),
      internal: true,
    });
    await expect(deleteMailAccount(ctx.deps, annaId, box!.id)).rejects.toThrow(/bleibt/);
    // A shared mailbox she reads (eigen-platform E-573): a mailbox of its own, read and sent from
    // with her login; gone once the access ends.
    // Asked in the background: the list is there at once, the shared one a moment later.
    const addresses = async () =>
      (await listMailAccounts(ctx.deps, annaId, company)).map((one) => one.address);
    sharedWithAnna = ['contact@cell.test'];
    ctx.clock.advance(10 * 60_000 + 1000);
    await addresses();
    await expect.poll(addresses).toEqual(['anna@cell.test', 'contact@cell.test']);
    const withShared = await listMailAccounts(ctx.deps, annaId, company);
    const contact = withShared.find((one) => one.address === 'contact@cell.test');
    expect(contact).toMatchObject({ signIn: 'cell', name: 'contact@cell.test' });
    const [contactRow] = await ctx.deps.db
      .select()
      .from(mailAccounts)
      .where(eq(mailAccounts.id, contact!.id));
    expect(await loginFor(ctx.deps, contactRow!)).toMatchObject({
      address: 'contact@cell.test',
      username: 'anna@cell.test',
      shared: 'contact@cell.test',
      internal: true,
    });
    expect((await loginFor(ctx.deps, boxRow!)).shared).toBeUndefined();
    await expect(deleteMailAccount(ctx.deps, annaId, contact!.id)).rejects.toThrow(/freigibt/);
    // The server cannot tell (no shared namespace): it stays.
    sharedWithAnna = null;
    const asked = sharedAsked;
    ctx.clock.advance(10 * 60_000 + 1000);
    await addresses();
    await expect.poll(() => sharedAsked).toBe(asked + 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await addresses()).toHaveLength(2);
    sharedWithAnna = [];
    ctx.clock.advance(10 * 60_000 + 1000);
    await addresses();
    await expect.poll(addresses).toEqual(['anna@cell.test']);
    // Whom the platform's quarantine names: the provider's username, without a sign-in the address.
    expect(await providerUsername(ctx.deps, annaId)).toBe('anna');
    await ctx.deps.db.delete(sessions).where(eq(sessions.userId, annaId));
    expect(await providerUsername(ctx.deps, annaId)).toBe('anna@firma.de');
    await expect(loginFor(ctx.deps, boxRow!)).rejects.toThrow(CELL_MAIL_AWAY);
    ctx.deps.config.cellMailboxes = null;
    ctx.deps.mailServers = undefined;
  });

  it('lets the provider create, change and retire people over SCIM, before and after their first login', async () => {
    const idp = fakeOidc({ groups: ['vertrieb'], sub: 'kc-anna' });
    await managedContext(idp);
    const scim = (url: string, init: { method?: string; json?: unknown; token?: string } = {}) =>
      ctx.request(`/api/scim/v2${url}`, {
        method: init.method ?? 'GET',
        headers: { Authorization: `Bearer ${init.token ?? MANAGED.scimToken}` },
        ...(init.json === undefined ? {} : { json: init.json }),
      });
    expect((await scim('/Users', { token: 'wrong' })).status).toBe(401);

    // Created before signing in: in the company workspace already, found by the provider's id.
    const created = await scim('/Users', {
      method: 'POST',
      json: {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        externalId: 'kc-anna',
        userName: 'anna',
        name: { givenName: 'Anna', familyName: 'Becker' },
        emails: [{ value: 'Anna@Firma.de', primary: true }],
        active: true,
      },
    });
    expect(created.status).toBe(201);
    const anna = (await created.json()) as {
      id: string;
      userName: string;
      displayName: string;
      active: boolean;
    };
    expect(anna).toMatchObject({
      userName: 'anna@firma.de',
      displayName: 'Anna Becker',
      active: true,
    });
    expect(await role(anna.id)).toEqual(['member']);
    const found = (await (await scim('/Users?filter=externalId%20eq%20%22kc-anna%22')).json()) as {
      totalResults: number;
      Resources: { id: string }[];
    };
    expect(found).toMatchObject({ totalResults: 1, Resources: [{ id: anna.id }] });
    expect(
      (
        await scim('/Users', {
          method: 'POST',
          json: { externalId: 'kc-anna', emails: [{ value: 'x@firma.de' }] },
        })
      ).status,
    ).toBe(409);

    // Their first login signs into that account.
    const cookie = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    expect((await me(cookie)).body.user?.id).toBe(anna.id);

    // Retired: every way in ends at once, and logging in is refused; active again lets them in.
    const patchActive = (active: boolean) =>
      scim(`/Users/${anna.id}`, {
        method: 'PATCH',
        json: {
          schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
          Operations: [{ op: 'Replace', path: 'active', value: active }],
        },
      });
    const [home] = await ctx.deps.db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, anna.id));
    await ctx.deps.db.insert(pushSubscriptions).values({
      id: 'push-anna',
      userId: anna.id,
      endpoint: 'https://push.example/anna',
      p256dh: 'key',
      auth: 'secret',
      createdAt: ctx.deps.clock.now(),
    });
    expect(((await (await patchActive(false)).json()) as { active: boolean }).active).toBe(false);
    // What runs in their name without a session – agents, links, planned messages – may nothing any
    // more, their browsers hear nothing; an admin still finds them among the members.
    expect(await membership(ctx.deps.db, home!.workspaceId, anna.id)).toBeNull();
    expect(await getRole(ctx.deps.db, home!.workspaceId, anna.id)).toBe('member');
    expect(await ctx.deps.db.select().from(pushSubscriptions)).toEqual([]);
    expect((await me(cookie)).status).toBe(401);
    expect((await redirectLogin('oidc', idp)).headers.get('location')).toMatch(
      /error=account_blocked/,
    );
    await patchActive(true);
    expect(sessionCookieFrom(await redirectLogin('oidc', idp))).toBeTruthy();

    // A name changed there follows here.
    const replaced = await scim(`/Users/${anna.id}`, {
      method: 'PUT',
      json: {
        externalId: 'kc-anna',
        displayName: 'Anna Schmidt',
        emails: [{ value: 'anna@firma.de' }],
      },
    });
    expect(((await replaced.json()) as { displayName: string }).displayName).toBe('Anna Schmidt');

    // Removed there: retired here, the account and its work stay with the company; added again
    // with the address, the same account comes back.
    expect((await scim(`/Users/${anna.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await scim(`/Users/${anna.id}`)).status).toBe(404);
    const [kept] = await ctx.deps.db.select().from(users).where(eq(users.id, anna.id));
    expect(kept?.blockedAt).not.toBeNull();
    const back = await scim('/Users', {
      method: 'POST',
      json: {
        externalId: 'kc-anna-2',
        emails: [{ value: 'anna@firma.de' }],
        displayName: 'Anna Schmidt',
      },
    });
    expect((await back.json()) as { id: string; active: boolean }).toMatchObject({
      id: anna.id,
      active: true,
    });
  });

  it("keeps the company workspace the company's: nobody deletes or leaves it, the provider names it and its admins", async () => {
    // A freemail address names no company: the company workspace is „Firma“, not „Gmail“.
    const idp = fakeOidc({ groups: ['cell-admins'], email: 'anna@gmail.com' });
    await managedContext(idp);
    const cookie = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    // The company workspace is the company's: no creator, nobody leaves it, nobody deletes it.
    const annaMe = (await me(cookie)).body;
    const company = annaMe.workspaces?.[0]?.id ?? '';
    const [companyRow] = await ctx.deps.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, company));
    expect(companyRow?.createdBy).toBeNull();
    const refused: [string, string, string?][] = [
      ['DELETE', `/api/workspaces/${company}`, cookie],
      ['DELETE', `/api/workspaces/${company}/members/${annaMe.user?.id ?? ''}`, cookie],
    ];
    for (const [method, url, auth] of refused) {
      const res = await ctx.request(url, {
        method,
        cookie: auth,
        ...(method === 'GET' || method === 'DELETE' ? {} : { json: {} }),
      });
      expect([
        url,
        res.status,
        ((await res.json()) as { error?: { code?: string } }).error?.code,
      ]).toEqual([url, 403, 'managed_login']);
    }
    // Name and the company workspace's admins are the provider's; other changes stay open.
    const byHand: [string, string, object][] = [
      ['PATCH', '/api/me', { name: 'Anders' }],
      ['PATCH', `/api/workspaces/${company}/members/${annaMe.user?.id ?? ''}`, { role: 'member' }],
    ];
    for (const [method, url, json] of byHand) {
      const res = await ctx.request(url, { method, cookie, json });
      expect([url, res.status]).toEqual([url, 403]);
    }
    expect(
      (await ctx.request('/api/me', { method: 'PATCH', cookie, json: { phone: '+49 30 1' } }))
        .status,
    ).toBe(200);
    expect(annaMe.workspaces?.[0]?.name).toBe('Firma');
    const rename = (name: string) =>
      ctx.request(`/api/workspaces/${company}`, { method: 'PATCH', cookie, json: { name } });
    expect((await rename('Becker GmbH')).status).toBe(200);
    // Once the platform names the company (COMPANY_NAME), the workspace follows it at the next
    // login, and it is no longer renamed here.
    const managed = ctx.deps.config.auth.managed;
    if (managed) managed.companyName = 'Becker & Söhne';
    const again = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    expect((await me(again)).body.workspaces?.map((w) => w.name)).toEqual(['Becker & Söhne']);
    const refusedRename = await rename('Anders');
    expect([
      refusedRename.status,
      ((await refusedRename.json()) as { error?: { code?: string } }).error?.code,
    ]).toEqual([403, 'managed_login']);
  });
});

describe('retired connections', () => {
  it("revokes and deletes Google Drive's, OneDrive's and Nextcloud's grants; signs Microsoft's and Google's mailboxes out", async () => {
    ctx = await createTestContext();
    const { deckId } = await createReadyDeck(ctx);
    // File connections from before Google Drive, OneDrive and Nextcloud went: revoked at Google
    // and the Nextcloud, deleted, the deck lets go of them; Nextcloud logins and settings go too.
    const secret = ctx.deps.config.secret;
    await ctx.deps.db.insert(googleConnections).values({
      id: 'g1',
      userId: ctx.ownerId,
      subject: 'sub-1',
      refreshToken: await encryptToken(secret, 'google-refresh', 'google-refresh-token'),
    });
    await ctx.deps.db.insert(microsoftConnections).values({
      id: 'm1',
      userId: ctx.ownerId,
      subject: 'oid-1',
      refreshToken: await encryptToken(secret, 'ms-refresh'),
    });
    await ctx.deps.db.insert(nextcloudConnections).values({
      id: 'n1',
      userId: ctx.ownerId,
      serverUrl: 'https://cloud.example.org',
      loginName: 'anna',
      ncUserId: 'anna',
      appPassword: await encryptToken(secret, 'app-pw', 'nextcloud-app-password'),
    });
    await ctx.deps.db.insert(userIdentities).values({
      provider: 'nextcloud',
      subject: 'https://cloud.example.org:anna',
      userId: ctx.ownerId,
    });
    await ctx.deps.db
      .insert(instanceSettings)
      .values({ key: 'NEXTCLOUD_URL', value: 'https://cloud.example.org' });
    await ctx.deps.db
      .update(decks)
      .set({ googleConnectionId: 'g1', microsoftConnectionId: 'm1', nextcloudConnectionId: 'n1' })
      .where(eq(decks.id, deckId));
    const revoked: string[] = [];
    await retireFileConnections({
      db: ctx.deps.db,
      secret,
      log: silentLogger,
      fetch: async (url, init) => {
        const auth = new Headers(init?.headers).get('authorization');
        revoked.push(`${init?.method} ${String(url)} ${String(init?.body ?? auth)}`);
        return new Response(null, { status: 200 });
      },
    });
    expect(revoked).toEqual([
      'POST https://oauth2.googleapis.com/revoke token=google-refresh',
      `DELETE https://cloud.example.org/ocs/v2.php/core/apppassword Basic ${btoa('anna:app-pw')}`,
    ]);
    expect(await ctx.deps.db.select().from(googleConnections)).toEqual([]);
    expect(await ctx.deps.db.select().from(microsoftConnections)).toEqual([]);
    expect(await ctx.deps.db.select().from(nextcloudConnections)).toEqual([]);
    expect(
      await ctx.deps.db
        .select()
        .from(userIdentities)
        .where(eq(userIdentities.provider, 'nextcloud')),
    ).toEqual([]);
    expect(
      await ctx.deps.db
        .select()
        .from(instanceSettings)
        .where(eq(instanceSettings.key, 'NEXTCLOUD_URL')),
    ).toEqual([]);
    const [linked] = await ctx.deps.db.select().from(decks).where(eq(decks.id, deckId));
    expect(linked).toMatchObject({
      googleConnectionId: null,
      microsoftConnectionId: null,
      nextcloudConnectionId: null,
    });
    // Mailboxes signed in through Microsoft or Google: kept with their mails, signed out once
    // with the reason, never read again; a password's stays as it is.
    const mailbox = (auth: 'microsoft' | 'password') => ({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      userId: ctx.ownerId,
      address: `${auth}@example.org`,
      name: 'Robert',
      imapHost: 'outlook.office365.com',
      imapPort: 993,
      imapSecure: true,
      smtpHost: 'smtp.office365.com',
      smtpPort: 587,
      smtpSecure: false,
      username: `${auth}@example.org`,
      password: auth === 'password' ? 'geheim' : '',
      auth,
      state: 'ok' as const,
    });
    const outlook = mailbox('microsoft');
    const own = mailbox('password');
    await ctx.deps.db.insert(mailAccounts).values([outlook, own]);
    await retireFileConnections({
      db: ctx.deps.db,
      secret,
      log: silentLogger,
      fetch: async () => new Response(null),
    });
    const states = await ctx.deps.db
      .select({ id: mailAccounts.id, state: mailAccounts.state, error: mailAccounts.error })
      .from(mailAccounts);
    expect(states).toEqual(
      expect.arrayContaining([
        { id: outlook.id, state: 'signin', error: OAUTH_MAILBOX_GONE },
        { id: own.id, state: 'ok', error: null },
      ]),
    );
    const [outlookRow] = await ctx.deps.db
      .select()
      .from(mailAccounts)
      .where(eq(mailAccounts.id, outlook.id));
    await expect(loginFor(ctx.deps, outlookRow!)).rejects.toThrow(OAUTH_MAILBOX_GONE);
  });
});

describe('first logins', () => {
  let instanceDir: string | null = null;
  afterEach(async () => {
    if (instanceDir) await rm(instanceDir, { recursive: true, force: true });
    instanceDir = null;
  });
  const oidcInstance = async (idp: FakeIdp, config: Partial<Config> = {}) => {
    instanceDir = await mkdtemp(path.join(tmpdir(), 'slider-auth-unclaimed-'));
    ctx = await createTestContext({
      config: {
        dataDir: instanceDir,
        ...config,
        ...authConfig({ oidc: OIDC, managed: MANAGED }),
      },
      fetch: idp.fetch,
    });
  };
  const identities = () => ctx.deps.db.select().from(userIdentities);
  const admins = () => ctx.deps.db.select().from(users).where(eq(users.isInstanceAdmin, true));

  it('two first logins at once make two accounts, neither of them instance admin', async () => {
    ctx = await createTestContext({ config: authConfig({ oidc: OIDC, managed: MANAGED }) });
    const login = (subject: string, email: string) =>
      signInWithIdentity(ctx.deps, { subject, email, name: null });
    const results = await Promise.all([
      login('anna', 'anna@firma.de'),
      login('bert', 'bert@firma.de'),
    ]);
    const signedIn = results.map((result) => (result.ok ? result.user : null));
    expect(signedIn.every(Boolean)).toBe(true);
    expect(new Set(signedIn.map((user) => user?.id)).size).toBe(2);
    expect(await admins()).toEqual([]);
    expect(await identities()).toHaveLength(2);
  });

  it('dev login: the dev owner acts without signing in, a session wins', async () => {
    ctx = await createTestContext();
    expect((await ctx.request('/api/workspaces')).status).toBe(200);
    const { user, cookie } = await signedInUser(ctx, { name: 'Lena', email: 'lena@firma.de' });
    // A session wins over the dev owner.
    expect((await me(cookie)).body.viewer.author.id).toBe(user.id);
    expect((await me()).body.viewer.author.id).toBe(ctx.ownerId);
    // Developing, a request may name whom it acts as (`scripts/dev-callers.ts`) – never in
    // production or the desktop app, nor without the dev login or from another host.
    const asLena = async (host = 'localhost') => {
      const response = await ctx.request('/api/me', {
        headers: { 'x-dev-person': user.id, host },
      });
      return ((await response.json()) as MeResponse).viewer?.author.id;
    };
    const config = ctx.deps.config as {
      env: string;
      desktop: boolean;
      auth: { devLogin: boolean };
    };
    expect(await asLena()).toBe(user.id);
    expect(await asLena('office.firma.de')).toBeUndefined();
    const { env } = config;
    config.env = 'production';
    expect(await asLena()).toBe(ctx.ownerId);
    config.env = env;
    config.desktop = true;
    expect(await asLena()).toBe(ctx.ownerId);
    config.desktop = false;
    config.auth.devLogin = false;
    expect(await asLena()).toBeUndefined();
    config.auth.devLogin = true;
    expect((await ctx.request('/api/workspaces', { cookie })).status).toBe(200);
    expect(await admins()).toEqual([]);
    // Started by `bun run dev`: the dev owner's workspace becomes the company's, like a person's
    // on the platform – no second one; another dev owner joins it as admin.
    expect(await devOwnerCompany(ctx.deps, ctx.ownerId)).toBe(ctx.workspaceId);
    expect(await companyWorkspaceOf(ctx.deps.db)).toBe(ctx.workspaceId);
    expect(await devOwnerCompany(ctx.deps, user.id)).toBe(ctx.workspaceId);
    expect(await ctx.deps.db.select().from(workspaces)).toHaveLength(1);
    expect((await me(cookie)).body.workspaces).toEqual([
      expect.objectContaining({ id: ctx.workspaceId, role: 'admin' }),
    ]);
    expect((await me()).body.limits?.companyWorkspace).toBe(ctx.workspaceId);
  });

  it('production on https: __Host- cookies, so a sibling subdomain cannot plant state or sessions', async () => {
    const idp = fakeOidc();
    await oidcInstance(idp, { env: 'production', webOrigin: 'https://slider.firma.de' });
    const start = await ctx.request('/api/auth/oidc/login?returnTo=%2F');
    const stateHeader = start.headers.get('set-cookie') ?? '';
    expect(stateHeader).toMatch(/^__Host-slider_oidc=/);
    expect(stateHeader).toMatch(/Path=\/;/);
    expect(stateHeader).toMatch(/Secure/);
    expect(stateHeader).not.toMatch(/Domain=/i);
    const hostState = stateHeader.split(';')[0] ?? '';
    const authorize = location(start);
    idp.nonce = authorize.searchParams.get('nonce') ?? '';
    const callback = (cookie: string) =>
      ctx.request(
        `/api/auth/oidc/callback?state=${authorize.searchParams.get('state')}&code=the-code`,
        { cookie },
      );

    // A genuinely signed state cookie under the plain name – what `Domain=.firma.de` could plant.
    const planted = await callback(hostState.replace(/^__Host-/, ''));
    expect(planted.headers.get('location')).toMatch(/error=failed/);
    expect(sessionCookieFrom(planted)).toBeNull();

    const res = await callback(hostState);
    const session = sessionCookieFrom(res) ?? '';
    expect(session).toMatch(/^__Host-slider_session=/);
    expect(res.headers.getSetCookie().find((h) => h.startsWith('__Host-slider_session='))).toMatch(
      /Secure/,
    );
    expect((await me(session)).body.user).toMatchObject({ email: 'anna@firma.de' });
    // The same token under the plain name is not a session.
    expect((await me(session.replace(/^__Host-/, ''))).status).toBe(401);
  });
});
