import { and, desc, eq, gt } from 'drizzle-orm';
import type { CloudEvent, CloudEventKind, CloudNodeKind } from '@slider/shared';
import type { Executor } from '../../db/client';
import { cloudEvents, type CloudEventRow, type CloudNodeRow } from '../../db/schema';
import { authorIn, authorsOf } from './context';

/**
 * „Aktivität“: what happened to the files, newest first – who put what where, renamed, shared,
 * deleted or brought back. Kept with the names as they were then. Several of a kind in one go
 * (twelve files dropped into a folder) are one line with a count.
 */

/** Events of one kind by one person in one place this close together fold into one. */
const FOLD_MS = 2 * 60_000;

interface NewEvent {
  kind: CloudEventKind;
  actorId: string;
  /** The file or folder it is about; `null` for an area's own events. */
  node: Pick<
    CloudNodeRow,
    'id' | 'workspaceId' | 'areaId' | 'ownerId' | 'parentId' | 'kind'
  > | null;
  workspaceId: string;
  areaId?: string | null;
  name: string;
  detail?: string | null;
  /** Events with the same key fold; default: the node's folder. `null`: never folds. */
  groupKey?: string | null;
}

export async function recordEvent(db: Executor, event: NewEvent, now: Date): Promise<void> {
  const areaId = event.areaId ?? event.node?.areaId ?? null;
  const spaceOwnerId = areaId ? null : (event.node?.ownerId ?? event.actorId);
  const nodeKind: CloudNodeKind | null = event.node?.kind ?? null;
  const groupKey =
    event.groupKey === undefined
      ? event.node
        ? `${event.kind}:${event.node.parentId ?? areaId ?? 'own'}`
        : null
      : event.groupKey;
  if (groupKey) {
    const [last] = await db
      .select({ id: cloudEvents.id, more: cloudEvents.more })
      .from(cloudEvents)
      .where(
        and(
          eq(cloudEvents.workspaceId, event.workspaceId),
          eq(cloudEvents.actorId, event.actorId),
          eq(cloudEvents.groupKey, groupKey),
          gt(cloudEvents.createdAt, new Date(now.getTime() - FOLD_MS)),
        ),
      )
      .orderBy(desc(cloudEvents.createdAt))
      .limit(1);
    if (last) {
      await db
        .update(cloudEvents)
        .set({ more: last.more + 1, createdAt: now })
        .where(eq(cloudEvents.id, last.id));
      return;
    }
  }
  await db.insert(cloudEvents).values({
    id: crypto.randomUUID(),
    workspaceId: event.workspaceId,
    areaId,
    spaceOwnerId,
    nodeId: event.node?.id ?? null,
    actorId: event.actorId,
    kind: event.kind,
    name: event.name,
    nodeKind,
    detail: event.detail ?? null,
    groupKey,
    createdAt: now,
  });
}

async function toEventDtos(db: Executor, rows: readonly CloudEventRow[]): Promise<CloudEvent[]> {
  const authors = await authorsOf(
    db,
    rows.map((row) => row.actorId),
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    at: row.createdAt.toISOString(),
    actor: authorIn(authors, row.actorId),
    areaId: row.areaId,
    nodeId: row.nodeId,
    name: row.name,
    nodeKind: row.nodeKind,
    detail: row.detail,
    more: row.more,
  }));
}

/** The newest events of one file or folder. */
export async function nodeEvents(db: Executor, nodeId: string, limit = 30): Promise<CloudEvent[]> {
  const rows = await db
    .select()
    .from(cloudEvents)
    .where(eq(cloudEvents.nodeId, nodeId))
    .orderBy(desc(cloudEvents.createdAt))
    .limit(limit);
  return toEventDtos(db, rows);
}
