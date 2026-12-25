import {
  emptyPage,
  fromBase64,
  isEmptyPage,
  lineSteps,
  mergeFile,
  pageOfY,
  PAGE_SCHEMA_VERSION,
  readPage,
  sameLines,
  seedY,
  setPageY,
  toBase64,
  writePage,
  type Line,
  type PageSyncAnswer,
  type PageSyncRequest,
  type PageUpdateInput,
} from '@slider/shared/page';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import * as Y from 'yjs';
import { ApiError, badRequest, forbidden } from '../http/errors';
import { blobKeys } from '../storage/blob-storage';
import {
  documentOf,
  editDocument,
  FileMovedOn,
  pageFileLines,
  pageFileVersion,
  type DocumentDeps,
  type DocumentEvent,
  type DocumentLive,
} from './documents';

/*
 * Pages open together, live. While a page is open its truth is one Yjs document here, shared with
 * every browser that has it (`features/pages/lib/collab.ts`): what one types is a Yjs update, sent
 * here and passed on to the others over the document's live stream. The file is written from it –
 * 700 ms after the last change, as the line steps between the file and the page (the blocks not
 * touched byte for byte, `@slider/shared/page`) through Writer's `editDocument`, so its versions,
 * the lines' ids, comments' anchors and the AI see a file like any other. Changed elsewhere
 * meanwhile (the AI, an agent, a version brought back, an upload), the new file is merged into
 * the page: its changed blocks come in, what is typed stays.
 *
 * One lineage per page: only the server makes a page's Yjs document, from its file, once; its id
 * (`lineage`) goes with every update, and a browser holding another one takes the server's whole.
 * The document is kept beside the file (`blobKeys.pageState`) with the version it was written
 * into, so a restart goes on with the same one and a browser's unsent typing merges.
 */

/** Written into the file this long after the last change… */
const FLUSH_MS = 700;
/** …and at the latest this long after the first one not written. */
const FLUSH_MAX_MS = 3_000;
/** The Yjs document kept this long after a change. */
const PERSIST_MS = 1_500;
/** No one asked for it this long: written, kept, let go. */
const IDLE_MS = 3 * 60_000;
/** How long a right to write is believed before it is asked again. */
const RIGHTS_MS = 30_000;
/** Looked at whether the file changed elsewhere without an event (an upload). */
const WATCH_MS = 10_000;
/** The largest update taken (a drawing's strokes are long lines). */
const MAX_PAGE_UPDATE_BYTES = 8 * 1024 ** 2;

/** Why an update changed the page: a person typing, or the file read into it. */
interface Typed {
  user: string;
  client: number;
}
const FROM_FILE = Symbol('file');

interface Kept {
  v: 1;
  lineage: string;
  versionId: string;
  base: Line[];
  typist: string | null;
  state: string;
}

interface Session {
  id: string;
  workspaceId: string;
  doc: Y.Doc;
  lineage: string;
  /** The file's lines at `versionId`: what the page was last written into or read from. */
  base: Line[];
  versionId: string;
  /** Who typed last: the file's next version is theirs. */
  typist: string | null;
  /** Typed since the file was last written. */
  dirty: boolean;
  firstDirtyAt: number;
  flushTimer: ReturnType<typeof setTimeout> | null;
  persistTimer: ReturnType<typeof setTimeout> | null;
  persisting: Promise<unknown>;
  /** One thing at a time: writing the file, reading it in. */
  chain: Promise<unknown>;
  /** The steps this page wrote, so their events are not read back in. */
  own: Set<string>;
  /** Where everyone is in the page (their carets), as the browsers sent it. */
  awareness: Awareness;
  /** The carets each open tab sent (`user:tab`): taken away when its live stream ends. */
  tabs: Map<string, Set<number>>;
  usedAt: number;
  closed: boolean;
}

export class PageLive {
  private readonly sessions = new Map<string, Promise<Session>>();
  /** Who may write which page, believed a while (`RIGHTS_MS`). */
  private readonly rights = new Map<string, { edit: boolean; until: number }>();
  /** How many live streams each open tab has (`document:user:tab`; two while it reconnects). */
  private readonly streams = new Map<string, number>();
  private readonly stopWatching: () => void;
  private readonly clock: ReturnType<typeof setInterval>;

