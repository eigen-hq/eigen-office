import { TodayIcon } from '@/components/today-icon';
import { use, useEffect, useState, type DragEvent, type HTMLAttributes } from 'react';
import { SideBarApps } from './AppSwitcher';
import { parsePath, useLocation, useSearchParams, type NavigateOptions } from 'react-router';
import {
  ALL_MAILBOXES,
  type CloudNode,
  type CloudPin,
  type MailThreadSummary,
} from '@slider/shared';
import { useMailInboxCount, useMailThreads, usePinCloudNode, useTodos } from '@/lib/api';
import { useSideBarMoves } from '@/lib/page-give';
import {
  useFrameWipe,
  useGlide,
  useWipeTurn,
  WipeInFrames,
  WipePart,
  WipePick,
} from '@/components/motion';
import { useCurrentApp, type AppId } from '@/lib/apps';
import { isSenderPath, routes } from '@/lib/routes';
import { CallPlace } from '@/features/calls';
import { SideBarFoot, SideBarHead } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import {
  SideBarFolded as Folded,
  SideBarMark,
  sideBarHide as foldedHide,
  sideBarIcon,
  sideBarNav,
  useFoldLook,
  sideBarInked,
  sideBarPick,
  sideBarRow as rowClass,
  sideBarTurningRow,
} from '@/shell/SideBar';
import {
  chatsOf,
  isMailChat,
  mailGroupName,
  PinnedMark,
  ROW_MENU_CLASS,
  useRowMenu,
  withMailChats,
  isNewKind,
  Unread,
  useSenderOrNull,
  useWorkspaceDrafts,
} from '@/features/sender';
import { SidebarGroupLabel } from '@/components/ui/sidebar';
import {
  Tree,
  TreeCount,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { useLastArea, useLastChat } from '../hooks/useCommunity';
import { lastPageState, useKeepLastPage, useLastPages, type LastPage } from '../hooks/useLastPages';
import { useTeam } from '../hooks/useTeam';
import { COMMUNITY_QUERY, listedAreas, withOwnArea } from '../lib/areas';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { areaColor } from './AreaDot';
import { CommunityFloatCard, useCommunityFloat } from './CommunityFloat';
import {
  ChatSign,
  chatName,
  conversationOf,
  withoutAgents,
  useChatActions,
  useChatPath,
} from './ChatActions';
import { isMine } from './todos/order';
import { ActionContextMenu } from '@/components/action-menu';
import {
  BooksIcon,
  PersonSimpleTaiChiIcon,
  FolderIcon,
  FoldersIcon,
  ListChecksIcon,
  MailboxIcon,
  ScrollIcon,
  PencilSimpleIcon,
  PushPinIcon,
  UsersFourIcon,
  UserIcon,
  ChatsCircleIcon,
} from '@phosphor-icons/react';
import type { BarIcon } from '@/shell/SideBarPlaces';

/** Another app picked in the bar (`SideBarApps`): its bar, mounted anew, comes in turning from this. */
let turnOnMount: AppId | null = null;

/**
 * A row of the side bar as a place to drop onto: what is dragged inside the page goes to
 * `onNodes`, files from the desktop to `onFiles` (none: the row takes only the former).
 */
export function useRowDrop({
  enabled = true,
  self,
  onNodes,
  onFiles,
}: {
  enabled?: boolean;
  /** The folder the row stands for: it cannot be dropped onto itself. */
  self?: string;
  onNodes: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
}) {
  const ui = useCloud();
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) =>
    enabled &&
    !ui.dragged().some((node) => node.id === self) &&
    (ui.dragged().length > 0 || (!!onFiles && event.dataTransfer.types.includes('Files')));
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = ui.dragged().length > 0 ? 'move' : 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const nodes = ui.dragged();
        if (nodes.length > 0) {
          ui.setDragged([]);
          onNodes(nodes);
        } else onFiles?.(event.dataTransfer);
      },
    },
  };
}

/** Files dropped from the desktop go up into `target`; what cannot be read is said. */
export function useFilesInto() {
  const ui = useCloud();
  return (data: DataTransfer, target: CloudTarget) => {
    droppedFiles(data).then(
      (files) => ui.upload(files, target),
      () => ui.notify(DROP_FAILED, 'danger'),
    );
  };
}

// Inside the row: the list it stands in scrolls and would cut a frame around it.
const overClass = 'bg-accent text-foreground ring-1 ring-ring/50 ring-inset';

