import type { Author, AuthorColor } from '@slider/shared';
import {
  fromBase64,
  PAGE_SCHEMA_VERSION,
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
import { api, apiRequest } from '@/lib/api-client';
import { documentLiveUrl } from '@/lib/api/writer';
import { retryDelay, sendOutcome } from '@/lib/outbox';
import { penBusy, subscribePen } from './pen';
import { PRODUCT_NAME } from '@slider/shared';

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

export interface PageCollabOptions {
  /** May type: only then is anything sent (one's caret too). */
  canEdit: boolean;
  me: PageUser | null;
  onState: (state: PageSyncState) => void;
  onRefused: (message: string) => void;
  /** The document was replaced (first loaded, or the server's taken over): show this one. */
  onDoc: () => void;
  /** An event of the document's stream the page itself handles (`comments`). */
  onEvent?: (event: { type: string }) => void;
}

type LiveEvent =
  | { type: 'page-update'; lineage: string; update: string; client: number }
  | { type: 'page-awareness'; update: string }
  | { type: 'page-refused'; message: string }
  | { type: 'people'; people: Author[] }
  | { type: string };

/** Updates from the server, and one's own state put in again: never sent back. */
export const REMOTE = Symbol('page-remote');

const SEND_MS = 40;
const AWARENESS_MS = 250;
const RECONNECT_MS = 3000;

const pagePath = (id: string) => `/documents/${encodeURIComponent(id)}/page`;

/** A post that outlives the tab when it is small enough for the browser to keep it going. */
const KEEPALIVE_CHARS = 60_000;
const send = (path: string, body: Record<string, unknown>) =>
  apiRequest<void>(path, {
    method: 'POST',
    body,
    keepalive: JSON.stringify(body).length < KEEPALIVE_CHARS,
  });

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
    if (!documentId) this.ready = true;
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
      if (stream.readyState !== EventSource.CLOSED || this.gone) return;
      this.set('offline');
      this.reconnect = window.setTimeout(() => this.start(), RECONNECT_MS);
    });
  }

  /**
   * The page got its file (a Startseite typed in before): its document goes to the server as the
   * page's (`page/adopt`), then on as any page open. Refused (someone else's got there first):
   * the server's is taken.
   */
  async adopt(documentId: string) {
    if (this.documentId) return;
    this.documentId = documentId;
    try {
      await api.post<void>(`${pagePath(documentId)}/adopt`, {
        lineage: this.lineage,
        state: toBase64(Y.encodeStateAsUpdate(this.doc)),
      });
    } catch {
      // Another document was there first: the sync takes it (another lineage).
    }
    this.pending = [];
    this.start();
  }

  /** What is typed goes now – and one's caret goes away – as the page closes. */
  dispose() {
    this.gone = true;
    this.offPen();
    window.clearTimeout(this.sendTimer);
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.reconnect);
    window.clearTimeout(this.awarenessTimer);
    this.source?.close();
    if (this.documentId && this.canSend && this.pending.length > 0 && this.lineage) {
      // Sent as the page leaves, without waiting for an answer.
      void send(
        `${pagePath(this.documentId)}/update`,
        this.updateBody(Y.mergeUpdates(this.pending)),
      ).catch(() => {});
    }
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
      if (origin === REMOTE || !this.canSend) return;
      this.pending.push(update);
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
    } else {
      this.options.onEvent?.(event);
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
        `${PRODUCT_NAME} wurde erneuert. Lade die Seite neu, um weiterzuschreiben.`,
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
    if (this.canSend && aheadOf(this.doc, fromBase64(answer.sv))) {
      this.pending = [Y.encodeStateAsUpdate(this.doc, fromBase64(answer.sv))];
    }
    // Sent once this sync is done (`sync`).
    if (this.pending.length === 0 && this.state !== 'signedOut') this.set('saved');
    this.sendAwarenessSoon();
    return true;
  }

  private updateBody(update: Uint8Array) {
    return { lineage: this.lineage, update: toBase64(update), client: this.doc.clientID };
  }

  private async pump() {
    const id = this.documentId;
    if (!id || this.sending || this.gone || !this.ready || this.syncing) return;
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
    else this.set('saved');
  }

  private sendAwarenessSoon() {
    const id = this.documentId;
    if (!id || !this.canSend || !this.ready || this.awarenessTimer || this.gone) return;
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

/** The document has something the server's (state vector `sv`) lacks. */
function aheadOf(doc: Y.Doc, sv: Uint8Array): boolean {
  const theirs = Y.decodeStateVector(sv);
  for (const [client, clock] of Y.decodeStateVector(Y.encodeStateVector(doc))) {
    if (clock > (theirs.get(client) ?? 0)) return true;
  }
  return false;
}
