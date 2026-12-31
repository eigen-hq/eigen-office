import type { Author, AuthorColor } from '@slider/shared';
import {
  emptyPage,
  fromBase64,
  PAGE_SCHEMA_VERSION,
  setPageY,
  toBase64,
  type PageSyncAnswer,
} from '@slider/shared/page';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { ApiError, api, apiRequest, currentAccount, signedInAs } from '@/lib/api-client';
import { documentLiveUrl } from '@/lib/api/writer';
import {
  dropKeptPage,
  dropPageDatabase,
  keptPage,
  setKeptPage,
  trimKeptPages,
  unsentPages,
  type KeptPageAbout,
} from '@/lib/kept-pages';
import { retryDelay, sendOutcome } from '@/lib/outbox';
import { bringPage, isToBring, keepAsNote } from './make-page';
import { openPageStore } from './page-store';
import { penBusy, subscribePen } from './pen';
import { PRODUCT_NAME } from '@slider/shared';
import { t } from '@/lib/i18n';

/*
 * A page open in the browser: the page's Yjs document, shared with everyone on it through the
 * server (`apps/api/src/services/page-live.ts`), which keeps it and writes the Markdown file from
 * it. The document's stream (`/documents/:id/live`) brings the others' updates and carets; on
 * every (re)connect the browser asks for what it lacks (`page/sync`, by state vector) and sends
 * what the server lacks. What is typed goes as Yjs updates, merged, one request at a time
 * (`page/update`). Opening, reading, leaving send nothing.
 *
 * One lineage per document: the server made it (or took the browser's, `adopt`); another lineage
 * in an answer means the server's document is another one (its kept state lost) – the browser
 * drops its own and takes the server's (`onDoc`).
 *
 * Each page opened is kept in this browser too (`lib/kept-pages.ts`), with what is typed as it is
 * typed. It is read first: the server is asked only for what it lacks, and out of reach the kept
 * page is shown and typed on. What was typed and not sent goes as the page is opened again – or
 * without it (`sendKeptPages`). A page made without the server is brought to it first
 * (`make-page.ts`).
 */

export type PageSyncState = 'saved' | 'saving' | 'offline' | 'signedOut';

/** Someone on the page as their caret shows them. */
export interface PageUser {
  id: string;
  name: string;
  /** Their colour's name (`accentColor`): Tiptap takes only #rrggbb as `color`, a theme's is a var. */
  tone: AuthorColor;
}

export const pageUser = (author: Author): PageUser => ({
  id: author.id,
  name: author.name,
  tone: author.color,
});

interface PageCollabOptions {
  /** May type: only then is anything sent (one's caret too). */
  canEdit: boolean;
  me: PageUser | null;
  onState: (state: PageSyncState) => void;
  onRefused: (message: string) => void;
  /** What the page is, kept beside it (`KeptPage.page`); null while that is not known. */
  about: () => KeptPageAbout | null;
  /** Not on the server any more, or not one's to see. */
  onGone: () => void;
  /** The document was replaced (first loaded, or the server's taken over): show this one. */
  onDoc: () => void;
}

type LiveEvent =
  | { type: 'page-update'; lineage: string; update: string; client: number }
  | { type: 'page-awareness'; update: string }
  | { type: 'page-refused'; message: string }
  | { type: 'people'; people: Author[] }
  | { type: string };

/** Updates from the server, and one's own state put in again: never sent back. */
const REMOTE = Symbol('page-remote');

const SEND_MS = 40;
const AWARENESS_MS = 250;
const RECONNECT_MS = 3000;
/** The server neither there nor gone (a bad connection): the kept page is shown after this. */
const SHOW_KEPT_MS = 3000;

const pagePath = (id: string) => `/documents/${encodeURIComponent(id)}/page`;

/** A post that outlives the tab when it is small enough for the browser to keep it going. */
const KEEPALIVE_CHARS = 60_000;
const send = (path: string, body: Record<string, unknown>) =>
  apiRequest<void>(path, {
    method: 'POST',
    body,
    keepalive: JSON.stringify(body).length < KEEPALIVE_CHARS,
  });

