import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { expect, inject } from 'vitest';
import {
  DESKTOP_PAGE_COOKIE,
  type Attachment,
  type Shape,
  type WorkspaceRole,
} from '@slider/shared';
import { createApp } from '../src/app';
import { desktopPageToken } from '../src/http/desktop-guard';
import { BackgroundWork } from '../src/background-work';
import { OidcClient } from '../src/auth/oidc';
import { hashToken, newSecretToken, SESSION_COOKIE } from '../src/auth/session';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import { openDatabase, openSnapshot, type DatabaseHandle } from '../src/db/client';
import {
  decks,
  integrationKeys,
  revisions,
  sessions,
  slides,
  slideVersions,
  users,
  workspaceMembers,
  type UserRow,
} from '../src/db/schema';
import type { AppDeps } from '../src/deps';
import { silentLogger } from '../src/logger';
import { NullMailer } from '../src/mail/mailer';
import type { MailServers } from '../src/mail/servers';
import { DocumentLive } from '../src/services/documents';
import { upsertUser } from '../src/services/users';
import { ensurePersonalWorkspace } from '../src/services/workspaces';
import type { FetchLike, LookupAll } from '../src/sources/safe-fetch';
import { blobKeys } from '../src/storage/blob-storage';
import { EncryptedBlobStorage } from '../src/storage/encrypted-blob-storage';
import { databaseUrl, runStatement } from './postgres-server';
import { TEST_DATA_KEY } from './setup-data-key';
import { FsBlobStorage } from '../src/storage/fs-blob-storage';

class TestClock implements Clock {
  private offsetMs = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  advance(ms: number): void {
    this.offsetMs += ms;
  }
}

export const testConfig = (overrides: Partial<Config> = {}): Config => ({
  env: 'test',
  port: 0,
  dataDir: '/unused',
  secret: 'test-secret-test-secret-test-secret!',
  webOrigin: 'http://localhost:5173',
  devOwner: { name: 'Robert Hofmann', email: 'robert@example.org' },
  // Requests without a session act as the dev owner, like `bun run dev` without a login.
  auth: {
    devLogin: true,
    oidc: null,
    sessionTtlDays: 30,
  },
  smtp: null,
  contactEmail: null,
  media: { dir: '/unused' },
  bucket: null,
  ...overrides,
});

export interface TestContext {
  app: ReturnType<typeof createApp>;
  deps: AppDeps;
  clock: TestClock;
  ownerId: string;
  /** The dev owner's workspace ("Mein Workspace"); `createReadyDeck` puts decks here. */
  workspaceId: string;
  blobsDir: string;
  request(
    path: string,
    init?: RequestInit & { json?: unknown; cookie?: string },
  ): Promise<Response>;
  cleanup(): Promise<void>;
}

/** Outgoing requests in tests must be mocked: this one fails loudly instead of hitting the network. */
export const offlineFetch: FetchLike = async (input) => {
  throw new Error(`Unexpected network request in test: ${String(input)}`);
};

/** Every host resolves to a public documentation address (TEST-NET-3 is not private). */
export const publicLookup: LookupAll = async () => [{ address: '203.0.113.10' }];

/** Migrated once per run (`global-database.ts`), read once per test file, copied per test. */
let snapshot: Promise<Blob> | undefined;

const loadSnapshot = async () => new Blob([await readFile(inject('databaseSnapshot'))]);

/**
 * An in-memory PGlite – or, with `TEST_DATABASE_URL` (CI's Postgres job), a fresh database on
 * that Postgres server, dropped again on close. That way the whole suite also runs on the
 * production driver (postgres-js) and its migrator, e.g.
 * `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bun run test`.
 * Either way the migrations run once per test run (`global-database.ts`): PGlite starts from a
 * migrated snapshot, Postgres copies a migrated template database.
 */
export async function openTestDatabase(): Promise<DatabaseHandle> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) return openSnapshot(await (snapshot ??= loadSnapshot()));
  const name = `slider_test_${crypto.randomUUID().replaceAll('-', '')}`;
  await runStatement(serverUrl, `create database ${name} template ${inject('databaseTemplate')}`);
  const handle = await openDatabase(databaseUrl(serverUrl, name));
  return {
    db: handle.db,
    close: async () => {
      await handle.close();
      await runStatement(serverUrl, `drop database if exists ${name} with (force)`);
    },
  };
}

