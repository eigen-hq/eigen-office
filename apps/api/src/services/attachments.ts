import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import {
  attachmentLimit,
  cloudReference,
  isCloudReference,
  isVideoAttachment,
  MAX_ATTACHMENTS,
  type Attachment,
} from '@slider/shared';
import type { Executor } from '../db/client';
import { attachments, cloudNodes, type CloudNodeRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, badRequest } from '../http/errors';
import { blobKeys } from '../storage/blob-storage';
import {
  deleteBlobs,
  noteBlobs,
  storageBlobs,
  type BlobDeletion,
  type BlobDeletionDeps,
} from './blob-deletions';
import { accessOf, cloudContext } from './cloud/context';
import { assertClean } from './malware-scan';
import { requireRole } from './workspaces/roles';

/*
 * Files put on what one writes (see `@slider/shared` attachments): up at once, waiting as the
 * writer's own, taken by what they are on when it is sent – a message, an order to an agent, a
 * question to the AI, a comment, a to-do, an event. What takes them keeps `Attachment`s beside
 * its words; the bytes lie under the workspace and go with it. Any member of the workspace may
 * load a taken one by its id (an unguessable UUID that only those who see the message learn).
 */

const notThere = () => new ApiError(404, 'not_found', 'Diese Datei gibt es nicht mehr.');

/** A file's name as it may stand: no path, no control characters, not too long. */
function fileName(name: string) {
  const bare = name.split(/[\\/]/).pop() ?? '';
  return (
    bare
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 200) || 'Datei'
  );
}

const asAttachment = (row: { id: string; name: string; type: string; size: number }) => ({
  id: row.id,
  name: row.name,
  type: row.type,
  size: row.size,
});

/** A Cloud file or folder pointed to from a message – no bytes of its own. */
export const asReference = (node: CloudNodeRow): Attachment => cloudReference(node);

/** Cloud files and folders of the workspace by their ids, those the writer may see, as references. */
async function cloudReferences(
  db: Executor,
  now: Date,
  userId: string,
  workspaceId: string,
  ids: readonly string[],
): Promise<Attachment[]> {
  if (ids.length === 0) return [];
  const nodes = await db
    .select()
    .from(cloudNodes)
    .where(
      and(
        inArray(cloudNodes.id, [...ids]),
        eq(cloudNodes.workspaceId, workspaceId),
        isNull(cloudNodes.deletedAt),
      ),
    );
  if (nodes.length === 0) return [];
  const ctx = await cloudContext(db, workspaceId, userId);
  const seen: Attachment[] = [];
  for (const node of nodes) {
    if ((await accessOf(db, ctx, node, now)).access) seen.push(asReference(node));
  }
  return seen;
}

/** Puts a file up for something being written in the workspace – it waits, the writer's own. */
export async function uploadAttachment(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  file: { name: string; type: string; bytes: Uint8Array },
): Promise<Attachment> {
  await requireRole(deps.db, workspaceId, userId);
  if (file.bytes.byteLength === 0) throw badRequest('Diese Datei ist leer.');
  if (file.bytes.byteLength > attachmentLimit(file.type)) {
    throw badRequest(
      isVideoAttachment(file.type)
        ? 'Dieses Video ist zu groß – höchstens 200 MB.'
        : 'Diese Datei ist zu groß – höchstens 25 MB je Datei.',
    );
  }
  const id = crypto.randomUUID();
  const key = `${blobKeys.workspacePrefix(workspaceId)}attachments/${id}`;
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream';
  const name = fileName(file.name);
  await assertClean(deps, userId, name, file.bytes);
  await deps.storage.put(key, file.bytes);
  try {
    await deps.db.transaction(async (tx) => {
      await tx.insert(attachments).values({
        id,
        workspaceId,
        userId,
        name,
        type,
        size: file.bytes.byteLength,
        key,
        createdAt: deps.clock.now(),
      });
    });
  } catch (error) {
    await deleteBlobs(deps, storageBlobs([key]));
    throw error;
  }
  return { id, name, type, size: file.bytes.byteLength };
}

/** Where a sent document's pages lie, drawn for its preview (`attachment-pages.ts`). */
export const pagesPrefix = (key: string) => `${key}.pages/`;

/** What was once read out of a video or voice message lies beside it: deleted with it. */
const VIDEO_DIGEST_SUFFIX = '.digest';

