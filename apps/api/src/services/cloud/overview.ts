import { and, count, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { CloudHome, CloudOverview } from '@slider/shared';
import { areaAgentId, ownAgentId } from '../agent-ids';
import type { Executor } from '../../db/client';
import { cloudNodes, cloudShares, cloudVersions } from '../../db/schema';
import { forbidden } from '../../http/errors';
import {
  attachmentBytes,
  mailBytes,
  totalBytes,
  workspaceStorageUsage,
} from '../workspace-storage';
import { canCreateAreas, listAreas, ownArea, topPlace } from './areas';
import {
  cloudContext,
  cloudMaxFileBytes,
  cloudPublicLinks,
  cloudSharing,
  looksOnly,
  type CloudCtx,
  type CloudDeps,
} from './context';
import { listPins } from './nodes';
import { anyShares } from './shares';

/**
 * Numbers about a workspace's files: what the shell shows on every page (areas, the storage
 * bar), and the admins' overview – where the storage goes, how much is shared. Sizes and counts;
 * of people's own files never more than a size.
 */

const num = (value: string | number | null | undefined) => Number(value ?? 0);

/**
 * Bytes of every stored version per workspace – what the files take of its plan. A version
 * brought back points at the bytes of the one it came from, so bytes count once per stored file;
 * a presentation's file points at the presentation's own and counts there.
 */
export async function cloudBytes(
  db: Executor,
  workspaceIds: readonly string[],
): Promise<Map<string, number>> {
  if (workspaceIds.length === 0) return new Map();
  const stored = db
    .selectDistinctOn([cloudVersions.storageKey], {
      workspaceId: cloudVersions.workspaceId,
      sizeBytes: cloudVersions.sizeBytes,
    })
    .from(cloudVersions)
    .where(
      and(
        inArray(cloudVersions.workspaceId, [...workspaceIds]),
        // A presentation's file is counted where it is stored: with the presentation.
        sql`${cloudVersions.storageKey} not like 'decks/%'`,
      ),
    )
    .as('stored');
  const rows = await db
    .select({
      id: stored.workspaceId,
      bytes: sql<string | number | null>`sum(${stored.sizeBytes})`,
    })
    .from(stored)
    .groupBy(stored.workspaceId);
  return new Map(rows.map((row) => [row.id, num(row.bytes)]));
}

/** Living files per workspace – for the instance's list of workspaces. */
export async function cloudFileCounts(
  db: Executor,
  workspaceIds: readonly string[],
): Promise<Map<string, number>> {
  if (workspaceIds.length === 0) return new Map();
  const rows = await db
    .select({ id: cloudNodes.workspaceId, files: count() })
    .from(cloudNodes)
    .where(
      and(
        inArray(cloudNodes.workspaceId, [...workspaceIds]),
        eq(cloudNodes.kind, 'file'),
        isNull(cloudNodes.deletedAt),
      ),
    )
    .groupBy(cloudNodes.workspaceId);
  return new Map(rows.map((row) => [row.id, row.files]));
}

/**
 * The storage bar's parts, the way a cloud storage splits them: mail, attachments, what lies in
 * „Papierkorb“ – and the files, which take the rest (earlier versions, fonts and what is left of
 * presentations included), so the parts always add up to what is used.
 */
async function storageOf(deps: CloudDeps, workspaceId: string): Promise<CloudHome['storage']> {
  const [breakdown, mail, attachments, trash] = await Promise.all([
    workspaceStorageUsage(deps.db, workspaceId),
    mailBytes(deps.db, [workspaceId]),
    attachmentBytes(deps.db, [workspaceId]),
    deps.db
      .select({ bytes: sql<string | number | null>`sum(${cloudNodes.sizeBytes})` })
      .from(cloudNodes)
      .where(
        and(
          eq(cloudNodes.workspaceId, workspaceId),
          eq(cloudNodes.kind, 'file'),
          isNotNull(cloudNodes.deletedAt),
        ),
      ),
  ]);
  const usedBytes = totalBytes(breakdown);
  const mailPart = Math.min(usedBytes, num(mail[0]?.bytes));
  const attachmentPart = Math.min(usedBytes - mailPart, num(attachments[0]?.bytes));
  // The trash counts the files' latest versions: never more than the files themselves.
  const trashBytes = Math.min(breakdown.files, num(trash[0]?.bytes));
  return {
    usedBytes,
    fileBytes: Math.max(0, usedBytes - mailPart - attachmentPart - trashBytes),
    trashBytes,
    mailBytes: mailPart,
    attachmentBytes: attachmentPart,
  };
}

/** `GET /workspaces/:id/cloud`: what every page of Cloud shows around its content. */
export async function cloudHome(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
): Promise<CloudHome> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const [areas, own, top, pins, storage, shared] = await Promise.all([
    listAreas(deps, ctx),
    ownArea(deps, ctx),
    topPlace(deps, ctx),
    listPins(deps, ctx),
    storageOf(deps, workspaceId),
    anyShares(deps, userId, workspaceId),
  ]);
  return {
    areas,
    ownArea: own,
    top,
    pins,
    canCreateAreas: canCreateAreas(ctx),
    storage,
    maxFileBytes: cloudMaxFileBytes(deps.config),
    links: cloudPublicLinks(deps.config),
    sharing: cloudSharing(deps.config),
    ownFiles: !looksOnly(ctx.role),
    shared,
    agentIds: {
      own: ownAgentId(workspaceId, userId),
      ...Object.fromEntries(areas.map((area) => [area.id, areaAgentId(area.id)])),
    },
  };
}