  constructor(
    private readonly deps: DocumentDeps,
    private readonly live: DocumentLive,
  ) {
    this.stopWatching = live.watch((documentId, event) => this.heard(documentId, event));
    this.clock = setInterval(() => void this.tick(), WATCH_MS);
    this.clock.unref?.();
  }

  // ── What the routes ask ──────────────────────────────────────────────────

  /** A browser (re)connects: what it lacks of the page, in its lineage or the server's whole. */
  async sync(userId: string, documentId: string, input: PageSyncRequest): Promise<PageSyncAnswer> {
    await this.mayRead(userId, documentId);
    const session = await this.session(documentId);
    session.usedAt = Date.now();
    // Changed meanwhile without an event: read in before it is handed out.
    if ((await pageFileVersion(this.deps, documentId)) !== session.versionId) {
      await this.queue(session, () => this.readIn(session));
    }
    const same = input.lineage === session.lineage;
    let update: Uint8Array;
    try {
      update =
        same && input.sv
          ? Y.encodeStateAsUpdate(session.doc, fromBase64(input.sv))
          : Y.encodeStateAsUpdate(session.doc);
    } catch {
      throw badRequest('Der Stand der Seite ist unlesbar.');
    }
    const carets = [...session.awareness.getStates().keys()];
    return {
      lineage: session.lineage,
      update: toBase64(update),
      sv: toBase64(Y.encodeStateVector(session.doc)),
      reset: !same,
      schema: PAGE_SCHEMA_VERSION,
      ...(carets.length > 0
        ? { awareness: toBase64(encodeAwarenessUpdate(session.awareness, carets)) }
        : {}),
    };
  }

  /** Typed into the page in a browser. */
  async update(userId: string, documentId: string, input: PageUpdateInput): Promise<void> {
    await this.mayWrite(userId, documentId);
    const session = await this.session(documentId);
    session.usedAt = Date.now();
    if (input.lineage !== session.lineage) throw pageReset();
    const bytes = fromBase64(input.update);
    if (bytes.byteLength > MAX_PAGE_UPDATE_BYTES) throw badRequest('Diese Änderung ist zu groß.');
    try {
      Y.applyUpdate(session.doc, bytes, { user: userId, client: input.client } satisfies Typed);
    } catch {
      throw badRequest('Diese Änderung ist unlesbar.');
    }
  }

  /** Where someone is in the page, passed on to the others – and kept for who comes later. */
  async awareness(userId: string, documentId: string, update: string, tab: string): Promise<void> {
    await this.mayWrite(userId, documentId);
    const session = await this.session(documentId);
    // Come late, from a tab that is gone: nobody would take its caret away again.
    if (!this.streams.has(`${documentId}:${userId}:${tab}`)) return;
    session.usedAt = Date.now();
    try {
      applyAwarenessUpdate(session.awareness, fromBase64(update), `${userId}:${tab}`);
    } catch {
      throw badRequest('Unlesbar.');
    }
    this.live.publish(documentId, { type: 'page-awareness', update });
  }

  /** A tab's live stream began: its carets count until its last one ended (`left`). */
  came(userId: string, documentId: string, tab: string): void {
    const stream = `${documentId}:${userId}:${tab}`;
    this.streams.set(stream, (this.streams.get(stream) ?? 0) + 1);
  }

  /** A tab's live stream ended (closed, gone to sleep, offline): its carets go for the others. */
  async left(userId: string, documentId: string, tab: string): Promise<void> {
    const stream = `${documentId}:${userId}:${tab}`;
    const others = (this.streams.get(stream) ?? 1) - 1;
    if (others > 0) {
      this.streams.set(stream, others);
      return;
    }
    this.streams.delete(stream);
    const session = await this.sessions.get(documentId)?.catch(() => null);
    if (!session || session.closed) return;
    const key = `${userId}:${tab}`;
    const carets = [...(session.tabs.get(key) ?? [])];
    session.tabs.delete(key);
    if (carets.length === 0) return;
    removeAwarenessStates(session.awareness, carets, 'left');
    this.live.publish(documentId, {
      type: 'page-awareness',
      update: toBase64(encodeAwarenessUpdate(session.awareness, carets)),
    });
  }