/** The pages open in this tab, how often: each sends what is typed itself. */
const openPages = new Map<string, number>();
function countOpen(id: string, by: 1 | -1) {
  const count = (openPages.get(id) ?? 0) + by;
  if (count > 0) openPages.set(id, count);
  else openPages.delete(id);
}

export class PageCollab {
  doc = new Y.Doc();
  awareness = new Awareness(this.doc);
  /** The document's lineage; null until the first sync (a page without a file: its own). */
  lineage: string | null;
  /** Shown: false until the first answer (nothing to show before – not even an empty page). */
  ready = false;
  /** Another schema on the server (a newer release): nothing is sent, the page reads only. */
  outdated = false;

  private documentId: string | null;
  private source: EventSource | null = null;
  private reconnect = 0;
  private pending: Uint8Array[] = [];
  private sending = false;
  private sendTimer = 0;
  private retryTimer = 0;
  private tries = 0;
  private syncing: Promise<void> | null = null;
  private resyncWanted = false;
  /** The server refused what was sent: the sync after it does not send it again by itself. */
  private refused = false;
  private awarenessTimer = 0;
  /** Counted among the pages open here (`openPages`), under its file's id. */
  private counted: string | null = null;
  /** This browser's copy, once there is one (`keep`). */
  private store: IndexeddbPersistence | null = null;
  private showTimer = 0;
  /** Kept with something unsent from before: the first sync sends all the server lacks. */
  private leftUnsent = false;
  /** The server has no document of it yet: brought there first (`arrive`), nothing sent before. */
  private coming = false;
  private gone = false;
  private state: PageSyncState = 'saved';
  /** Updates that came while the first answer was awaited, applied after it (same lineage). */
  private early: { lineage: string; update: Uint8Array }[] = [];
  /**
   * The others' updates while a stroke, the eraser or the lasso is under way: applied once the pen
   * is up – what it drew on stays as it was under it until then.
   */
  private penHeld: Uint8Array[] = [];
  /** This tab's page: its carets go for the others when its live stream ends. */
  private readonly tab = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  private readonly offPen = subscribePen(() => {
    if (penBusy() || this.penHeld.length === 0) return;
    // After the pen's own change has landed (it is sent first).
    window.setTimeout(() => {
      if (this.gone || penBusy()) return;
      const held = this.penHeld;
      this.penHeld = [];
      for (const update of held) Y.applyUpdate(this.doc, update, REMOTE);
    });
  });
  private offDoc: () => void = () => {};

  constructor(
    documentId: string | null,
    private readonly options: PageCollabOptions,
  ) {
    this.documentId = documentId;
    // A page without a file is its own document from the start, adopted by the server later.
    this.lineage = documentId ? null : crypto.randomUUID();
    if (!documentId) {
      setPageY(this.doc, emptyPage(), 'seed');
      this.ready = true;
    }
    this.bind();
  }

  get canSend() {
    return this.options.canEdit && !this.outdated;
  }

  /** Opens the stream; each (re)open asks for what is missing. */
  start() {
    if (this.gone) return;
    // No file yet: its own document is there at once (told after this call, as a sync's is).
    if (!this.documentId) {
      queueMicrotask(() => {
        if (!this.gone && !this.documentId) this.options.onDoc();
      });
      return;
    }
    if (!this.counted) {
      this.counted = this.documentId;
      countOpen(this.documentId, 1);
    }
    // This browser's copy first: the server is asked for what it lacks alone.
    if (this.lineage === null && !this.ready) {
      void this.openKept(this.documentId).then(() => {
        if (!this.coming) return this.listen();
        this.showKept();
        void this.arrive();
      });
    } else if (this.coming) void this.arrive();
    else this.listen();
  }

  /** Brings the page made here to the server, again and again while that is out of reach. */
  private async arrive() {
    const account = currentAccount();
    const { documentId: id, lineage, doc } = this;
    if (this.gone || !account || !id || !lineage) return;
    try {
      if (!(await bringPage(account, id, lineage, doc))) return;
    } catch (error) {
      if (this.gone) return;
      this.tries += 1;
      const outcome = sendOutcome(error, this.tries);
      this.set(outcome === 'signedOut' ? 'signedOut' : 'offline');
      // Kept still; asked again as the page is opened, or without it.
      if (outcome === 'refused') this.options.onRefused((error as Error).message);
      else if (outcome !== 'signedOut')
        this.retryTimer = window.setTimeout(() => void this.arrive(), RECONNECT_MS);
      return;
    }
    this.tries = 0;
    this.coming = false;
    // The sync sends all the server lacks.
    this.pending = [];
    this.listen();
  }

