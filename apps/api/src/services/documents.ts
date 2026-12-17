import { createHash } from 'node:crypto';
import { and, eq, inArray, isNotNull, lt, max } from 'drizzle-orm';
import { blankOdt, MarkdownDocument, OdtDocument, OdtError } from '@slider/odt';
import {
  cloudAccessAtLeast,
  cloudNameSchema,
  isWriterMarkdown,
  movedAnchor,
  WRITER_EXTENSION,
  WRITER_MARKDOWN_MIME,
  WRITER_MIME,
  WRITER_OPENS,
  writerText,
  type Author,
  type CloudAccess,
  type CloudNode,
  type CreateWriterDocumentInput,
  type WriterBlock,
  type WriterContent,
  type WriterDocument,
  type WriterEditInput,
  type WriterEditResult,
  type WriterOpened,
  type WriterPresence,
  type WriterTools,
  type WriterParagraphBlock,
  type WriterStep,
  type StockOrientation,
  type StockPhoto,
} from '@slider/shared';
import { advisoryXactLock } from '../db/client';
import {
  cloudNodes,
  cloudVersions,
  documentComments,
  documentEdits,
  documents,
  type CloudNodeRow,
  type CloudVersionRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, fileTooLarge, forbidden, notFound } from '../http/errors';
import { blobKeys } from '../storage/blob-storage';
import { deleteBlobs, storageBlobs } from './blob-deletions';
import { isDeckKey } from './cloud/blobs';
import {
  cloudContext,
  looksOnly,
  loadNode,
  nodeDto,
  recordEvent,
  storeUpload,
  toNodeDtos,
  touchRecent,
  type CloudCtx,
  type CloudDeps,
  type LoadedNode,
} from './cloud';
import { takesImageReferences } from './ai-providers';
import { workspaceImageConnection } from './integration-keys';
import { photosForGrid, photoSource } from './stock-photos';
import { atLeast } from './workspaces/roles';

/*
 * Writer's documents. A document is a text file (.odt) lying in Cloud: where it lies, who may
 * open it, its versions and its trash are Cloud's (`services/cloud`). Here: reading it as
 * paragraphs, writing steps into it (each a new version of the file – a stretch of typing one
 * version, not one per keystroke), its pictures, and the comments on it.
 */

export type DocumentDeps = CloudDeps;

/** A text without a byte-order mark and control characters (but tab and line breaks). */
const documentNotFound = () => notFound('Dieses Dokument gibt es nicht (mehr).');
/** The largest text file opened here: it is read whole for every step. */
const MAX_DOCUMENT_FILE_BYTES = 60 * 1024 ** 2;
/** Typing by one person within this long is one version of the file. */
export const DRAFT_WINDOW_MS = 10 * 60_000;
const EDIT_MEMORY_MS = 24 * 60 * 60_000;

// ── Who has it open ─────────────────────────────────────────────────────────

export type DocumentEvent =
  | { type: 'step'; step: WriterStep }
  /** The comments changed, or what the AI does under them: read them again. */
  | { type: 'comments' }
  /** An earlier version was brought back (`restoreVersion`): read the document anew. */
  | { type: 'restored' }
  /** A diagram was saved (`services/diagrams.ts`): joined into what is open, but by who saved it. */
  | { type: 'diagram'; versionId: string; clientId: string }
  /** Where someone's caret stands now (`POST …/presence`); gone with them from `people`. */
  | { type: 'cursor'; author: Author; sel: WriterPresence['sel'] }
  | { type: 'people'; people: Author[] }
  /** Typed into an open page (`page-live.ts`): a Yjs update of its lineage, base64. */
  | { type: 'page-update'; lineage: string; update: string; client: number }
  /** Where someone is in an open page (y-protocols awareness, base64). */
  | { type: 'page-awareness'; update: string }
  /** The page's file could not be written (storage full, rights gone): said to who has it open. */
  | { type: 'page-refused'; message: string };

interface Listener {
  author: Author;
  send: (event: DocumentEvent) => void;
}

/** The open documents of this server and who listens to each. */
export class DocumentLive {
  private readonly rooms = new Map<string, Set<Listener>>();
  /** Who hears every document's events without being in its room (the open pages, `page-live.ts`). */
  private readonly watchers = new Set<(documentId: string, event: DocumentEvent) => void>();

  watch(watcher: (documentId: string, event: DocumentEvent) => void): () => void {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  }

