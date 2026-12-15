import { and, count, eq, inArray } from 'drizzle-orm';
import type { WorkspaceUsage, WorkspaceUsageDetails } from '@slider/shared';
import type { Executor } from '../../db/client';
import { decks, workspaceMembers } from '../../db/schema';
import {
  emptyBreakdown,
  totalBytes,
  workspaceStorage,
  workspaceStorageUsage,
} from '../workspace-storage';
import { requireRole } from './roles';

/**
 * What a workspace holds – members, decks, storage (BER-151, BER-153): plain numbers for the
 * DTOs and the "Nutzung" page. Nothing limits them (the plans went on 2026-12-15).
 */

/** Rows of `table` per workspace – members or decks (templates being designed don't count). */
export async function countBy(
  db: Executor,
  table: typeof decks | typeof workspaceMembers,
  workspaceIds: string[],
): Promise<Map<string, number>> {
  if (workspaceIds.length === 0) return new Map();
  const rows = await db
    .select({ id: table.workspaceId, count: count() })
    .from(table)
    .where(
      and(
        inArray(table.workspaceId, workspaceIds),
        table === decks ? eq(decks.isTemplate, false) : undefined,
      ),
    )
    .groupBy(table.workspaceId);
  return new Map(rows.map((row) => [row.id, row.count]));
}

/** Usage of each workspace, for the DTOs (`Workspace.usage`). */
export async function workspaceUsages(
  db: Executor,
  ids: string[],
): Promise<Map<string, WorkspaceUsage>> {
  const [members, deckCounts, storage] = await Promise.all([
    countBy(db, workspaceMembers, ids),
    countBy(db, decks, ids),
    workspaceStorage(db, ids),
  ]);
  return new Map(
    ids.map((id) => [
      id,
      {
        members: members.get(id) ?? 0,
        decks: deckCounts.get(id) ?? 0,
        storageBytes: totalBytes(storage.get(id) ?? emptyBreakdown()),
      },
    ]),
  );
}

/**
 * `GET /workspaces/:id/usage` – members only; in a blocked workspace too (BER-167), as leaving
 * works there.
 */
export async function getUsageDetails(
  db: Executor,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceUsageDetails> {
  await requireRole(db, workspaceId, userId, 'viewer', undefined, { allowBlocked: true });
  const [members, deckCounts, storage] = await Promise.all([
    countBy(db, workspaceMembers, [workspaceId]),
    countBy(db, decks, [workspaceId]),
    workspaceStorageUsage(db, workspaceId),
  ]);
  return {
    workspaceId,
    usage: {
      members: members.get(workspaceId) ?? 0,
      decks: deckCounts.get(workspaceId) ?? 0,
      storageBytes: totalBytes(storage),
    },
    storage,
  };
}