  private listen() {
    if (this.gone || !this.documentId) return;
    const url = documentLiveUrl(this.documentId);
    const stream = new EventSource(`${url}${url.includes('?') ? '&' : '?'}tab=${this.tab}`, {
      withCredentials: true,
    });
    this.source = stream;
    stream.addEventListener('open', () => void this.sync());
    stream.addEventListener('document', (message) => {
      this.heard(JSON.parse((message as MessageEvent<string>).data) as LiveEvent);
    });
    stream.addEventListener('error', () => {
      this.showKept();
      if (stream.readyState !== EventSource.CLOSED || this.gone) return;
      this.set('offline');
      // The stream does not say why it was refused: the page may be gone. Asked only then, not at
      // once: the tab leaving ends the stream too, and what is typed last must still go (`leave`).
      this.reconnect = window.setTimeout(() => {
        this.listen();
        void this.sync();
      }, RECONNECT_MS);
    });
  }

  // ── This browser's copy ───────────────────────────────────────────────────

  /** Reads the kept page into the document, not shown yet: the server's answer comes first. */
  private async openKept(id: string) {
    const account = currentAccount();
    const kept = account && keptPage(account, id);
    if (!account || !kept) return;
    const { doc } = this;
    const store = await openPageStore(account, id, kept.lineage, doc);
    if (!store) return;
    if (this.gone) return void store.destroy();
    // Its database emptied by the browser: as if never kept.
    if (doc.store.clients.size === 0) {
      void store.destroy();
      return;
    }
    this.store = store;
    this.lineage = kept.lineage;
    this.leftUnsent = kept.unsent;
    this.coming = isToBring(kept);
    setKeptPage(account, id, { ...kept, ...this.about(), at: Date.now() });
    this.showTimer = window.setTimeout(() => this.showKept(), SHOW_KEPT_MS);
  }

  /** The server out of reach: the kept page is what there is – typed on, sent once it is back. */
  private showKept() {
    if (this.ready || this.gone || !this.store) return;
    this.ready = true;
    this.set('offline');
    this.options.onDoc();
  }

  /** Keeps the document from now on, as the server has it. */
  private async keep() {
    const account = currentAccount();
    const { documentId: id, lineage, doc } = this;
    if (!account || !id || !lineage || this.store) return;
    const store = await openPageStore(account, id, lineage, doc);
    if (!store) return;
    // Left meanwhile, or another document by now.
    if ((this.gone && !this.coming) || this.store || this.doc !== doc) return void store.destroy();
    const unsent = this.coming || this.sending || this.pending.length > 0;
    const before = keptPage(account, id);
    setKeptPage(account, id, {
      ...(this.coming && { ...before, adopt: true }),
      ...this.about(),
      lineage,
      at: Date.now(),
      unsent,
    });
    if (before && before.lineage !== lineage) dropPageDatabase(account, id, before.lineage);
    trimKeptPages(account);
    if (this.gone) return void store.destroy();
    this.store = store;
  }

  private about() {
    const page = this.options.about();
    return page && { page };
  }

  /** Said beside the kept page: whether something in it waits for the server. */
  private markUnsent(unsent: boolean) {
    const account = currentAccount();
    const kept = account && this.documentId ? keptPage(account, this.documentId) : null;
    if (!account || !this.documentId || !kept || kept.unsent === unsent) return;
    if (kept.lineage === this.lineage)
      setKeptPage(account, this.documentId, { ...kept, ...this.about(), unsent });
  }

  /** Gone, or not one's to see: not from this browser's copy either – but what was typed stays. */
  private async lose(account: string, id: string, gone: boolean) {
    const kept = keptPage(account, id);
    // Kept by a release that did not write down what the page is.
    if (kept?.unsent) setKeptPage(account, id, { ...kept, ...this.about() });
    const note = kept?.unsent ? await keepAsNote(account, id, this.doc, gone) : null;
    // Could not be kept as a note: it waits as it is.
    if (!keptPage(account, id)?.unsent) this.dropKept();
    if (note) void sendKeptPages();
    if (!this.gone) this.options.onGone();
  }