export async function createTestContext(
  options: {
    config?: Partial<Config>;
    fetch?: FetchLike;
    /** A fake OpenAI-compatible AI service: answers instead of the network. */
    aiFetch?: (input: string, init?: RequestInit) => Promise<Response>;
    /** The desktop app's Slider server (BER-201): answers instead of the network. */
    cloudFetch?: (input: string, init?: RequestInit) => Promise<Response>;
    /** Fake IMAP/SMTP: mailboxes without servers. */
    mailServers?: MailServers;
    /** Fake calendars of mail accounts (CalDAV). */
    mailCalendars?: AppDeps['mailCalendars'];
    /** The dev owner is instance admin (on the platform its admin group makes admins). */
    instanceAdmin?: boolean;
  } = {},
): Promise<TestContext> {
  const { db, close } = await openTestDatabase();
  const blobsDir = await mkdtemp(path.join(tmpdir(), 'slider-api-test-'));
  // Encrypted at rest like in production (BER-149).
  const storage = new EncryptedBlobStorage(new FsBlobStorage(blobsDir), TEST_DATA_KEY);
  const media = new EncryptedBlobStorage(
    new FsBlobStorage(path.join(blobsDir, 'media-store')),
    TEST_DATA_KEY,
  );
  const clock = new TestClock();
  const owner = await upsertUser(db, {
    name: 'Robert Hofmann',
    email: 'robert@example.org',
    color: 'red',
  });
  if (options.instanceAdmin) {
    await db.update(users).set({ isInstanceAdmin: true }).where(eq(users.id, owner.id));
  }
  const workspaceId = await ensurePersonalWorkspace(db, owner.id);
  const config = testConfig(options.config);
  const fetch = options.fetch ?? offlineFetch;
  const deps: AppDeps = {
    config,
    db,
    storage,
    media,
    clock,
    log: silentLogger,
    oidc: config.auth.oidc ? new OidcClient(config.auth.oidc, clock, fetch) : null,
    aiFetch: options.aiFetch,
    cloudFetch: options.cloudFetch,
    mailServers: options.mailServers,
    mailCalendars: options.mailCalendars,
    // Firms' logos beside mails: never the real DNS or web (a test swaps the fakes in place).
    senderLogos: { fetch, lookup: publicLookup, resolveTxt: async () => [] },
    // Links' cards in messages: never the real web either.
    linkPreviews: { fetch, lookup: publicLookup },
    ssoNetwork: { fetch, lookup: publicLookup },
    mailer: new NullMailer(),
    ownerId: owner.id,
    background: new BackgroundWork(),
    // One for the app and the test, so steps a test writes reach pages open in the app.
    documentLive: new DocumentLive(),
  };
  const app = createApp(deps);

  return {
    app,
    deps,
    clock,
    ownerId: owner.id,
    workspaceId,
    blobsDir,
    request: async (url, init = {}) => {
      const { json, cookie, ...rest } = init;
      const headers = new Headers(rest.headers);
      if (json !== undefined) headers.set('Content-Type', 'application/json');
      if (cookie) headers.set('Cookie', cookie);
      // The desktop's local server answers its pages only: Electron gives them this cookie.
      else if (deps.config.desktop && !headers.has('Cookie')) {
        headers.set('Cookie', `${DESKTOP_PAGE_COOKIE}=${desktopPageToken(deps.config.secret)}`);
      }
      return app.request(url, {
        ...rest,
        headers,
        body: json !== undefined ? JSON.stringify(json) : rest.body,
      });
    },
    cleanup: async () => {
      // Work after an answer (a call kept, files deleted) writes files and rows until done.
      await deps.background?.idle();
      await close();
      await rm(blobsDir, { recursive: true, force: true });
    },
  };
}

/**
 * An AI key of the instance, active – as the platform (in dev the `.env`) gives one: every
 * workspace's AI runs on it. Straight into the database, nothing asks its service.
 */
export async function addInstanceAiKey(deps: Pick<AppDeps, 'db' | 'clock'>, apiKey: string) {
  await deps.db.insert(integrationKeys).values({
    id: crypto.randomUUID(),
    workspaceId: null,
    kind: 'ai',
    provider: 'anthropic',
    apiKey,
    hint: `sk-ant-…${apiKey.slice(-4)}`,
    model: 'claude-sonnet-5-5',
    active: true,
    setAt: deps.clock.now(),
  });
}

