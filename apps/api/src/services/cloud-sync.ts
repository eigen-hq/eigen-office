import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { type CloudAccount, type CloudSync as CloudSyncStatus } from '@slider/shared';
import { openText, sealText } from '../crypto/content-crypto';
import {
  calendarEvents,
  chatChannels,
  chatMessages,
  cloudAgents,
  cloudNodes,
  decks,
  mailAccounts,
  todoProjects,
  todos,
  workspaceMembers,
  workspaces,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { readJsonFile, writeJsonFile } from './desktop-json';
import { createWorkspace, ensurePersonalWorkspace, PERSONAL_WORKSPACE_NAME } from './workspaces';
import { purgeWorkspace } from './workspaces/workspaces';

/*
 * The desktop app signed in to a server (BER-201) keeps the account's workspaces beside its own:
 * every pass (every few seconds, after signing in, on demand) makes workspaces new on one side on
 * the other, deleted ones deleted, renamed ones renamed.
 *
 * What belongs together is kept in `<dataDir>/cloud-sync.json`; the session in `cloud.json`.
 */

const TOKEN_CONTEXT = 'desktop.cloud_token';
const EVERY_MS = 15_000;

interface StoredAccount {
  server: string;
  /** Sealed. */
  token: string;
  account: CloudAccount;
}

/** `cloud.json`: signed in, or – signed out – just the server signed in to last (Bitwarden). */
type StoredFile = { server: string } & Partial<Omit<StoredAccount, 'server'>>;

interface Links {
  /** The account they belong to: another one signed in starts afresh. */
  email: string;
  /** Its server; links from before a server could be picked: the configured one. */
  server?: string;
  /** The local person (the desktop's dev owner). */
  ownerId: string;
  /** local workspace id → the server's. */
  workspaces: Record<string, string>;
}

const cloudWorkspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
});

class Offline extends Error {}
class SignedOut extends Error {}
class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The server's session cookie: `__Host-` on https, as its own cookies (auth/cookies.ts). */
const sessionCookie = (server: string, token: string) =>
  `${server.startsWith('https://') ? '__Host-' : ''}slider_session=${token}`;

export class CloudSync {
  /** Signed in to, or where „Anmelden“ goes: the one last signed in to, else the configured one. */
  private current: string;
  private readonly accountFile: string;
  private readonly linksFile: string;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private status: CloudSyncStatus = { state: 'idle', at: null, message: null, changedAt: null };

  constructor(private readonly deps: AppDeps) {
    this.accountFile = path.join(deps.config.dataDir, 'cloud.json');
    this.linksFile = path.join(deps.config.dataDir, 'cloud-sync.json');
    this.current = readJsonFile<StoredFile>(this.accountFile)?.server ?? this.configured;
  }

  private get configured(): string {
    return this.deps.config.cloudUrl ?? '';
  }

  // ── The session ───────────────────────────────────────────────────────────────────────────

  /** The Slider server signed in to, or where „Anmelden“ goes. */
  get server(): string {
    return this.current;
  }

  stored(): StoredAccount | null {
    const stored = readJsonFile<StoredFile>(this.accountFile);
    return stored?.server === this.current && stored.token && stored.account
      ? (stored as StoredAccount)
      : null;
  }

  token(): string | null {
    const stored = this.stored();
    return stored ? openText(stored.token, TOKEN_CONTEXT) : null;
  }

  syncStatus(): CloudSyncStatus | null {
    return this.stored() ? this.status : null;
  }

  /** Signed in: kept, and the account's holdings brought here – this machine's taken there. */
  signedIn(server: string, token: string, account: CloudAccount, ownerId: string): void {
    this.current = server;
    writeJsonFile(this.accountFile, {
      server,
      token: sealText(token, TOKEN_CONTEXT),
      account,
    } satisfies StoredAccount);
    const links = this.readLinks();
    const who = account.email ?? account.name;
    // Another account – or the same address on another server: its workspaces are others.
    if (links?.email !== who || (links.server ?? this.configured) !== server) {
      writeJsonFile(this.linksFile, {
        email: who,
        server,
        ownerId,
        workspaces: {},
      } satisfies Links);
    }
    this.start();
    void this.run();
  }

