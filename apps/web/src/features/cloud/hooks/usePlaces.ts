import { parsePath, useLocation, type NavigateOptions } from 'react-router';
import {
  AddressBookTabsIcon,
  BooksIcon,
  ChatsCircleIcon,
  FoldersIcon,
  ListChecksIcon,
  MailboxIcon,
  NotepadIcon,
  PencilSimpleIcon,
  PersonSimpleTaiChiIcon,
  UsersFourIcon,
} from '@phosphor-icons/react';
import { TodayIcon } from '@/components/today-icon';
import { useMailThreads } from '@/lib/api';
import { routes } from '@/lib/routes';
import {
  chatsOf,
  isMailChat,
  useChatOrNull,
  useWorkspaceDrafts,
  withMailChats,
} from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useWaiting } from '@/hooks/use-waiting';
import type { SideBarPlace } from '@/shell/SideBarPlaces';
import { conversationOf, useChatPath, withoutAgents } from '../components/ChatActions';
import { COMMUNITY_QUERY, listedAreas, withOwnArea } from '../lib/areas';
import { useCloud } from './useCloud';
import { useLastArea, useLastChat } from './useCommunity';
import { lastPageState, useLastPages, type LastPage } from './useLastPages';
import { useTeam } from './useTeam';
import { t } from '@/lib/i18n';

/**
 * The row of the page one is on among `hrefs` (a tree's `selectedRoute`): the longest whose
 * address the page's starts with.
 */
export function currentOf(hrefs: readonly string[], pathname: string) {
  let current: string | null = null;
  for (const href of hrefs)
    if (
      (pathname === href || pathname.startsWith(`${href}/`)) &&
      (!current || href.length > current.length)
    )
      current = href;
  return current;
}

/** A place without the row its bar makes of it. */
type Place = Omit<SideBarPlace, 'row' | 'href'> & {
  /** How much of its count is new. */
  unread?: number | undefined;
};

/** What a place is called where only a dot shows its count: „Post, 6, 2 ungelesen“. */
export const placeName = (label: string, count = 0, unread = 0) =>
  [label, count !== unread && count, unread > 0 && t('{{unread}} ungelesen', { unread })]
    .filter(Boolean)
    .join(', ');

/**
 * The app's places as the side bar and a phone's bar at the lower edge (`PlacesBar`) show them:
 * where one is, where each leads, how much waits there.
 */
