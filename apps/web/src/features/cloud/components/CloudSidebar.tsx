import {
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  cloudAccessAtLeast,
  cloudReference,
  type CloudArea,
  type CloudAreaColor,
  type CloudNode,
  type CloudPin,
  type SenderAgent,
  type MailThreadSummary,
  type SenderChannel,
} from '@slider/shared';
import { handToChat } from '@/features/attachments';
import { atLeast } from '@/features/workspaces';
import { useCreateCloudArea, useMailThreads, usePinCloudNode, useTodos } from '@/lib/api';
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
import { itemControlProps, itemFieldProps } from '@/components/ui/grid-list';
import { SidebarGroupLabel, SidebarMenuAction } from '@/components/ui/sidebar';
import { AgentAvatar } from './AgentAvatar';
import {
  Tree,
  TreeCount,
  TreeExpandButton,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { cn } from '@/lib/utils';
import { OWN_FILES, useCloud, type CloudTarget } from '../hooks/useCloud';
import { areaTree, canHaveAreasUnder, isWorkspaceOwn } from '../lib/areas';
import { useBarSearch } from '../hooks/useBarSearch';
import { useClosedAreas } from '../hooks/useClosedAreas';
import { useCloudNewActions } from '../hooks/useNewActions';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { AreaColorPicker, freeAreaColor } from './AreaColorPicker';
import { areaColor, AreaAvatar } from './AreaDot';
import { useDeleteAgentAction } from './AgentActions';
import { AreaMark } from './AreaMark';
import { StorageBar, StorageLegend, StorageMeter, StorageRing, usedText } from './StorageMeter';
import { isMine } from './todos/order';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import {
  CalendarBlankIcon,
  FolderIcon as FolderIconPh,
  ListChecksIcon as ListChecksIconPh,
  MailboxIcon,
  NoteIcon,
  PencilSimpleIcon,
  SparkleIcon,
  UserIcon as UserIconPh,
  UsersIcon as UsersIconPh,
  IconContext,
} from '@phosphor-icons/react';
import type { BarIcon } from '@/shell/SideBarPlaces';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import {
  BoxesIcon,
  CheckIcon,
  FolderIcon,
  LockIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
  UsersIcon,
} from 'lucide-react';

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

/** Phosphor's icons in the bar: filled. */
const BAR_ICONS = { weight: 'fill' } as const;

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
          <FolderIconPh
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
              icon: <PinIcon />,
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

/** An area in the side bar: a link, the areas under it after it, a place to drop onto. */
function AreaItem({
  area,
  hasUnder,
  children,
}: {
  area: CloudArea;
  /** Areas stand under it: it opens and closes. */
  hasUnder: boolean;
  children?: ReactNode;
}) {
  const ui = useCloud();
  const folded = use(Folded);
  return (
    <TreeItem
      id={area.id}
      href={routes.cloudArea(ui.workspace.id, area.id)}
      textValue={area.name}
      className={barItemClass(folded)}
      row={(state) => <AreaRow area={area} open={hasUnder ? state.isExpanded : null} />}
    >
      {children}
    </TreeItem>
  );
}

function AreaRow({
  area,
  open,
}: {
  area: CloudArea;
  /** Whether the areas under it show; `null`: it has none. */
  open: boolean | null;
}) {
  const ui = useCloud();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const editable = cloudAccessAtLeast(area.access, 'edit');
  const manage = area.access === 'manage';
  const folded = use(Folded);
  const target = { areaId: area.id, name: area.name };
  const filesInto = useFilesInto();
  const drop = useRowDrop({
    enabled: editable,
    onNodes: (nodes) => ui.moveInto(nodes, target),
    onFiles: (data) => filesInto(data, target),
  });
  const actions: MenuAction[] = [
    ...(editable
      ? [
          {
            label: 'Dateien hochladen …',
            icon: <UploadIcon />,
            onSelect: () => ui.pickAndUpload(target),
          } satisfies MenuAction,
          {
            label: 'Neuer Ordner',
            icon: <FolderIcon />,
            onSelect: () => ui.newFolder(target),
          } satisfies MenuAction,
        ]
      : []),
    ...(canHaveAreasUnder(ui.home?.areas ?? [], area)
      ? [
          {
            label: 'Neuer Unterbereich',
            icon: <BoxesIcon />,
            onSelect: () => ui.newArea(area),
          } satisfies MenuAction,
        ]
      : []),
    ...(manage
      ? [
          // The workspace's own: its people are the workspace's, and it stays.
          ...(area.root
            ? []
            : [
                {
                  label: 'Personen …',
                  icon: <UsersIcon />,
                  onSelect: () => ui.areaPeople(area),
                } satisfies MenuAction,
              ]),
          {
            label: 'Bereich bearbeiten',
            icon: <PencilIcon />,
            onSelect: () => ui.editArea(area),
          } satisfies MenuAction,
          ...(isWorkspaceOwn(area)
            ? []
            : [
                {
                  label: 'Löschen',
                  icon: <TrashIcon />,
                  tone: 'danger',
                  onSelect: () => ui.deleteArea(area),
                } satisfies MenuAction,
              ]),
        ]
      : []),
  ];
  const toggles = open !== null && !folded;
  // The workspace's own row is where a new area is made: every area stands under it.
  const adds = area.root && !!ui.home?.canCreateAreas && !folded;
  return (
    <>
      <BarRow
        drop={drop}
        title={area.name}
        onContextMenu={(event) => {
          if (actions.length === 0) return;
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
        }}
      >
        <TreeLink className={barLinkClass} aria-label={folded ? area.name : undefined}>
          <SideBarMark>
            <AreaMark area={area} size="bar" />
          </SideBarMark>
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{area.name}</span>
          {area.visibility === 'members' && (
            <LockIcon
              className={cn('size-4 shrink-0', 'text-muted-foreground', folded && foldedHide)}
              aria-label="Nur für seine Personen"
              role="img"
            />
          )}
        </TreeLink>
      </BarRow>
      {adds && (
        <SidebarMenuAction
          aria-label="Neuer Bereich"
          onPress={() => ui.newArea()}
          {...itemControlProps}
          title="Neuer Bereich"
        >
          <PlusIcon />
        </SidebarMenuAction>
      )}
      {toggles && (
        <TreeExpandButton
          isExpanded={open}
          label={
            open
              ? `Unterbereiche von ${area.name} einklappen`
              : `Unterbereiche von ${area.name} ausklappen`
          }
        />
      )}
      {menuAt && (
        <ActionContextMenu
          label={`Aktionen für den Bereich ${area.name}`}
          actions={actions}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      )}
    </>
  );
}

/**
 * „Neuer Bereich“, „Neuer Unterbereich“: the row the new area will be, typed into where it stands
 * (as a calendar's name) instead of a dialog. Its mark opens the colours; the check or Enter
 * makes it, Esc drops it, leaving it keeps what is typed (nothing typed: dropped). Who sees it
 * and what it is for are said afterwards in „Bereich bearbeiten“.
 */
function NewAreaItem({ parentId }: { parentId: string | null }) {
  const folded = use(Folded);
  return (
    <TreeItem
      id={NEW_AREA}
      textValue="Neuer Bereich"
      className={() => cn(rowClass({ isActive: true }), 'gap-0 p-0', folded && 'bar-beside:w-8')}
      row={() => <NewAreaRow parentId={parentId} />}
    />
  );
}

/** The key of the row a new area is typed into. */
const NEW_AREA = 'new-area';

function NewAreaRow({ parentId }: { parentId: string | null }) {
  const ui = useCloud();
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  const [name, setName] = useState('');
  const [color, setColor] = useState<CloudAreaColor>(() =>
    freeAreaColor((ui.home?.areas ?? []).map((area) => area.color)),
  );
  const colorLabel = useId();
  const rowRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { open, close, triggerProps, panelRef, popoverProps } = usePopover({
    hasPopup: 'dialog',
  });
  // Seen where it stands, the list scrolled to it.
  useEffect(() => {
    rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const parent = parentId ? ui.home?.areas.find((area) => area.id === parentId) : undefined;
  const label = parent ? `Name des Unterbereichs von ${parent.name}` : 'Name des neuen Bereichs';
  const save = () => {
    const typed = name.trim();
    if (!typed) return ui.endAreaDraft();
    if (create.isPending) return;
    // Awaited, not `mutate`'s callbacks: the row moves under the new area as the list knows it.
    create
      .mutateAsync({ name: typed, description: '', color, visibility: 'workspace', parentId })
      .then(
        // The side bar lists it now; its page opens.
        (area) => {
          ui.endAreaDraft();
          void navigate(routes.cloudArea(ui.workspace.id, area.id));
        },
        (error: unknown) => {
          ui.notify(error instanceof Error ? error.message : 'Bereich nicht angelegt', 'danger');
          inputRef.current?.focus();
        },
      );
  };
  return (
    <div
      ref={rowRef}
      // Its mark a button (`icon-xs`, 24): the row's padding and gap a step smaller (`p-1`,
      // `gap-1`), so the mark and the name stand where every row's do (8 and 32 in).
      className="flex min-w-0 flex-1 items-center gap-1 self-stretch p-1 group-has-data-[sidebar=menu-action]/menu-item:pr-8"
      onBlur={(event) => {
        // Away from the row and its colours: what is typed is kept.
        const to = event.relatedTarget as Node | null;
        if (to && (rowRef.current?.contains(to) || panelRef.current?.contains(to))) return;
        if (!open) save();
      }}
    >
      <Button
        variant="ghost"
        size="icon-xs"
        {...triggerProps}
        {...itemControlProps}
        aria-label="Farbe des Bereichs"
        title="Farbe"
      >
        <AreaAvatar area={{ name: name.trim() || '?', color }} />
      </Button>
      <Input
        ref={inputRef}
        autoFocus
        aria-label={label}
        placeholder={parent ? 'Unterbereich' : 'Neuer Bereich'}
        maxLength={60}
        autoComplete="off"
        value={name}
        disabled={create.isPending}
        onChange={(event) => setName(event.target.value)}
        onPointerDown={itemFieldProps.onPointerDown}
        onKeyDown={(event) => {
          // Its keys its own – the tree neither walks nor types ahead.
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            save();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            ui.endAreaDraft();
          }
        }}
        className="min-w-0 flex-1"
      />
      <SidebarMenuAction
        aria-label="Anlegen (Enter)"
        isDisabled={!name.trim() || create.isPending}
        onPress={save}
        {...itemControlProps}
        title="Anlegen (Enter)"
      >
        <CheckIcon />
      </SidebarMenuAction>
      {open && (
        <Popover
          {...popoverProps}
          placement="bottom start"
          offset={8}
          aria-labelledby={colorLabel}
          className="w-64 overflow-y-auto"
        >
          <span id={colorLabel} className="text-xs text-muted-foreground">
            Farbe
          </span>
          <AreaColorPicker
            value={color}
            onChange={(next) => next && setColor(next)}
            // Closed on a colour on offer; one's own is mixed first, then taken by its check.
            onDone={() => {
              close();
              inputRef.current?.focus();
            }}
            labelledBy={colorLabel}
          />
        </Popover>
      )}
    </div>
  );
}

/** The areas as the bar nests them: the workspace's own first, those people set up beside it. */
type AreaNode = { area: CloudArea; under: AreaNode[] };
function areaNodes(areas: readonly CloudArea[]): AreaNode[] {
  const root = areas.find((area) => area.root);
  const top: AreaNode[] = [];
  const path: AreaNode[] = [];
  for (const { area, depth } of areaTree(areas.filter((each) => !isWorkspaceOwn(each)))) {
    const node: AreaNode = { area, under: [] };
    (depth === 0 ? top : path[depth - 1]!.under).push(node);
    path[depth] = node;
    path.length = depth + 1;
  }
  return [...(root ? [{ area: root, under: [] }] : []), ...top];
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
    <UsersIconPh className={sideBarIcon} />
  ) : 'title' in chat ? (
    <AgentAvatar id={chat.id} />
  ) : chat.person ? (
    <PersonFace person={chat.person} size="sm" workspaceId={ui.workspace.id} />
  ) : (
    <UsersIconPh className={sideBarIcon} />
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
  const [closedAreas, toggleArea] = useClosedAreas();
  const areas = home?.areas ?? [];
  const nodes = areaNodes(areas);
  // A new area being typed stands where it will be: last under its parent (open for it), or last.
  const draft = folded ? null : ui.areaDraft;
  const draftUnder =
    draft?.parentId && areas.some((area) => area.id === draft.parentId) ? draft.parentId : null;
  // Areas with areas under them open and close (kept in this browser, `useClosedAreas`).
  const parents = [
    ...areas
      .filter((area) => !area.root && areas.some((each) => each.parentId === area.id))
      .map((area) => area.id),
    ...(draftUnder ? [draftUnder] : []),
  ];
  const expandedAreas = new Set(parents.filter((id) => !closedAreas.has(id)));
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
  const renderArea = ({ area, under }: AreaNode): ReactNode => (
    <AreaItem key={area.id} area={area} hasUnder={under.length > 0}>
      {under.map(renderArea)}
      {draft && draftUnder === area.id && <NewAreaItem parentId={draftUnder} />}
    </AreaItem>
  );
  // Its parent and every area above it opened, so the row stands under it, not at the end.
  const draftClosed: string[] = [];
  for (
    let at = draft?.parentId ? home?.areas.find((area) => area.id === draft.parentId) : undefined;
    at;
    at = at.parentId ? home?.areas.find((area) => area.id === at!.parentId) : undefined
  )
    if (closedAreas.has(at.id)) draftClosed.push(at.id);
  const firstClosed = draftClosed[0];
  useEffect(() => {
    if (firstClosed) toggleArea(firstClosed);
  }, [firstClosed, toggleArea]);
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
      {/* Phosphor's icons filled in the bar (the user, 2026-12-19). */}
      <IconContext.Provider value={BAR_ICONS}>
        <nav
          aria-label={inSender ? 'Sender' : 'Cloud'}
          className={cn(sideBarNav(folded), className)}
        >
          {/* The app and the workspace level with the page's title, the fold button and the search
          with its path – the first place then with its toolbar. */}
          {search && (
            <>
              <SideBarHead />
              <SideBarSearchRow
                search={search}
                onFold={onFold}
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
                selectedRoute={placeRoute}
                places={[
                  {
                    // What works shows on the agents' page, not as a count here.
                    id: 'agents',
                    label: 'Agenten',
                    icon: SparkleIcon,
                    shown: !inSender,
                    row: (
                      <NavRow to={routes.cloudAgents(workspace.id)} icon={SparkleIcon}>
                        Agenten
                      </NavRow>
                    ),
                  },
                  {
                    id: 'todos',
                    label: 'Aufgaben',
                    icon: ListChecksIconPh,
                    shown: !inSender,
                    row: (
                      <NavRow
                        to={routes.cloudTodos(workspace.id)}
                        icon={ListChecksIconPh}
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
                    icon: FolderIconPh,
                    shown: !inSender,
                    available: home?.ownFiles !== false,
                    row: (
                      <NavRow
                        to={routes.cloudFiles(workspace.id)}
                        icon={FolderIconPh}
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
                    icon: UserIconPh,
                    shown: inSender,
                    row: (
                      <NavRow to={routes.cloudContacts(workspace.id)} icon={UserIconPh}>
                        Kontakte
                      </NavRow>
                    ),
                  },
                  {
                    // One's own notes – a folder in one's own files, so only where there are those
                    // (the id from when they were „Seiten“, so kept orders keep them).
                    id: 'pages',
                    label: 'Notizen',
                    icon: NoteIcon,
                    shown: !inSender,
                    available: home?.ownFiles !== false,
                    row: (
                      <NavRow to={routes.cloudNotes(workspace.id)} icon={NoteIcon}>
                        Notizen
                      </NavRow>
                    ),
                  },
                  {
                    // Over „Post“ (the user, 2026-12-19) – besides the button in the side bar's head.
                    id: 'calendar',
                    label: 'Kalender',
                    icon: CalendarBlankIcon,
                    row: (
                      <NavRow to={routes.cloudCalendar(workspace.id)} icon={CalendarBlankIcon}>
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
            {/* The workspace's own, set apart by a free row: the workspace as the home of its
          areas – no heading over them, a new one is made from its row. */}
            <div className="h-8 shrink-0" />
            <div className="flex shrink-0 flex-col gap-1">
              {/* The areas as a tree: those under one open and close (→ ←, its chevron); the new
            one typed where it will stand. */}
              {(nodes.length > 0 || draft) && (
                <Tree
                  aria-label="Bereiche"
                  selectedRoute={areaRoute}
                  expandedKeys={expandedAreas}
                  onExpandedChange={(keys) => {
                    for (const id of parents)
                      if (keys.has(id) === closedAreas.has(id)) toggleArea(id);
                  }}
                >
                  {nodes.map(renderArea)}
                  {draft && !draftUnder && <NewAreaItem parentId={null} />}
                </Tree>
              )}
              {home && home.areas.length === 0 && !draft && (
                <p
                  className={cn(
                    'flex h-8 items-center px-2 text-xs text-muted-foreground',
                    folded && foldedHide,
                  )}
                >
                  {home.canCreateAreas
                    ? 'Noch kein Bereich. Leg einen für dein Team an.'
                    : 'Noch kein Bereich für dich.'}
                </p>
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
            <SideBarFoot onSearch={openSearch}>{folded ? footRing : footStorage}</SideBarFoot>
          ) : (
            <div className="mt-auto flex flex-col gap-1 pt-8">{storage}</div>
          )}
        </nav>
      </IconContext.Provider>
    </Folded>
  );
}