interface DeckFixture {
  deckId: string;
  revisionId: string;
  slideIds: string[];
  imageKeys: string[];
}

/** Inserts a ready deck with `slideCount` slides (and stored renders) straight into the database. */
export async function createReadyDeck(
  ctx: TestContext,
  { title = 'Testdeck', slideCount = 3, shapes = [] as Shape[] } = {},
): Promise<DeckFixture> {
  const { db, storage } = ctx.deps;
  const deckId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const slideIds = Array.from({ length: slideCount }, () => crypto.randomUUID());
  const imageKeys = slideIds.map(() => blobKeys.slideRender(deckId, revisionId, 'svg'));

  await db.insert(decks).values({
    id: deckId,
    ownerId: ctx.ownerId,
    workspaceId: ctx.workspaceId,
    title,
    fileName: `${title}.odp`,
    source: 'upload',
    importState: { status: 'ready' },
  });
  await db.insert(revisions).values({ id: revisionId, deckId, number: 1, fileKey: null });
  await db.update(decks).set({ currentRevisionId: revisionId }).where(eq(decks.id, deckId));
  await db.insert(slides).values(slideIds.map((id) => ({ id, deckId })));
  await db.insert(slideVersions).values(
    slideIds.map((slideId, position) => ({
      id: crypto.randomUUID(),
      slideId,
      revisionId,
      position,
      imageKey: imageKeys[position] ?? '',
      thumbnailKey: imageKeys[position] ?? '',
      aspectRatio: 16 / 9,
      shapes,
    })),
  );
  for (const key of imageKeys) await storage.put(key, new TextEncoder().encode('<svg/>'));
  return { deckId, revisionId, slideIds, imageKeys };
}

/** A pin in the middle of its slide. */
export const PIN_ANCHOR = { type: 'point', point: { x: 0.5, y: 0.5 }, shapeRef: null } as const;

/** A user with a login session (BER-129); `cookie` signs requests in as them. */
export async function signedInUser(
  ctx: TestContext,
  person: { name: string; email: string },
): Promise<{ user: UserRow; cookie: string }> {
  const user = await upsertUser(ctx.deps.db, { ...person, color: 'blue' });
  const token = newSecretToken();
  const now = ctx.clock.now();
  await ctx.deps.db.insert(sessions).values({
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  });
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}

/** A signed-in person (`<name>@firma.de`) with `role` in the dev owner's workspace. */
export async function addMember(ctx: TestContext, name: string, role: WorkspaceRole) {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person;
}

/** The answer's JSON, its status checked (the body shown when it is another). */
export async function ok<T>(response: Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (status === 204 ? undefined : await res.json()) as T;
}

/** A text file put up to be attached, by the dev owner or as `cookie`. */
export function uploadAttachment(ctx: TestContext, name: string, text: string, cookie?: string) {
  const form = new FormData();
  form.append('file', new File([text], name, { type: 'text/plain' }));
  return ok<Attachment>(
    ctx.request(`/api/workspaces/${ctx.workspaceId}/attachments`, {
      method: 'POST',
      body: form,
      cookie,
    }),
    201,
  );
}

/**
 * The `slider_session=…` pair a response sets (`__Host-slider_session` on an https production
 * instance), or `null` (deletions don't count).
 */
export function sessionCookieFrom(response: Response): string | null {
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(';')[0] ?? '';
    const name = pair.slice(0, pair.indexOf('='));
    const named = name === SESSION_COOKIE || name === `__Host-${SESSION_COOKIE}`;
    if (named && pair !== `${name}=`) return pair;
  }
  return null;
}

/** A login provider's RSA key: its public half as its JWKS lists it, and RS256 tokens it signs. */
export async function signingKey() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {
    jwk: { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1', use: 'sig' },
    sign: async (claims: object, header: object = {}) => {
      const signed = `${base64url({ alg: 'RS256', kid: 'k1', ...header })}.${base64url(claims)}`;
      const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        privateKey,
        new TextEncoder().encode(signed),
      );
      return `${signed}.${Buffer.from(signature).toString('base64url')}`;
    },
  };
}

/** An unsigned JWT – the code flow takes ID tokens from the token endpoint unverified. */
export const fakeJwt = (claims: Record<string, unknown>) =>
  [
    Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify(claims)).toString('base64url'),
    'signature',
  ].join('.');
