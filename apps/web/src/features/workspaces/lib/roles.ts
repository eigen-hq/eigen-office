import { WORKSPACE_ROLES, type Workspace, type WorkspaceRole } from '@slider/shared';
import { t } from '@/lib/i18n';

/**
 * Workspace role rules on the client – mirrors `apps/api/src/services/workspaces/roles.ts`,
 * only to show or hide controls. The API stays the authority; its errors are shown as toasts.
 */

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  admin: t('Admin'),
  member: t('Mitglied'),
  reviewer: t('Reviewer'),
  viewer: t('Betrachter'),
};

const ROLE_HINTS: Record<WorkspaceRole, string> = {
  viewer: t('Dateien und Bereiche nur ansehen, in ihren Chats nur mitlesen.'),
  reviewer: t('Dateien ansehen und kommentieren, in den Chats der Bereiche mitschreiben.'),
  member: t('Dateien bearbeiten und hochladen, Bereiche und Agenten anlegen.'),
  admin: t('Alles: die Rollen der Mitglieder, alle Bereiche, den Workspace umbenennen.'),
};

/** What a role may do, in words. */
export const roleHint = (role: WorkspaceRole) => ROLE_HINTS[role];

/** Lower index = stronger role. */
const rank = (role: WorkspaceRole) => WORKSPACE_ROLES.indexOf(role);

export const atLeast = (role: WorkspaceRole, min: WorkspaceRole) => rank(role) <= rank(min);

/** Making agents and writing to them: members and up. */
export const canUseAgents = (workspace: Pick<Workspace, 'role'>) =>
  atLeast(workspace.role, 'member');
export const canRenameWorkspace = (role: WorkspaceRole) => atLeast(role, 'admin');

/**
 * Roles the actor may give: for admins all but admin, none below. Admin is the company login's
 * admin group: nobody is made or unmade admin by hand.
 */
export const assignableRoles = (actor: WorkspaceRole): WorkspaceRole[] =>
  atLeast(actor, 'admin') ? WORKSPACE_ROLES.filter((role) => role !== 'admin') : [];
