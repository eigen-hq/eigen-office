import { WORKSPACE_ROLES, type WorkspaceRole } from '@slider/shared';

/**
 * Workspace role rules on the client – mirrors `apps/api/src/services/workspaces.ts`, only to
 * show or hide controls. The API stays the authority; its errors are shown as toasts.
 */

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  admin: 'Admin',
  member: 'Mitglied',
  reviewer: 'Reviewer',
  viewer: 'Betrachter',
};

export const ROLE_HINTS: Record<WorkspaceRole, string> = {
  viewer: 'Dateien und Bereiche nur ansehen, in ihren Chats nur mitlesen.',
  reviewer: 'Dateien ansehen und kommentieren, in den Chats der Bereiche mitschreiben.',
  member:
    'Zusätzlich Dateien bearbeiten und hochladen, Bereiche anlegen, mit der KI und den Agenten arbeiten.',
  admin: 'Alles: die Rollen der Mitglieder, alle Bereiche, den Workspace umbenennen.',
};

/** Lower index = stronger role. */
const rank = (role: WorkspaceRole) => WORKSPACE_ROLES.indexOf(role);

export const atLeast = (role: WorkspaceRole, min: WorkspaceRole) => rank(role) <= rank(min);

/** Creating (areas, agents, orders to the AI): members and up. */
export const canCreateDecks = (role: WorkspaceRole) => atLeast(role, 'member');
export const canRenameWorkspace = (role: WorkspaceRole) => atLeast(role, 'admin');
export const canManageMembers = (role: WorkspaceRole) => atLeast(role, 'admin');
export const canManageIntegrations = (role: WorkspaceRole) => atLeast(role, 'admin');

/** Roles the actor may give anyone: all of them for admins, none below. Includes the current one. */
export const assignableRoles = (actor: WorkspaceRole): WorkspaceRole[] =>
  canManageMembers(actor) ? [...WORKSPACE_ROLES] : [];