/**
 * The row of the page one is on among `hrefs` (a tree's `selectedRoute`): the longest whose
 * address the page's starts with – as the router's links lit before.
 */
function currentOf(hrefs: readonly string[], pathname: string) {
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
 * A row of the bar on the kit's tree: on the ink where one is, its icon alone when folded. While
 * the bar turns (`wiping`) the ink is a box of its own under the rows (`WipePick`).
 */
const barItemClass =
  (
    folded: boolean,
    wiping: boolean,
    extra?: (state: TreeItemRenderProps) => string | false | undefined,
  ) =>
  (state: TreeItemRenderProps) =>
    cn(
      (wiping ? sideBarTurningRow : rowClass)({ isActive: state.isCurrent }),
      'gap-0 p-0',
      folded && 'bar-beside:w-8',
      extra?.(state),
    );

/** The row's link, as wide as the row: its icon, its name, what it says beside them. */
// Folded, its mark in the row's middle: a 24px avatar wider than the 16px content box overflows
// both sides alike, as it does top and bottom.
const barLinkClass = 'flex min-w-0 flex-1 items-center gap-2 self-stretch';

/** shadcn's sidebar menu button's padding, on what fills the row: room for its action at the end. */
const barPadClass = 'p-2 group-has-data-[sidebar=menu-action]/menu-item:pr-8';

/**
 * What a row of the bar holds, filling it: a place to drop onto (`useRowDrop`'s handlers – React
 * Aria passes no drag events on), its name for the pointer when folded, a menu's handlers. The bar
 * turning, it wipes inside its row (`useFrameWipe`).
 */
function BarRow({
  isCurrent,
  drop,
  title,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'className'> & {
  /** The row one is on (`TreeItem`'s state). */
  isCurrent: boolean;
  drop?: ReturnType<typeof useRowDrop>;
  /** Folded: the name under the pointer. */
  title?: string;
}) {
  const folded = use(Folded);
  const { wiping, content } = useFrameWipe(isCurrent);
  return (
    <div
      {...rest}
      {...drop?.handlers}
      {...content}
      title={folded ? title : undefined}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-[inherit]',
        barPadClass,
        drop?.over && overClass,
        content.className,
        wiping && sideBarInked,
      )}
    >
      {children}
    </div>
  );
}

/** A place at the top of the bar („Agenten“, „Dateien“ …): a row of the places' tree. */
function NavRow({
  to,
  href = to,
  routerOptions,
  icon,
  count,
  onNodes,
  onFiles,
  areas = false,
  children,
}: {
  to: string;
  /** Where a click goes, if not to the place's own address – and what goes with it. */
  href?: string;
  routerOptions?: NavigateOptions;
  icon: BarIcon;
  count?: number;
  /** With it the row is a place to drop what is dragged in the page. */
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  /** „Bereiche“: its column floats beside the row while an area fills the page. */
  areas?: boolean;
  children: string;
}) {
  const folded = use(Folded);
  const { wiping } = useFrameWipe();
  return (
    <TreeItem
      id={to}
      href={href}
      routerOptions={routerOptions}
      textValue={children}
      className={barItemClass(folded, wiping)}
      row={({ isCurrent }) => (
        <NavRowBody
          isCurrent={isCurrent}
          icon={icon}
          count={count}
          onNodes={onNodes}
          onFiles={onFiles}
          areas={areas}
          label={children}
        />
      )}
    />
  );
}

function NavRowBody({
  isCurrent,
  icon: Icon,
  count,
  onNodes,
  onFiles,
  areas,
  label,
}: {
  isCurrent: boolean;
  icon: BarIcon;
  count?: number;
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  areas: boolean;
  label: string;
}) {
  const drop = useRowDrop({ enabled: !!onNodes, onNodes: onNodes ?? (() => {}), onFiles });
  const folded = use(Folded);
  const floating = !!useCommunityFloat()?.on && areas;
  const link = (
    <TreeLink
      // „Bereiche“'s fills its row, padding and all: the pointer anywhere on it brings the column.
      className={cn(barLinkClass, areas && '-m-2 p-2')}
      aria-label={folded ? label : undefined}
    >
      <Icon className={sideBarIcon} />
      <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{label}</span>
      <TreeCount count={count ?? 0} className={cn(folded && foldedHide)} />
    </TreeLink>
  );
  return (
    <BarRow isCurrent={isCurrent} drop={drop} title={floating ? undefined : label}>
      {areas ? <CommunityFloatCard>{link}</CommunityFloatCard> : link}
    </BarRow>
  );
}

