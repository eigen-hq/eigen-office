import { and, asc, count, eq } from 'drizzle-orm';
import { isColorValue, MAX_WORKSPACE_COLORS, type WorkspaceColor } from '@slider/shared';
import { workspaceColors } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, forbidden } from '../http/errors';
import { requireRole } from './workspaces/roles';

/*
 * A workspace's brand colours („Bibliothek“ › „Farben“): everyone in it sees them, its members add
 * them; who added one, or an admin, names it anew and deletes it – as the workspace's emoji.
 */

const NOT_YOURS = 'Das ändert, wer die Farbe hinzugefügt hat, oder ein Admin.';
const at = (workspaceId: string, color: string) =>
  and(eq(workspaceColors.workspaceId, workspaceId), eq(workspaceColors.color, color));

/** `GET /workspaces/:id/colors`: all of them, in the order they were added. */
export async function listWorkspaceColors(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceColor[]> {
  const role = await requireRole(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(workspaceColors)
    .where(eq(workspaceColors.workspaceId, workspaceId))
    .orderBy(asc(workspaceColors.createdAt), asc(workspaceColors.color));
  return rows.map(({ color, name, createdBy }) => ({
    color,
    name,
    canEdit: role === 'admin' || (role === 'member' && createdBy === userId),
  }));
}

/** `PUT /workspaces/:id/colors/:color`: adds it; one there already is named anew. */
export async function putWorkspaceColor(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  color: string,
  name: string,
): Promise<void> {
  const role = await requireRole(
    deps.db,
    workspaceId,
    userId,
    'member',
    'Farben fügen Mitglieder und Admins des Workspace hinzu.',
  );
  if (!isColorValue(color)) throw badRequest('Das ist keine Farbe.');
  const [[same], [all]] = await Promise.all([
    deps.db.select().from(workspaceColors).where(at(workspaceId, color)),
    deps.db
      .select({ count: count() })
      .from(workspaceColors)
      .where(eq(workspaceColors.workspaceId, workspaceId)),
  ]);
  if (same) {
    if (role !== 'admin' && same.createdBy !== userId) throw forbidden(NOT_YOURS);
    await deps.db.update(workspaceColors).set({ name }).where(at(workspaceId, color));
    return;
  }
  if ((all?.count ?? 0) >= MAX_WORKSPACE_COLORS)
    throw badRequest(`Mehr als ${MAX_WORKSPACE_COLORS} Farben gehen nicht.`);
  await deps.db
    .insert(workspaceColors)
    .values({ workspaceId, color, name, createdBy: userId, createdAt: deps.clock.now() })
    .onConflictDoNothing();
}

/** `DELETE /workspaces/:id/colors/:color`: who added it, or an admin. */
export async function deleteWorkspaceColor(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  color: string,
): Promise<void> {
  const role = await requireRole(deps.db, workspaceId, userId, 'member', NOT_YOURS);
  const [row] = await deps.db.select().from(workspaceColors).where(at(workspaceId, color));
  if (!row) return;
  if (role !== 'admin' && row.createdBy !== userId) throw forbidden(NOT_YOURS);
  await deps.db.delete(workspaceColors).where(at(workspaceId, color));
}
