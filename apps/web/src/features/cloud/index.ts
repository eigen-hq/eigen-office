/** Public API of Cloud (the workspace's files). Route pages stay out: each keeps its own chunk. */
export { AppLogo, AppSwitcher, SuiteLogo } from './components/AppSwitcher';
export { DateButton } from './components/calendar/DateButton';
export { plainEventCalendar } from './lib/event-calendar';
export { ColumnSearch } from './components/ColumnSearch';
export { AppMark, type AppName } from './components/AppMark';
export { FilesPreferences } from './components/FilesPreferences';
export { CalendarPreferences } from './components/calendar/CalendarPreferences';
/** A mailbox's calendars, kept at the mailbox (Post's „Einstellungen“). */
export { AccountCalendars } from './components/calendar/CalendarList';
export { ConnectionNameInput, RemoveCalendarsDialog } from './components/calendar/CalendarAccounts';
export { DestinationDialog, type Destination } from './components/DestinationDialog';
export { appFor, FILE_KINDS, SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';
export { pageTitle } from './lib/pages';
export { FileIcon } from './components/FileIcon';
export {
  canPlaceApps,
  cloudBridge,
  type AppWhere,
  type CloudApps,
  type PlacedApp,
} from './lib/computer';
/** Parts Sender's agent conversations share with Cloud's agent page. */
export { AgentAvatar } from './components/AgentAvatar';
export { useAgentPicture } from './hooks/useAgentPicture';
export { AgentChat } from './components/AgentChat';
export { CallEntry } from './components/CallRecord';
export { AgentComposer } from './components/AgentComposer';
export { AsidePart } from './components/AsidePart';
export { AgentDesk } from './components/AgentDesk';
export { AgentAuto } from './components/AgentAuto';
export { AgentWays } from './components/AgentWays';
export { useAgentAside, useKeptWidth } from './components/AgentAside';
export { useGiveWayToPanel } from './lib/panel';
export { AgentGroups, useAgentGroups } from './components/AgentGroups';
export { OrderField, useAgentOrdering } from './components/AgentOrder';
export { TILE_GRID, TILES_HEAD_ROOM } from './components/FileBrowser';
export { CloudProvider } from './hooks/useCloud';
export { Empty, LoadFailed } from './components/Empty';
export { NamedIcon } from './components/Named';
export { namedHref, type Named } from './lib/named';
export { AgentAsks } from './components/AgentAsks';
export { AreaMark } from './components/AreaMark';
/** What Sender's side bar shares with Cloud's: the areas as a tree, their marks. */
export {
  CoverPicture,
  FIELD_AT_FOOT,
  LIST_AT_FOOT,
  LIST_FOOT_ROOM,
  usePagePicks,
} from './components/CloudPage';
export { useStoredChoice } from './hooks/useStoredChoice';