/** A pinned folder: a link to it; a right click lets it go. */
function PinItem({ pin }: { pin: CloudPin }) {
  const ui = useCloud();
  const folded = use(Folded);
  const { wiping } = useFrameWipe();
  return (
    <TreeItem
      id={pin.id}
      href={routes.cloudFolder(ui.workspace.id, pin.id)}
      textValue={pin.name}
      className={barItemClass(folded, wiping)}
      row={({ isCurrent }) => <PinRow pin={pin} isCurrent={isCurrent} />}
    />
  );
}

function PinRow({ pin, isCurrent }: { pin: CloudPin; isCurrent: boolean }) {
  const ui = useCloud();
  const unpin = usePinCloudNode(ui.workspace.id);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const target = { parentId: pin.id, name: pin.name };
  const filesInto = useFilesInto();
  const drop = useRowDrop({
    self: pin.id,
    onNodes: (nodes) => ui.moveInto(nodes, target),
    onFiles: (data) => filesInto(data, target),
  });
  const folded = use(Folded);
  return (
    <>
      <BarRow
        isCurrent={isCurrent}
        drop={drop}
        title={pin.name}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
        }}
      >
        <TreeLink className={barLinkClass} aria-label={folded ? pin.name : undefined}>
          <FolderIcon
            className={sideBarIcon}
            style={pin.color ? { color: areaColor(pin.color) } : undefined}
          />
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{pin.name}</span>
        </TreeLink>
      </BarRow>
      {menuAt && (
        <ActionContextMenu
          label={`Aktionen für den Ordner ${pin.name}`}
          actions={[
            {
              label: 'Lösen',
              icon: <PushPinIcon />,
              onSelect: () =>
                unpin.mutate(
                  { id: pin.id, pinned: false },
                  { onError: (error) => ui.notify(error.message, 'danger') },
                ),
            },
          ]}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      )}
    </>
  );
}

/**
 * A mail a colleague is on, under the places. Its menu (right click, long press) pins it to the top
 * of them or lets it go.
 */
function ChatItem({ chat, to }: { chat: MailThreadSummary; to: string }) {
  const folded = use(Folded);
  const { wiping } = useFrameWipe();
  return (
    <TreeItem
      id={chat.id}
      href={to}
      textValue={mailGroupName(chat)}
      className={barItemClass(folded, wiping, (state) =>
        cn(chat.unread > 0 && !state.isCurrent && 'font-semibold text-foreground', ROW_MENU_CLASS),
      )}
      row={({ isCurrent }) => <ChatRow chat={chat} to={to} isCurrent={isCurrent} />}
    />
  );
}

