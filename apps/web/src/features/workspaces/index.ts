/** Public API of the workspaces feature. Route pages stay out, so they keep their own lazy chunks. */
export { AccountMenu } from './components/AccountMenu';
export { WorkspaceMenu } from './components/WorkspaceMenu';
export { InstallationArrival } from './components/InstallationArrival';
export { OnlineMembers } from './components/OnlineMembers';
export { WorkspaceMark } from './components/WorkspaceMark';
export { HeaderPopover } from './components/HeaderPopover';
export { ViewToolbar } from './components/ViewToolbar';
export { ViewSearch } from './components/ViewSearch';
export { ViewTitles, VIEW_NAMES, WorkspaceViews } from './components/WorkspaceViews';
export {
  startViewSwitch,
  useViewSwitchTop,
  VIEW_LINK_CLASS,
  VIEW_TITLE_CLASS,
} from './components/viewSwitch';
export { useActiveWorkspace, useStartWorkspace, useWorkspace } from './hooks/useWorkspace';
export { useAgentAvatars, useWorkspaceAgentAvatars } from './hooks/useAgentAvatars';
export { useSignOut } from './hooks/useSignOut';
export { canCreateDecks, ROLE_LABELS } from './lib/roles';
export { atLeast } from './lib/roles';