const requireAdmin = (ctx: CloudCtx) => {
  if (ctx.role !== 'admin') throw forbidden('Die Übersicht sehen die Admins des Workspace.');
};

/** `GET /workspaces/:id/cloud/overview` – admins only. */
export async function cloudOverview(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
): Promise<CloudOverview> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  requireAdmin(ctx);
  // Admins manage every area but those people made under their own (`cloudContext`).
  const seen = [...ctx.areas.values()].filter((area) => area.access).map((area) => area.row.id);
  const { db } = deps;

  const [storage, areaRows, shareRows] = await Promise.all([
    storageOf(deps, workspaceId),
    db
      .select({
        areaId: cloudNodes.areaId,
        files: count(),
        bytes: sql<string | number | null>`sum(${cloudNodes.sizeBytes})`,
      })
      .from(cloudNodes)
      .where(
        and(
          eq(cloudNodes.workspaceId, workspaceId),
          eq(cloudNodes.kind, 'file'),
          isNull(cloudNodes.deletedAt),
        ),
      )
      .groupBy(cloudNodes.areaId),
    db
      .select({ kind: cloudShares.kind })
      .from(cloudShares)
      .where(eq(cloudShares.workspaceId, workspaceId)),
  ]);

  const areaSize = new Map(areaRows.map((row) => [row.areaId, row]));
  // One's own files, and the areas people made under their own: a size only.
  const own = areaRows.filter((row) => !row.areaId || !seen.includes(row.areaId));
  const byArea: CloudOverview['byArea'] = [...ctx.areas.values()]
    .filter((area) => !area.row.personal && seen.includes(area.row.id))
    .sort((a, b) => a.row.position - b.row.position)
    .map((area) => ({
      areaId: area.row.id,
      name: area.row.name,
      color: area.row.color,
      files: areaSize.get(area.row.id)?.files ?? 0,
      bytes: num(areaSize.get(area.row.id)?.bytes),
      top: area.row.top,
    }))
    // The workspace's files in no area: only where there are any.
    .filter((each) => !each.top || each.files > 0)
    .map(({ top: _, ...each }) => each);
  byArea.push({
    areaId: null,
    name: 'Persönliche Dateien',
    color: null,
    files: own.reduce((sum, row) => sum + row.files, 0),
    bytes: own.reduce((sum, row) => sum + num(row.bytes), 0),
  });

  const links = shareRows.filter((row) => row.kind === 'link').length;
  return { totals: { links, shares: shareRows.length - links }, storage, byArea };
}
