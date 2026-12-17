import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { Executor } from '../../db/client';
import { decks, media, workspaceMembers } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { blobKeys } from '../../storage/blob-storage';
import { deckBlobs, deleteBlobs } from '../blob-deletions';

/**
 * What happens to the decks (Präsentationen) someone still owns when they leave a workspace, are
 * removed from it or delete their account (BER-165). Cloud and Sender make none any more, but
 * older ones (and the dev seed's) may still be there – and `decks.owner_id` holds on to the
 * account. So, silently, without asking first:
 *
 * - Their linked decks are deleted, comments included.
 * - Their uploads pass to the longest-standing admin left ({@link heirOf}), recordings with
 *   them; with nobody left in the workspace they are deleted too.
 *
 * Returns the deleted decks – their files go after the commit ({@link deleteDeckFiles}).
 */
export async function departDecks(
  db: Executor,
  { workspaceId, leaverId }: { workspaceId: string; leaverId: string },
): Promise<{ deleted: string[]; transferred: string[] }> {
  const owned = await db
    .select({ id: decks.id, source: decks.source })
    .from(decks)
    .where(and(eq(decks.workspaceId, workspaceId), eq(decks.ownerId, leaverId)));
  if (owned.length === 0) return { deleted: [], transferred: [] };
  const heirId = await heirOf(db, workspaceId, leaverId);
  const deleted: string[] = [];
  const transferred: string[] = [];
  for (const deck of owned) (heirId && isUpload(deck) ? transferred : deleted).push(deck.id);
  if (deleted.length > 0) await db.delete(decks).where(inArray(decks.id, deleted));
  if (heirId && transferred.length > 0) {
    await db.update(decks).set({ ownerId: heirId }).where(inArray(decks.id, transferred));
    // Recordings record their deck's owner: they follow it.
    await db
      .update(media)
      .set({ ownerId: heirId })
      .where(and(inArray(media.deckId, transferred), eq(media.ownerId, leaverId)));
  }
  return { deleted, transferred };
}

/** The files of decks {@link departDecks} deleted; what fails is retried by the hourly sweep. */
export async function deleteDeckFiles(deps: AppDeps, deckIds: readonly string[]): Promise<void> {
  for (const deckId of deckIds) await deleteBlobs(deps, deckBlobs(blobKeys.deckPrefix(deckId)));
}

/**
 * Who takes over what `leaverId` leaves: the longest-standing other admin, else the
 * longest-standing other person. `null` with nobody else left.
 */
async function heirOf(db: Executor, workspaceId: string, leaverId: string): Promise<string | null> {
  const rows = await db
    .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), ne(workspaceMembers.userId, leaverId)),
    )
    .orderBy(asc(workspaceMembers.createdAt), asc(workspaceMembers.userId));
  const admin = rows.find((row) => row.role === 'admin');
  return (admin ?? rows[0])?.userId ?? null;
}

const isUpload = (deck: { source: string }) => deck.source === 'upload';