function ChatRow({
  chat,
  to,
  isCurrent,
}: {
  chat: MailThreadSummary;
  to: string;
  isCurrent: boolean;
}) {
  const folded = use(Folded);
  const menu = useRowMenu();
  const actions = useChatActions(chat, to);
  const mark = <ChatSign chat={chat} className={sideBarIcon} />;
  const name = chatName(chat);
  return (
    <>
      <BarRow isCurrent={isCurrent} title={name} {...menu.captureProps}>
        <TreeLink className={barLinkClass} aria-label={folded ? name : undefined}>
          <SideBarMark>{mark}</SideBarMark>
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{name}</span>
          {chat.pinnedAt && <PinnedMark className={cn(folded && foldedHide)} />}
          <span className={cn('flex', folded && foldedHide)}>
            <Unread count={chat.unread} mentioned={false} />
          </span>
        </TreeLink>
      </BarRow>
      {menu.at && (
        <ActionContextMenu
          label={`Aktionen für „${name}“`}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}

/**
 * Cloud's side bar: the lists across folders, the areas with their
 * colours, and at its foot how full the workspace is.
 */
export function CloudSidebar({
  className,
  folded = false,
  onFold,
  head = false,
}: {
  className?: string;
  /** Icons alone (where the bar stands beside the page). */
  folded?: boolean;
  onFold: (folded: boolean) => void;
  /**
   * Beside the page (wide, no header): the bar holds what the header did – the app
   * (`SideBarHead`). No „Neu“ and no search button there (the user, 2026-12-22): what is new is
   * made on its own page, the search is ⇧⌘F.
   */
  head?: boolean;
}) {
  const ui = useCloud();
  const sender = useSenderOrNull();
  // Sender is Cloud with other places on at first (the user, 2026-12-17): only contacts, mail
  // and drafts – agents, to-dos, files and notes offered off; kept apart, „Anpassen“ each its own.
  const { pathname } = useLocation();
  const inSender = isSenderPath(pathname);
  // „Neu“'s page stands over the page it was opened from (`?neu=`): that one is not where one is.
  const [params] = useSearchParams();
  const away = isNewKind(params.get('neu'));
  const threads = useMailThreads(ui.workspace.id).data;
  // „Post“: how many mails lie in the Posteingang, read or not – as its tab (the user, 2026-12-21).
  const inboxCount = useMailInboxCount(ui.workspace.id, sender ? ALL_MAILBOXES : '').data?.count;
  // People and groups are „Team“'s, listed in its column (the user, 2026-12-21), agents
  // „Agenten“'s (2026-12-22); mails a colleague is on stay here.
  const all = withoutAgents(withMailChats(chatsOf(sender?.home), threads));
  const chats = all.filter(isMailChat);
  const drafts = useWorkspaceDrafts();
  // What is one's to do: one's own and an area's given to one – open.
  const todos = useTodos(ui.workspace.id).data ?? [];
  const myTodos = todos.filter((todo) => isMine(todo, ui.userId)).length;
  const filesInto = useFilesInto();
  const { workspace, home } = ui;
  useSideBarMoves(folded);
  // Folding: open till the width has arrived (`useFoldLook`) – the bar glides one choice faster
  // than the movements set (`useGlide`); the apps wipe in and out as long (`useWipeTurn`).
  const glide = useGlide();
  const motionMs = glide.ms;
  const look = useFoldLook(folded, motionMs);
  // The logo turns the bar to the apps (`SideBarApps`), a press there or on it again turns it on
  // to the app's bar – always onward, as a tab after another (the user, 2026-12-21). Going to
  // another page turns it back. Another app's bar is mounted anew: it comes in turning too. Only
  // what is in the rows wipes, the picked one's box glides to the next (the user, 2026-12-22).
  const [appsOn, setAppsOn] = useState<string | null>(null);
  const apps = appsOn === pathname;
  const [from] = useState(() => turnOnMount);
  useEffect(() => {
    turnOnMount = null;
  }, []);
  const turn = (next: boolean) => setAppsOn(next ? pathname : null);
  const {
    first: barTurn,
    second: appsTurn,
    moving,
    onAnimationEnd,
  } = useWipeTurn(apps, from !== null);
  // Another app opened: the one left is still the picked one as the apps turn away, so the box
  // starts from it.
  const [leaving, setLeaving] = useState(from);
  const app = useCurrentApp();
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
    ? routes.cloudArea(workspace.id, firstArea.id)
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
  useKeepLastPage(passing ? null : placeShown);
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
  const pinRoute = currentOf(
    (home?.pins ?? []).map((pin) => routes.cloudFolder(workspace.id, pin.id)),
    pathname,
  );
  const chatRoute = currentOf(chats.map(chatPath), pathname);
  // „Anpassen“ (`SideBarPlaces`): a right click anywhere on the bar (the user, 2026-12-22) that no
  // row of it took for its own menu; not over the apps, nor while it is on.
  const placesMenu = useRowMenu();
  const [customizing, setCustomizing] = useState(false);
  return (
    <Folded value={look}>
      <nav
        aria-label={inSender ? 'Sender' : 'Workspace'}
        onContextMenu={(event) => {
          if (event.defaultPrevented || apps || (customizing && !folded)) return;
          placesMenu.props.onContextMenu(event);
        }}
        className={cn(sideBarNav(folded, look), className)}
        style={glide.style}
      >
        {/* The app, then a free row: the places stay level with the page's rows. */}
        {head && (
          <>
            <SideBarHead apps={apps} onApps={() => turn(!apps)} />
            <div className="h-8 shrink-0" />
          </>
        )}
        {/* Under its head one list that scrolls as a whole – places, areas, chats, a free row
          between them; no parts of their own to drag or scroll (the user, 2026-12-16). */}
        <div
          className="relative flex min-h-0 flex-1 flex-col"
          onAnimationEnd={() => {
            onAnimationEnd();
            // Turned in the bar that stayed: none is mounted anew for it.
            if (!apps) {
              turnOnMount = null;
              setLeaving(null);
            }
          }}
        >
          {moving && <WipePick on={apps} className={sideBarPick} />}
          <WipeInFrames value={barTurn.state}>
            <div
              inert={apps}
              className={cn(
                'no-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto',
                // Not `hidden`: it keeps how far it is scrolled.
                barTurn.gone && 'invisible',
              )}
            >
              <div className="flex shrink-0 flex-col gap-1">
                {/* Right click on the bar › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
                <SideBarPlaces
                  app={inSender ? 'sender' : 'cloud'}
                  selectedRoute={placeShown}
                  menu={placesMenu}
                  editing={customizing}
                  onEditing={(on) => {
                    setCustomizing(on);
                    // Folded to its icons it has no room for the switches: it opens.
                    if (on && folded) onFold(false);
                  }}
                  places={[
                    {
                      // What works shows on the agents' page, not as a count here.
                      id: 'agents',
                      route: routes.cloudAgents(workspace.id),
                      label: 'Agenten',
                      icon: PersonSimpleTaiChiIcon,
                      shown: !inSender,
                      row: (
                        <NavRow
                          {...way(routes.cloudAgents(workspace.id))}
                          icon={PersonSimpleTaiChiIcon}
                        >
                          Agenten
                        </NavRow>
                      ),
                    },
                    {
                      // Every area as a list (the user, 2026-12-20, as Slack's): the bar's one row
                      // for them, folded or not – no area of its own in it.
                      id: 'areas',
                      route: routes.cloudAreas(workspace.id),
                      label: 'Bereiche',
                      icon: UsersFourIcon,
                      href: way(routes.cloudAreas(workspace.id)).href,
                      row: (
                        <NavRow
                          {...way(routes.cloudAreas(workspace.id))}
                          icon={UsersFourIcon}
                          areas
                        >
                          Bereiche
                        </NavRow>
                      ),
                    },
                    {
                      // The chats with people and groups, and how much in them is unread – a row of
                      // its own, no longer a tab beside the areas (the user, 2026-12-22).
                      id: 'team',
                      route: routes.cloudTeam(workspace.id),
                      count: team.unread,
                      label: 'Team',
                      icon: ChatsCircleIcon,
                      href: way(routes.cloudTeam(workspace.id)).href,
                      available: !!sender,
                      row: (
                        <NavRow
                          {...way(routes.cloudTeam(workspace.id))}
                          icon={ChatsCircleIcon}
                          count={team.unread}
                        >
                          Team
                        </NavRow>
                      ),
                    },
                    {
                      id: 'todos',
                      route: routes.cloudTodos(workspace.id),
                      count: myTodos,
                      label: 'Aufgaben',
                      icon: ListChecksIcon,
                      shown: !inSender,
                      row: (
                        <NavRow
                          {...way(routes.cloudTodos(workspace.id))}
                          icon={ListChecksIcon}
                          count={myTodos}
                        >
                          Aufgaben
                        </NavRow>
                      ),
                    },
                    {
                      // Dropped on, it goes to one's own – as what comes in on „Dateien“'s „Alle“.
                      id: 'files',
                      route: routes.cloudFiles(workspace.id),
                      label: 'Dateien',
                      icon: FoldersIcon,
                      shown: !inSender,
                      available: home?.ownFiles !== false,
                      row: (
                        <NavRow
                          {...way(routes.cloudFiles(workspace.id))}
                          icon={FoldersIcon}
                          onNodes={(nodes) => ui.moveInto(nodes, ui.ownFiles)}
                          onFiles={(data) => filesInto(data, ui.ownFiles)}
                        >
                          Dateien
                        </NavRow>
                      ),
                    },
                    {
                      // Fonts, presentations, colours, symbols, emoji (the user, 2026-12-22).
                      id: 'library',
                      route: routes.cloudLibrary(workspace.id),
                      label: 'Bibliothek',
                      icon: BooksIcon,
                      shown: !inSender,
                      row: (
                        <NavRow {...way(routes.cloudLibrary(workspace.id))} icon={BooksIcon}>
                          Bibliothek
                        </NavRow>
                      ),
                    },
                    {
                      // Everyone of the workspace – off at first in Cloud, on in Sender, „Anpassen“.
                      id: 'contacts',
                      route: routes.cloudContacts(workspace.id),
                      label: 'Kontakte',
                      icon: UserIcon,
                      shown: inSender,
                      row: (
                        <NavRow {...way(routes.cloudContacts(workspace.id))} icon={UserIcon}>
                          Kontakte
                        </NavRow>
                      ),
                    },
                    {
                      // One's own notes – a folder in one's own files, so only where there are those
                      // (the id from when they were „Seiten“, so kept orders keep them).
                      id: 'pages',
                      route: routes.cloudNotes(workspace.id),
                      label: 'Notizen',
                      icon: ScrollIcon,
                      shown: !inSender,
                      available: home?.ownFiles !== false,
                      row: (
                        <NavRow {...way(routes.cloudNotes(workspace.id))} icon={ScrollIcon}>
                          Notizen
                        </NavRow>
                      ),
                    },
                    {
                      // Over „Post“ (the user, 2026-12-19) – besides the button in the side bar's head.
                      id: 'calendar',
                      route: routes.cloudCalendar(workspace.id),
                      label: 'Kalender',
                      icon: TodayIcon,
                      row: (
                        <NavRow {...way(routes.cloudCalendar(workspace.id))} icon={TodayIcon}>
                          Kalender
                        </NavRow>
                      ),
                    },
                    {
                      // Mail from outside – a colleague's lands in the chat with them.
                      id: 'mail',
                      route: routes.cloudMail(workspace.id),
                      count: inboxCount,
                      label: 'Post',
                      icon: MailboxIcon,
                      available: !!sender,
                      row: (
                        <NavRow
                          {...way(routes.cloudMail(workspace.id))}
                          icon={MailboxIcon}
                          count={inboxCount}
                        >
                          Post
                        </NavRow>
                      ),
                    },
                    {
                      // What was written in any chat and not sent – across areas, groups and people.
                      id: 'drafts',
                      route: routes.cloudDrafts(workspace.id),
                      count: drafts.length,
                      label: 'Entwürfe',
                      icon: PencilSimpleIcon,
                      available: !!sender,
                      row: (
                        <NavRow
                          {...way(routes.cloudDrafts(workspace.id))}
                          icon={PencilSimpleIcon}
                          count={drafts.length}
                        >
                          Entwürfe
                        </NavRow>
                      ),
                    },
                  ]}
                />
                {home && home.pins.length > 0 && (
                  <>
                    <WipePart className={cn(look && foldedHide)}>
                      <SidebarGroupLabel>Angepinnt</SidebarGroupLabel>
                    </WipePart>
                    {look && (
                      <WipePart className="hidden bar-beside:block">
                        <div className="mx-2 flex h-8 items-center">
                          <div className="flex-1 border-t border-border" />
                        </div>
                      </WipePart>
                    )}
                    <Tree aria-label="Angepinnt" selectedRoute={pinRoute}>
                      {home.pins.map((pin) => (
                        <PinItem key={pin.id} pin={pin} />
                      ))}
                    </Tree>
                  </>
                )}
              </div>
              {/* Mails a colleague is on, set apart by a free row as the areas are from the places; the
              chats with people are „Team“'s, the agents on „Agenten“. */}
              {sender && chats.length > 0 && (
                <>
                  <div className="h-8 shrink-0" />
                  <Tree aria-label="Chats" selectedRoute={chatRoute} className="shrink-0">
                    {chats.map((chat) => (
                      <ChatItem key={chat.id} chat={chat} to={chatPath(chat)} />
                    ))}
                  </Tree>
                </>
              )}
            </div>
          </WipeInFrames>
          {/* The apps in the bar's place, their rows where its rows stand. */}
          <WipeInFrames value={appsTurn.state}>
            <div
              inert={!apps}
              className={cn('absolute inset-0 flex flex-col', appsTurn.gone && 'hidden')}
            >
              <SideBarApps
                workspaceId={workspace.id}
                leaving={leaving}
                onPick={(other) => {
                  // Another app: these stay till its bar is there and turns on from them – while it
                  // loaded, this bar turned back first and the box went twice.
                  if (other) {
                    turnOnMount = app;
                    setLeaving(app);
                  } else turn(false);
                }}
              />
            </div>
          </WipeInFrames>
        </div>
        {/* On a page without a column of its own the call stands here, the bar unfolded (the user,
            2026-12-22) – in the free row over the foot (its `pt-8`), level with the column's. */}
        {head && !folded && <CallPlace name="bar" className="relative z-10 -mb-8 px-px" />}
        {/* At its foot: one's profile, the workspace, the settings (`SideBarFoot`); on narrow
          screens (the panel) nothing – no storage (the user, 2026-12-21). */}
        {head && <SideBarFoot folded={folded} onFold={onFold} />}
      </nav>
    </Folded>
  );
}
