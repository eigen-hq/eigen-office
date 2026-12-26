import { and, eq, inArray } from 'drizzle-orm';
import type { DeckPermissions, WorkspaceRole } from '@slider/shared';
import type { Executor } from '../../db/client';
import { users, workspaceMembers, workspaces } from '../../db/schema';
import { forbidden, notFound } from '../../http/errors';

/** Workspace roles and what they allow (BER-129). */

export const RANK: Record<WorkspaceRole, number> = {
  admin: 3,
  member: 2,
  reviewer: 1,
  viewer: 0,
};

export const atLeast = (role: WorkspaceRole, min: WorkspaceRole) => RANK[role] >= RANK[min];

export const workspaceNotFound = () => notFound('Diesen Workspace gibt es nicht (mehr).');

/**
 * Locks the workspace row until the transaction ends (Postgres `FOR UPDATE`; PGlite runs one
 * transaction at a time anyway): role changes and leaving take it first, so two of them can't both
 * take away the last admin.
 */
export async function lockWorkspaceRow(tx: Executor, workspaceId: string): Promise<void> {
  await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('update');
}

/**
 * What a member may do with a deck: viewers only look, reviewers also comment; members also edit
 * every deck they may open (by hand and with the AI) and manage the decks they created; admins
 * manage every deck. A template (the workspace's library) only those who manage it edit.
 */
export function deckPermissions(
  role: WorkspaceRole | null,
  deck: { ownerId: string; isTemplate: boolean },
  userId: string,
): DeckPermissions {
  if (!role) return { canManage: false, canEdit: false, canComment: false };
  const canManage = atLeast(role, 'admin') || (role === 'member' && deck.ownerId === userId);
  return {
    canManage,
    canEdit: deck.isTemplate ? canManage : atLeast(role, 'member'),
    canComment: atLeast(role, 'reviewer'),
  };
}

/**
 * The member's role, also of someone retired – whom an admin still manages; `null` for
 * non-members.
 */
export async function getRole(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  return (await memberRow(db, workspaceId, userId))?.role ?? null;
}

/**
 * The caller's role in the workspace, or throws: non-members get 404 (no existence leak),
 * members below `min` get 403.
 */
export async function requireRole(
  db: Executor,
  workspaceId: string,
  userId: string,
  min: WorkspaceRole = 'viewer',
  message = 'Dafür brauchst du mehr Rechte in diesem Workspace.',
): Promise<WorkspaceRole> {
  const role = await membership(db, workspaceId, userId);
  if (!role) throw workspaceNotFound();
  if (!atLeast(role, min)) throw forbidden(message);
  return role;
}

/**
 * The role; `null` for non-members – and for someone retired (`setRetired`): what
 * runs in their name without a session (links, agents, planned messages) stops.
 */
export async function membership(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  const row = await memberRow(db, workspaceId, userId);
  return row && !row.retiredAt ? row.role : null;
}

/** Of these people those who are in the workspace (still). */
export async function stillMembers(
  db: Executor,
  workspaceId: string,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
      ),
    );
  return new Set(rows.map((row) => row.userId));
}

async function memberRow(db: Executor, workspaceId: string, userId: string) {
  const [row] = await db
    .select({
      role: workspaceMembers.role,
      retiredAt: users.blockedAt,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return row ?? null;
}