  /** Not kept any more: gone, not one's to see, or the server has another one. */
  private dropKept() {
    void this.store?.destroy();
    this.store = null;
    const account = currentAccount();
    if (account && this.documentId) dropKeptPage(account, this.documentId);
  }

  /**
   * The page got its file (a Startseite typed in before): its document goes to the server as the
   * page's (`page/adopt`), then on as any page open. Refused (someone else's got there first):
   * the server's is taken. Out of reach, or its file not made yet: kept here until it can go.
   */
  async adopt(documentId: string) {
    if (this.documentId) return;
    this.documentId = documentId;
    this.coming = true;
    const account = currentAccount();
    if (!account || !isToBring(keptPage(account, documentId))) {
      // In what goes now; typed while it is on its way, it goes after it.
      this.pending = [];
      try {
        await api.post<void>(`${pagePath(documentId)}/adopt`, {
          lineage: this.lineage,
          state: toBase64(Y.encodeStateAsUpdate(this.doc)),
        });
        this.coming = false;
      } catch (error) {
        // Another document was there first: the sync takes it (another lineage).
        if (sendOutcome(error) === 'refused') this.coming = false;
      }
    }
    if (this.coming) {
      await this.keep();
      this.pending = [];
    }
    this.start();
    // At once, not only once the server was asked what it lacks: the page may be left before.
    void this.pump();
  }