  /** Signing out: the links to the account's workspaces are forgotten. */
  async signOut(): Promise<string | null> {
    // What was changed here goes up first; offline it would be lost with the copies.
    if (this.stored()) {
      await this.run();
      if (this.status.state === 'offline') {
        throw new ApiError(
          409,
          'cloud_unreachable',
          `${new URL(this.server).host} ist nicht erreichbar. Änderungen hier wären verloren, bitte mit Verbindung abmelden.`,
        );
      }
    }
    const token = this.token();
    this.stop();
    this.forgetSession();
    await this.running?.catch(() => undefined);
    const links = this.readLinks();
    if (links) writeJsonFile(this.linksFile, await this.forgetCopies(links));
    return token;
  }

  /** Local id → the server's, for workspaces on both sides (signed out: none). */
  ids(): { decks: Record<string, string>; workspaces: Record<string, string> } {
    const links = this.stored() ? this.readLinks() : null;
    return { decks: {}, workspaces: { ...(links?.workspaces ?? {}) } };
  }

  // ── Passes ────────────────────────────────────────────────────────────────────────────────

  /** Passes every few seconds while signed in (not under test: there they are asked for). */
  start(): void {
    if (this.timer || this.deps.config.env === 'test' || !this.stored()) return;
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One pass; asked for while one runs, another follows it. */
  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          // Never a rejection: the timer starts passes without waiting for them.
          await this.pass().catch((error: unknown) =>
            this.deps.log.warn('desktop sync failed', error),
          );
        } while (this.again);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async pass(): Promise<void> {
    const stored = this.stored();
    // Signed in before passes existed: they start now, for the desktop's one person.
    if (stored && !existsSync(this.linksFile) && this.deps.ownerId) {
      writeJsonFile(this.linksFile, {
        email: stored.account.email ?? stored.account.name,
        server: stored.server,
        ownerId: this.deps.ownerId,
        workspaces: {},
      } satisfies Links);
    }
    const links = this.readLinks();
    if (!stored || !links) return;
    this.status = { ...this.status, state: 'syncing' };
    try {
      await this.syncWorkspaces(links);
      this.status = {
        ...this.status,
        state: 'idle',
        at: this.deps.clock.now().toISOString(),
        message: null,
      };
    } catch (error) {
      if (error instanceof Offline) {
        this.status = { ...this.status, state: 'offline', message: null };
      } else if (error instanceof SignedOut) {
        // The server no longer knows the session (signed out there, expired): signed out here
        // too. The copies stay – signing in again carries on with them.
        this.forgetSession();
        this.stop();
        this.status = { ...this.status, state: 'idle', message: null };
      } else {
        this.deps.log.warn('desktop sync failed', error);
        this.status = {
          ...this.status,
          state: 'error',
          message: error instanceof Error ? error.message : String(error),
        };
      }
    } finally {
      this.writeLinks(links);
    }
  }

  private changed(): void {
    this.status = { ...this.status, changedAt: this.deps.clock.now().toISOString() };
  }

  // ── Workspaces ────────────────────────────────────────────────────────────────────────────

