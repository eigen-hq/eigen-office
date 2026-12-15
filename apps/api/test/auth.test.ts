import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import JSZip from 'jszip';
import {
  authProvidersSchema,
  createdWorkspaceInviteSchema,
  deckEditStateSchema,
  DESKTOP_SECRET_HEADER,
  SETUP_TOKEN_HEADER,
  type AuthProviders,
  type CloudSession,
  type CloudStatus,
  type DeckEditState,
  type MeResponse,
  type SetupStatus,
} from '@slider/shared';
import { z } from 'zod';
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
import { CELL_MAIL_AWAY, CELL_MAIL_SCOPE } from '../src/mail/cell-mailbox';
import type { MailServers } from '../src/mail/servers';
import { runConnectionTool } from '../src/services/cloud-connections';
import { companyWorkspaceOf } from '../src/services/managed-accounts';
import { ensureSetupToken, setupGrant } from '../src/services/instance-settings';
import { purgeStaleRows } from '../src/services/retention';
import type { FetchLike } from '../src/sources/safe-fetch';
import {
  cookiePair,
  createReadyDeck,
  createTestContext,
  fakeJwt,
  MICROSOFT_TEST_CONFIG,
  sessionCookieFrom,
  signedInUser,
  testConfig,
  type TestContext,
  withoutWorkspace,
} from './helpers';
import { DEMO_ODP, fakeRenderer, odpForm } from './odp-helpers';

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
const TENANT = '11111111-2222-3333-4444-555555555555';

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

/** Gives the dev owner a login of its own, so no login can take it over by its address. */
async function finishBootstrap() {
  await ctx.deps.db.insert(userIdentities).values({
    provider: 'google',
    subject: 'robert@example.org',
    userId: ctx.ownerId,
    email: 'robert@example.org',
  });
}

const ownerCookie = async () =>
  (await signedInUser(ctx, { name: 'Robert Hofmann', email: 'robert@example.org' })).cookie;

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

