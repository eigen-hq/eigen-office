import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { MemberDeparture } from '@slider/shared';
import type { Executor } from '../../db/client';
import { decks, media, users, workspaceMembers } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { forbidden, notFound } from '../../http/errors';
import { blobKeys } from '../../storage/blob-storage';
import { deckBlobs, deleteBlobs } from '../blob-deletions';
import { getRole, requireRole } from './roles';

/**
 * What happens to someone's decks when they leave a workspace, are removed from it or delete
 * their account (BER-165). Everyone in a workspace sees its decks, and Slider reads a linked
 * deck's file with its owner's accounts – without them nobody can sync or re-render it. So:
 *
 * - Their linked decks (web links, older linked decks) are deleted,
 *   comments included. The dialogs list them before (`departurePreview`).
 * - Their uploads pass to the longest-standing admin left ({@link heirOf}), recordings with
 *   them; with nobody left in the workspace they are deleted too.
 *
 * Call it once a successor the leaver named is admin. Returns the deleted decks – their files go after the commit ({@link deleteDeckFiles}).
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
 * What {@link departDecks} would do if `targetId` went now – for the warning before leaving or
 * removing someone. `successorId`: whom a leaving last admin names (they become admin first).
 * The person themselves and the admins may ask.
 */
export async function departurePreview(
  db: Executor,
  actorId: string,
  workspaceId: string,
  targetId: string,
  successorId?: string,
): Promise<MemberDeparture> {
  // Leaving works in a blocked workspace too (BER-167).
  const role = await requireRole(db, workspaceId, actorId, 'viewer', undefined, {
    allowBlocked: actorId === targetId,
  });
  if (actorId !== targetId && role !== 'admin') {
    throw forbidden('Nur Admins sehen, was mit den Präsentationen anderer passiert.');
  }
  if (!(await getRole(db, workspaceId, targetId))) {
    throw notFound('Diese Person ist nicht Mitglied des Workspace.');
  }
  const owned = await db
    .select({ id: decks.id, title: decks.title, source: decks.source })
    .from(decks)
    .where(and(eq(decks.workspaceId, workspaceId), eq(decks.ownerId, targetId)));
  // Titles are encrypted at rest: sorted here, not in SQL.
  owned.sort((a, b) => a.title.localeCompare(b.title, 'de') || a.id.localeCompare(b.id));
  // A successor counts only where the `DELETE` takes one: an admin leaving themselves.
  const promoted = actorId === targetId && role === 'admin' ? successorId : undefined;
  const heirId = await heirOf(db, workspaceId, targetId, promoted);
  const [heir] = heirId
    ? await db
        .select({ userId: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, heirId))
    : [];
  const ref = ({ id, title }: { id: string; title: string }) => ({ id, title });
  return {
    heir: heir ?? null,
    deleted: owned.filter((deck) => !heir || !isUpload(deck)).map(ref),
    transferred: heir ? owned.filter(isUpload).map(ref) : [],
  };
}

/**
 * Who takes over what `leaverId` leaves: the longest-standing other admin, else the
 * longest-standing other person. `promoted` counts as admin already – the successor a leaving
 * last admin names, for the preview before they go. `null` with nobody else left.
 */
async function heirOf(
  db: Executor,
  workspaceId: string,
  leaverId: string,
  promoted?: string,
): Promise<string | null> {
  const rows = await db
    .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), ne(workspaceMembers.userId, leaverId)),
    )
    .orderBy(asc(workspaceMembers.createdAt), asc(workspaceMembers.userId));
  const admin = rows.find((row) => row.role === 'admin' || row.userId === promoted);
  return (admin ?? rows[0])?.userId ?? null;
}

const isUpload = (deck: { source: string }) => deck.source === 'upload';