  /**
   * A place's Startseite typed into before it had a file: the browser's document, made before
   * the file, becomes the page's (the file was made from it a moment ago) – unless someone opened
   * it meanwhile, then theirs stands and the browser takes it (`page_reset`).
   */
  async adopt(userId: string, documentId: string, lineage: string, state: string): Promise<void> {
    await this.mayWrite(userId, documentId);
    if (!/^[0-9a-f-]{36}$/.test(lineage)) throw badRequest('Ungültige Seite.');
    if (this.sessions.has(documentId)) throw pageReset();
    const file = await pageFileLines(this.deps, documentId);
    if (await this.deps.storage.get(blobKeys.pageState(file.workspaceId, documentId))) {
      throw pageReset();
    }
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, fromBase64(state));
      pageOfY(doc);
    } catch {
      throw badRequest('Der Stand der Seite ist unlesbar.');
    }
    if (this.sessions.has(documentId)) throw pageReset();
    const session = this.start(documentId, file.workspaceId, doc, lineage, file, userId);
    this.sessions.set(documentId, Promise.resolve(session));
    // What was typed after the file was made goes into it.
    this.afterRead(session);
    this.persistSoon(session);
  }

  /** Everything written and kept (the server stops). */
  async closeAll(): Promise<void> {
    this.stopWatching();
    clearInterval(this.clock);
    const all = await Promise.allSettled([...this.sessions.values()]);
    await Promise.allSettled(
      all.flatMap((one) => (one.status === 'fulfilled' ? [this.close(one.value)] : [])),
    );
  }

  // ── Rights ───────────────────────────────────────────────────────────────

  private async mayRead(userId: string, documentId: string): Promise<void> {
    await documentOf(this.deps, userId, documentId);
  }

  private async mayWrite(userId: string, documentId: string): Promise<void> {
    const key = `${documentId}:${userId}`;
    const known = this.rights.get(key);
    let edit = known && known.until > Date.now() ? known.edit : null;
    if (edit === null) {
      const document = await documentOf(this.deps, userId, documentId);
      edit = document.permissions.canEdit;
      if (this.rights.size > 5_000) this.rights.clear();
      this.rights.set(key, { edit, until: Date.now() + RIGHTS_MS });
    }
    if (!edit) throw forbidden('Diese Seite darfst du nur ansehen.');
  }

  // ── The session ──────────────────────────────────────────────────────────

  private session(documentId: string): Promise<Session> {
    const known = this.sessions.get(documentId);
    if (known) return known;
    const made = this.load(documentId);
    this.sessions.set(documentId, made);
    made.catch(() => {
      if (this.sessions.get(documentId) === made) this.sessions.delete(documentId);
    });
    return made;
  }

  private async load(documentId: string): Promise<Session> {
    const file = await pageFileLines(this.deps, documentId);
    const kept = await this.kept(file.workspaceId, documentId);
    if (!kept) {
      // The first time: the page made from its file, a lineage of its own. Nothing is written.
      const doc = seedY(readPage(file.lines), FROM_FILE);
      return this.start(documentId, file.workspaceId, doc, crypto.randomUUID(), file, null);
    }
    const doc = new Y.Doc();
    Y.applyUpdate(doc, fromBase64(kept.state));
    const session = this.start(
      documentId,
      file.workspaceId,
      doc,
      kept.lineage,
      { versionId: kept.versionId, lines: kept.base },
      kept.typist,
    );
    // The file changed while no one had it open: read in, the lineage kept.
    if (kept.versionId !== file.versionId) this.merge(session, file);
    // Left empty: it begins as every empty page does.
    if (isEmptyPage(pageOfY(doc))) setPageY(doc, emptyPage(), FROM_FILE);
    // What was typed and not yet written (the server stopped): written now.
    this.afterRead(session);
    return session;
  }

  private async kept(workspaceId: string, documentId: string): Promise<Kept | null> {
    try {
      const bytes = await this.deps.storage.get(blobKeys.pageState(workspaceId, documentId));
      if (!bytes) return null;
      const kept = JSON.parse(new TextDecoder().decode(bytes)) as Kept;
      if (kept.v !== 1 || !kept.lineage || !kept.versionId || !Array.isArray(kept.base))
        return null;
      // Readable as a page, or made anew.
      const doc = new Y.Doc();
      Y.applyUpdate(doc, fromBase64(kept.state));
      pageOfY(doc);
      return kept;
    } catch (error) {
      this.deps.log.warn(`Page ${documentId}: kept state unreadable, made anew`, error);
      return null;
    }
  }

  private start(
    id: string,
    workspaceId: string,
    doc: Y.Doc,
    lineage: string,
    file: { versionId: string; lines: Line[] },
    typist: string | null,
  ): Session {
    const session: Session = {
      id,
      workspaceId,
      doc,
      lineage,
      base: file.lines,
      versionId: file.versionId,
      typist,
      dirty: false,
      firstDirtyAt: 0,
      flushTimer: null,
      persistTimer: null,
      persisting: Promise.resolve(),
      chain: Promise.resolve(),
      own: new Set(),
      awareness: new Awareness(doc),
      tabs: new Map(),
      usedAt: Date.now(),
      closed: false,
    };
    // The server has no caret of its own; a tab's carets are kept under it (`left`).
    session.awareness.setLocalState(null);
    session.awareness.on(
      'update',
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        for (const client of removed)
          for (const carets of session.tabs.values()) carets.delete(client);
        if (typeof origin !== 'string' || origin === 'left') return;
        const carets = session.tabs.get(origin) ?? new Set<number>();
        session.tabs.set(origin, carets);
        for (const client of [...added, ...updated]) carets.add(client);
      },
    );
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (session.closed) return;
      const typed = isTyped(origin) ? origin : null;
      this.live.publish(id, {
        type: 'page-update',
        lineage: session.lineage,
        update: toBase64(update),
        client: typed?.client ?? 0,
      });
      if (typed) {
        session.typist = typed.user;
        this.markDirty(session);
      }
      this.persistSoon(session);
    });
    return session;
  }

  private queue<T>(session: Session, work: () => Promise<T> | T): Promise<T> {
    const run = session.chain.then(work, work);
    session.chain = run.catch(() => {});
    return run;
  }

  /** `queue`, its failure logged – for work no one waits for. */
  private later(session: Session, work: () => Promise<unknown>): void {
    this.queue(session, work).catch((error: unknown) =>
      this.deps.log.error(`Page ${session.id}: failed`, error),
    );
  }

  // ── Writing the file ─────────────────────────────────────────────────────

  private markDirty(session: Session): void {
    const now = Date.now();
    if (!session.dirty) session.firstDirtyAt = now;
    session.dirty = true;
    if (session.flushTimer) clearTimeout(session.flushTimer);
    const wait = Math.max(0, Math.min(FLUSH_MS, session.firstDirtyAt + FLUSH_MAX_MS - now));
    session.flushTimer = setTimeout(() => {
      session.flushTimer = null;
      this.later(session, () => this.flush(session));
    }, wait);
  }

  /** The page written into its file, as the steps from the lines it was last written into. */
  private async flush(session: Session): Promise<void> {
    if (!session.dirty || session.closed) return;
    session.dirty = false;
    const clientEditId = crypto.randomUUID();
    session.own.add(clientEditId);
    try {
      const out = writePage(session.base, pageOfY(session.doc));
      if (sameLines(out, session.base)) return;
      const typist = session.typist;
      if (!typist) return;
      // Kept first, with all that goes into the file: stopped right after writing, the restart
      // finds the typing in its own document (merged in once, never twice).
      await this.persist(session);
      const result = await editDocument(
        this.deps,
        this.live,
        typist,
        session.id,
        { operations: lineSteps(session.base, out), clientEditId },
        { on: session.versionId, together: true },
      );
      if (result.dropped.length === 0 && result.versionId) {
        session.base = out;
        session.versionId = result.versionId;
      } else {
        // Something was not written as sent (the file's last line is kept): read as it is.
        const file = await pageFileLines(this.deps, session.id);
        session.base = file.lines;
        session.versionId = file.versionId;
      }
      await this.persist(session);
    } catch (error) {
      if (error instanceof FileMovedOn) {
        // Changed elsewhere since: read in, then written on top of it.
        await this.readIn(session);
        if (session.dirty === false) this.markDirty(session);
        return;
      }
      if (error instanceof ApiError) {
        // Refused (storage full, the right to write gone, deleted): said to who has it open;
        // the next change tries again.
        this.live.publish(session.id, { type: 'page-refused', message: error.message });
        if (error.status === 404) await this.close(session, false);
        return;
      }
      this.deps.log.error(`Page ${session.id}: writing the file failed`, error);
      this.markDirty(session);
    } finally {
      // Its event has come by now (published within `editDocument`).
      session.own.delete(clientEditId);
    }
  }

  // ── Reading the file in ──────────────────────────────────────────────────

  private heard(documentId: string, event: DocumentEvent): void {
    if (event.type !== 'step' && event.type !== 'restored') return;
    const pending = this.sessions.get(documentId);
    if (!pending) return;
    pending.then(
      (session) => {
        if (event.type === 'step' && session.own.has(event.step.clientEditId ?? '')) return;
        if (event.type === 'step' && event.step.versionId === session.versionId) return;
        this.later(session, () => this.readIn(session));
      },
      () => {},
    );
  }

  /** The file as it is now read into the page, if it changed since it was last read or written. */
  private async readIn(session: Session): Promise<void> {
    if (session.closed) return;
    const file = await pageFileLines(this.deps, session.id).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    });
    if (!file) {
      await this.close(session, false);
      return;
    }
    if (file.versionId === session.versionId) return;
    this.merge(session, file);
    this.afterRead(session);
  }

  /** Synchronously, so nothing typed comes between reading the page and setting it. */
  private merge(session: Session, file: { versionId: string; lines: Line[] }): void {
    const page = mergeFile(session.base, file.lines, pageOfY(session.doc));
    setPageY(session.doc, page, FROM_FILE);
    session.base = file.lines;
    session.versionId = file.versionId;
  }

  /** Typed here and not in the file yet (kept from before, or merged on top): written. */
  private afterRead(session: Session): void {
    const out = writePage(session.base, pageOfY(session.doc));
    if (!sameLines(out, session.base) && session.typist) this.markDirty(session);
  }

  // ── Keeping it ───────────────────────────────────────────────────────────

  private persistSoon(session: Session): void {
    if (session.persistTimer || session.closed) return;
    session.persistTimer = setTimeout(() => {
      session.persistTimer = null;
      void this.persist(session);
    }, PERSIST_MS);
  }

  private persist(session: Session): Promise<unknown> {
    // Taken now, written in order: an older one never lands over a newer.
    const kept: Kept = {
      v: 1,
      lineage: session.lineage,
      versionId: session.versionId,
      base: session.base,
      typist: session.typist,
      state: toBase64(Y.encodeStateAsUpdate(session.doc)),
    };
    const bytes = new TextEncoder().encode(JSON.stringify(kept));
    const key = blobKeys.pageState(session.workspaceId, session.id);
    session.persisting = session.persisting
      .then(() => this.deps.storage.put(key, bytes))
      .catch((error: unknown) => this.deps.log.warn(`Page ${session.id}: not kept`, error));
    return session.persisting;
  }

  private async close(session: Session, write = true): Promise<void> {
    if (session.closed) return;
    if (write) {
      if (session.flushTimer) clearTimeout(session.flushTimer);
      session.flushTimer = null;
      await this.queue(session, () => this.flush(session)).catch(() => {});
    }
    if (session.persistTimer) clearTimeout(session.persistTimer);
    session.persistTimer = null;
    if (write) await this.persist(session);
    session.closed = true;
    session.awareness.destroy();
    session.doc.destroy();
    this.sessions.delete(session.id);
  }

  private async tick(): Promise<void> {
    try {
      await this.tickAll();
    } catch (error) {
      this.deps.log.error('Pages: looking at the open ones failed', error);
    }
  }

  private async tickAll(): Promise<void> {
    for (const pending of [...this.sessions.values()]) {
      const session = await pending.catch(() => null);
      if (!session || session.closed) continue;
      if (Date.now() - session.usedAt > IDLE_MS) {
        await this.close(session);
        continue;
      }
      // An upload of a new version tells no one: looked at now and then.
      const version = await pageFileVersion(this.deps, session.id).catch(() => session.versionId);
      if (version !== session.versionId) this.later(session, () => this.readIn(session));
    }
  }
}

const isTyped = (origin: unknown): origin is Typed =>
  typeof origin === 'object' && origin !== null && 'user' in origin && 'client' in origin;

const pageReset = () =>
  new ApiError(409, 'page_reset', 'Die Seite wurde neu geladen. Bitte versuch es noch einmal.');
