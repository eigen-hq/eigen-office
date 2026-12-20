import { TodayIcon } from '@/components/today-icon';
import { use, useState, type DragEvent, type HTMLAttributes, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  cloudReference,
  type CloudNode,
  type CloudPin,
  type SenderAgent,
  type MailThreadSummary,
  type SenderChannel,
} from '@slider/shared';
import { handToChat } from '@/features/attachments';
import { atLeast } from '@/features/workspaces';
import { useMailThreads, usePinCloudNode, useTodos } from '@/lib/api';
import { useSideBarMoves } from '@/lib/page-give';
import { isSenderPath, routes } from '@/lib/routes';
import { SideBarFoot, SideBarHead, SideBarSearchRow } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import {
  SideBarFolded as Folded,
  SideBarMark,
  sideBarHide as foldedHide,
  sideBarNav,
  sideBarRow as rowClass,
} from '@/shell/SideBar';
import {
  chatsOf,
  isMailChat,
  mailGroupName,
  MutedMark,
  PinnedMark,
  pinKindOf,
  ROW_MENU_CLASS,
  unreadMailOf,
  useMuteAction,
  usePinAction,
  useUnreadAction,
  PersonFace,
  useRowMenu,
  withMailChats,
  isNewKind,
  Unread,
  useSenderOrNull,
  useWorkspaceDrafts,
} from '@/features/sender';
import { SidebarGroupLabel } from '@/components/ui/sidebar';
import { AgentAvatar } from './AgentAvatar';
import {
  Tree,
  TreeCount,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { cn } from '@/lib/utils';
import { OWN_FILES, useCloud, type CloudTarget } from '../hooks/useCloud';
import { useBarSearch } from '../hooks/useBarSearch';
import { useCloudNewActions } from '../hooks/useNewActions';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { areaColor } from './AreaDot';
import { useDeleteAgentAction } from './AgentActions';
import { StorageBar, StorageLegend, StorageMeter, StorageRing, usedText } from './StorageMeter';
import { isMine } from './todos/order';
import { ActionContextMenu, ActionMenu } from '@/components/action-menu';
import {
  CalendarBlankIcon,
  PersonSimpleTaiChiIcon,
  FolderIcon,
  FoldersIcon,
  ListChecksIcon,
  MailboxIcon,
  NewspaperClippingIcon,
  PencilSimpleIcon,
  PlusIcon,
  PushPinIcon,
  UsersFourIcon,
  UserIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import type { BarIcon } from '@/shell/SideBarPlaces';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';

/** The storage meter's box at the bar's foot: a row's inset, 46px high like the folded ring's. */
const FOOT_BOX = 'h-[46px] px-2.5 py-1.5';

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

/** A row of the bar on the kit's tree: on the ink where one is, its icon alone when folded. */
const barItemClass =
  (folded: boolean, extra?: (state: TreeItemRenderProps) => string | false | undefined) =>
  (state: TreeItemRenderProps) =>
    cn(
      rowClass({ isActive: state.isCurrent }),
      'gap-0 p-0',
      folded && 'bar-beside:w-8',
      extra?.(state),
    );

/** The row's link, as wide as the row: its icon, its name, what it says beside them. */
// Folded, its mark in the row's middle: a 24px avatar wider than the 16px content box overflows
// both sides alike, as it does top and bottom.
const barLinkClass = 'flex min-w-0 flex-1 items-center gap-2 self-stretch';

/**
 * A row's icon: dark, picked or not, its name grey at rest (the user, 2026-12-19) – the fold button
 * the only grey icon of the bar.
 */
const sideBarIcon = 'size-4 shrink-0 text-foreground';

/** shadcn's sidebar menu button's padding, on what fills the row: room for its action at the end. */
const barPadClass = 'p-2 group-has-data-[sidebar=menu-action]/menu-item:pr-8';

/**
 * What a row of the bar holds, filling it: a place to drop onto (`useRowDrop`'s handlers – React
 * Aria passes no drag events on), its name for the pointer when folded, a menu's handlers.
 */
function BarRow({
  drop,
  title,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'className'> & {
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
      {children}
    </div>
  );
}

/** A place at the top of the bar („Agenten“, „Dateien“ …): a row of the places' tree. */
function NavRow({
  to,
  icon,
  count,
  onNodes,
  onFiles,
  children,
}: {
  to: string;
  icon: BarIcon;
  count?: number;
  /** With it the row is a place to drop what is dragged in the page. */
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  children: string;
}) {
  const folded = use(Folded);
  return (
    <TreeItem
      id={to}
      href={to}
      textValue={children}
      className={barItemClass(folded)}
      row={
        <NavRowBody
          icon={icon}
          count={count}
          onNodes={onNodes}
          onFiles={onFiles}
          label={children}
        />
      }
    />
  );
}

function NavRowBody({
  icon: Icon,
  count,
  onNodes,
  onFiles,
  label,
}: {
  icon: BarIcon;
  count?: number;
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  label: string;
}) {
  const drop = useRowDrop({ enabled: !!onNodes, onNodes: onNodes ?? (() => {}), onFiles });
  const folded = use(Folded);
  return (
    <BarRow drop={drop} title={label}>
      <TreeLink className={barLinkClass} aria-label={folded ? label : undefined}>
        <Icon className={sideBarIcon} />
        <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{label}</span>
        <TreeCount count={count ?? 0} className={cn(folded && foldedHide)} />
      </TreeLink>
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
      row={<PinRow pin={pin} />}
    />
  );
}

function PinRow({ pin }: { pin: CloudPin }) {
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
 * A person, group or agent one writes with – Sender's „Direkt“, under the areas. Its menu (right
 * click, long press) pins it to the top of the chats or lets it go. Files dragged onto it – from
 * the page or the computer – open the chat with them on the message being written.
 */
function ChatItem({
  chat,
  to,
}: {
  chat: SenderChannel | SenderAgent | MailThreadSummary;
  to: string;
}) {
  const folded = use(Folded);
  const conversation = !isMailChat(chat) && !('title' in chat) ? chat : null;
  const unread = (conversation?.muted ? 0 : chat.unread) > 0 || Boolean(conversation?.mentioned);
  return (
    <TreeItem
      id={chat.id}
      href={to}
      textValue={isMailChat(chat) ? mailGroupName(chat) : 'title' in chat ? chat.title : chat.name}
      className={barItemClass(folded, (state) =>
        cn(unread && !state.isCurrent && 'font-semibold text-foreground', ROW_MENU_CLASS),
      )}
      row={<ChatRow chat={chat} to={to} />}
    />
  );
}

function ChatRow({
  chat,
  to,
}: {
  chat: SenderChannel | SenderAgent | MailThreadSummary;
  to: string;
}) {
  const ui = useCloud();
  const folded = use(Folded);
  const menu = useRowMenu();
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const muteAction = useMuteAction(ui.workspace.id, ui.notify);
  const unreadAction = useUnreadAction(ui.workspace.id, ui.notify);
  const { pathname } = useLocation();
  const remove = useDeleteAgentAction({
    agent: !isMailChat(chat) && 'title' in chat ? chat : null,
    to,
    homePath: routes.cloud(ui.workspace.id),
    workspaceId: ui.workspace.id,
    notify: ui.notify,
  });
  // A mail a colleague is on: as a group.
  const mark = isMailChat(chat) ? (
    <UsersIcon className={sideBarIcon} />
  ) : 'title' in chat ? (
    <AgentAvatar id={chat.id} />
  ) : chat.person ? (
    <PersonFace person={chat.person} size="sm" workspaceId={ui.workspace.id} />
  ) : (
    <UsersIcon className={sideBarIcon} />
  );
  const name = isMailChat(chat) ? mailGroupName(chat) : 'title' in chat ? chat.title : chat.name;
  const conversation = !isMailChat(chat) && !('title' in chat) ? chat : null;
  const navigate = useNavigate();
  // Only where one may write: a viewer's agent (members and admins write, as the server's
  // `canWrite`) or a read-only conversation refuses the drop instead of holding it for nobody.
  const handTo = isMailChat(chat)
    ? null
    : 'title' in chat
      ? atLeast(ui.workspace.role, 'member')
        ? `agent:${chat.id}`
        : null
      : chat.canWrite
        ? `channel:${chat.id}`
        : null;
  const drop = useRowDrop({
    enabled: !!handTo,
    onNodes: (nodes) => {
      if (!handTo) return;
      handToChat(handTo, { refs: nodes.map(cloudReference) });
      void navigate(to);
    },
    onFiles: (data) => {
      if (!handTo) return;
      handToChat(handTo, { files: [...data.files] });
      void navigate(to);
    },
  });
  const mentioned = Boolean(conversation?.mentioned);
  // Muted: its count goes, an „@“ still shows – as in Sender's bar.
  const count = conversation?.muted ? 0 : chat.unread;
  return (
    <>
      <BarRow drop={drop} title={name} {...menu.captureProps}>
        <TreeLink className={barLinkClass} aria-label={folded ? name : undefined}>
          <SideBarMark>{mark}</SideBarMark>
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{name}</span>
          {chat.pinnedAt && <PinnedMark className={cn(folded && foldedHide)} />}
          {conversation?.muted && <MutedMark className={cn(folded && foldedHide)} />}
          <span className={cn('flex', folded && foldedHide)}>
            <Unread count={count} mentioned={mentioned} />
          </span>
        </TreeLink>
      </BarRow>
      {menu.at && (
        <ActionContextMenu
          label={`Aktionen für „${name}“`}
          actions={[
            pinAction(pinKindOf(chat), chat.id, chat.pinnedAt),
            ...(conversation
              ? [
                  unreadAction(
                    conversation,
                    pathname.startsWith(to) ? routes.cloud(ui.workspace.id) : undefined,
                  ),
                  muteAction(conversation),
                ]
              : []),
            ...remove.actions,
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
      {remove.dialog}
    </>
  );
}

/**
 * „Neu“: what can be made or brought here – into the open folder or area. A plus beside the
 * search (the user, 2026-12-18), shadcn's ghost button as the bar's others.
 */
function NewButton() {
  const ui = useCloud();
  const actions = useCloudNewActions();
  // Where the first group lands, over it – before the line to what is made.
  const placeEnds = actions.findIndex((action) => action.divider);
  const shown =
    placeEnds > 0
      ? actions.map((action, index) =>
          index === 0 ? { ...action, heading: `Nach „${ui.place.name}“` } : action,
        )
      : actions;
  return <ActionMenu label="Neu" actions={shown} triggerIcon={PlusIcon} />;
}

/**
 * Cloud's side bar: the lists across folders, the areas with their
 * colours, and at its foot how full the workspace is.
 */
export function CloudSidebar({
  className,
  folded = false,
  onFold,
  search,
}: {
  className?: string;
  /** Icons alone (where the bar stands beside the page). */
  folded?: boolean;
  onFold: (folded: boolean) => void;
  /**
   * Beside the page (wide, no header): the search for its row under the app's (`SideBarHead`) –
   * with it the bar holds what the header did.
   */
  search?: ReactNode;
}) {
  const ui = useCloud();
  const { openSearch } = useBarSearch();
  const sender = useSenderOrNull();
  // Sender is Cloud with other places on at first (the user, 2026-12-17): only contacts, mail
  // and drafts – agents, to-dos, files and notes offered off; kept apart, „Anpassen“ each its own.
  const { pathname } = useLocation();
  const inSender = isSenderPath(pathname);
  // „Neu“'s page stands over the page it was opened from (`?neu=`): that one is not where one is.
  const [params] = useSearchParams();
  const away = isNewKind(params.get('neu'));
  const threads = useMailThreads(ui.workspace.id).data;
  const chats = withMailChats(chatsOf(sender?.home), threads);
  const drafts = useWorkspaceDrafts();
  // What is one's to do: one's own and an area's given to one – open.
  const todos = useTodos(ui.workspace.id).data ?? [];
  const myTodos = todos.filter((todo) => isMine(todo, ui.userId)).length;
  const filesInto = useFilesInto();
  const { workspace, home } = ui;
  useSideBarMoves(folded);
  const areas = home?.areas ?? [];
  // The row of the page one is on in each tree. An area's agent or folder lies under its area
  // (`barRow`): that row, not „Agenten“; under „Neu“'s page no place is.
  const placeRoutes = [
    routes.cloudAgents(workspace.id),
    routes.cloudTodos(workspace.id),
    routes.cloudFiles(workspace.id),
    routes.cloudContacts(workspace.id),
    routes.cloudNotes(workspace.id),
    routes.cloudCalendar(workspace.id),
    routes.cloudMail(workspace.id),
    routes.cloudDrafts(workspace.id),
    routes.cloudAreas(workspace.id),
  ];
  const barRow = ui.barRow;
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
  // The areas are not in the bar, „Bereiche“ alone (as Slack's): it stands for each of them.
  const placeShown = areaRoute ? routes.cloudAreas(workspace.id) : placeRoute;
  const pinRoute = currentOf(
    (home?.pins ?? []).map((pin) => routes.cloudFolder(workspace.id, pin.id)),
    pathname,
  );
  const chatPath = (chat: (typeof chats)[number]) =>
    !sender
      ? ''
      : isMailChat(chat)
        ? sender.mailThreadPath(chat.id)
        : 'title' in chat
          ? sender.agentPath(chat.id)
          : sender.pathOf(chat);
  const chatRoute = currentOf(chats.map(chatPath), pathname);
  // On narrow screens (the panel, never folded): the meter at the bar's foot.
  const storage = home && (
    <div>
      <div className={FOOT_BOX}>
        <StorageMeter storage={home.storage} />
      </div>
    </div>
  );
  // In the foot's menu (`SideBarFoot`): one slim row – the words over a thin bar, its width.
  const footStorageBody = home && (
    <>
      <span className="flex items-baseline justify-between gap-2 text-sm whitespace-nowrap">
        <span className="text-muted-foreground">Speicher</span>
        <span className="text-xs text-muted-foreground tabular-nums">{usedText(home.storage)}</span>
      </span>
      <StorageBar storage={home.storage} className="h-1" />
    </>
  );
  // One row of the bar: its words and its bar, two lines in 32px.
  const footStorageRow = 'flex h-8 flex-col justify-center gap-1 rounded-lg px-2';
  // Its parts – files, mail, attachments, the trash – in the tip over the bar or ring.
  const storageTip = home && (
    <span className="flex flex-col gap-1.5">
      <span>{`Speicher | ${usedText(home.storage)}`}</span>
      <StorageLegend storage={home.storage} />
    </span>
  );
  const footStorage = home && (
    <TooltipTrigger>
      <div className={cn(footStorageRow, 'w-full')}>{footStorageBody}</div>
      <Tooltip placement="top start" className="max-w-64">
        {storageTip}
      </Tooltip>
    </TooltipTrigger>
  );
  // Folded, in the foot's column of icons: the ring alone, as big as its buttons.
  const footRing = home && (
    <TooltipTrigger>
      <span className="flex h-8 w-8 items-center justify-center">
        <StorageRing storage={home.storage} />
      </span>
      <Tooltip placement="top start" className="max-w-64">
        {storageTip}
      </Tooltip>
    </TooltipTrigger>
  );
  return (
    <Folded value={folded}>
      <nav aria-label={inSender ? 'Sender' : 'Cloud'} className={cn(sideBarNav(folded), className)}>
        {/* The app and the workspace level with the page's title, the fold button and the search
          with its path – the first place then with its toolbar. */}
        {search && (
          <>
            <SideBarHead />
            <SideBarSearchRow
              search={search}
              // Who only looks (by their role in the workspace) makes nothing: no „Neu“.
              after={home?.ownFiles !== false ? <NewButton /> : undefined}
            />
          </>
        )}
        {/* Under its head one list that scrolls as a whole – places, areas, chats, a free row
          between them; no parts of their own to drag or scroll (the user, 2026-12-16). */}
        <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto">
          <div className="flex shrink-0 flex-col gap-1">
            {/* Right click › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
            <SideBarPlaces
              app={inSender ? 'sender' : 'cloud'}
              selectedRoute={placeShown}
              places={[
                {
                  // What works shows on the agents' page, not as a count here.
                  id: 'agents',
                  label: 'Agenten',
                  icon: PersonSimpleTaiChiIcon,
                  shown: !inSender,
                  row: (
                    <NavRow to={routes.cloudAgents(workspace.id)} icon={PersonSimpleTaiChiIcon}>
                      Agenten
                    </NavRow>
                  ),
                },
                {
                  // Every area as a list (the user, 2026-12-20, as Slack's): the bar's one row
                  // for them, folded or not – no area of its own in it.
                  id: 'areas',
                  label: 'Bereiche',
                  icon: UsersFourIcon,
                  row: (
                    <NavRow to={routes.cloudAreas(workspace.id)} icon={UsersFourIcon}>
                      Bereiche
                    </NavRow>
                  ),
                },
                {
                  id: 'todos',
                  label: 'Aufgaben',
                  icon: ListChecksIcon,
                  shown: !inSender,
                  row: (
                    <NavRow
                      to={routes.cloudTodos(workspace.id)}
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
                  label: 'Dateien',
                  icon: FoldersIcon,
                  shown: !inSender,
                  available: home?.ownFiles !== false,
                  row: (
                    <NavRow
                      to={routes.cloudFiles(workspace.id)}
                      icon={FoldersIcon}
                      onNodes={(nodes) => ui.moveInto(nodes, OWN_FILES)}
                      onFiles={(data) => filesInto(data, OWN_FILES)}
                    >
                      Dateien
                    </NavRow>
                  ),
                },
                {
                  // Everyone of the workspace – off at first in Cloud, on in Sender, „Anpassen“.
                  id: 'contacts',
                  label: 'Kontakte',
                  icon: UserIcon,
                  shown: inSender,
                  row: (
                    <NavRow to={routes.cloudContacts(workspace.id)} icon={UserIcon}>
                      Kontakte
                    </NavRow>
                  ),
                },
                {
                  // One's own notes – a folder in one's own files, so only where there are those
                  // (the id from when they were „Seiten“, so kept orders keep them).
                  id: 'pages',
                  label: 'Notizen',
                  icon: NewspaperClippingIcon,
                  shown: !inSender,
                  available: home?.ownFiles !== false,
                  row: (
                    <NavRow to={routes.cloudNotes(workspace.id)} icon={NewspaperClippingIcon}>
                      Notizen
                    </NavRow>
                  ),
                },
                {
                  // Over „Post“ (the user, 2026-12-19) – besides the button in the side bar's head.
                  id: 'calendar',
                  label: 'Kalender',
                  icon: TodayIcon,
                  row: (
                    <NavRow to={routes.cloudCalendar(workspace.id)} icon={TodayIcon}>
                      Kalender
                    </NavRow>
                  ),
                },
                {
                  // Mail from outside – a colleague's lands in the chat with them.
                  id: 'mail',
                  label: 'Post',
                  icon: MailboxIcon,
                  available: !!sender,
                  row: (
                    <NavRow
                      to={routes.cloudMail(workspace.id)}
                      icon={MailboxIcon}
                      count={unreadMailOf(threads)}
                    >
                      Post
                    </NavRow>
                  ),
                },
                {
                  // What was written in any chat and not sent – across areas, groups and people.
                  id: 'drafts',
                  label: 'Entwürfe',
                  icon: PencilSimpleIcon,
                  available: !!sender,
                  row: (
                    <NavRow
                      to={routes.cloudDrafts(workspace.id)}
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
                <SidebarGroupLabel className={cn(folded && foldedHide)}>
                  Angepinnt
                </SidebarGroupLabel>
                {folded && (
                  <div className="mx-2 hidden h-8 items-center bar-beside:flex">
                    <div className="flex-1 border-t border-border" />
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
          {/* The chats outside the areas – people, groups, agents – set apart by a free row as the
            areas are from the places; the search finds a person to start one with. */}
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
        {/* At its foot: the storage, under it one's profile with the date and the workspace (`SideBarFoot`). */}
        {search ? (
          <SideBarFoot onSearch={openSearch} onFold={onFold}>
            {folded ? footRing : footStorage}
          </SideBarFoot>
        ) : (
          <div className="mt-auto flex flex-col gap-1 pt-8">{storage}</div>
        )}
      </nav>
    </Folded>
  );
}
