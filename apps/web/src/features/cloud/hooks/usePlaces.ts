import { parsePath, useLocation, useSearchParams, type NavigateOptions } from 'react-router';
import { ALL_MAILBOXES, waitsFor } from '@slider/shared';
import { useMailInboxCount, useMailThreads, useTodos } from '@/lib/api';
import { routes } from '@/lib/routes';
import {
  chatsOf,
  isMailChat,
  isNewKind,
  useChatOrNull,
  useWorkspaceDrafts,
  withMailChats,
} from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { conversationOf, useChatPath, withoutAgents } from '../components/ChatActions';
import { COMMUNITY_QUERY, listedAreas, withOwnArea } from '../lib/areas';
import { useCloud } from './useCloud';
import { useLastArea, useLastChat } from './useCommunity';
import { lastPageState, useLastPages, type LastPage } from './useLastPages';
import { useTeam } from './useTeam';

/**
 * The row of the page one is on among `hrefs` (a tree's `selectedRoute`): the longest whose
 * address the page's starts with – as the router's links lit before.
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

/**
 * The app's places as the side bar and a phone's bar at the lower edge (`PlacesBar`) show them:
 * where one is, where each leads, how much waits there.
 */
export function usePlaces() {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const { workspace, home } = ui;
  const { pathname } = useLocation();
  // „Neu“'s page stands over the page it was opened from (`?neu=`): that one is not where one is.
  const [params] = useSearchParams();
  const away = isNewKind(params.get('neu'));
  const threads = useMailThreads(ui.workspace.id).data;
  // „Post“: how many mails lie in the Posteingang, read or not – as its tab (the user, 2026-12-21).
  const inbox = useMailInboxCount(ui.workspace.id, chatUi ? ALL_MAILBOXES : '').data;
  // People and groups are „Team“'s, listed in its column (the user, 2026-12-21), agents
  // „Agenten“'s (2026-12-22); mails a colleague is on stay here.
  const all = withoutAgents(withMailChats(chatsOf(chatUi?.home), threads));
  const chats = all.filter(isMailChat);
  const drafts = useWorkspaceDrafts();
  // „Aufgaben“: how many wait in one's „Eingang“, as its group there (the user, 2026-12-24).
  const todos = useTodos(ui.workspace.id).data ?? [];
  const todosWaiting = todos.filter((todo) => waitsFor(todo, ui.userId)).length;
  // One's own too („Mein Bereich“): opened from „Bereiche“, it lights it as any area.
  const areas = withOwnArea(home) ?? [];
  // The row of the page one is on in each tree. An area's agent or folder lies under its area
  // (`barRow`): that row, not „Agenten“; under „Neu“'s page no place is.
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
    : away
      ? null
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
  const passing =
    besideColumn &&
    (pathname === routes.cloudAreas(workspace.id) || pathname === routes.cloudTeam(workspace.id));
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
  return {
    /** The place one is in, by its route; `null`: in none. */
    placeShown,
    /** On a page deeper than a place's own (a mail, a chat, an area) – `routes.cloud` only passes on. */
    deeper: pathname !== routes.cloud(workspace.id) && !placeRoutes.includes(pathname),
    /** The place this page is kept for (`useKeepLastPage`) – by one alone, what is always there. */
    placeKept: passing ? null : placeShown,
    /** Where a place's row leads. */
    way,
    chats,
    drafts,
    todosWaiting,
    inboxCount: inbox?.count,
    inboxUnread: inbox?.unread,
    team,
  };
}