  /** What is typed goes now – and one's caret goes away – as the page closes. */
  dispose() {
    this.gone = true;
    this.offPen();
    window.clearTimeout(this.sendTimer);
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.reconnect);
    window.clearTimeout(this.awarenessTimer);
    window.clearTimeout(this.showTimer);
    this.source?.close();
    if (
      this.documentId &&
      this.canSend &&
      this.pending.length > 0 &&
      this.lineage &&
      !this.coming
    ) {
      // Sent as the page leaves, without waiting for an answer. Refused or out of reach, it is
      // still kept as unsent (`sendKeptPages`).
      const id = this.documentId;
      const last = !this.sending;
      void send(`${pagePath(id)}/update`, this.updateBody(Y.mergeUpdates(this.pending))).then(
        () => {
          // Opened again meanwhile, it says itself what waits.
          if (last && !openPages.has(id)) this.markUnsent(false);
        },
        () => {},
      );
    }
    if (this.counted) countOpen(this.counted, -1);
    void this.store?.destroy();
    this.store = null;
    this.pending = [];
    this.hideCaret();
    this.offDoc();
    this.awareness.destroy();
  }

  /** Who one is, as the others' carets show it – known once one's account is read. */
  setMe(me: PageUser | null) {
    this.options.me = me;
    if (me) this.awareness.setLocalStateField('user', me);
  }

  /** The tab goes (closed, reloaded, put away): what is typed and one's caret go now. */
  leave() {
    // While the server is asked what it lacks nothing goes by itself (`pump`), and there is no after:
    // sent beside it – the same twice changes nothing.
    if (this.syncing && this.pending.length > 0 && this.documentId && this.canSend && this.lineage)
      void send(
        `${pagePath(this.documentId)}/update`,
        this.updateBody(Y.mergeUpdates(this.pending)),
      ).catch(() => {});
    this.flush();
    this.hideCaret();
  }

  /** The tab back from the browser's cache: one's caret shows again. */
  back() {
    if (this.options.me) this.awareness.setLocalStateField('user', this.options.me);
  }

  /** One's caret gone for the others at once (they also drop it 30 s after its last sign). */
  private hideCaret() {
    const id = this.documentId;
    if (!id || !this.canSend || !this.lineage || this.awareness.getLocalState() === null) return;
    if (this.coming) return;
    window.clearTimeout(this.awarenessTimer);
    this.awarenessTimer = 0;
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'leave');
    const update = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
    void send(`${pagePath(id)}/awareness`, { update: toBase64(update), tab: this.tab }).catch(
      () => {},
    );
  }

  /** Sends what is typed now (leaving the page, „Ansehen“). */
  flush() {
    window.clearTimeout(this.sendTimer);
    void this.pump();
  }

  // ── The document ──────────────────────────────────────────────────────────

  private bind() {
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      // Read from this browser's copy: nothing typed.
      if (origin === REMOTE || !this.canSend || origin instanceof IndexeddbPersistence) return;
      this.pending.push(update);
      this.markUnsent(true);
      this.set('saving');
      if (!this.documentId) return;
      window.clearTimeout(this.sendTimer);
      this.sendTimer = window.setTimeout(() => void this.pump(), SEND_MS);
    };
    const onAwareness = (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      if (origin === REMOTE) return;
      const mine = [...added, ...updated, ...removed].includes(this.doc.clientID);
      if (mine) this.sendAwarenessSoon();
    };
    this.doc.on('update', onUpdate);
    // `update`, not `change`: the renewal every 15 s keeps the caret alive for the others.
    this.awareness.on('update', onAwareness);
    if (this.options.me) this.awareness.setLocalStateField('user', this.options.me);
    this.offDoc = () => {
      this.doc.off('update', onUpdate);
      this.awareness.off('update', onAwareness);
    };
  }

  /** Another document in place of this one (the server's, of another lineage). */
  private replace(lineage: string, update: Uint8Array) {
    this.dropKept();
    this.leftUnsent = false;
    this.offDoc();
    this.awareness.destroy();
    this.doc.destroy();
    this.doc = new Y.Doc();
    this.awareness = new Awareness(this.doc);
    this.pending = [];
    this.penHeld = [];
    Y.applyUpdate(this.doc, update, REMOTE);
    this.lineage = lineage;
    this.bind();
    this.options.onDoc();
  }

  // ── Talking to the server ─────────────────────────────────────────────────

  private heard(event: LiveEvent) {
    if (event.type === 'page-update' && 'lineage' in event) {
      if (event.client === this.doc.clientID) return;
      const bytes = fromBase64(event.update);
      if (!this.ready || this.syncing) {
        this.early.push({ lineage: event.lineage, update: bytes });
        return;
      }
      if (event.lineage !== this.lineage) {
        void this.sync();
        return;
      }
      if (penBusy()) this.penHeld.push(bytes);
      else Y.applyUpdate(this.doc, bytes, REMOTE);
    } else if (event.type === 'page-awareness' && 'update' in event) {
      applyAwarenessUpdate(this.awareness, fromBase64(event.update), REMOTE);
    } else if (event.type === 'page-refused' && 'message' in event) {
      this.options.onRefused(event.message);
    } else if (event.type === 'people' && 'people' in event) {
      // Who left takes their caret along; who came sees mine.
      const here = new Set(event.people.map((person) => person.id));
      const gone = [...this.awareness.getStates()]
        .filter(([client, state]) => {
          const user = (state as { user?: PageUser }).user;
          return client !== this.doc.clientID && user && !here.has(user.id);
        })
        .map(([client]) => client);
      if (gone.length > 0) removeAwarenessStates(this.awareness, gone, REMOTE);
      this.sendAwarenessSoon();
    }
  }

  /** Asks for what is missing and sends what the server lacks; one at a time. */
  sync(): Promise<void> {
    if (this.syncing) {
      this.resyncWanted = true;
      return this.syncing;
    }
    let answered = false;
    this.syncing = this.syncOnce()
      .then((ok) => {
        answered = ok;
      })
      .finally(() => {
        this.syncing = null;
        const refused = this.refused;
        this.refused = false;
        // Asked again, or what the server lacks and what was typed while it was asked sent now
        // (`pump` waits while a sync is under way) – not after a refusal: that stays until the
        // next change, no refusal after refusal.
        if (this.resyncWanted && !this.gone) {
          this.resyncWanted = false;
          void this.sync();
        } else if (answered && !refused && this.pending.length > 0) void this.pump();
      });
    return this.syncing;
  }

  /** False when there was no answer to go on with. */
  private async syncOnce(): Promise<boolean> {
    const id = this.documentId;
    if (!id || this.gone) return false;
    let answer: PageSyncAnswer;
    try {
      answer = await api.post<PageSyncAnswer>(`${pagePath(id)}/sync`, {
        lineage: this.lineage,
        sv: this.lineage ? toBase64(Y.encodeStateVector(this.doc)) : '',
      });
    } catch (error) {
      const outcome = sendOutcome(error);
      const account = currentAccount();
      if (account && isGone(error)) {
        await this.lose(account, id, error.status === 404);
        return false;
      }
      if (outcome !== 'signedOut') this.showKept();
      this.set(outcome === 'signedOut' ? 'signedOut' : 'offline');
      if (outcome === 'refused') this.options.onRefused((error as Error).message);
      else if (outcome !== 'signedOut') {
        window.clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => void this.sync(), RECONNECT_MS);
      }
      return false;
    }
    if (this.gone) return false;
    if (answer.schema !== PAGE_SCHEMA_VERSION) {
      this.outdated = true;
      this.options.onRefused(
        t('{{productName}} wurde erneuert. Lade die Seite neu, um weiterzuschreiben.', {
          productName: PRODUCT_NAME,
        }),
      );
    }
    const update = fromBase64(answer.update);
    const first = !this.ready;
    if (this.lineage !== null && (answer.reset || this.lineage !== answer.lineage)) {
      this.replace(answer.lineage, update);
    } else {
      // The first answer: into the empty document the editor is not yet bound to.
      Y.applyUpdate(this.doc, update, REMOTE);
      this.lineage = answer.lineage;
    }
    for (const early of this.early.splice(0)) {
      if (early.lineage === this.lineage) Y.applyUpdate(this.doc, early.update, REMOTE);
    }
    // The others' carets as they are now, not only once they move.
    if (answer.awareness)
      applyAwarenessUpdate(this.awareness, fromBase64(answer.awareness), REMOTE);
    this.ready = true;
    if (first) this.options.onDoc();
    // What the server lacks (typed while away): sent as one update.
    // Compared by state vector: an update always carries every deletion, so it is never empty.
    // Deletions alone stay in `pending` until sent.
    // Kept unsent from before, `pending` was not: a deletion alone shows in the documents.
    if (
      this.canSend &&
      (aheadOf(this.doc, fromBase64(answer.sv)) ||
        (this.leftUnsent && deletedMore(this.doc, update)))
    ) {
      this.pending = [Y.encodeStateAsUpdate(this.doc, fromBase64(answer.sv))];
    }
    this.leftUnsent = false;
    void this.keep();
    // Sent once this sync is done (`sync`).
    if (this.pending.length === 0 && !this.sending) this.markUnsent(false);
    if (this.pending.length === 0 && this.state !== 'signedOut') this.set('saved');
    this.sendAwarenessSoon();
    return true;
  }

  private updateBody(update: Uint8Array) {
    return { lineage: this.lineage, update: toBase64(update), client: this.doc.clientID };
  }

  private async pump() {
    const id = this.documentId;
    if (!id || this.coming || this.sending || this.gone || !this.ready || this.syncing) return;
    if (this.pending.length === 0 || !this.canSend || !this.lineage) return;
    this.sending = true;
    const update = Y.mergeUpdates(this.pending);
    this.pending = [];
    try {
      await send(`${pagePath(id)}/update`, this.updateBody(update));
      this.tries = 0;
    } catch (error) {
      this.sending = false;
      this.tries += 1;
      const code = (error as { code?: unknown }).code;
      if (code === 'page_reset') {
        // The server's document is another one now: take it (what was typed here is in neither).
        void this.sync();
        return;
      }
      const outcome = sendOutcome(error, this.tries);
      if (outcome === 'refused') {
        // Gone: the sync after it says so, and where what was typed is now (`lose`).
        if (!(error instanceof ApiError && error.status === 404))
          this.options.onRefused((error as Error).message);
        // What the server has is what counts: read anew (what was typed here is undone there).
        this.tries = 0;
        this.refused = true;
        void this.sync();
        return;
      }
      this.pending.unshift(update);
      this.set(outcome === 'signedOut' ? 'signedOut' : 'offline');
      if (outcome !== 'signedOut') {
        window.clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => void this.pump(), retryDelay(this.tries));
      }
      return;
    }
    this.sending = false;
    if (this.pending.length > 0) void this.pump();
    else {
      // Left meanwhile: what went last is told as it left (`dispose`).
      if (!this.gone) this.markUnsent(false);
      this.set('saved');
    }
  }

  private sendAwarenessSoon() {
    const id = this.documentId;
    if (!id || !this.canSend || !this.ready || this.awarenessTimer || this.gone) return;
    if (this.coming) return;
    this.awarenessTimer = window.setTimeout(() => {
      this.awarenessTimer = 0;
      if (this.gone) return;
      const update = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
      void send(`${pagePath(id)}/awareness`, { update: toBase64(update), tab: this.tab }).catch(
        () => {},
      );
    }, AWARENESS_MS);
  }

  private set(state: PageSyncState) {
    if (state === this.state) return;
    this.state = state;
    this.options.onState(state);
  }
}

