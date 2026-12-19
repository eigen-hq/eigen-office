/**
 * Workspaces and members (BER-129). In the UI too it is a "Workspace" (BER-130). An installation
 * has one, the company's (`../managed-accounts`).
 *
 * - `./roles`: roles, deck permissions, membership lookups (no further service imports)
 * - `./usage`: members, decks and storage of a workspace (plain numbers)
 * - `./workspaces`: listing, renaming, logo, deleting
 * - `./ai`: the AI's name and call notes (its keys and models are the platform's)
 * - `./members`: member list, role changes, leaving and removing
 * - `./departure`: what happens to the old decks of someone who goes (BER-165)
 */

export { getRole, requireRole } from './roles';
export { getUsageDetails } from './usage';
export { getWorkspaceAi, updateWorkspaceAi } from './ai';
export {
  createWorkspace,
  deleteWorkspace,
  ensurePersonalWorkspace,
  getWorkspace,
  listWorkspaces,
  PERSONAL_WORKSPACE_NAME,
  removeWorkspaceLogo,
  renameWorkspace,
  setAgentAvatars,
  setWorkspaceLogo,
} from './workspaces';
export {
  listMembers,
  personProfile,
  removeMember,
  updateMemberRole,
  workspacePeople,
} from './members';
export { deleteDeckFiles } from './departure';
