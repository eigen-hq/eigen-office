import { and, eq, isNull, lt, type SQL } from 'drizzle-orm';
import { CLOUD_TRASH_DAYS } from '@slider/shared';
import { cloudNodes, decks } from '../db/schema';
import type { AppDeps } from '../deps';
import { purgeRow } from './cloud/nodes';
import { blobKeys } from '../storage/blob-storage';
import { deckBlobs, deleteBlobs } from './blob-deletions';

/**
 * „Löschen“: into the trash – out of every list and unreachable, yet whole, until someone
 * restores it or the trash clears it (`sweepDeckTrash`, `CLOUD_TRASH_DAYS`). One trash for both
 * apps: its file in Cloud lies in „Gelöscht“ with it (and deleting that file brings the
 * presentation here – `cloud/nodes.ts` `trashNodes`).
 */
export async function trashDeck(
  deps: Pick<AppDeps, 'db' | 'clock'>,
  deckId: string,
  userId: string,
) {
  const now = deps.clock.now();
  const [deck] = await deps.db
    .update(decks)
    .set({ deletedAt: now, deletedBy: userId })
    .where(eq(decks.id, deckId))
    .returning({ nodeId: decks.cloudNodeId });
  if (!deck?.nodeId) return;
  await deps.db
    .update(cloudNodes)
    .set({ deletedAt: now, deletedBy: userId, deletedRootId: deck.nodeId })
    .where(and(eq(cloudNodes.id, deck.nodeId), isNull(cloudNodes.deletedAt)));
}

/**
 * Back from the trash, where and as it was – its file in Cloud with it: where it lay, or at the
 * top of its place when the folder it lay in is gone or deleted.
 */
export async function restoreDeck({ db }: Pick<AppDeps, 'db'>, deckId: string) {
  const [deck] = await db
    .update(decks)
    .set({ deletedAt: null, deletedBy: null })
    .where(eq(decks.id, deckId))
    .returning({ nodeId: decks.cloudNodeId });
  if (!deck?.nodeId) return;
  const [node] = await db.select().from(cloudNodes).where(eq(cloudNodes.id, deck.nodeId));
  if (!node?.deletedAt) return;
  const [parent] = node.parentId
    ? await db
        .select({ deletedAt: cloudNodes.deletedAt, deletedRootId: cloudNodes.deletedRootId })
        .from(cloudNodes)
        .where(eq(cloudNodes.id, node.parentId))
    : [];
  await db
    .update(cloudNodes)
    .set({
      deletedAt: null,
      deletedBy: null,
      deletedRootId: null,
      parentId: parent && !parent.deletedAt ? node.parentId : null,
    })
    .where(eq(cloudNodes.id, node.id));
}

/** Clears the trash of what lay in it longer than `CLOUD_TRASH_DAYS` (hourly, `enforceRetention`). */
export async function sweepDeckTrash(deps: AppDeps): Promise<void> {
  const before = new Date(deps.clock.now().getTime() - CLOUD_TRASH_DAYS * 86_400_000);
  const old = await deps.db.select({ id: decks.id }).from(decks).where(lt(decks.deletedAt, before));
  for (const { id } of old) await deleteDeck(deps, id, lt(decks.deletedAt, before));
}

/** Deletes the deck with everything in it, files included (BER-121). */
/** Deletes the deck and its files – with `condition`, only if that holds; `false` if not. */
export async function deleteDeck(deps: AppDeps, deckId: string, condition?: SQL): Promise<boolean> {
  const gone = await deps.db
    .delete(decks)
    .where(and(eq(decks.id, deckId), condition))
    .returning({ id: decks.id, nodeId: decks.cloudNodeId });
  if (condition && gone.length === 0) return false;
  // Its file in Cloud is the presentation's own: gone with it.
  const nodeId = gone[0]?.nodeId;
  if (nodeId) {
    const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, nodeId));
    if (node) await purgeRow(deps, node);
  }
  await deleteBlobs(deps, deckBlobs(blobKeys.deckPrefix(deckId)));
  return true;
}
