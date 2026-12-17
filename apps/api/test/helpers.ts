import type Anthropic from '@anthropic-ai/sdk';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { inject } from 'vitest';
import { DESKTOP_PAGE_COOKIE, type CreateCommentInput, type Shape } from '@slider/shared';
import { createApp } from '../src/app';
import { desktopPageToken } from '../src/http/desktop-guard';
import { BackgroundWork } from '../src/background-work';
import { MicrosoftLogin } from '../src/auth/microsoft';
import { OidcClient } from '../src/auth/oidc';
import type { WebAuthn } from '../src/auth/passkeys';
import type { ResolveTxt } from '../src/auth/workspace-sso';
import { hashToken, newSecretToken, SESSION_COOKIE } from '../src/auth/session';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import {
  migratedSnapshot,
  migratePostgresAt,
  openDatabase,
  openSnapshot,
  type DatabaseHandle,
} from '../src/db/client';
import {
  decks,
  revisions,
  sessions,
  slides,
  slideVersions,
  users,
  workspaces,
  type UserRow,
} from '../src/db/schema';
import type { AppDeps } from '../src/deps';
import { silentLogger } from '../src/logger';
import { NullMailer, type Mailer } from '../src/mail/mailer';
import type { MailServers } from '../src/mail/servers';
import { DocumentLive } from '../src/services/documents';
import { upsertUser } from '../src/services/users';
import { ensurePersonalWorkspace } from '../src/services/workspaces';
import type { FetchLike, LookupAll } from '../src/sources/safe-fetch';
import { blobKeys } from '../src/storage/blob-storage';
import { EncryptedBlobStorage } from '../src/storage/encrypted-blob-storage';
import { TEST_DATA_KEY } from './setup-data-key';
import { FsBlobStorage } from '../src/storage/fs-blob-storage';
import type { StockPhotoSource } from '../src/services/stock-photos';

export class TestClock implements Clock {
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
  maxUploadBytes: 1024 * 1024,
  devOwner: { name: 'Robert Hofmann', email: 'robert@example.org' },
  // Requests without a session act as the dev owner, like `bun run dev` without a login.
  auth: {
    devLogin: true,
    signup: 'invite',
    signupDomains: [],
    oidc: null,
    google: null,
    googleMailboxes: false,
    sessionTtlDays: 30,
  },
  smtp: null,
  contactEmail: null,
  retention: { deleteUnused: false },
  inviteRateLimit: 1000,
  microsoft: null,
  media: { dir: '/unused', maxBytes: 1024 * 1024 },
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

export const MICROSOFT_TEST_CONFIG = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  tenant: 'common',
  redirectUri: 'http://localhost:5173/api/auth/microsoft/callback',
};

/** Outgoing requests in tests must be mocked: this one fails loudly instead of hitting the network. */
export const offlineFetch: FetchLike = async (input) => {
  throw new Error(`Unexpected network request in test: ${String(input)}`);
};

/** Every host resolves to a public documentation address (TEST-NET-3 is not private). */
export const publicLookup: LookupAll = async () => [{ address: '203.0.113.10' }];

/** Migrated once per run (`global-database.ts`), else once per test file; then copied per test. */
let snapshot: Promise<Blob> | undefined;
let template: Promise<string> | undefined;

const loadSnapshot = async () => {
  const file = inject('databaseSnapshot');
  return file ? new Blob([await readFile(file)]) : migratedSnapshot();
};

const databaseUrl = (serverUrl: string, name: string) => {
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url.toString();
};

/**
 * An in-memory PGlite – or, with `TEST_DATABASE_URL` (CI's Postgres job), a fresh database on
 * that Postgres server, dropped again on close. That way the whole suite also runs on the
 * production driver (postgres-js) and its migrator, e.g.
 * `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bun run test`.
 * Either way the migrations run once per test run (`global-database.ts`): PGlite starts from a
 * migrated snapshot, Postgres copies a migrated template database.
 */
export async function openTestDatabase(
  serverUrl = process.env.TEST_DATABASE_URL,
): Promise<DatabaseHandle> {
  if (!serverUrl) return openSnapshot(await (snapshot ??= loadSnapshot()));
  const admin = async (statement: string) => {
    const client = postgres(serverUrl, { max: 1, onnotice: () => {} });
    try {
      await client.unsafe(statement);
    } finally {
      await client.end();
    }
  };
  template ??= (async () => {
    const provided = inject('databaseTemplate');
    if (provided) return provided;
    const name = `slider_template_${crypto.randomUUID().replaceAll('-', '')}`;
    await admin(`create database ${name}`);
    await migratePostgresAt(databaseUrl(serverUrl, name));
    return name;
  })();
  const name = `slider_test_${crypto.randomUUID().replaceAll('-', '')}`;
  await admin(`create database ${name} template ${await template}`);
  const handle = await openDatabase(databaseUrl(serverUrl, name));
  return {
    db: handle.db,
    close: async () => {
      await handle.close();
      await admin(`drop database if exists ${name} with (force)`);
    },
  };
}

