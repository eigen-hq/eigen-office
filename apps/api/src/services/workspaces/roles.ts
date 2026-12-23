import { and, eq } from 'drizzle-orm';
import type { DeckPermissions, WorkspaceRole } from '@slider/shared';
import type { Executor } from '../../db/client';
import { users, workspaceMembers, workspaces } from '../../db/schema';
import { ApiError, forbidden, notFound } from '../../http/errors';
import { PRODUCT_NAME } from '@slider/shared';

/** Workspace roles and what they allow (BER-129). */

export const RANK: Record<WorkspaceRole, number> = {
  admin: 3,
  member: 2,
  reviewer: 1,
  viewer: 0,
};
/**
 * Viewers (guests) take a workspace over only as the last resort, when nobody else is left:
 * it goes only with its last member (account deletion, leaving).
 */
export const VIEWER_LAST_RESORT =
  'Betrachter übernehmen den Workspace nur, wenn sonst niemand mehr da ist. Wähle ein anderes Mitglied.';

export const atLeast = (role: WorkspaceRole, min: WorkspaceRole) => RANK[role] >= RANK[min];
export const stronger = (a: WorkspaceRole, b: WorkspaceRole) => (RANK[a] >= RANK[b] ? a : b);

export const workspaceNotFound = () => notFound('Diesen Workspace gibt es nicht (mehr).');

/**
 * Locks the workspace row until the transaction ends (Postgres `FOR UPDATE`; PGlite runs one
 * transaction at a time anyway): role changes, leaving and account deletion take it first, so two
 * of them can't both take away the last admin. `false` when the workspace is gone.
 */
export async function lockWorkspaceRow(tx: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('update');
  return row !== undefined;
}

/** The instance admin blocked the workspace (BER-167): members see why, nothing more. */
export const workspaceBlocked = () =>
  new ApiError(
    403,
    'workspace_blocked',
    `Dieser Workspace wurde von der Person gesperrt, die ${PRODUCT_NAME} hier betreibt. Austreten geht weiter.`,
  );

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
 * The member's role, also in a blocked workspace and of someone retired – whom an admin still
 * manages; `null` for non-members.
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
 * members below `min` get 403, and so do members of a blocked workspace (BER-167) – except where
 * `allowBlocked` says the way out still works: leaving it and handing over or cancelling paying.
 */
export async function requireRole(
  db: Executor,
  workspaceId: string,
  userId: string,
  min: WorkspaceRole = 'viewer',
  message = 'Dafür brauchst du mehr Rechte in diesem Workspace.',
  { allowBlocked = false }: { allowBlocked?: boolean } = {},
): Promise<WorkspaceRole> {
  const member = await membership(db, workspaceId, userId);
  if (!member) throw workspaceNotFound();
  if (member.blocked && !allowBlocked) throw workspaceBlocked();
  if (!atLeast(member.role, min)) throw forbidden(message);
  return member.role;
}

/**
 * The role, and whether the workspace is blocked; `null` for non-members – and for someone retired
 * (`setRetired`): what runs in their name without a session (links, agents, planned messages) stops.
 */
export async function membership(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<{ role: WorkspaceRole; blocked: boolean } | null> {
  const row = await memberRow(db, workspaceId, userId);
  return row && !row.retiredAt ? { role: row.role, blocked: row.blockedAt !== null } : null;
}

async function memberRow(db: Executor, workspaceId: string, userId: string) {
  const [row] = await db
    .select({
      role: workspaceMembers.role,
      blockedAt: workspaces.blockedAt,
      retiredAt: users.blockedAt,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return row ?? null;
}
