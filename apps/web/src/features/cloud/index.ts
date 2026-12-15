/** Public API of Cloud (the workspace's files). Route pages stay out: each keeps its own chunk. */
export {
  AppLogo,
  AppSwitcher,
  CloudLogo,
  SenderLogo,
  ReaderLogo,
  WriterLogo,
  suiteApps,
  useOpenApp,
  type AppEntry,
} from './components/AppSwitcher';
export {
  CloudChatButton,
  CompanionChat,
  FileChat,
  FileChatButton,
  WorkspaceChat,
} from './components/CloudChat';
export { AiSessions } from './components/AiSessions';
export { closeCloudChat } from './lib/chat-open';
export { DateButton } from './components/calendar/DateButton';
export { MeetingNotice } from './components/calendar/MeetingNotice';
export { CalendarPreferences } from './components/calendar/CalendarPreferences';
export { lastCalendarKey, plainEventCalendar } from './lib/event-calendar';
export { AppMark, AppTag, type AppName } from './components/AppMark';
export { FilesPreferences } from './components/FilesPreferences';
export { DestinationDialog, type Destination } from './components/DestinationDialog';
export { keptText } from './lib/kept';
export { appFor, whereOf } from './lib/kinds';
export { cloudChatPath } from './lib/chat-path';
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
export { AgentFace } from './components/AgentFace';
export { useDeleteAgentAction } from './components/AgentActions';
export { AgentChat } from './components/AgentChat';
export { CallEntry, CallMeta, CallRecordView } from './components/CallRecord';
export { AgentComposer } from './components/AgentComposer';
export { AsideAgent, AsideBullets, AsidePart } from './components/AsidePart';
export { AgentDesk } from './components/AgentDesk';
export {
  AsideToggle,
  useAgentAside,
  useAsideRoom,
  useAgentCardsShown,
  useKeptWidth,
} from './components/AgentAside';
export { GIVE_WAY_TO_PANEL } from './lib/panel';
export { AgentList, AgentListSkeleton, GRID as AGENT_GRID } from './components/AgentList';
export { CloudProvider } from './hooks/useCloud';
export { Empty, LoadFailed } from './components/Empty';
export { NamedIcon } from './components/Named';
export { namedHref, type Named } from './lib/named';
export { AgentAsks } from './components/AgentAsks';
export { AreaAvatar, AreaDot } from './components/AreaDot';
/** What Sender's side bar shares with Cloud's: the areas as a tree, their marks. */
export { AreaMarkOf } from './components/AreaMark';
export { areasShown } from './lib/areas';
export { useClosedAreas } from './hooks/useClosedAreas';
export { PeopleGraph } from './components/PeopleGraph';
export { peopleFound } from './lib/people-graph';
export { VersionList } from './components/VersionList';
/** A page of widgets – „Aktuell“'s board, also Sender's overviews. */
export { HomeBoard } from './home/HomeBoard';
export {
  Nothing,
  SHARED_INFO,
  SHARED_VIEWS,
  useFrame,
  useHomePage,
  WidgetHead,
} from './home/frame';
export type { BoardKit, WidgetInfo } from './home/kit';
export { SHARED_DEFAULTS, useHomeLayout, type BoardSpec, type WidgetDefaults } from './home/layout';
// The phone beside the computer (`features/companion`) shows Cloud's parts as Cloud does.
export { ActivityFeed } from './components/ActivityFeed';
export { hasPagePreview, PagePreview } from './components/PagePreview';
export { CalendarAside } from './components/calendar/CalendarAside';
export { useHiddenCalendars } from './components/calendar/CalendarList';
export { UpcomingEvents } from './components/calendar/UpcomingEvents';
export { at, clock, dayFormat, todayNoon } from './components/calendar/days';
export { useCalendarSource } from './components/calendar/sources';
export { useBusyDays } from './components/calendar/useBusyDays';
export { EventPanel } from './components/calendar/EventPanel';
export { MyTodos, TodoPanel } from './components/todos/TodoList';
export { CoverHead, usePagePicks, usePicksPage, type CloudPicks } from './components/CloudPage';
export { useHeadCover } from './hooks/usePageCover';
export { useStoredChoice } from './hooks/useStoredChoice';
export { SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';