  join(documentId: string, author: Author, send: Listener['send']): () => void {
    const listener = { author, send };
    const room = this.rooms.get(documentId) ?? new Set<Listener>();
    this.rooms.set(documentId, room);
    room.add(listener);
    this.people(documentId);
    return () => {
      room.delete(listener);
      if (room.size === 0) this.rooms.delete(documentId);
      else this.people(documentId);
    };
  }

  publish(documentId: string, event: DocumentEvent): void {
    for (const watcher of this.watchers) {
      try {
        watcher(documentId, event);
      } catch {
        // A watcher's trouble is its own.
      }
    }
    for (const listener of this.rooms.get(documentId) ?? []) {
      try {
        listener.send(event);
      } catch {
        // A stream that is gone leaves by itself.
      }
    }
  }

  private people(documentId: string): void {
    const seen = new Map<string, Author>();
    for (const listener of this.rooms.get(documentId) ?? []) {
      seen.set(listener.author.id, listener.author);
    }
    this.publish(documentId, { type: 'people', people: [...seen.values()] });
  }
}

// ── Reading ─────────────────────────────────────────────────────────────────

const isDocument = (node: Pick<CloudNodeRow, 'kind' | 'extension'>) =>
  node.kind === 'file' && node.extension !== null && WRITER_OPENS.includes(node.extension);

export const titleOf = (name: string) => name.replace(/\.(odt|md|markdown)$/i, '');

/** A text document or a Markdown file, as Writer reads and writes it. */
type TextFile = OdtDocument | MarkdownDocument;

async function loadDocument(
  deps: DocumentDeps,
  userId: string,
  documentId: string,
  min: CloudAccess = 'view',
  options: { deleted?: boolean } = {},
): Promise<LoadedNode> {
  const loaded = await loadNode(deps, userId, documentId, min, options).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) throw documentNotFound();
    throw error;
  });
  if (!isDocument(loaded.node)) throw documentNotFound();
  return loaded;
}

async function currentVersion(deps: DocumentDeps, node: CloudNodeRow): Promise<CloudVersionRow> {
  const [version] = node.currentVersionId
    ? await deps.db.select().from(cloudVersions).where(eq(cloudVersions.id, node.currentVersionId))
    : [];
  if (!version) throw documentNotFound();
  if (isDeckKey(version.storageKey)) throw documentNotFound();
  if (version.sizeBytes > MAX_DOCUMENT_FILE_BYTES) {
    throw badRequest('Dieses Dokument ist zu groß, um es hier zu öffnen.');
  }
  return version;
}

/** Where the ids of a Markdown version's lines lie: beside its bytes, gone with them. */
const lineIdsKey = (version: Pick<CloudVersionRow, 'storageKey'>) =>
  `${version.storageKey}.ids.json`;

async function openFile(
  deps: DocumentDeps,
  node: Pick<CloudNodeRow, 'name'>,
  version: CloudVersionRow,
): Promise<TextFile> {
  const bytes = await deps.storage.get(version.storageKey);
  if (!bytes) throw documentNotFound();
  try {
    if (isWriterMarkdown(node.name)) {
      const ids = await deps.storage.get(lineIdsKey(version)).catch(() => null);
      let known: string[] | null = null;
      try {
        known = ids ? (JSON.parse(new TextDecoder().decode(ids)) as string[]) : null;
      } catch {
        // Unreadable: the lines are counted.
      }
      return MarkdownDocument.open(bytes, Array.isArray(known) ? known : null);
    }
    return await OdtDocument.open(bytes);
  } catch (error) {
    if (error instanceof OdtError) {
      throw badRequest('Dieses Dokument lässt sich nicht lesen. Die Datei ist beschädigt.');
    }
    throw error;
  }
}

const placeOf = (node: CloudNode): string => {
  const location = node.location;
  if (!location) return '';
  return [location.areaName ?? 'Meine Dateien', ...location.folders.map((folder) => folder.name)]
    .filter(Boolean)
    .join(' / ');
};

async function commentCounts(
  deps: DocumentDeps,
  ids: readonly string[],
): Promise<Map<string, { open: number; all: number }>> {
  const counts = new Map<string, { open: number; all: number }>();
  if (ids.length === 0) return counts;
  for (let at = 0; at < ids.length; at += 500) {
    const rows = await deps.db
      .select({
        documentId: documentComments.documentId,
        parentId: documentComments.parentId,
        status: documentComments.status,
      })
      .from(documentComments)
      .where(inArray(documentComments.documentId, ids.slice(at, at + 500)));
    for (const row of rows) {
      const count = counts.get(row.documentId) ?? { open: 0, all: 0 };
      count.all += 1;
      // A thread is open or done; its answers follow it.
      if (!row.parentId && row.status === 'open') count.open += 1;
      counts.set(row.documentId, count);
    }
  }
  return counts;
}