/**
 * A file's blobs: its bytes, an older video's digest beside them and a document's pages as drawn
 * for its preview (`attachment-pages.ts`).
 */
const attachmentBlobs = (keys: readonly string[]): BlobDeletion[] => [
  ...storageBlobs(keys.flatMap((key) => [key, key + VIDEO_DIGEST_SUFFIX])),
  ...keys.map((key) => ({ store: 'storage' as const, key: pagesPrefix(key), prefix: true })),
];

/** Takes a waiting file off again: gone, bytes and all. Taken ones stay (they are a message's). */
export async function dropAttachment(deps: AppDeps, userId: string, id: string): Promise<void> {
  const [gone] = await deps.db
    .delete(attachments)
    .where(and(eq(attachments.id, id), eq(attachments.userId, userId), isNull(attachments.takenAt)))
    .returning({ key: attachments.key });
  if (gone) await deleteBlobs(deps, attachmentBlobs([gone.key]));
}

/**
 * The writer's waiting files, taken for what is being sent – each once, in the order given. An id
 * that is no upload but a Cloud file or folder the writer may see (dragged onto the field) comes
 * back as a reference to it (`nodeId`): nothing is copied. One missing (taken, swept, someone
 * else's, another workspace's, not to be seen): none taken, said so.
 */
export async function claimAttachments(
  db: Executor,
  now: Date,
  userId: string,
  workspaceId: string,
  ids: readonly string[],
): Promise<Attachment[]> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return [];
  if (wanted.length > MAX_ATTACHMENTS) {
    throw badRequest(`Höchstens ${MAX_ATTACHMENTS} Dateien auf einmal.`);
  }
  const taken = await db
    .update(attachments)
    .set({ takenAt: now })
    .where(
      and(
        inArray(attachments.id, wanted),
        eq(attachments.userId, userId),
        eq(attachments.workspaceId, workspaceId),
        isNull(attachments.takenAt),
      ),
    )
    .returning();
  const rest = wanted.filter((id) => !taken.some((one) => one.id === id));
  const pointed = await cloudReferences(db, now, userId, workspaceId, rest);
  if (taken.length + pointed.length !== wanted.length) {
    if (taken.length > 0) {
      await db
        .update(attachments)
        .set({ takenAt: null })
        .where(
          inArray(
            attachments.id,
            taken.map((one) => one.id),
          ),
        );
    }
    throw badRequest('Eine Datei ist nicht mehr da – häng sie bitte noch einmal an.');
  }
  return wanted.flatMap((id) => {
    const one = taken.find((each) => each.id === id);
    if (one) return [asAttachment(one)];
    const pointedTo = pointed.find((each) => each.id === id);
    return pointedTo ? [pointedTo] : [];
  });
}

/** Files that were on something now deleted: gone, bytes and all (what was pointed to in Cloud stays). */
export async function deleteAttachments(
  deps: BlobDeletionDeps,
  all: readonly Pick<Attachment, 'id' | 'nodeId'>[],
  /** Only those still waiting (used up at once): one sent meanwhile is its message's. */
  { waiting = false }: { waiting?: boolean } = {},
): Promise<void> {
  const list = all.filter((one) => !isCloudReference(one));
  if (list.length === 0) return;
  const gone = await deps.db
    .delete(attachments)
    .where(
      and(
        inArray(
          attachments.id,
          list.map((one) => one.id),
        ),
        waiting ? isNull(attachments.takenAt) : undefined,
      ),
    )
    .returning({ key: attachments.key });
  // Storage failing after the rows went: noted and tried again, never a failed request.
  await deleteBlobs(deps, attachmentBlobs(gone.map((one) => one.key)));
}

/**
 * The rows of files on something deleted in the same transaction (an account, a chat moved away):
 * gone with it, their bytes noted for after the commit (`noteBlobs`, else the hourly sweep).
 * Returns the notes, for `deleteNotedBlobs` once committed.
 */
export async function dropAttachmentRows(
  db: Executor,
  all: readonly Pick<Attachment, 'id' | 'nodeId'>[],
): Promise<BlobDeletion[]> {
  const ids = all.filter((one) => !isCloudReference(one)).map((one) => one.id);
  const keys: string[] = [];
  for (let from = 0; from < ids.length; from += 500) {
    const gone = await db
      .delete(attachments)
      .where(inArray(attachments.id, ids.slice(from, from + 500)))
      .returning({ key: attachments.key });
    keys.push(...gone.map((one) => one.key));
  }
  const blobs = attachmentBlobs(keys);
  await noteBlobs(db, blobs);
  return blobs;
}