export async function createTestContext(
  options: {
    config?: Partial<Config>;
    fetch?: FetchLike;
    lookup?: LookupAll;
    /** DNS TXT records for workspaces' company logins (BER-162); none without it. */
    resolveTxt?: ResolveTxt;
    /** e.g. a `RecordingMailer` – invitations are only mailed with a configured mailer. */
    mailer?: Mailer;
    /** A fake Anthropic client for the workspace AI (BER-183): no network. */
    anthropic?: (apiKey: string) => Anthropic;
    /** A fake OpenAI-compatible AI service: answers instead of the network. */
    aiFetch?: (input: string, init?: RequestInit) => Promise<Response>;
    /** The desktop app's Slider server (BER-201): answers instead of the network. */
    cloudFetch?: (input: string, init?: RequestInit) => Promise<Response>;
    /** A fake Unsplash: stock photos without network. */
    stockPhotos?: StockPhotoSource;
    /** Fake IMAP/SMTP: mailboxes without servers. */
    mailServers?: MailServers;
    /** Fake token endpoints of Microsoft and Google for mailboxes' sign-ins. */
    mailOAuthFetch?: (input: string, init?: RequestInit) => Promise<Response>;
    /** Fake calendars of mail accounts (CalDAV, Google, Graph). */
    mailCalendars?: AppDeps['mailCalendars'];
    /** Fake passkey verification (no real authenticator in tests). */
    webauthn?: WebAuthn;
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
  const microsoft = new MicrosoftLogin({
    config: config.microsoft,
    clock,
    log: silentLogger,
    fetch,
  });
  const deps: AppDeps = {
    config,
    db,
    storage,
    media,
    microsoft,
    clock,
    log: silentLogger,
    oidc: config.auth.oidc ? new OidcClient(config.auth.oidc, clock, fetch) : null,
    google: config.auth.google ? new OidcClient(config.auth.google, clock, fetch) : null,
    webauthn: options.webauthn,
    anthropic: options.anthropic,
    aiFetch: options.aiFetch,
    cloudFetch: options.cloudFetch,
    stockPhotos: options.stockPhotos,
    mailServers: options.mailServers,
    mailOAuthFetch: options.mailOAuthFetch ?? offlineFetch,
    mailCalendars: options.mailCalendars,
    // Firms' logos beside mails: never the real DNS or web (a test swaps the fakes in place).
    senderLogos: { fetch, lookup: options.lookup ?? publicLookup, resolveTxt: async () => [] },
    // Links' cards in messages: never the real web either.
    linkPreviews: { fetch, lookup: options.lookup ?? publicLookup },
    ssoNetwork: {
      fetch,
      lookup: options.lookup ?? publicLookup,
      resolveTxt: options.resolveTxt ?? (async () => []),
    },
    mailer: options.mailer ?? new NullMailer(),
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

export interface DeckFixture {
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
    linkedById: ctx.ownerId,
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

export const pinComment = (slideId: string, body = 'Bitte prüfen.'): CreateCommentInput => ({
  slideId,
  body,
  anchor: { type: 'point', point: { x: 0.5, y: 0.5 }, shapeRef: null },
});

/**
 * The installation as just set up: no workspace yet, so the next account founds it – an
 * installation has one (`canCreateWorkspace`). `ctx.workspaceId` is gone after this.
 */
export async function withoutWorkspace(ctx: Pick<TestContext, 'deps'>): Promise<void> {
  await ctx.deps.db.delete(workspaces);
}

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

/**
 * The `slider_session=…` pair a response sets (`__Host-slider_session` on an https production
 * instance), or `null` (deletions don't count).
 */
/** `name=value` of the cookie `name` a response sets (with or without `__Host-`), else `''`. */
export const cookiePair = (res: Response, name: string) =>
  res.headers
    .getSetCookie()
    .map((header) => header.split(';')[0] ?? '')
    .find((pair) => pair.startsWith(`${name}=`) || pair.startsWith(`__Host-${name}=`)) ?? '';

export function sessionCookieFrom(response: Response): string | null {
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(';')[0] ?? '';
    const name = pair.slice(0, pair.indexOf('='));
    const named = name === SESSION_COOKIE || name === `__Host-${SESSION_COOKIE}`;
    if (named && pair !== `${name}=`) return pair;
  }
  return null;
}

/** An unsigned JWT – the code flow takes ID tokens from the token endpoint unverified. */
export const fakeJwt = (claims: Record<string, unknown>) =>
  [
    Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify(claims)).toString('base64url'),
    'signature',
  ].join('.');