function fakeMicrosoft(claims: Record<string, unknown> = {}): FakeIdp {
  const idp: FakeIdp = {
    nonce: '',
    claims: {
      iss: `https://login.microsoftonline.com/${TENANT}/v2.0`,
      aud: MICROSOFT_TEST_CONFIG.clientId,
      sub: 'pairwise-sub',
      tid: TENANT,
      oid: 'oid-robert',
      name: 'Robert Hofmann',
      preferred_username: 'Robert.Hofmann@example.org',
      ...claims,
    },
    fetch: async (input) => {
      const url = String(input);
      if (url.endsWith('/oauth2/v2.0/token')) {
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
  provider: 'oidc' | 'microsoft',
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
  it('lists the configured logins and the sign-up mode', async () => {
    ctx = await createTestContext({
      config: {
        ...authConfig({ oidc: OIDC, signup: 'domains' }),
        microsoft: MICROSOFT_TEST_CONFIG,
      },
      instanceAdmin: true,
    });
    const body = authProvidersSchema.parse(await (await ctx.request('/api/auth/providers')).json());
    expect(body).toEqual({
      providers: [
        {
          id: 'microsoft',
          label: 'Weiter mit Microsoft',
          kind: 'redirect',
          loginUrl: '/api/auth/microsoft/login',
        },
        {
          id: 'oidc',
          label: 'Mit Firmen-SSO anmelden',
          kind: 'redirect',
          loginUrl: '/api/auth/oidc/login',
        },
      ],
      devLogin: false,
      desktop: false,
      signup: 'domains',
      needsSetup: false,
      setupPending: false,
      sso: false,
      // No mail on this instance: no login links (BER-168).
      emailLogin: false,
      // Microsoft's client signs mailboxes in too; Google's only with GOOGLE_MAILBOXES.
      mailOAuth: ['microsoft'],
      // Calendars alone through every login's client set up – no GOOGLE_MAILBOXES asked.
      calendarOAuth: ['microsoft'],
      managed: false,
    });

    // Open sign-up while the instance has no admin, then SIGNUP again.
    await ctx.cleanup();
    ctx = await createTestContext({ config: authConfig({ oidc: OIDC, signup: 'invite' }) });
    const signup = async () =>
      authProvidersSchema.parse(await (await ctx.request('/api/auth/providers')).json()).signup;
    expect(await signup()).toBe('open');
    await ctx.deps.db.update(users).set({ isInstanceAdmin: true }).where(eq(users.id, ctx.ownerId));
    expect(await signup()).toBe('invite');
  });
});

describe('sessions', () => {
  it('answers 401 to anonymous callers (no guests), signs in with the cookie, renews at most daily, expires and logs out', async () => {
    ctx = await createTestContext({ config: authConfig() });
    expect((await me()).status).toBe(401);
    expect(await (await ctx.request('/api/decks')).json()).toMatchObject({
      error: { code: 'unauthorized' },
    });
    const { deckId } = await createReadyDeck(ctx);
    expect((await ctx.request(`/api/decks/${deckId}`)).status).toBe(401);

    // Every registered private API route must authenticate, including newly added routes.
    // Public login/contact endpoints, OAuth for AI apps and short-lived bearer-capability endpoints
    // are separate.
    const publicRoute = (method: string, route: string) =>
      /^\/api\/(?:auth\/|oauth\/|setup(?:\/|$)|site-live(?:\/|$)|contact$|data-requests(?:\/|$)|join\/|billing\/webhook$|csp-report$|health$)/.test(
        route,
      ) ||
      (method === 'GET' && route === '/api/legal') ||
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
              : name === 'deckId'
                ? deckId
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
    // A claimed server (an unclaimed one hands out nothing before its setup).
    const cloud = await createTestContext({
      config: authConfig(),
      instanceAdmin: true,
      renderer: await fakeRenderer(),
    });
    const dataDir = await mkdtemp(path.join(tmpdir(), 'slider-desktop-'));
    let offline = false;
    const local = await createTestContext({
      // The desktop's dev login: its one person.
      config: { desktop: true, cloudUrl: 'http://cloud.test', dataDir },
      renderer: await fakeRenderer(),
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
      expect(await status()).toEqual({
        server: 'http://cloud.test',
        account: null,
        sync: null,
        cloudDecks: {},
      });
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
      // Dana's team on the server has a deck, this machine one of its own. The server's one
      // workspace is hers (an installation has one).
      await withoutWorkspace(cloud);
      const teamSpace = z.object({ id: z.string() }).parse(
        await (
          await cloud.request('/api/workspaces', {
            method: 'POST',
            cookie: desktop.cookie,
            json: { name: 'Dana Team' },
          })
        ).json(),
      );
      await cloud.request(`/api/decks/upload?workspaceId=${teamSpace.id}`, {
        method: 'POST',
        cookie: desktop.cookie,
        body: odpForm(DEMO_ODP, 'Team.odp'),
      });
      await local.request('/api/decks/upload', {
        method: 'POST',
        body: odpForm(DEMO_ODP, 'Hier.odp'),
      });
      await Promise.all([local.deps.queue.idle(), cloud.deps.queue.idle()]);
      // This machine's file is on the server already (where its workspace goes): the upload finds
      // it (the server dedupes bytes) – one deck on each side, not brought back as a second.
      const [hier] = z
        .array(z.object({ id: z.string() }))
        .parse(await (await local.request('/api/decks')).json());
      const hierFile = await local.request(`/api/decks/${hier!.id}/file`);
      await cloud.request(`/api/decks/upload?workspaceId=${teamSpace.id}`, {
        method: 'POST',
        cookie: desktop.cookie,
        body: odpForm(new Uint8Array(await hierFile.arrayBuffer()), 'Hier.odp'),
      });
      await cloud.deps.queue.idle();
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
      expect(await sessionsOf()).toContain('Slider Desktop');
      // Reaching 127.0.0.1 is not enough: another browser has no page cookie, a page rebound
      // to 127.0.0.1 (DNS rebinding) names its own host. The health check stays open.
      const stranger = { headers: { cookie: 'other=1' } };
      expect((await local.request('/api/workspaces', stranger)).status).toBe(403);
      expect((await local.request('/api/health', stranger)).status).toBe(200);
      expect((await local.request('http://evil.test:47821/api/workspaces')).status).toBe(403);
      expect((await local.request('http://127.0.0.1:47821/api/workspaces')).status).toBe(200);
      // Electron alone gets the token, for the server's pages in its tabs.
      expect((await local.request('/api/desktop/cloud/session')).status).toBe(403);
      const session = (await (
        await local.request('/api/desktop/cloud/session', {
          headers: { [DESKTOP_SECRET_HEADER]: local.deps.config.secret },
        })
      ).json()) as { token: string };
      expect(
        (await cloud.request('/api/workspaces', { cookie: `slider_session=${session.token}` }))
          .status,
      ).toBe(200);
      // Signed in, both hold the same (BER-201): this machine's first workspace goes into the
      // account's, decks new on either side are made on the other.
      const pass = async () => {
        await local.request('/api/desktop/cloud/sync', { method: 'POST' });
        await Promise.all([local.deps.queue.idle(), cloud.deps.queue.idle()]);
      };
      const deckIn = async (ctx: TestContext, cookie?: string) =>
        z
          .array(z.object({ id: z.string(), title: z.string() }))
          .parse(await (await ctx.request('/api/decks', { cookie })).json());
      const stateIn = async (ctx: TestContext, deckId: string, cookie?: string) =>
        deckEditStateSchema.parse(
          await (await ctx.request(`/api/decks/${deckId}/edit`, { cookie })).json(),
        );
      await pass();
      await pass();
      expect((await deckIn(local)).map((deck) => deck.title).sort()).toEqual(['Hier', 'Team']);
      expect((await deckIn(cloud, desktop.cookie)).map((deck) => deck.title).sort()).toEqual([
        'Hier',
        'Team',
      ]);
      const pair = async (title: string) => ({
        here: (await deckIn(local)).find((deck) => deck.title === title)!.id,
        there: (await deckIn(cloud, desktop.cookie)).find((deck) => deck.title === title)!.id,
      });
      const team = await pair('Team');
      // Online the tabs show the server's pages: Electron learns which deck is which there.
      const ids = (await (
        await local.request('/api/desktop/cloud/session', {
          headers: { [DESKTOP_SECRET_HEADER]: local.deps.config.secret },
        })
      ).json()) as CloudSession;
      expect(ids.decks[team.here]).toBe(team.there);
      expect(Object.keys(ids.workspaces)).toHaveLength(1);
      // Edited here: the step goes there as its operations.
      const titleOf = (state: DeckEditState) =>
        state.slides[0]!.elements.find((item) => item.role === 'title')!;
      const titleId = titleOf(await stateIn(local, team.here)).id;
      await local.request(`/api/decks/${team.here}/edit/operations`, {
        method: 'POST',
        json: {
          baseSeq: 0,
          operations: [{ type: 'setText', elementId: titleId, paragraphs: ['Von hier'] }],
        },
      });
      await pass();
      const there = await stateIn(cloud, team.there, desktop.cookie);
      expect(there.seq).toBe(1);
      expect(titleOf(there).paragraphs).toEqual(['Von hier']);
      // Edited there: the copy takes it in as a new version.
      await cloud.request(`/api/decks/${team.there}/edit/operations`, {
        method: 'POST',
        cookie: desktop.cookie,
        json: {
          baseSeq: 1,
          operations: [{ type: 'setText', elementId: titleId, paragraphs: ['Von dort'] }],
        },
      });
      await pass();
      await pass();
      expect(titleOf(await stateIn(local, team.here)).paragraphs).toEqual(['Von dort']);
      // Offline the edit waits here; with the connection back it goes up.
      offline = true;
      await local.request(`/api/decks/${team.here}/edit/operations`, {
        method: 'POST',
        json: {
          operations: [{ type: 'setText', elementId: titleId, paragraphs: ['Im Zug'] }],
        },
      });
      await pass();
      expect(await status()).toMatchObject({ sync: { state: 'offline' } });
      offline = false;
      await pass();
      expect(titleOf(await stateIn(cloud, team.there, desktop.cookie)).paragraphs).toEqual([
        'Im Zug',
      ]);
      // Renamed here: there too; renamed there: here too.
      await local.request(`/api/decks/${team.here}`, {
        method: 'PATCH',
        json: { title: 'Team 2' },
      });
      await pass();
      expect((await deckIn(cloud, desktop.cookie)).map((deck) => deck.title)).toContain('Team 2');
      await cloud.request(`/api/decks/${team.there}`, {
        method: 'PATCH',
        cookie: desktop.cookie,
        json: { title: 'Team' },
      });
      await pass();
      expect((await deckIn(local)).map((deck) => deck.title)).toContain('Team');
      // Deleted there: gone here.
      const here = await pair('Hier');
      await cloud.request(`/api/decks/${here.there}`, { method: 'DELETE', cookie: desktop.cookie });
      await pass();
      expect((await deckIn(local)).map((deck) => deck.title)).toEqual(['Team']);
      // One of the account's decks marked „Auf diesem Gerät behalten“; decks made here need none.
      // Other bytes: the same file twice in a workspace is one deck.
      const other = async (note: string) => {
        const zip = await JSZip.loadAsync(DEMO_ODP);
        zip.file('note.txt', note);
        return zip.generateAsync({ type: 'uint8array' });
      };
      await cloud.request(`/api/decks/upload?workspaceId=${teamSpace.id}`, {
        method: 'POST',
        cookie: desktop.cookie,
        body: odpForm(await other('Mitnehmen'), 'Mitnehmen.odp'),
      });
      await local.request('/api/decks/upload', {
        method: 'POST',
        body: odpForm(await other('Eigene'), 'Eigene.odp'),
      });
      await Promise.all([local.deps.queue.idle(), cloud.deps.queue.idle()]);
      await pass();
      await pass();
      const keepIt = await pair('Mitnehmen');
      const own = await pair('Eigene');
      expect(Object.keys(((await status()) as CloudStatus).cloudDecks ?? {}).sort()).toEqual(
        [team.here, keepIt.here].sort(),
      );
      const keep = (deckId: string) =>
        local.request(`/api/desktop/cloud/decks/${deckId}/keep`, {
          method: 'PUT',
          json: { keep: true },
        });
      expect(
        ((await (await keep(keepIt.here)).json()) as CloudStatus).cloudDecks?.[keepIt.here],
      ).toEqual({
        keep: true,
      });
      expect((await keep(own.here)).status).toBe(404);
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
      // „Abmelden“ forgets the account here and ends the app's session there – the browser stays.
      expect(
        await (await local.request('/api/desktop/cloud', { method: 'DELETE' })).json(),
      ).toEqual({ server: 'http://cloud.test', account: null, sync: null, cloudDecks: {} });
      expect(await sessionsOf()).toHaveLength(1);
      expect(await sessionsOf()).not.toContain('Slider Desktop');
      // Like iCloud: the account's decks left this machine, the kept one and the own one stay.
      expect((await deckIn(local)).map((deck) => deck.title).sort()).toEqual([
        'Eigene',
        'Mitnehmen',
      ]);
      expect(await (await local.request('/api/workspaces')).json()).toHaveLength(1);
      // Signed in again they join their decks there, nothing is uploaded twice.
      const again = await start();
      const { code: againCode } = (await (
        await askCode(again.challenge, desktop.cookie)
      ).json()) as { code: string };
      await local.request('/api/desktop/cloud/finish', {
        method: 'POST',
        json: { code: againCode, state: again.state },
      });
      await pass();
      await pass();
      const titles = ['Eigene', 'Mitnehmen', 'Team'];
      expect((await deckIn(cloud, desktop.cookie)).map((deck) => deck.title).sort()).toEqual(
        titles,
      );
      expect((await deckIn(local)).map((deck) => deck.title).sort()).toEqual(titles);
      // Another server, like Bitwarden: typed as an address, checked to be a Slider before the
      // browser opens – and only once signed out.
      const startAt = (server: string) =>
        local.request('/api/desktop/cloud/start', { method: 'POST', json: { server } });
      expect((await startAt('http://localhost:7')).status).toBe(409);
      // Off the desktop there is no such route.
      expect((await cloud.request('/api/desktop/cloud')).status).toBe(404);
      // A file on this computer is the truth (BER-201): opened, every step goes back into it, a
      // change made elsewhere comes in as a new version; only Electron may name a path.
      const filePath = path.join(dataDir, 'Datei.odp');
      await writeFile(filePath, await other('Datei'));
      const electron = { [DESKTOP_SECRET_HEADER]: local.deps.config.secret };
      const open = (headers: Record<string, string>) =>
        local.request('/api/desktop/files/open', {
          method: 'POST',
          headers,
          json: { path: filePath },
        });
      expect((await open({})).status).toBe(403);
      const opened = (await (await open(electron)).json()) as { deckId: string; linked: boolean };
      expect(opened.linked).toBe(true);
      await local.deps.queue.idle();
      // An identical copy of it opened too: a presentation of its own, the first keeps its file.
      const copyPath = path.join(dataDir, 'Kopie.odp');
      await writeFile(copyPath, await readFile(filePath));
      const copy = (await (
        await local.request('/api/desktop/files/open', {
          method: 'POST',
          headers: electron,
          json: { path: copyPath },
        })
      ).json()) as { deckId: string };
      expect(copy.deckId).not.toBe(opened.deckId);
      expect(await (await local.request('/api/desktop/files')).json()).toMatchObject({
        [opened.deckId]: { path: filePath },
        [copy.deckId]: { path: copyPath },
      });
      await local.deps.queue.idle();
      await local.request(`/api/decks/${copy.deckId}`, { method: 'DELETE' });
      // Opened through a symlink: the file it points to, the same presentation.
      const alias = path.join(dataDir, 'Verknüpfung.odp');
      await symlink(filePath, alias);
      const viaAlias = await local.request('/api/desktop/files/open', {
        method: 'POST',
        headers: electron,
        json: { path: alias },
      });
      expect(((await viaAlias.json()) as { deckId: string }).deckId).toBe(opened.deckId);
      const filePass = async () => {
        await local.request('/api/desktop/files/sync', { method: 'POST' });
        await local.deps.queue.idle();
      };
      // A Finder tag on it stays when Slider writes it (macOS: extended attributes).
      const tagged = process.platform === 'darwin';
      if (tagged) execFileSync('/usr/bin/xattr', ['-w', 'org.slider.test', 'rot', filePath]);
      const fileTitle = titleOf(await stateIn(local, opened.deckId)).id;
      await local.request(`/api/decks/${opened.deckId}/edit/operations`, {
        method: 'POST',
        json: {
          baseSeq: 0,
          operations: [{ type: 'setText', elementId: fileTitle, paragraphs: ['In der Datei'] }],
        },
      });
      await filePass();
      const written = await readFile(filePath);
      const answer = await local.request(`/api/decks/${opened.deckId}/file`);
      expect(Buffer.from(await answer.arrayBuffer()).equals(written)).toBe(true);
      if (tagged) {
        expect(
          execFileSync('/usr/bin/xattr', ['-p', 'org.slider.test', filePath], { encoding: 'utf8' }),
        ).toBe('rot\n');
      }
      // Saved elsewhere (Impress): a new version here.
      await writeFile(filePath, await other('Außen'));
      await filePass();
      await filePass();
      expect(
        z
          .array(z.unknown())
          .parse(await (await local.request(`/api/decks/${opened.deckId}/revisions`)).json()),
      ).toHaveLength(2);
      expect(((await (await open(electron)).json()) as { deckId: string }).deckId).toBe(
        opened.deckId,
      );
      expect(await (await local.request('/api/desktop/files')).json()).toEqual({
        [opened.deckId]: { path: filePath, missing: false, changedAt: expect.any(String) },
      });
      // Renamed in its folder: found again.
      const renamedPath = path.join(dataDir, 'Umbenannt.odp');
      await rename(filePath, renamedPath);
      await filePass();
      expect(await (await local.request('/api/desktop/files')).json()).toMatchObject({
        [opened.deckId]: { path: renamedPath, missing: false },
      });
      expect(
        await (
          await local.request(`/api/desktop/files/${opened.deckId}/reveal`, { method: 'POST' })
        ).json(),
      ).toEqual({ path: renamedPath });
      // Deleted here: the file stays.
      await local.request(`/api/decks/${opened.deckId}`, { method: 'DELETE' });
      await filePass();
      expect(await (await local.request('/api/desktop/files')).json()).toEqual({});
      expect((await readFile(renamedPath)).byteLength).toBeGreaterThan(0);
      // „Als Datei sichern …“ to a file not there yet: written at once, linked from then on.
      const savedPath = path.join(dataDir, 'Gesichert.odp');
      const saved = await local.request(`/api/desktop/files/${own.here}/save`, {
        method: 'POST',
        headers: electron,
        json: { path: savedPath },
      });
      expect(await saved.json()).toEqual({
        [own.here]: { path: savedPath, missing: false, changedAt: null },
      });
      const ownFile = await local.request(`/api/decks/${own.here}/file`);
      expect(Buffer.from(await ownFile.arrayBuffer()).equals(await readFile(savedPath))).toBe(true);
      await local.request('/api/desktop/cloud', { method: 'DELETE' });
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
  const oidcContext = async (idp: FakeIdp, auth: Partial<Config['auth']> = {}) => {
    ctx = await createTestContext({
      config: authConfig({ oidc: OIDC, ...auth }),
      fetch: idp.fetch,
      instanceAdmin: true,
    });
    await finishBootstrap();
  };

  it('signs up (SIGNUP=open) with code + PKCE + nonce and lands on returnTo', async () => {
    const idp = fakeOidc();
    await oidcContext(idp, { signup: 'open' });
    // A new installation: the first account founds its workspace.
    await withoutWorkspace(ctx);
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
    // A workspace of their own right away, named after the company; they are asked whether
    // it is private or the company's (BER-148).
    expect(body.workspaces).toEqual([
      expect.objectContaining({ name: 'Firma', role: 'admin', audiencePending: true }),
    ]);
    // The installation's one: no second.
    expect(body.limits).toEqual({ canCreateWorkspace: false, domainJoin: true });

    // The same identity signs into the same account again – over its own session, which ends:
    // nothing signed in here outlives its place in the cookie. Not the desktop app's: its token
    // is only copied into its pages' cookie, signing in there must not end it.
    const again = await redirectLogin('oidc', idp, { cookie: cookie ?? '' });
    expect((await me(sessionCookieFrom(again) ?? '')).body.user?.id).toBe(body.user?.id);
    expect((await me(cookie ?? '')).status).toBe(401);
    const app = await createSession(ctx.deps, body.user?.id ?? '', DESKTOP_USER_AGENT);
    const appCookie = `slider_session=${app.token}`;
    await redirectLogin('oidc', idp, { cookie: appCookie });
    expect((await me(appCookie)).body.user?.id).toBe(body.user?.id);

    // Signed in as Lena, signing in to Anna's account keeps Lena's on this browser: switched
    // to and back without signing in again; „Abmelden“ signs both out.
    const lena = await signedInUser(ctx, { name: 'Lena', email: 'lena@firma.de' });
    const both = await redirectLogin('oidc', idp, { cookie: lena.cookie });
    const cookies = (res: Response, before = '') =>
      [sessionCookieFrom(res), cookiePair(res, 'slider_accounts') || before]
        .filter(Boolean)
        .join('; ');
    const asAnna = cookies(both);
    expect((await me(asAnna)).body.user?.id).toBe(body.user?.id);
    const others = await ctx.request('/api/auth/accounts', { cookie: asAnna });
    expect(await others.json()).toEqual([
      { user: expect.objectContaining({ id: lena.user.id, name: 'Lena' }), workspaces: [] },
    ]);
    const switched = await ctx.request('/api/auth/accounts/switch', {
      method: 'POST',
      cookie: asAnna,
      json: { userId: lena.user.id },
    });
    expect(switched.status).toBe(204);
    const asLena = cookies(switched);
    expect((await me(asLena)).body.user?.id).toBe(lena.user.id);
    // A page still open for Anna (another tab) neither reads nor writes as Lena: it is told to
    // start over. A page for Lena goes on.
    const forAnna = await ctx.request('/api/workspaces', {
      cookie: asLena,
      headers: { 'x-slider-account': body.user?.id ?? '' },
    });
    expect(forAnna.status).toBe(409);
    expect(await forAnna.json()).toMatchObject({ error: { code: 'account_changed' } });
    expect(
      (
        await ctx.request('/api/workspaces', {
          cookie: asLena,
          headers: { 'x-slider-account': lena.user.id },
        })
      ).status,
    ).toBe(200);
    // A session that ended hands over to the other account only on a fresh load, never under a
    // page loaded for the first one.
    const gone = `slider_session=gone; ${cookiePair(switched, 'slider_accounts')}`;
    expect(
      (
        await ctx.request('/api/workspaces', {
          cookie: gone,
          headers: { 'x-slider-account': lena.user.id },
        })
      ).status,
    ).toBe(401);
    expect((await me(gone)).body.user?.id).toBe(body.user?.id);
    expect(
      (await (await ctx.request('/api/auth/accounts', { cookie: asLena })).json()) as unknown[],
    ).toEqual([expect.objectContaining({ user: expect.objectContaining({ id: body.user?.id }) })]);
    expect(
      (
        await ctx.request('/api/auth/accounts/switch', {
          method: 'POST',
          cookie: asLena,
          json: { userId: 'someone-else' },
        })
      ).status,
    ).toBe(404);
    // „Abmelden“ of the account in use only: its session ends, the other one takes over.
    const mia = await signedInUser(ctx, { name: 'Mia', email: 'mia@firma.de' });
    const annaToken = (sessionCookieFrom(both) ?? '').split('=')[1] ?? '';
    const one = await ctx.request('/api/auth/accounts/logout', {
      method: 'POST',
      cookie: `${mia.cookie}; slider_accounts=${annaToken}`,
    });
    expect(one.status).toBe(200);
    expect((await me(mia.cookie)).status).toBe(401);
    // … and of another one signed in here: it goes, the one in use stays.
    const noa = await signedInUser(ctx, { name: 'Noa', email: 'noa@firma.de' });
    const noaToken = noa.cookie.split('=')[1] ?? '';
    const other = await ctx.request('/api/auth/accounts/logout', {
      method: 'POST',
      cookie: `${sessionCookieFrom(both)}; slider_accounts=${noaToken}`,
      json: { userId: noa.user.id },
    });
    expect(other.status).toBe(200);
    expect((await me(noa.cookie)).status).toBe(401);
    expect(sessionCookieFrom(one)).toBe(sessionCookieFrom(both));
    expect((await me(asAnna)).body.user?.id).toBe(body.user?.id);

    expect((await ctx.request('/api/auth/logout', { method: 'POST', cookie: asLena })).status).toBe(
      200,
    );
    expect((await me(asLena)).status).toBe(401);
    expect((await me(asAnna)).status).toBe(401);
  });

  it('rejects forged, foreign, replayed or expired logins and missing or unverified e-mails', async () => {
    const cases: [Record<string, unknown>, Record<string, string>, string][] = [
      [{}, { state: 'forged' }, 'failed'],
      [{ aud: 'someone-else' }, {}, 'failed'],
      [{ iss: 'https://evil.example.com' }, {}, 'failed'],
      [{ nonce: 'old-nonce' }, {}, 'failed'],
      [{ exp: 1_000 }, {}, 'failed'],
      [{ email_verified: false }, {}, 'email_unverified'],
      [{ email: undefined }, {}, 'no_email'],
      [{}, { error: 'access_denied' }, 'denied'],
    ];
    const idp = fakeOidc();
    await oidcContext(idp, { signup: 'open' });
    const base = idp.claims;
    for (const [claims, tamper, error] of cases) {
      idp.claims = { ...base, ...claims };
      const res = await redirectLogin('oidc', idp, { tamper });
      expect(res.headers.get('location')).toBe(`http://localhost:5173/login?error=${error}`);
      expect(sessionCookieFrom(res)).toBeNull();
    }
  });

  it('applies SIGNUP (invite closed, domains for verified company addresses) and never merges into another login', async () => {
    const idp = fakeOidc();
    await oidcContext(idp);
    const res = await redirectLogin('oidc', idp, { returnTo: '/decks' });
    expect(res.headers.get('location')).toBe(
      'http://localhost:5173/login?error=signup_closed&returnTo=%2Fdecks',
    );
    expect(await ctx.deps.db.select().from(users).where(eq(users.email, 'anna@firma.de'))).toEqual(
      [],
    );

    await ctx.cleanup();
    await oidcContext(idp, { signup: 'domains', signupDomains: ['firma.de'] });
    await withoutWorkspace(ctx);
    expect(sessionCookieFrom(await redirectLogin('oidc', idp))).toBeTruthy();
    idp.claims = { ...idp.claims, sub: 'other', email: 'max@gmail.com' };
    expect((await redirectLogin('oidc', idp)).headers.get('location')).toMatch(
      /error=signup_closed/,
    );
    // Anna founded the installation's one workspace: a colleague comes in by invitation or
    // once it is opened to the domain – an account of one's own would have none to be in.
    idp.claims = { ...idp.claims, sub: 'ben', email: 'ben@firma.de' };
    expect((await redirectLogin('oidc', idp)).headers.get('location')).toMatch(
      /error=signup_closed/,
    );

    // Never merges into an account that already signs in another way.
    await ctx.cleanup();
    idp.claims = { ...idp.claims, sub: 'oidc-user-2', email: 'robert@example.org' };
    await oidcContext(idp, { signup: 'open' });
    expect((await redirectLogin('oidc', idp)).headers.get('location')).toMatch(
      /error=account_exists/,
    );
  });

  it('lets invited people sign up: by e-mail invite without a workspace of their own, by invite link joining', async () => {
    const idp = fakeOidc();
    await oidcContext(idp);
    const owner = await ownerCookie();
    await ctx.request(`/api/workspaces/${ctx.workspaceId}/invites`, {
      method: 'POST',
      json: { email: 'Anna@Firma.de', role: 'reviewer' },
      cookie: owner,
    });
    const cookie = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const { body } = await me(cookie);
    expect(body.workspaces).toEqual([]);
    expect(body.pendingInvites).toEqual([
      expect.objectContaining({ workspaceName: 'Mein Workspace', role: 'reviewer' }),
    ]);

    // Through an invite link (returnTo /join/…).
    idp.claims = { ...idp.claims, sub: 'extern', email: 'extern@agentur.de' };
    const created = createdWorkspaceInviteSchema.parse(
      await (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/invites`, {
          method: 'POST',
          json: { role: 'member' },
          cookie: owner,
        })
      ).json(),
    );
    const joinPath = new URL(created.url).pathname;
    const res = await redirectLogin('oidc', idp, { returnTo: joinPath });
    expect(res.headers.get('location')).toBe(`http://localhost:5173${joinPath}`);
    const joined = sessionCookieFrom(res) ?? '';
    const join = await ctx.request(`/api${joinPath}`, { method: 'POST', cookie: joined });
    expect(join.status).toBe(200);
    expect((await me(joined)).body.workspaces).toEqual([
      expect.objectContaining({ id: ctx.workspaceId, role: 'member' }),
    ]);
  });
});

describe('accounts run by the OIDC provider (OIDC_MANAGED)', () => {
  const MANAGED = { adminGroup: 'cell-admins', scimToken: 'scim-token-scim-token-scim-token-1' };
  const managedContext = async (idp: FakeIdp, more: Partial<Config> = {}) => {
    ctx = await createTestContext({
      config: {
        env: 'production',
        ...authConfig({ oidc: OIDC, signup: 'invite', managed: MANAGED }),
        ...more,
      },
      fetch: idp.fetch,
      instance: { env: {}, restart: null },
    });
  };
  const role = async (userId: string) =>
    (
      await ctx.deps.db.select().from(workspaceMembers).where(eq(workspaceMembers.userId, userId))
    ).map((row) => row.role);

  it('signs in with the provider alone: no setup token, no sign-up rules, its addresses trusted, its groups make admins – on a platform one workspace, no legal texts of its own', async () => {
    // Keycloak leaves accounts it made unverified; SIGNUP=invite and no admin yet don't matter.
    const idp = fakeOidc({ email_verified: false, groups: ['cell-admins', 'vertrieb'] });
    await managedContext(idp, { platform: true });
    const providers = (await (await ctx.request('/api/auth/providers')).json()) as AuthProviders;
    expect(providers).toMatchObject({
      managed: true,
      setupPending: false,
      emailLogin: false,
      sso: false,
    });
    expect(providers.providers.map((p) => p.id)).toEqual(['oidc']);

    const anna = sessionCookieFrom(await redirectLogin('oidc', idp)) ?? '';
    const annaMe = (await me(anna)).body;
    expect(annaMe.user).toMatchObject({ name: 'Anna Becker', email: 'anna@firma.de' });
    const annaId = annaMe.user?.id ?? '';
    // No company name from the platform: guessed from the first address's domain.
    expect(annaMe.workspaces?.map((w) => w.name)).toEqual(['Firma']);
    // On eigen-platform: the company's workspace is the only one, the cell's legal texts are its.
    expect(annaMe.limits).toEqual({
      canCreateWorkspace: false,
      domainJoin: false,
      companyWorkspace: annaMe.workspaces?.[0]?.id,
      platform: true,
    });
    expect(
      (await ctx.request('/api/workspaces', { method: 'POST', cookie: anna, json: { name: 'X' } }))
        .status,
    ).toBe(403);
    await ctx.deps.db
      .insert(instanceSettings)
      .values({ key: 'LEGAL_IMPRINT', value: '# Von früher', updatedAt: new Date() });
    expect(await (await ctx.request('/api/legal')).json()).toEqual({
      privacy: null,
      imprint: null,
      template: null,
    });
    expect(
      (await ctx.request('/api/legal', { method: 'PUT', cookie: anna, json: { imprint: '# Neu' } }))
        .status,
    ).toBe(403);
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
    const idp = fakeOidc({ groups: ['cell-admins'], sid: 'kc-session-1' });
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

    // The other way (access.appTools, E-529): the agents use other apps of the cell as the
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
    // As connections of the agents: reading only, changing refused.
    const company = (await companyWorkspaceOf(ctx.deps.db)) ?? '';
    const listing = await runConnectionTool(ctx.deps, annaId, company, 'list_connections', {});
    expect(listing.content).toContain(
      'connection cell:forgejo „forgejo“ – works, reading only; 2 tools',
    );
    const used = await runConnectionTool(ctx.deps, annaId, company, 'use_connection', {
      connection: 'cell:forgejo',
      tool: 'list_issues',
    });
    expect(used.content).toContain('#1 Bug');
    await expect(
      runConnectionTool(ctx.deps, annaId, company, 'use_connection', {
        connection: 'forgejo',
        tool: 'forgejo_create_issue',
      }),
    ).rejects.toThrow(/not open from Eigen Office yet/);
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
    ctx.deps.mailServers = {
      fetch: () => Promise.reject(new Error('offline')),
    } as unknown as MailServers;
    await redirectLogin('oidc', idp);
    expect(await listMailAccounts(ctx.deps, annaId, company)).toEqual([]);
    mailScope = true;
    ctx.clock.advance(10 * 60_000 + 1000);
    const [box] = await listMailAccounts(ctx.deps, annaId, company);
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
    await ctx.deps.db.delete(sessions).where(eq(sessions.userId, annaId));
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
    expect(((await (await patchActive(false)).json()) as { active: boolean }).active).toBe(false);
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

  it('refuses what only own accounts do: other logins, passkeys, claiming, invitations, deleting and blocking', async () => {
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
      ['POST', '/api/auth/email/start'],
      ['POST', '/api/auth/passkey/options'],
      ['POST', '/api/auth/sso/discover'],
      ['GET', '/api/auth/google/login'],
      ['POST', '/api/passkeys/register/options', cookie],
      ['POST', '/api/setup/claim', cookie],
      ['DELETE', '/api/me', cookie],
      ['POST', '/api/data-requests'],
      ['PUT', '/api/instance/users/someone/blocked', cookie],
      ['POST', '/api/workspaces/w1/invites', cookie],
      ['POST', '/api/join/some-token', cookie],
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
    // The admin group opens the setup page – no token needed or taken.
    const setup = (await (await ctx.request('/api/setup', { cookie })).json()) as SetupStatus;
    expect(setup).toMatchObject({ authorized: true, claimable: false });
  });
});

describe('Microsoft login', () => {
  const msContext = async (
    idp: FakeIdp,
    config: Partial<Config> = {},
    options: { instanceAdmin?: boolean } = {},
  ) => {
    ctx = await createTestContext({
      config: { ...authConfig(), microsoft: MICROSOFT_TEST_CONFIG, ...config },
      fetch: idp.fetch,
      ...options,
    });
  };

  it('the first login creates a normal account – never instance admin – and keeps no file token', async () => {
    const idp = fakeMicrosoft();
    const dataDir = await mkdtemp(path.join(tmpdir(), 'slider-auth-ms-'));
    await msContext(idp, { dataDir, auth: { ...authConfig().auth!, signup: 'open' } });
    ensureSetupToken(dataDir);
    // Unclaimed: signed in from the browser that typed in the setup token.
    const grant = `slider_setup=${setupGrant(ctx.deps.config.secret, dataDir)}`;
    const { deckId } = await createReadyDeck(ctx);

    const start = await ctx.request('/api/auth/microsoft/login', { cookie: grant });
    expect(location(start).searchParams.get('scope')).toBe('openid profile email');
    expect(location(start).searchParams.get('nonce')).toMatch(/^[\w-]{43}$/);

    const res = await redirectLogin('microsoft', idp, { returnTo: '/', cookie: grant });
    expect(res.headers.get('location')).toBe('http://localhost:5173/');
    const cookie = sessionCookieFrom(res) ?? '';
    await rm(dataDir, { recursive: true, force: true });
    const { body } = await me(cookie);
    expect(body.user).toMatchObject({
      email: 'robert.hofmann@example.org',
      isInstanceAdmin: false,
    });
    expect(body.user?.id).not.toBe(ctx.ownerId);
    // The installation has its workspace (the dev owner's): none of their own – the claim hands
    // it over (`adoptDevOwner`).
    expect(body.workspaces).toEqual([]);
    expect(body.instanceClaimed).toBe(false);
    // Unclaimed: nothing but the setup token before the claim – the dev owner's decks stay put.
    const deck = await ctx.request(`/api/decks/${deckId}`, { cookie });
    expect(deck.status).toBe(403);
    expect(await deck.json()).toMatchObject({ error: { code: 'instance_unclaimed' } });

    const [identity] = await ctx.deps.db.select().from(userIdentities);
    expect(identity).toMatchObject({
      provider: 'microsoft',
      subject: `${TENANT}:oid-robert`,
      userId: body.user?.id,
    });
    expect(await ctx.deps.db.select().from(users).where(eq(users.isInstanceAdmin, true))).toEqual(
      [],
    );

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
  });

  it('signed in, links the login – no new session; unverified e-mails never sign up', async () => {
    const idp = fakeMicrosoft({ oid: 'oid-lena', preferred_username: 'lena@firma.de' });
    await msContext(idp, {}, { instanceAdmin: true });
    await finishBootstrap();
    const lena = await signedInUser(ctx, { name: 'Lena', email: 'lena@firma.de' });
    const res = await redirectLogin('microsoft', idp, { returnTo: '/neu', cookie: lena.cookie });
    expect(res.headers.get('location')).toBe('http://localhost:5173/neu');
    expect(sessionCookieFrom(res)).toBeNull();
    expect((await me(lena.cookie)).body.user).toMatchObject({ id: lena.user.id });
    const loginsOf = (userId: string) =>
      ctx.deps.db
        .select({ provider: userIdentities.provider })
        .from(userIdentities)
        .where(eq(userIdentities.userId, userId));
    expect(await loginsOf(lena.user.id)).toEqual([{ provider: 'microsoft' }]);

    // Someone else may not take its login.
    const max = await signedInUser(ctx, { name: 'Max', email: 'max@firma.de' });
    await redirectLogin('microsoft', idp, { returnTo: '/neu', cookie: max.cookie });
    expect(await loginsOf(max.user.id)).toEqual([]);
    expect(await loginsOf(lena.user.id)).toEqual([{ provider: 'microsoft' }]);

    // An unverified e-mail claim is not taken for sign-up.
    await ctx.cleanup();
    idp.claims = {
      ...idp.claims,
      oid: 'oid-x',
      preferred_username: undefined,
      email: 'robert@example.org',
    };
    await msContext(
      idp,
      { auth: { ...authConfig().auth!, signup: 'open' } },
      { instanceAdmin: true },
    );
    await finishBootstrap();
    expect((await redirectLogin('microsoft', idp)).headers.get('location')).toMatch(
      /error=email_unverified/,
    );
    // Microsoft's `xms_edov` decides where it comes along: false refuses even a UPN (a guest's,
    // an unconfirmed address), true vouches for the e-mail claim.
    idp.claims = {
      ...idp.claims,
      oid: 'oid-y',
      preferred_username: 'mallory@firma.de',
      xms_edov: false,
    };
    expect((await redirectLogin('microsoft', idp)).headers.get('location')).toMatch(
      /error=email_unverified/,
    );
    idp.claims = {
      ...idp.claims,
      oid: 'oid-z',
      preferred_username: undefined,
      email: 'neu@example.org',
      xms_edov: 'true',
    };
    // On a new installation, where an open sign-up founds its workspace.
    await withoutWorkspace(ctx);
    expect((await redirectLogin('microsoft', idp)).headers.get('location')).not.toMatch(/error=/);
  });
});

describe('first logins of an unclaimed instance', () => {
  let instanceDir: string | null = null;
  let setupToken = '';
  afterEach(async () => {
    if (instanceDir) await rm(instanceDir, { recursive: true, force: true });
    instanceDir = null;
  });
  const oidcInstance = async (idp: FakeIdp, config: Partial<Config> = {}, auth = {}) => {
    instanceDir = await mkdtemp(path.join(tmpdir(), 'slider-auth-unclaimed-'));
    ctx = await createTestContext({
      config: { dataDir: instanceDir, ...config, ...authConfig({ oidc: OIDC, ...auth }) },
      fetch: idp.fetch,
      instance: { env: {}, restart: null },
    });
    setupToken = ensureSetupToken(instanceDir);
  };
  /** This browser typed in the setup token on `/einrichtung`: the cookie it got for that. */
  const setupGrant = async () =>
    cookiePair(
      await ctx.request('/api/setup', { headers: { [SETUP_TOKEN_HEADER]: setupToken } }),
      'slider_setup',
    );
  const identities = () => ctx.deps.db.select().from(userIdentities);
  const admins = () => ctx.deps.db.select().from(users).where(eq(users.isInstanceAdmin, true));

  it('signing in never makes anyone instance admin (production), not even two first logins at once', async () => {
    const cases: [Partial<Config['auth']>, string][] = [
      [{ signup: 'open' }, 'anna@firma.de'],
      [{ signup: 'domains', signupDomains: ['firma.de'] }, 'anna@firma.de'],
      // The dev owner's own address takes over the login-less dev owner account – still no admin.
      [{ signup: 'open' }, 'robert@example.org'],
    ];
    for (const [auth, email] of cases) {
      if (instanceDir) {
        await ctx.cleanup();
        await rm(instanceDir, { recursive: true, force: true });
      }
      const idp = fakeOidc({ email });
      await oidcInstance(idp, { env: 'production' }, auth);
      const grant = await setupGrant();
      const cookie = sessionCookieFrom(await redirectLogin('oidc', idp, { cookie: grant })) ?? '';
      expect((await me(cookie)).body.user).toMatchObject({ email, isInstanceAdmin: false });
      expect(await admins()).toEqual([]);
    }

    await ctx.cleanup();
    ctx = await createTestContext({ config: authConfig({ signup: 'open' }) });
    const login = (subject: string, email: string) =>
      signInWithIdentity(ctx.deps, {
        provider: 'oidc',
        subject,
        email,
        emailVerified: true,
        name: null,
        inviteToken: null,
      });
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

  it('nobody signs in or up without the setup token typed in this browser; with it, even under SIGNUP=invite or domains', async () => {
    const idp = fakeOidc();
    await oidcInstance(idp, { env: 'production' }, { signup: 'open' });
    const providers = async (cookie = '') =>
      authProvidersSchema.parse(
        await (await ctx.request('/api/auth/providers', { cookie })).json(),
      );
    expect((await providers()).setupPending).toBe(true);

    // Login buttons and callbacks lead to the setup page; calls get `instance_unclaimed`.
    for (const cookie of ['', 'slider_setup=forged']) {
      const start = await ctx.request('/api/auth/oidc/login?returnTo=%2F', { cookie });
      expect(start.status).toBe(302);
      expect(start.headers.get('location')).toBe('http://localhost:5173/einrichtung');
      const callback = await ctx.request('/api/auth/oidc/callback?state=x&code=y', { cookie });
      expect(callback.headers.get('location')).toBe('http://localhost:5173/einrichtung');
      expect(sessionCookieFrom(callback)).toBeNull();
    }
    const email = await ctx.request('/api/auth/email/start', {
      method: 'POST',
      json: { email: 'x@gmail.com' },
    });
    expect(email.status).toBe(403);
    expect(await email.json()).toMatchObject({ error: { code: 'instance_unclaimed' } });
    const passkey = await ctx.request('/api/auth/passkey/options', { method: 'POST' });
    expect(passkey.status).toBe(403);
    expect(await identities()).toEqual([]);

    // A wrong token grants nothing.
    const wrong = await ctx.request('/api/setup', { headers: { [SETUP_TOKEN_HEADER]: 'wrong' } });
    expect(cookiePair(wrong, 'slider_setup')).toBe('');

    const grant = await setupGrant();
    expect(grant).toMatch(/^slider_setup=/);
    expect((await providers(grant)).setupPending).toBe(false);
    expect(sessionCookieFrom(await redirectLogin('oidc', idp, { cookie: grant }))).toBeTruthy();
    expect(await admins()).toEqual([]);

    // With the grant, whoever typed in the token signs up even under SIGNUP=invite or domains.
    await ctx.cleanup();
    await rm(instanceDir!, { recursive: true, force: true });
    idp.claims = { ...idp.claims, sub: 'x', email: 'x@gmail.com' };
    await oidcInstance(idp, { env: 'production' });
    expect(
      sessionCookieFrom(await redirectLogin('oidc', idp, { cookie: await setupGrant() })),
    ).toBeTruthy();

    await ctx.cleanup();
    await rm(instanceDir!, { recursive: true, force: true });
    await oidcInstance(
      idp,
      { env: 'production' },
      { signup: 'domains', signupDomains: ['firma.de'] },
    );
    expect(
      sessionCookieFrom(await redirectLogin('oidc', idp, { cookie: await setupGrant() })),
    ).toBeTruthy();
    expect(await admins()).toEqual([]);
  });

  describe('the setup token before anything else (SIGNUP=invite)', () => {
    let dataDir: string;
    let token: string;
    const tokenInstance = async (idp: FakeIdp) => {
      dataDir = await mkdtemp(path.join(tmpdir(), 'slider-auth-setup-'));
      ctx = await createTestContext({
        config: { dataDir, env: 'production', ...authConfig({ oidc: OIDC }) },
        fetch: idp.fetch,
        instance: { env: {}, restart: null },
      });
      token = ensureSetupToken(dataDir);
    };
    afterEach(() => rm(dataDir, { recursive: true, force: true }));
    /** Signs in in the browser that typed in the setup token. */
    const grantedLogin = async (idp: FakeIdp) => {
      const grant = cookiePair(
        await ctx.request('/api/setup', { headers: { [SETUP_TOKEN_HEADER]: token } }),
        'slider_setup',
      );
      return sessionCookieFrom(await redirectLogin('oidc', idp, { cookie: grant })) ?? '';
    };

    const claim = (cookie: string, given = token) =>
      ctx.request('/api/setup/claim', {
        method: 'POST',
        cookie,
        headers: { [SETUP_TOKEN_HEADER]: given },
      });
    const blocked = async (res: Response) => {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: { code: 'instance_unclaimed' } });
    };

    it('every route but login, /me and the setup page is closed until the claim; then SIGNUP applies again', async () => {
      const idp = fakeOidc();
      await tokenInstance(idp);
      // Signed out, or with a stale session: 401 as before, not the claim.
      expect((await ctx.request('/api/decks')).status).toBe(401);
      expect((await ctx.request('/api/decks', { cookie: 'slider_session=stale' })).status).toBe(
        401,
      );

      const cookie = await grantedLogin(idp);
      expect((await me(cookie)).body).toMatchObject({
        instanceClaimed: false,
        version: null,
        user: { email: 'anna@firma.de', isInstanceAdmin: false },
      });
      await blocked(await ctx.request('/api/decks', { cookie }));
      await blocked(await ctx.request('/api/workspaces', { cookie }));
      await blocked(
        await ctx.request('/api/workspaces', { method: 'POST', json: { name: 'X' }, cookie }),
      );
      await blocked(
        await ctx.request('/api/me', { method: 'PATCH', json: { color: 'blue' }, cookie }),
      );
      expect((await ctx.request('/api/setup', { cookie })).status).toBe(200);
      expect((await ctx.request('/api/auth/providers', { cookie })).status).toBe(200);
      expect((await ctx.request('/api/health')).status).toBe(200);

      // A wrong token changes nothing.
      expect((await claim(cookie, 'wrong')).status).toBe(403);
      await blocked(await ctx.request('/api/decks', { cookie }));

      idp.claims = { ...idp.claims, sub: 'bert', email: 'bert@firma.de', name: 'Bert' };
      const bert = await grantedLogin(idp);
      await blocked(await ctx.request('/api/decks', { cookie: bert }));

      expect((await claim(cookie)).status).toBe(200);
      expect((await me(cookie)).body).toMatchObject({
        instanceClaimed: true,
        user: { isInstanceAdmin: true },
      });
      expect((await ctx.request('/api/decks', { cookie })).status).toBe(200);
      expect((await ctx.request('/api/workspaces', { cookie })).status).toBe(200);

      // Bert signed up before the claim: a normal account now, no admin, not asked any more.
      expect((await me(bert)).body).toMatchObject({
        instanceClaimed: true,
        user: { isInstanceAdmin: false },
      });
      expect((await ctx.request('/api/decks', { cookie: bert })).status).toBe(200);
      // The token is used up.
      expect((await claim(bert)).status).toBe(403);

      idp.claims = { ...idp.claims, sub: 'cleo', email: 'cleo@gmail.com', name: 'Cleo' };
      expect((await redirectLogin('oidc', idp)).headers.get('location')).toMatch(
        /error=signup_closed/,
      );
    });
  });

  it('dev login: the dev owner and signed-in accounts are never asked for the token, a session wins', async () => {
    ctx = await createTestContext();
    expect((await me()).body.instanceClaimed).toBe(true);
    expect((await ctx.request('/api/decks')).status).toBe(200);
    const { user, cookie } = await signedInUser(ctx, { name: 'Lena', email: 'lena@firma.de' });
    expect((await me(cookie)).body.instanceClaimed).toBe(true);
    // A session wins over the dev owner.
    expect((await me(cookie)).body.viewer.author.id).toBe(user.id);
    expect((await me()).body.viewer.author.id).toBe(ctx.ownerId);
    expect((await ctx.request('/api/decks', { cookie })).status).toBe(200);
    expect(await admins()).toEqual([]);
  });

  it('production on https: __Host- cookies, so a sibling subdomain cannot plant state or sessions', async () => {
    const idp = fakeOidc();
    await oidcInstance(
      idp,
      { env: 'production', webOrigin: 'https://slider.firma.de' },
      { signup: 'open' },
    );
    const grant = await setupGrant();
    expect(grant).toMatch(/^__Host-slider_setup=/);
    const start = await ctx.request('/api/auth/oidc/login?returnTo=%2F', { cookie: grant });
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
        { cookie: `${cookie}; ${grant}` },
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
