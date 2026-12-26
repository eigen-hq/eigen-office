import { eq, inArray, isNull, sql } from 'drizzle-orm';
import type { StorageBreakdown } from '@slider/shared';
import type { Executor } from '../db/client';
import {
  attachments,
  decks,
  mailAccounts,
  mailMessages,
  media,
  type DeckFilesBytes,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { measureDeckFiles } from './deck-storage';
import { cloudBytes } from './cloud/overview';

/**
 * Storage per workspace (BER-151): every file of its reviews counts – originals, slide images
 * and recordings – whoever uploaded them. Blob files are measured per deck (`decks.files_bytes`),
 * recordings come from `media.size_bytes`; both add up through `decks.workspace_id`, so the sums
 * need no `stat` per file. Kept mail attachments count by `mail_messages.attachment_bytes`
 * (through their mailbox's workspace), files put on what one writes by `attachments.size`.
 */

export const emptyBreakdown = (): StorageBreakdown => ({
  images: 0,
  videos: 0,
  audio: 0,
  originals: 0,
  slideImages: 0,
  other: 0,
  files: 0,
});

export const totalBytes = (breakdown: StorageBreakdown) =>
  breakdown.images +
  breakdown.videos +
  breakdown.audio +
  breakdown.originals +
  breakdown.slideImages +
  breakdown.other +
  breakdown.files;

/** Mail attachments kept for the workspaces' mailboxes. */
export function mailBytes(db: Executor, ids: string[]) {
  return db
    .select({
      id: mailAccounts.workspaceId,
      bytes: sql<string | number | null>`sum(${mailMessages.attachmentBytes})`,
    })
    .from(mailMessages)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
    .where(inArray(mailAccounts.workspaceId, ids))
    .groupBy(mailAccounts.workspaceId);
}

/** Files put on messages, comments, to-dos and events (`services/attachments.ts`). */
export function attachmentBytes(db: Executor, ids: string[]) {
  return db
    .select({
      id: attachments.workspaceId,
      bytes: sql<string | number | null>`sum(${attachments.size})`,
    })
    .from(attachments)
    .where(inArray(attachments.workspaceId, ids))
    .groupBy(attachments.workspaceId);
}

/** Bytes by kind of each workspace; workspaces without files get zeros. */
export async function workspaceStorage(
  db: Executor,
  workspaceIds: readonly string[],
): Promise<Map<string, StorageBreakdown>> {
  const result = new Map(workspaceIds.map((id) => [id, emptyBreakdown()]));
  if (workspaceIds.length === 0) return result;
  const ids = [...workspaceIds];
  const [fileRows, mediaRows, mailRows, attachmentRows, cloud] = await Promise.all([
    db
      .select({
        id: decks.workspaceId,
        originals: sql<string | number | null>`sum((${decks.filesBytes}->>'originals')::bigint)`,
        slideImages: sql<
          string | number | null
        >`sum((${decks.filesBytes}->>'slideImages')::bigint)`,
        other: sql<string | number | null>`sum((${decks.filesBytes}->>'other')::bigint)`,
      })
      .from(decks)
      .where(inArray(decks.workspaceId, ids))
      .groupBy(decks.workspaceId),
    db
      .select({
        id: decks.workspaceId,
        kind: media.kind,
        bytes: sql<string | number | null>`sum(${media.sizeBytes})`,
      })
      .from(media)
      .innerJoin(decks, eq(decks.id, media.deckId))
      .where(inArray(decks.workspaceId, ids))
      .groupBy(decks.workspaceId, media.kind),
    mailBytes(db, ids),
    attachmentBytes(db, ids),
    // Cloud: the workspace's own files, every stored version of them.
    cloudBytes(db, ids),
  ]);
  for (const [id, bytes] of cloud) {
    const entry = result.get(id);
    if (entry) entry.files += bytes;
  }
  for (const row of fileRows) {
    const entry = result.get(row.id);
    if (!entry) continue;
    entry.originals += Number(row.originals ?? 0);
    entry.slideImages += Number(row.slideImages ?? 0);
    entry.other += Number(row.other ?? 0);
  }
  // Mail attachments and files put on things count as other files.
  for (const row of [...mailRows, ...attachmentRows]) {
    const entry = result.get(row.id);
    if (entry) entry.other += Number(row.bytes ?? 0);
  }
  for (const row of mediaRows) {
    const entry = result.get(row.id);
    if (!entry) continue;
    const bytes = Number(row.bytes ?? 0);
    if (row.kind === 'image') entry.images += bytes;
    else if (row.kind === 'video') entry.videos += bytes;
    else entry.audio += bytes;
  }
  return result;
}

/** One workspace's bytes by kind. */
export async function workspaceStorageUsage(
  db: Executor,
  workspaceId: string,
): Promise<StorageBreakdown> {
  return (await workspaceStorage(db, [workspaceId])).get(workspaceId) ?? emptyBreakdown();
}

/** Stores what a deck's files take up (`decks.files_bytes`). Best effort: a failure is logged. */
export async function remeasureDeck(
  deps: Pick<AppDeps, 'db' | 'storage' | 'log'>,
  deckId: string,
): Promise<DeckFilesBytes | null> {
  try {
    return await measureDeckFiles(deps, deckId);
  } catch (error) {
    deps.log.error(`Could not measure the files of deck ${deckId}`, error);
    return null;
  }
}

/** At start, one after the other, in the background: decks never measured (from before BER-151). */
export async function backfillDeckFilesBytes(
  deps: Pick<AppDeps, 'db' | 'storage' | 'log'>,
): Promise<number> {
  const rows = await deps.db.select({ id: decks.id }).from(decks).where(isNull(decks.filesBytes));
  for (const row of rows) await remeasureDeck(deps, row.id);
  return rows.length;
}