/** Deleted, or not one's to see or change any more. */
const isGone = (error: unknown): error is ApiError =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);

/** The document has something the server's (state vector `sv`) lacks. */
function aheadOf(doc: Y.Doc, sv: Uint8Array): boolean {
  const theirs = Y.decodeStateVector(sv);
  for (const [client, clock] of Y.decodeStateVector(Y.encodeStateVector(doc))) {
    if (clock > (theirs.get(client) ?? 0)) return true;
  }
  return false;
}

/**
 * Something is deleted in the document that is not on the server: its answer (`theirs`, applied
 * already) names every deletion it knows, whatever was asked for.
 */
function deletedMore(doc: Y.Doc, theirs: Uint8Array): boolean {
  const none = new Map<number, number>();
  return !Y.equalSnapshots(
    Y.createSnapshot(Y.createDeleteSetFromStructStore(doc.store), none),
    Y.createSnapshot(Y.decodeUpdate(theirs).ds, none),
  );
}

let sendingKept = false;
let askedAgain = false;

/**
 * What was typed into pages not open any more and never reached the server goes now, page by page
 * (the app started, the connection is back). Out of reach still: kept for the next time.
 */
export async function sendKeptPages(): Promise<void> {
  // The connection back while a round without it is not through yet: another one after it.
  askedAgain = true;
  if (sendingKept) return;
  sendingKept = true;
  try {
    while (askedAgain) {
      askedAgain = false;
      const account = signedInAs();
      if (!account) return;
      for (const id of unsentPages(account)) await sendKeptPage(account, id);
    }
  } finally {
    sendingKept = false;
  }
}