function toDocument(
  ctx: CloudCtx,
  node: CloudNode,
  counts: ReadonlyMap<string, { open: number; all: number }>,
): WriterDocument {
  const count = counts.get(node.id);
  const trashed = node.deleted !== null;
  return {
    id: node.id,
    workspaceId: node.workspaceId,
    title: titleOf(node.name),
    fileName: node.name,
    place: placeOf(node),
    sizeBytes: node.sizeBytes,
    hasThumbnail: node.thumbnail,
    versionId: node.versionId,
    openComments: count?.open ?? 0,
    comments: count?.all ?? 0,
    updatedBy: node.updatedBy,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    deletedAt: node.deleted?.at ?? null,
    permissions: {
      canEdit: !trashed && cloudAccessAtLeast(node.access, 'edit'),
      canComment: !trashed && atLeast(ctx.role, 'reviewer'),
      canManage: cloudAccessAtLeast(node.access, 'manage'),
    },
  };
}

async function documentDto(
  deps: DocumentDeps,
  ctx: CloudCtx,
  row: CloudNodeRow,
  access?: CloudAccess,
): Promise<WriterDocument> {
  const [withPlace] = await toNodeDtos(deps, ctx, [row], {
    access: () => access ?? 'view',
    location: true,
    trashed: Boolean(row.deletedAt),
  });
  const node = withPlace ?? (await nodeDto(deps, ctx, row, access));
  return toDocument(ctx, node, await commentCounts(deps, [row.id]));
}

async function* once(bytes: Uint8Array): AsyncGenerator<Uint8Array> {
  yield bytes;
}

/**
 * Where a new file goes: a folder or an area's top when made from inside one, else its maker's
 * own files („Meine Dateien“) – there only they see it until they move or share it.
 */
export interface NewFilePlace {
  parentId?: string;
  areaId?: string;
}

async function store(
  deps: DocumentDeps,
  userId: string,
  workspaceId: string,
  name: string,
  bytes: Uint8Array,
  place: NewFilePlace = {},
  mimeType = WRITER_MIME,
): Promise<WriterDocument> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  if (!place.parentId && !place.areaId && looksOnly(ctx.role)) {
    throw forbidden('Neue Dokumente legen Mitglieder und Admins des Workspace an.');
  }
  const result = await storeUpload(
    deps,
    userId,
    workspaceId,
    { name: cloudNameSchema.parse(name), keepBoth: true, ...place },
    { data: once(bytes), size: bytes.byteLength, mimeType },
  );
  const [row] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, result.node.id));
  if (!row) throw documentNotFound();
  return documentDto(deps, ctx, row, result.node.access);
}

export async function createDocument(
  deps: DocumentDeps,
  userId: string,
  input: CreateWriterDocumentInput,
  place: NewFilePlace = {},
): Promise<WriterDocument> {
  const title = input.title ?? 'Neues Dokument';
  const bytes = await blankOdt(deps.clock.now(), { title, template: input.template ?? 'plain' });
  return store(deps, userId, input.workspaceId, `${title}.${WRITER_EXTENSION}`, bytes, place);
}

async function seqOf(deps: DocumentDeps, documentId: string): Promise<number> {
  const [row] = await deps.db.select().from(documents).where(eq(documents.nodeId, documentId));
  return row?.editSeq ?? 0;
}

function contentOf(file: TextFile, seq: number, versionId: string): WriterContent {
  return { seq, versionId, page: file.page(), formats: file.formats(), blocks: file.blocks() };
}

export async function openDocument(
  deps: DocumentDeps,
  userId: string,
  documentId: string,
): Promise<WriterOpened> {
  const { node, ctx, access } = await loadDocument(deps, userId, documentId);
  const version = await currentVersion(deps, node);
  const file = await openFile(deps, node, version);
  await touchRecent(deps.db, userId, node.id, deps.clock.now());
  return {
    document: await documentDto(deps, ctx, node, access),
    content: contentOf(file, await seqOf(deps, node.id), version.id),
  };
}

/** A deleted document's card still needs its name. */
export async function documentOf(
  deps: DocumentDeps,
  userId: string,
  documentId: string,
): Promise<WriterDocument> {
  const { node, ctx, access } = await loadDocument(deps, userId, documentId);
  return documentDto(deps, ctx, node, access);
}

