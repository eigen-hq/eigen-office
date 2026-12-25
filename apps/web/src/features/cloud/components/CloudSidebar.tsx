import { TodayIcon } from '@/components/today-icon';
import { use, useState, type DragEvent, type HTMLAttributes } from 'react';
import { useLocation, type NavigateOptions } from 'react-router';
import { SharedElementTransition } from 'react-aria-components';
import { type CloudNode, type CloudPin, type MailThreadSummary } from '@slider/shared';
import { usePinCloudNode } from '@/lib/api';
import { useSideBarMoves } from '@/lib/page-give';
import { GroundSlide, useGlide, useGroundSlide } from '@/components/motion';
import { routes } from '@/lib/routes';
import { CallPlace } from '@/features/calls';
import { SideBarFoot, SideBarHead } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import { SideBarMenu, SideBarProfileName, type SideBarEditing } from '@/shell/SideBarProfiles';
import { useSideBarProfiles } from '@/shell/useSideBarProfiles';
import {
  SideBarFolded as Folded,
  SideBarMark,
  sideBarFoldedList,
  sideBarFoldedRow,
  sideBarHide as foldedHide,
  sideBarIcon,
  sideBarNav,
  useFoldLook,
  sideBarRow as rowClass,
} from '@/shell/SideBar';
import { mailGroupName, PinnedMark, Unread, useChatOrNull } from '@/features/chat';
import { IconDot } from '@/components/icon-dot';
import { SidebarGroupLabel } from '@/components/ui/sidebar';
import {
  Tree,
  TreeCount,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { currentOf, usePlaces } from '../hooks/usePlaces';
import { useKeepLastPage } from '../hooks/useLastPages';
import { intoTop } from '../lib/areas';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { areaColor } from './AreaDot';
import { CommunityFloatCard, useCommunityFloat } from './CommunityFloat';
import { ChatSign, chatName, useChatActions, useChatPath } from './ChatActions';
import { ActionContextMenu } from '@/components/action-menu';
import {
  BooksIcon,
  PersonSimpleTaiChiIcon,
  FolderIcon,
  FoldersIcon,
  ListChecksIcon,
  MailboxIcon,
  NotepadIcon,
  PencilSimpleIcon,
  PushPinIcon,
  UsersFourIcon,
  AddressBookTabsIcon,
  ChatsCircleIcon,
} from '@phosphor-icons/react';
import type { BarIcon } from '@/shell/SideBarPlaces';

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

/** A row of the bar on the kit's tree: on the ink where one is, its icon alone when folded. */
const barItemClass =
  (folded: boolean, extra?: (state: TreeItemRenderProps) => string | false | undefined) =>
  (state: TreeItemRenderProps) =>
    cn(
      rowClass({ isActive: state.isCurrent }),
      'gap-0 p-0',
      folded && sideBarFoldedRow,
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
 * Aria passes no drag events on), its name for the pointer when folded, a menu's handlers.
 */
function BarRow({
  isCurrent,
  drop,
  title,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'className'> & {
  /** Where one is: the ground is in it. */
  isCurrent: boolean;
  drop?: ReturnType<typeof useRowDrop>;
  /** Folded: the name under the pointer. */
  title?: string;
}) {
  const folded = use(Folded);
  return (
    <div
      {...rest}
      {...drop?.handlers}
      title={folded ? title : undefined}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-[inherit]',
        barPadClass,
        drop?.over && overClass,
      )}
    >
      <GroundSlide shown={isCurrent} />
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
  unread,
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
  /** How much of it is new: said with the name of the folded row. */
  unread?: number;
  /** With it the row is a place to drop what is dragged in the page. */
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  /** „Bereiche“: its column floats beside the row while an area fills the page. */
  areas?: boolean;
  children: string;
}) {
  const folded = use(Folded);
  return (
    <TreeItem
      id={to}
      href={href}
      routerOptions={routerOptions}
      textValue={children}
      className={barItemClass(folded)}
      row={({ isCurrent }) => (
        <NavRowBody
          icon={icon}
          count={count}
          unread={unread}
          isCurrent={isCurrent}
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
  icon: Icon,
  count,
  unread = 0,
  isCurrent,
  onNodes,
  onFiles,
  areas,
  label,
}: {
  icon: BarIcon;
  count?: number;
  unread?: number;
  isCurrent: boolean;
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
      aria-label={
        folded
          ? [label, count !== unread && count, unread > 0 && `${unread} ungelesen`]
              .filter(Boolean)
              .join(', ')
          : undefined
      }
    >
      <Icon className={sideBarIcon} />
      <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{label}</span>
      <TreeCount count={count ?? 0} className={cn(folded && foldedHide)} />
      {/* Where the open row has a number at its end; under the pointer, and where one is, that number. */}
      {folded && count !== undefined && (
        <IconDot
          count={count}
          shown={count > 0}
          open={isCurrent}
          className="left-5.5 bar-over:hidden"
        />
      )}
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
  return (
    <TreeItem
      id={pin.id}
      href={routes.cloudFolder(ui.workspace.id, pin.id)}
      textValue={pin.name}
      className={barItemClass(folded)}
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
  return (
    <TreeItem
      id={chat.id}
      href={to}
      textValue={mailGroupName(chat)}
      className={barItemClass(folded, (state) =>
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
  without,
}: {
  className?: string;
  /** Icons alone (where the bar stands beside the page). */
  folded?: boolean;
  onFold: (folded: boolean) => void;
  /**
   * Beside the page (wide, no header): the bar holds what the header did – the app
   * (`SideBarHead`). No „Neu“ there (the user, 2026-12-22): what is new is made on its own
   * page.
   */
  head?: boolean;
  /** Places that stand elsewhere, by their ids: a phone's bar at the lower edge (`PlacesBar`). */
  without?: readonly string[];
}) {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const { pathname } = useLocation();
  const { placeShown, placeKept, way, chats, drafts, todosWaiting, inboxCount, inboxUnread, team } =
    usePlaces();
  // On a phone the bar at the lower edge keeps it (`PlacesBar`): it is always there.
  useKeepLastPage(head ? placeKept : null);
  const filesInto = useFilesInto();
  const { workspace, home } = ui;
  const filesTop = intoTop(home);
  useSideBarMoves(folded);
  // Folding: open till the width has arrived (`useFoldLook`) – the bar glides one choice faster
  // than the movements set (`useGlide`).
  const glide = useGlide();
  const ground = useGroundSlide();
  const look = useFoldLook(folded, glide.ms);
  const chatPath = useChatPath();
  const pinRoute = currentOf(
    (home?.pins ?? []).map((pin) => routes.cloudFolder(workspace.id, pin.id)),
    pathname,
  );
  const chatRoute = currentOf(chats.map(chatPath), pathname);
  // „Schnellwechsel“ and „Anpassen“ (`SideBarMenu`, `SideBarPlaces`): a right click anywhere on the bar (the user, 2026-12-22) that no
  // row of it took for its own menu; not while it is on.
  const placesMenu = useRowMenu();
  const [customizing, setCustomizing] = useState<SideBarEditing>(null);
  const customize = (at: SideBarEditing) => {
    setCustomizing(at);
    // Folded to its icons it has no room for the switches: it opens.
    if (at && folded) onFold(false);
  };
  const { profiles, current: profile } = useSideBarProfiles();
  const profileName = customizing && !folded && (
    <SideBarProfileName key={profile.id} editing={customizing} onEditing={customize} />
  );
  return (
    <Folded value={look}>
      <nav
        aria-label="Workspace"
        onContextMenu={(event) => {
          if (event.defaultPrevented || (customizing && !folded)) return;
          placesMenu.props.onContextMenu(event);
        }}
        className={cn(sideBarNav(folded, look), className)}
        style={{ ...glide.style, ...ground.style }}
      >
        {/* The app, then a free row: the places stay level with the page's rows. In it which
          profile is shown, where there are several – and its name to type under „Anpassen“. */}
        {head ? (
          <>
            <SideBarHead menu={placesMenu} />
            <div className="h-8 pointer-coarse:h-9 shrink-0">
              {profileName ||
                (profiles.length > 1 && !look && (
                  <SidebarGroupLabel>
                    <span className="truncate">{profile.name}</span>
                  </SidebarGroupLabel>
                ))}
            </div>
          </>
        ) : (
          profileName
        )}
        {/* Under its head one list that scrolls as a whole – places, areas, chats, a free row
          between them; no parts of their own to drag or scroll (the user, 2026-12-16). The ground
          of the open one glides through all of it, under the rows (`isolate`). */}
        <SharedElementTransition>
          <div
            className={cn(
              'no-scrollbar isolate flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto',
              look && sideBarFoldedList,
            )}
          >
            <div className="flex shrink-0 flex-col gap-1">
              {/* Right click on the bar › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
              <SideBarPlaces
                selectedRoute={placeShown}
                menu={placesMenu}
                editing={customizing}
                onEditing={customize}
                places={[
                  {
                    // The order as it ships (the user, 2026-12-24).
                    // What works shows on the agents' page, not as a count here.
                    id: 'agents',
                    route: routes.cloudAgents(workspace.id),
                    label: 'Agenten',
                    icon: PersonSimpleTaiChiIcon,
                    available: workspace.ai.includes('agents'),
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
                      <NavRow {...way(routes.cloudAreas(workspace.id))} icon={UsersFourIcon} areas>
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
                    available: !!chatUi,
                    row: (
                      <NavRow
                        {...way(routes.cloudTeam(workspace.id))}
                        icon={ChatsCircleIcon}
                        count={team.unread}
                        unread={team.unread}
                      >
                        Team
                      </NavRow>
                    ),
                  },
                  {
                    id: 'todos',
                    route: routes.cloudTodos(workspace.id),
                    count: todosWaiting,
                    label: 'Aufgaben',
                    icon: ListChecksIcon,
                    row: (
                      <NavRow
                        {...way(routes.cloudTodos(workspace.id))}
                        icon={ListChecksIcon}
                        count={todosWaiting}
                      >
                        Aufgaben
                      </NavRow>
                    ),
                  },
                  {
                    // Dropped on, it goes to its top, the workspace's own – as what comes in there.
                    id: 'files',
                    route: routes.cloudFiles(workspace.id),
                    label: 'Dateien',
                    icon: FoldersIcon,
                    available: home?.ownFiles !== false,
                    row: (
                      <NavRow
                        {...way(routes.cloudFiles(workspace.id))}
                        icon={FoldersIcon}
                        {...(filesTop && {
                          onNodes: (nodes) => ui.moveInto(nodes, filesTop),
                          onFiles: (data) => filesInto(data, filesTop),
                        })}
                      >
                        Dateien
                      </NavRow>
                    ),
                  },
                  {
                    // One's own notes – a folder in one's own files, so only where there are those
                    // (the id from when they were „Seiten“, so kept orders keep them).
                    id: 'pages',
                    route: routes.cloudNotes(workspace.id),
                    label: 'Notizen',
                    icon: NotepadIcon,
                    available: home?.ownFiles !== false,
                    row: (
                      <NavRow {...way(routes.cloudNotes(workspace.id))} icon={NotepadIcon}>
                        Notizen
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
                    available: !!chatUi,
                    row: (
                      <NavRow
                        {...way(routes.cloudMail(workspace.id))}
                        icon={MailboxIcon}
                        count={inboxCount}
                        unread={inboxUnread}
                      >
                        Post
                      </NavRow>
                    ),
                  },
                  {
                    // Everyone of the workspace.
                    id: 'contacts',
                    route: routes.cloudContacts(workspace.id),
                    label: 'Kontakte',
                    icon: AddressBookTabsIcon,
                    row: (
                      <NavRow
                        {...way(routes.cloudContacts(workspace.id))}
                        icon={AddressBookTabsIcon}
                      >
                        Kontakte
                      </NavRow>
                    ),
                  },
                  {
                    // Besides the button in the side bar's head.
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
                    // Fonts, presentations, colours, symbols, emoji (the user, 2026-12-22).
                    id: 'library',
                    route: routes.cloudLibrary(workspace.id),
                    label: 'Bibliothek',
                    icon: BooksIcon,
                    row: (
                      <NavRow {...way(routes.cloudLibrary(workspace.id))} icon={BooksIcon}>
                        Bibliothek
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
                    available: !!chatUi,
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
                ].filter((place) => !without?.includes(place.id))}
              />
              {home && home.pins.length > 0 && (
                <>
                  <div
                    className={cn(
                      'flex shrink-0 items-center pointer-coarse:h-9',
                      look && foldedHide,
                    )}
                  >
                    <SidebarGroupLabel>Angepinnt</SidebarGroupLabel>
                  </div>
                  {look && (
                    <div className="hidden shrink-0 bar-beside:block">
                      <div className="mx-2 flex h-8 pointer-coarse:h-9 items-center">
                        <div className="flex-1 border-t border-border" />
                      </div>
                    </div>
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
            {chatUi && chats.length > 0 && (
              <>
                <div className="h-8 pointer-coarse:h-9 shrink-0" />
                <Tree aria-label="Chats" selectedRoute={chatRoute} className="shrink-0">
                  {chats.map((chat) => (
                    <ChatItem key={chat.id} chat={chat} to={chatPath(chat)} />
                  ))}
                </Tree>
              </>
            )}
          </div>
        </SharedElementTransition>
        {/* On a page without a column of its own the call stands here, the bar unfolded (the user,
            2026-12-22) – in the free row over the foot (its `pt-8`), level with the column's. */}
        {head && !folded && (
          <CallPlace name="bar" className="relative z-10 -mb-8 px-px pointer-coarse:-mb-9" />
        )}
        {/* At its foot: one's profile, the workspace, the settings (`SideBarFoot`); on narrow
          screens (the panel) nothing – no storage (the user, 2026-12-21). */}
        {head && <SideBarFoot folded={folded} onFold={onFold} />}
      </nav>
      <SideBarMenu menu={placesMenu} onEditing={customize} />
    </Folded>
  );
}