async function sendKeptPage(account: string, id: string): Promise<void> {
  const kept = keptPage(account, id);
  // One open here sends its own.
  if (!kept || openPages.has(id)) return;
  const doc = new Y.Doc();
  const store = await openPageStore(account, id, kept.lineage, doc);
  if (!store) return doc.destroy();
  try {
    if (isToBring(kept) && !(await bringPage(account, id, kept.lineage, doc))) return;
    const answer = await api.post<PageSyncAnswer>(`${pagePath(id)}/sync`, {
      lineage: kept.lineage,
      sv: toBase64(Y.encodeStateVector(doc)),
    });
    if (openPages.has(id) || answer.schema !== PAGE_SCHEMA_VERSION) return;
    // The server's document is another one now: this one belongs nowhere.
    if (answer.reset) return dropKeptPage(account, id);
    const update = fromBase64(answer.update);
    const sv = fromBase64(answer.sv);
    Y.applyUpdate(doc, update);
    if (aheadOf(doc, sv) || deletedMore(doc, update))
      await send(`${pagePath(id)}/update`, {
        lineage: kept.lineage,
        update: toBase64(Y.encodeStateAsUpdate(doc, sv)),
        client: doc.clientID,
      });
    // Opened meanwhile, it says itself what waits.
    const now = keptPage(account, id);
    if (now && !openPages.has(id)) setKeptPage(account, id, { ...now, unsent: false });
  } catch (error) {
    // One made here that found no place yet waits on; else there is nothing to send it to: a note.
    if (!isGone(error) || openPages.has(id) || isToBring(keptPage(account, id))) return;
    const note = await keepAsNote(account, id, doc, error.status === 404);
    if (note) await sendKeptPage(account, note);
  } finally {
    // Its database is closed with it.
    doc.destroy();
  }
}