/** A page's file as its lines (ids and text) – for an open page (`page-live.ts`), unchecked. */
export async function pageFileLines(
  deps: DocumentDeps,
  documentId: string,
): Promise<{ workspaceId: string; versionId: string; lines: { id: string; text: string }[] }> {
  const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, documentId));
  if (!node || node.deletedAt || !isDocument(node) || !isWriterMarkdown(node.name)) {
    throw documentNotFound();
  }
  const version = await currentVersion(deps, node);
  const file = await openFile(deps, node, version);
  const lines = paragraphsOf(file.blocks()).map((block) => ({
    id: block.id,
    text: block.runs.map((run) => run.text).join(''),
  }));
  return { workspaceId: node.workspaceId, versionId: version.id, lines };
}

/** The version a page's file is at now (to see it changed while open), `null` once gone. */
export async function pageFileVersion(
  deps: DocumentDeps,
  documentId: string,
): Promise<string | null> {
  const [node] = await deps.db
    .select({ currentVersionId: cloudNodes.currentVersionId, deletedAt: cloudNodes.deletedAt })
    .from(cloudNodes)
    .where(eq(cloudNodes.id, documentId));
  return node && !node.deletedAt ? node.currentVersionId : null;
}

// ── Writing ─────────────────────────────────────────────────────────────────

/** One step at a time per document in this process; the database lock covers other processes. */
const queues = new Map<string, Promise<unknown>>();
function inLine<T>(documentId: string, work: () => Promise<T>): Promise<T> {
  const before = queues.get(documentId) ?? Promise.resolve();
  const run = before.then(work, work);
  const tail = run.catch(() => {});
  queues.set(documentId, tail);
  void tail.then(() => {
    if (queues.get(documentId) === tail) queues.delete(documentId);
  });
  return run;
}

const paragraphsOf = (blocks: readonly WriterBlock[]): WriterParagraphBlock[] =>
  blocks.flatMap((block) =>
    block.type === 'paragraph'
      ? [block]
      : block.rows.flatMap((row) => row.flatMap((cell) => cell.blocks)),
  );

class ChangedMeanwhile extends Error {}

/** The file is no longer the version the steps were made on (`EditOptions.on`). */
export class FileMovedOn extends Error {}

export interface EditOptions {
  /** A version of its own (the AI's change): not typed on into, not typing on from. */
  apart?: boolean;
  /**
   * Only onto this version (an open page's steps, made on its lines): another one meanwhile is
   * refused with `FileMovedOn`, not written onto.
   */
  on?: string;
  /**
   * Typed together (an open page, `page-live.ts`): whoever types on goes on in the version of the
   * moment before, though another typed it – not a version per person changing turns.
   */
  together?: boolean;
}

/**
 * Writes a step into the document: its operations into the file as it is now, the result as
 * the file's next version. Whoever has it open hears the step (`live`).
 */
export function editDocument(
  deps: DocumentDeps,
  live: DocumentLive,
  userId: string,
  documentId: string,
  input: WriterEditInput,
  options: EditOptions = {},
): Promise<WriterEditResult> {
  return inLine(documentId, async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await editOnce(deps, live, userId, documentId, input, options);
      } catch (error) {
        // A version came in from elsewhere while this one was made: once more, on that one.
        if (!(error instanceof ChangedMeanwhile) || attempt >= 3) throw error;
      }
    }
  });
}