export function usePlaces() {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const { workspace, home } = ui;
  const { pathname } = useLocation();
  const threads = useMailThreads(ui.workspace.id).data;
  const waiting = useWaiting(ui.workspace.id, ui.userId, !!chatUi);
  // People and groups are „Team“'s, listed in its column (the user, 2026-12-21), agents
  // „Agenten“'s (2026-12-22); mails a colleague is on stay here.
  const all = withoutAgents(withMailChats(chatsOf(chatUi?.home), threads));
  const chats = all.filter(isMailChat);
  const drafts = useWorkspaceDrafts();
  // One's own too („Mein Bereich“): opened from „Bereiche“, it lights it as any area.
  const areas = withOwnArea(home) ?? [];
  // The row of the page one is on in each tree. An area's agent or folder lies under its area
  // (`barRow`): that row, not „Agenten“.
  const placeRoutes = [
    routes.cloudAgents(workspace.id),
    routes.cloudTodos(workspace.id),
    routes.cloudFiles(workspace.id),
    routes.cloudLibrary(workspace.id),
    routes.cloudContacts(workspace.id),
    routes.cloudNotes(workspace.id),
    routes.cloudCalendar(workspace.id),
    routes.cloudMail(workspace.id),
    routes.cloudDrafts(workspace.id),
    routes.cloudAreas(workspace.id),
    routes.cloudTeam(workspace.id),
  ];
  // The row alone, without the tab it is open at (a note's `notizen?von=…`).
  const barRow = ui.barRow?.split('?')[0] ?? null;
  const placeRoute = barRow
    ? placeRoutes.includes(barRow)
      ? barRow
      : null
    : currentOf(placeRoutes, pathname);
  const areaRoutes = areas.map((area) => routes.cloudArea(workspace.id, area.id));
  const areaRoute = barRow
    ? areaRoutes.includes(barRow)
      ? barRow
      : null
    : currentOf(areaRoutes, pathname);
  const chatPath = useChatPath();
  // A chat with people opens beside „Team“'s column: that row stands for it.
  const conversationRoute = barRow
    ? null
    : currentOf(all.filter((chat) => conversationOf(chat) !== null).map(chatPath), pathname);
  // Wide, „Bereiche“'s start is straight its first area, „Team“'s its latest chat, as their own
  // pages pass on to it (`AreasPage`, `TeamPage`): by way of that page the area already open was taken down and made anew – its
  // pictures flickered (the user, 2026-12-22).
  const besideColumn = useMediaQuery(COMMUNITY_QUERY);
  const firstArea = besideColumn ? listedAreas(home?.areas ?? [])[0] : undefined;
  const areasHref = firstArea
    ? routes.cloudAreaStart(workspace.id, firstArea.id)
    : routes.cloudAreas(workspace.id);
  const team = useTeam();
  const firstChat = besideColumn ? team.chats[0] : undefined;
  const teamHref = firstChat ? chatPath(firstChat) : routes.cloudTeam(workspace.id);
  // Neither areas nor chats are in the bar, „Bereiche“ and „Team“ alone (as Slack's): they stand for
  // each of them.
  const placeShown = areaRoute
    ? routes.cloudAreas(workspace.id)
    : conversationRoute
      ? routes.cloudTeam(workspace.id)
      : placeRoute;
  // A place opens where one was last in it (the user, 2026-12-22): the chat, the mailbox, the
  // folder … The one open now leads to its start – so does one whose last page is this one, though
  // it lies nowhere (any more): a folder deleted meanwhile.
  // Wide, their own addresses only pass on (`AreasPage`, `TeamPage`): not a page one was on.
  // Nor is a new group's: left, nothing of it is kept.
  const passing =
    pathname === routes.cloudNewGroup(workspace.id) ||
    (besideColumn &&
      (pathname === routes.cloudAreas(workspace.id) ||
        pathname === routes.cloudTeam(workspace.id)));
  const lastPages = useLastPages();
  // These two know whether the area or chat is still there, and where they start.
  const lists: Record<string, { last: LastPage | null; start: string }> = {
    [routes.cloudAreas(workspace.id)]: { last: useLastArea(), start: areasHref },
    [routes.cloudTeam(workspace.id)]: { last: useLastChat(), start: teamHref },
  };
  const way = (to: string): { to: string; href: string; routerOptions?: NavigateOptions } => {
    const list = lists[to];
    const last = list ? list.last : lastPages[to];
    return last && to !== placeShown && parsePath(last.to).pathname !== pathname
      ? { to, href: last.to, routerOptions: { state: lastPageState(last) } }
      : { to, href: list ? list.start : to };
  };
  // In the order as it ships (the user, 2026-12-24).
  const list: Place[] = [
    {
      id: 'agents',
      route: routes.cloudAgents(workspace.id),
      label: t('Agenten'),
      icon: PersonSimpleTaiChiIcon,
    },
    {
      // Every area as a list (the user, 2026-12-20, as Slack's): the bar's one row
      // for them, folded or not – no area of its own in it.
      id: 'areas',
      route: routes.cloudAreas(workspace.id),
      label: t('Bereiche'),
      icon: UsersFourIcon,
    },
    {
      // The chats with people and groups, and how much in them is unread – a row of
      // its own (the user, 2026-12-22).
      id: 'team',
      route: routes.cloudTeam(workspace.id),
      count: team.unread,
      unread: team.unread,
      label: t('Team'),
      icon: ChatsCircleIcon,
      available: !!chatUi,
    },
    {
      id: 'todos',
      route: routes.cloudTodos(workspace.id),
      count: waiting.todos ?? 0,
      label: t('Aufgaben'),
      icon: ListChecksIcon,
    },
    {
      id: 'files',
      route: routes.cloudFiles(workspace.id),
      label: t('Dateien'),
      icon: FoldersIcon,
      available: home?.ownFiles !== false,
    },
    {
      // One's own notes and the areas' – these also who has no files of their own
      // (the id from when they were „Seiten“, so kept orders keep them).
      id: 'pages',
      route: routes.cloudNotes(workspace.id),
      label: t('Notizen'),
      icon: NotepadIcon,
    },
    {
      // Mail from outside – a colleague's lands in the chat with them.
      id: 'mail',
      route: routes.cloudMail(workspace.id),
      count: waiting.mails,
      unread: waiting.unreadMails,
      label: t('Post'),
      icon: MailboxIcon,
      available: !!chatUi,
    },
    {
      // Everyone of the workspace.
      id: 'contacts',
      route: routes.cloudContacts(workspace.id),
      label: t('Kontakte'),
      icon: AddressBookTabsIcon,
    },
    {
      // Besides the button in the side bar's head.
      id: 'calendar',
      route: routes.cloudCalendar(workspace.id),
      label: t('Kalender'),
      icon: TodayIcon,
    },
    {
      // Fonts, presentations, colours, symbols, emoji (the user, 2026-12-22).
      id: 'library',
      route: routes.cloudLibrary(workspace.id),
      label: t('Bibliothek'),
      icon: BooksIcon,
    },
    {
      // What was written in any chat and not sent – across areas, groups and people.
      id: 'drafts',
      route: routes.cloudDrafts(workspace.id),
      count: drafts.length,
      label: t('Entwürfe'),
      icon: PencilSimpleIcon,
      available: !!chatUi,
    },
  ];
  return {
    /** All of them, in the app's own order – one's own is `arrangePlaces`'. */
    list,
    /** The place one is in, by its route; `null`: in none. */
    placeShown,
    /** On a page deeper than a place's own (a mail, a chat, an area) – `routes.cloud` only passes on. */
    deeper: pathname !== routes.cloud(workspace.id) && !placeRoutes.includes(pathname),
    /** The place this page is kept for (`useKeepLastPage`) – by one alone, what is always there. */
    placeKept: passing ? null : placeShown,
    /** Where a place's row leads. */
    way,
    chats,
  };
}