  private localWorkspaces(ownerId: string) {
    return this.deps.db
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaces)
      .innerJoin(
        workspaceMembers,
        and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, ownerId)),
      )
      .orderBy(asc(workspaceMembers.createdAt));
  }

  private async syncWorkspaces(links: Links): Promise<void> {
    const cloud = z.array(cloudWorkspaceSchema).parse(await this.json('GET', '/workspaces'));
    const local = await this.localWorkspaces(links.ownerId);
    const cloudById = new Map(cloud.map((w) => [w.id, w]));
    const localIds = new Set(local.map((w) => w.id));

    for (const [localId, cloudId] of Object.entries(links.workspaces)) {
      if (!localIds.has(localId)) {
        // Deleted here: deleted there – refused (not an admin), it comes back next time.
        await this.request('DELETE', `/workspaces/${cloudId}`);
        delete links.workspaces[localId];
      } else if (!cloudById.has(cloudId)) {
        // Deleted there, or left: its copies go.
        await this.dropLocalWorkspace(localId);
        delete links.workspaces[localId];
        this.changed();
      } else {
        const name = cloudById.get(cloudId)?.name;
        const here = local.find((w) => w.id === localId);
        if (name && here && here.name !== name) {
          await this.deps.db.update(workspaces).set({ name }).where(eq(workspaces.id, localId));
          this.changed();
        }
      }
    }

    const linkedCloud = () => new Set(Object.values(links.workspaces));
    const writable = (w: { id: string; role: string }) =>
      w.role !== 'viewer' && !linkedCloud().has(w.id);
    for (const w of local) {
      if (links.workspaces[w.id]) continue;
      // The same name, or this machine's own first workspace into the account's: one holding.
      let target =
        cloud.find((c) => writable(c) && c.name === w.name) ??
        (w.name === PERSONAL_WORKSPACE_NAME ? cloud.find(writable) : undefined);
      if (!target) {
        const response = await this.request('POST', '/workspaces', { json: { name: w.name } });
        if (response.ok) {
          target = cloudWorkspaceSchema.parse(await response.json());
          cloud.push(target);
          cloudById.set(target.id, target);
        } else {
          // Not allowed another (the plan): into one of the account's.
          target = cloud.find(writable);
        }
      }
      if (target) {
        links.workspaces[w.id] = target.id;
        this.writeLinks(links);
      }
    }

    const linkedNow = linkedCloud();
    for (const c of cloud) {
      if (linkedNow.has(c.id)) continue;
      const row = await createWorkspace(this.deps.db, links.ownerId, c.name, this.deps.clock.now());
      links.workspaces[row.id] = c.id;
      this.writeLinks(links);
      this.changed();
    }
  }

  /** A workspace gone on the server: its copy goes, unless something made here lies in it. */
  private async dropLocalWorkspace(localId: string): Promise<void> {
    if (!(await this.holdsOwn(localId))) await purgeWorkspace(this.deps, localId);
  }

  /** Whether anything a person makes lies in it: only the workspaces are synced, so it is here alone. */
  private async holdsOwn(localId: string): Promise<boolean> {
    const { db } = this.deps;
    const made = [
      cloudNodes,
      todos,
      todoProjects,
      calendarEvents,
      cloudAgents,
      mailAccounts,
      decks,
    ];
    for (const table of made) {
      if ((await db.$count(table, eq(table.workspaceId, localId))) > 0) return true;
    }
    const [message] = await db
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
      .where(eq(chatChannels.workspaceId, localId))
      .limit(1);
    return !!message;
  }

  /** Signed out: the account's workspaces leave this machine – empty ones; one's own stays. */
  private async forgetCopies(links: Links): Promise<Links> {
    for (const localId of Object.keys(links.workspaces)) await this.dropLocalWorkspace(localId);
    await ensurePersonalWorkspace(this.deps.db, links.ownerId, this.deps.clock.now());
    this.status = { state: 'idle', at: null, message: null, changedAt: null };
    this.changed();
    // Workspaces are matched again by name: a link to one deleted here meanwhile would delete
    // the server's.
    return { ...links, workspaces: {} };
  }

  // ── The server ────────────────────────────────────────────────────────────────────────────

  private async request(
    method: string,
    route: string,
    body?: { json?: unknown; form?: FormData },
  ): Promise<Response> {
    const token = this.token();
    if (!token) throw new SignedOut();
    const headers: Record<string, string> = { cookie: sessionCookie(this.server, token) };
    let payload: string | FormData | undefined;
    if (body?.json !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body.json);
    } else if (body?.form) {
      payload = body.form;
    }
    let response: Response;
    try {
      response = await (this.deps.cloudFetch ?? fetch)(`${this.server}/api${route}`, {
        method,
        headers,
        body: payload,
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      throw new Offline();
    }
    if (response.status === 401) throw new SignedOut();
    return response;
  }

  private async json(
    method: string,
    route: string,
    body?: { json?: unknown; form?: FormData },
  ): Promise<unknown> {
    const response = await this.request(method, route, body);
    if (!response.ok) throw await this.refused(response);
    return response.json();
  }

  private async refused(response: Response): Promise<Refused> {
    const text = await response.text().catch(() => '');
    let message = `${new URL(this.server).host}: ${response.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
      message = parsed.error?.message ?? parsed.message ?? message;
    } catch {
      // Not JSON: the status says it.
    }
    return new Refused(response.status, message);
  }

  // ── Files ─────────────────────────────────────────────────────────────────────────────────

  private readLinks(): Links | null {
    return readJsonFile<Links>(this.linksFile);
  }

  private writeLinks(links: Links): void {
    if (!existsSync(this.linksFile) && !this.stored()) return;
    writeJsonFile(this.linksFile, links);
  }

  /** Signed out: the server stays, „Anmelden“ goes there again. */
  private forgetSession(): void {
    if (this.current === this.configured) rmSync(this.accountFile, { force: true });
    else writeJsonFile(this.accountFile, { server: this.current } satisfies StoredFile);
  }
}
