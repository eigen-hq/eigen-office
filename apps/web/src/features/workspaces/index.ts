/** Public API of the workspaces feature. Route pages stay out, so they keep their own lazy chunks. */
export { AccountButton, AccountMenu, AccountPanel } from './components/AccountMenu';
export { WorkspaceButton, WorkspaceMenu, WorkspacePanel } from './components/WorkspaceMenu';
export { InstallationArrival } from './components/InstallationArrival';
export { WorkspaceMark } from './components/WorkspaceMark';
export { PageTools } from './components/PageTools';
export { ViewSearch } from './components/ViewSearch';
export { startViewSwitch, useViewSwitchTop } from './components/viewSwitch';
export { useActiveWorkspace, useWorkspace } from './hooks/useWorkspace';
export { useAgentAvatars } from './hooks/useAgentAvatars';
export { canUseAgents, ROLE_LABELS } from './lib/roles';
export { atLeast } from './lib/roles';
export { DeleteEmoji, NewEmoji } from './components/EmojiSection';
export { EMOJI_PICTURES } from './lib/emoji-pictures';