async function editOnce(
  deps: DocumentDeps,
  live: DocumentLive,
  userId: string,
  documentId: string,
  input: WriterEditInput,
  options: EditOptions,
): Promise<WriterEditResult> {
  const { node } = await loadDocument(deps, userId, documentId, 'edit');
  const [sent] = await deps.db
    .select()
    .from(documentEdits)
    .where(
      and(
        eq(documentEdits.documentId, node.id),
        eq(documentEdits.clientEditId, input.clientEditId),
      ),
    );
  if (sent) return { seq: sent.seq, versionId: node.currentVersionId, dropped: sent.dropped };

  const version = await currentVersion(deps, node);
  if (options.on !== undefined && version.id !== options.on) throw new FileMovedOn();
  const file = await openFile(deps, node, version);
  const mimeType = file instanceof MarkdownDocument ? WRITER_MARKDOWN_MIME : WRITER_MIME;
  // Comments stand at stretches of paragraphs: what is typed before one moves it along.
  const touched = new Set(
    input.operations.flatMap((op) => (op.type === 'setParagraph' ? [op.id] : [])),
  );
  const anchored = touched.size
    ? (
        await deps.db
          .select()
          .from(documentComments)
          .where(and(eq(documentComments.documentId, node.id), isNotNull(documentComments.anchor)))
      ).filter(
        (row) =>
          row.anchor &&
          (touched.has(row.anchor.paragraphId) ||
            (row.anchor.to !== undefined && touched.has(row.anchor.to.paragraphId))),
      )
    : [];
  const textBefore = new Map<string, string>();
  if (anchored.length > 0) {
    for (const block of paragraphsOf(file.blocks())) {
      if (touched.has(block.id)) textBefore.set(block.id, writerText(block));
    }
  }

  let dropped: number[];
  try {
    dropped = file.apply(input.operations);
  } catch (error) {
    if (error instanceof OdtError) throw badRequest(error.message);
    throw error;
  }
  const now = deps.clock.now();
  const applied = input.operations.filter((_, index) => !dropped.includes(index));

  if (!file.changed) {
    const seq = await seqOf(deps, node.id);
    return { seq, versionId: version.id, dropped };
  }

  const bytes = await file.toBytes();
  if (bytes.byteLength > MAX_DOCUMENT_FILE_BYTES) throw fileTooLarge(MAX_DOCUMENT_FILE_BYTES);
  const versionId = crypto.randomUUID();
  const key = blobKeys.cloudVersion(node.workspaceId, node.id, versionId);
  await deps.storage.put(key, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  // A Markdown file's lines keep their ids beside it: the next step names them so.
  const idsKey = file instanceof MarkdownDocument ? lineIdsKey({ storageKey: key }) : null;
  if (idsKey && file instanceof MarkdownDocument) {
    await deps.storage.put(idsKey, new TextEncoder().encode(JSON.stringify(file.ids())));
  }

  let outcome: { seq: number; replaced: CloudVersionRow | null; row: CloudNodeRow };
  try {
    outcome = await deps.db.transaction(async (tx) => {
      await advisoryXactLock(tx, `document:${node.id}`);
      const [fresh] = await tx.select().from(cloudNodes).where(eq(cloudNodes.id, node.id));
      if (!fresh || fresh.deletedAt) throw documentNotFound();
      if (fresh.currentVersionId !== version.id) throw new ChangedMeanwhile();
      const [state] = await tx.select().from(documents).where(eq(documents.nodeId, node.id));
      // Typing on: the version made a moment ago by the same person is replaced, not kept.
      const typingOn =
        !options.apart &&
        state?.draftVersionId === version.id &&
        (state.draftBy === userId || options.together === true) &&
        state.draftAt !== null &&
        now.getTime() - state.draftAt.getTime() < DRAFT_WINDOW_MS &&
        version.label === null &&
        version.restoredFrom === null;
      let number = version.number;
      if (typingOn) await tx.delete(cloudVersions).where(eq(cloudVersions.id, version.id));
      else {
        const [last] = await tx
          .select({ number: max(cloudVersions.number) })
          .from(cloudVersions)
          .where(eq(cloudVersions.nodeId, node.id));
        number = (last?.number ?? 0) + 1;
      }
      await tx.insert(cloudVersions).values({
        id: versionId,
        nodeId: node.id,
        workspaceId: node.workspaceId,
        number,
        storageKey: key,
        sizeBytes: bytes.byteLength,
        sha256,
        mimeType,
        createdBy: userId,
        createdAt: now,
      });
      const [row] = await tx
        .update(cloudNodes)
        .set({
          sizeBytes: bytes.byteLength,
          mimeType,
          currentVersionId: versionId,
          versionCount: fresh.versionCount + (typingOn ? 0 : 1),
          thumbnail: 'none',
          updatedAt: now,
          updatedBy: userId,
        })
        .where(eq(cloudNodes.id, node.id))
        .returning();
      if (!row) throw new Error('Document update returned nothing');
      const seq = (state?.editSeq ?? 0) + 1;
      const draft = {
        editSeq: seq,
        draftVersionId: options.apart ? null : versionId,
        draftBy: userId,
        draftAt: typingOn ? state.draftAt : now,
      };
      await tx
        .insert(documents)
        .values({ nodeId: node.id, ...draft })
        .onConflictDoUpdate({ target: documents.nodeId, set: draft });
      await tx.insert(documentEdits).values({
        id: crypto.randomUUID(),
        documentId: node.id,
        clientEditId: input.clientEditId,
        seq,
        dropped,
        createdAt: now,
      });
      if (anchored.length > 0) {
        const textAfter = new Map<string, string>();
        for (const op of applied) {
          if (op.type === 'setParagraph') textAfter.set(op.id, writerText(op.paragraph));
        }
        for (const comment of anchored) {
          const anchor = comment.anchor;
          if (!anchor) continue;
          const moved = movedAnchor(anchor, (paragraphId) => {
            const before = textBefore.get(paragraphId);
            const after = textAfter.get(paragraphId);
            return before === undefined || after === undefined ? undefined : { before, after };
          });
          if (moved === anchor) continue;
          await tx
            .update(documentComments)
            .set({ anchor: moved })
            .where(eq(documentComments.id, comment.id));
        }
      }
      return { seq, replaced: typingOn ? version : null, row };
    });
  } catch (error) {
    await deleteBlobs(deps, storageBlobs(idsKey ? [key, idsKey] : [key]));
    throw error;
  }

  if (outcome.replaced) {
    await deleteBlobs(
      deps,
      storageBlobs([
        outcome.replaced.storageKey,
        ...(idsKey ? [lineIdsKey(outcome.replaced)] : []),
        blobKeys.cloudThumbnail(node.workspaceId, node.id, outcome.replaced.id),
        blobKeys.cloudPreview(node.workspaceId, node.id, outcome.replaced.id),
      ]),
    );
  } else {
    await recordEvent(
      deps.db,
      {
        kind: 'version',
        actorId: userId,
        node: outcome.row,
        workspaceId: node.workspaceId,
        name: outcome.row.name,
        detail: `Fassung ${outcome.row.versionCount}`,
      },
      now,
    );
    // Now and then: what was remembered of steps sent long ago goes.
    await deps.db
      .delete(documentEdits)
      .where(
        and(
          eq(documentEdits.documentId, node.id),
          lt(documentEdits.createdAt, new Date(now.getTime() - EDIT_MEMORY_MS)),
        ),
      );
  }
  live.publish(node.id, {
    type: 'step',
    step: {
      seq: outcome.seq,
      versionId,
      operations: applied,
      clientEditId: input.clientEditId,
      authorId: userId,
    },
  });
  if (anchored.length > 0) live.publish(node.id, { type: 'comments' });
  return { seq: outcome.seq, versionId, dropped };
}

// ── Pictures ────────────────────────────────────────────────────────────────

/** A picture of the document, for the page drawn in the browser. */
export async function documentPicture(
  deps: DocumentDeps,
  userId: string,
  documentId: string,
  path: string,
): Promise<{ bytes: Uint8Array; mimeType: string; versionId: string }> {
  const { node } = await loadDocument(deps, userId, documentId);
  const version = await currentVersion(deps, node);
  const file = await openFile(deps, node, version);
  const picture = file instanceof OdtDocument ? await file.picture(path) : null;
  if (!picture) throw notFound('Dieses Bild gibt es nicht.');
  return { ...picture, versionId: version.id };
}

/**
 * `GET /documents/:id/stock/photos` – the workspace's photo service searched (Unsplash, Pexels), as
 * for a slide's picture; without a query, photos at random. For who may edit the document.
 */
export async function searchDocumentPhotos(
  deps: AppDeps,
  userId: string,
  documentId: string,
  query: string,
  orientation: StockOrientation | undefined,
  page = 1,
): Promise<StockPhoto[]> {
  const { node } = await loadDocument(deps, userId, documentId, 'edit');
  // Nothing typed in a workspace without a photo source: nothing to show, no error.
  if (!query.trim() && !(await photoSource(deps, node.workspaceId))) return [];
  return photosForGrid(deps, node.workspaceId, query, orientation, page);
}

/**
 * `GET /documents/:id/tools`: which of the workspace's services the picture panel offers, as a
 * slide's edit state says (`stockPhotos`, `imageGeneration`) – for who may edit.
 */
export async function documentTools(
  deps: AppDeps,
  userId: string,
  documentId: string,
): Promise<WriterTools> {
  const { node } = await loadDocument(deps, userId, documentId, 'edit');
  const [photos, images] = await Promise.all([
    photoSource(deps, node.workspaceId),
    workspaceImageConnection(deps, node.workspaceId),
  ]);
  return {
    stockPhotos: photos !== null,
    photoSource: photos?.provider ?? null,
    imageGeneration: images.connection !== null,
    imageReferences: !!images.connection && takesImageReferences(images.connection),
  };
}