/**
 * Taken files handed on to something else that keeps them (a message passed on): a copy of each, so that deleting one of the two
 * never takes the other's. Cloud files pointed to stay pointers; gone ones are left out.
 * `userId`: whose the copies are (a message passed on), else whoever's the file was.
 */
export async function copyAttachments(
  deps: BlobDeletionDeps & Pick<AppDeps, 'clock' | 'config'>,
  list: readonly Attachment[],
  userId?: string,
): Promise<Attachment[]> {
  const ids = list.filter((one) => !isCloudReference(one)).map((one) => one.id);
  const rows = ids.length
    ? await deps.db.select().from(attachments).where(inArray(attachments.id, ids))
    : [];
  const now = deps.clock.now();
  const copies: Attachment[] = [];
  try {
    for (const one of list) {
      if (isCloudReference(one)) {
        copies.push(one);
        continue;
      }
      const row = rows.find((each) => each.id === one.id);
      if (!row) continue;
      const bytes = await deps.storage.get(row.key);
      if (!bytes) continue;
      const id = crypto.randomUUID();
      const key = `${blobKeys.workspacePrefix(row.workspaceId)}attachments/${id}`;
      await deps.storage.put(key, bytes);
      try {
        await deps.db.transaction(async (tx) => {
          await tx.insert(attachments).values({
            id,
            workspaceId: row.workspaceId,
            userId: userId ?? row.userId,
            name: row.name,
            type: row.type,
            size: row.size,
            key,
            takenAt: now,
            createdAt: now,
          });
        });
      } catch (error) {
        await deleteBlobs(deps, storageBlobs([key]));
        throw error;
      }
      copies.push({ ...one, id });
    }
  } catch (error) {
    // Refused part way (storage full): the copies made so far go again.
    await deleteAttachments(deps, copies);
    throw error;
  }
  return copies;
}

/** A file's bytes, for a member of its workspace (a waiting one: its writer only). */
export async function attachmentFile(
  deps: AppDeps,
  userId: string,
  id: string,
): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  const row = await attachmentRow(deps, userId, id);
  const bytes = await deps.storage.get(row.key);
  if (!bytes) throw notThere();
  return { name: row.name, type: row.type, bytes };
}

/** A file's row, for a member of its workspace (a waiting one: its writer only) – to stream it. */
export async function attachmentRow(
  deps: AppDeps,
  userId: string,
  id: string,
): Promise<{ name: string; type: string; size: number; key: string; workspaceId: string }> {
  const [row] = await deps.db.select().from(attachments).where(eq(attachments.id, id));
  if (!row) throw notThere();
  if (!row.takenAt && row.userId !== userId) throw notThere();
  await requireRole(deps.db, row.workspaceId, userId).catch(() => {
    throw notThere();
  });
  return {
    name: row.name,
    type: row.type,
    size: row.size,
    key: row.key,
    workspaceId: row.workspaceId,
  };
}

/** Files put on things never sent: gone after seven days (the hourly retention job). */
export async function sweepAttachments(deps: AppDeps): Promise<void> {
  const before = new Date(deps.clock.now().getTime() - 7 * 86_400_000);
  const old = await deps.db
    .delete(attachments)
    .where(and(isNull(attachments.takenAt), lt(attachments.createdAt, before)))
    .returning({ key: attachments.key });
  await deleteBlobs(deps, attachmentBlobs(old.map((one) => one.key)));
}

/** The names of the files put on a message, for a line of text (`„a.pdf“, „b.png“`). */
const attachmentNames = (list: readonly Pick<Attachment, 'name'>[]) =>
  list.map((one) => `„${one.name}“`).join(', ');

/** Words as a line tells them, with the files put on them named after („[Dateien: „a.pdf“]“). */
export const withFileNames = (text: string, list: readonly Pick<Attachment, 'name'>[]) =>
  list.length === 0
    ? text
    : `${text}${text ? ' ' : ''}[${list.length === 1 ? 'Datei' : 'Dateien'}: ${attachmentNames(list)}]`;
