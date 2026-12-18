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
import { BarStartAction, BarStartLink } from '@/shell/BarStartLink';
import { SideBarFoot, SideBarHead, SideBarSearchRow } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import {
  SIDEBAR_MARK as MARK_SIZE,
  SideBarFolded as Folded,
  sideBarHide as foldedHide,
  SideBarMark,
  sideBarMarkClass,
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
  useUnreadNow,
  useWorkspaceDrafts,
} from '@/features/sender';
import { itemControlProps, itemFieldProps } from '@/components/ui/grid-list';
import {
  Tree,
  TreeCount,
  TreeExpandButton,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';
import { OWN_FILES, useCloud, type CloudTarget } from '../hooks/useCloud';
import { areaTree, canHaveAreasUnder, isWorkspaceOwn } from '../lib/areas';
import { useBarSearch } from '../hooks/useBarSearch';
import { useClosedAreas } from '../hooks/useClosedAreas';
import { useCloudNewActions } from '../hooks/useNewActions';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { AreaColorPicker, freeAreaColor } from './AreaColorPicker';
import { areaColor, AreaAvatar } from './AreaDot';
import { AgentFace } from './AgentFace';
import { useDeleteAgentAction } from './AgentActions';
import { AreaMark } from './AreaMark';
import { StorageBar, StorageLegend, StorageMeter, StorageRing, usedText } from './StorageMeter';
import { isMine } from './todos/order';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { ActionContextMenu, ActionMenuPopover, type MenuAction } from '@/components/action-menu';
import { useMenuButton } from '@/hooks/use-menu-button';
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
const overClass = 'bg-selected text-fg ring-1 ring-focus ring-inset';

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
    cn(rowClass({ isActive: state.isCurrent }), 'gap-0 p-0', folded && 'bar:w-9', extra?.(state));

/** The row's link, as wide as the row: its icon, its name, what it says beside them. */
const barLinkClass = (folded: boolean) =>
  cn('flex min-w-0 flex-1 items-center gap-2.5 self-stretch', folded && 'bar:justify-center');

/**
 * What a row of the bar holds, filling it: a place to drop onto (`useRowDrop`'s handlers – React
 * Aria passes no drag events on), its name for the pointer when folded, a menu's handlers.
 */
function BarRow({
  drop,
  title,
  roomAtEnd = false,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'className'> & {
  drop?: ReturnType<typeof useRowDrop>;
  /** Folded: the name under the pointer. */
  title?: string;
  /** Room for a button at its end (`absolute` in the row). */
  roomAtEnd?: boolean;
}) {
  const folded = use(Folded);
  return (
    <div
      {...rest}
      {...drop?.handlers}
      title={folded ? title : undefined}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-[inherit] pl-[9px]',
        roomAtEnd ? 'pr-8' : 'pr-2.5',
        folded && 'bar:justify-center bar:px-0',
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
  icon: IconName;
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
  icon,
  count,
  onNodes,
  onFiles,
  label,
}: {
  icon: IconName;
  count?: number;
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  label: string;
}) {
  const drop = useRowDrop({ enabled: !!onNodes, onNodes: onNodes ?? (() => {}), onFiles });
  const folded = use(Folded);
  return (
    <BarRow drop={drop} title={label}>
      <TreeLink className={barLinkClass(folded)} aria-label={folded ? label : undefined}>
        <Icon name={icon} size={18} />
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
        <TreeLink className={barLinkClass(folded)} aria-label={folded ? pin.name : undefined}>
          <Icon
            name="folder"
            size={18}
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
              icon: 'pushPin',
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
      row={(state) => (
        <AreaRow area={area} depth={state.level - 1} open={hasUnder ? state.isExpanded : null} />
      )}
    >
      {children}
    </TreeItem>
  );
}

function AreaRow({
  area,
  depth,
  open,
}: {
  area: CloudArea;
  depth: number;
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
            icon: 'upload',
            onSelect: () => ui.pickAndUpload(target),
          } satisfies MenuAction,
          {
            label: 'Neuer Ordner',
            icon: 'folder',
            onSelect: () => ui.newFolder(target),
          } satisfies MenuAction,
        ]
      : []),
    ...(canHaveAreasUnder(ui.home?.areas ?? [], area)
      ? [
          {
            label: 'Neuer Unterbereich',
            icon: 'workspaces',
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
                  icon: 'groups',
                  onSelect: () => ui.areaPeople(area),
                } satisfies MenuAction,
              ]),
          {
            label: 'Bereich bearbeiten',
            icon: 'edit',
            onSelect: () => ui.editArea(area),
          } satisfies MenuAction,
          ...(isWorkspaceOwn(area)
            ? []
            : [
                {
                  label: 'Löschen',
                  icon: 'delete',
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
        roomAtEnd={toggles || adds}
        // An area under another stands in from it, a step per level (not as a dot alone).
        style={depth > 0 && !folded ? { paddingLeft: 9 + depth * 16 } : undefined}
        onContextMenu={(event) => {
          if (actions.length === 0) return;
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
        }}
      >
        <TreeLink className={barLinkClass(folded)} aria-label={folded ? area.name : undefined}>
          <SideBarMark>
            <AreaMark area={area} size="md" />
          </SideBarMark>
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{area.name}</span>
          {area.visibility === 'members' && (
            <Icon
              name="lock"
              size={12}
              className={cn('text-fg-faint', folded && foldedHide)}
              label="Nur für seine Personen"
            />
          )}
        </TreeLink>
      </BarRow>
      {adds && (
        <span className="absolute top-1.5 right-1 flex">
          <Button
            aria-label="Neuer Bereich"
            size="icon-xs"
            variant="ghost"
            onPress={() => ui.newArea()}
            {...itemControlProps}
            title="Neuer Bereich"
            className="text-muted-foreground"
          >
            <Icon name="add" />
          </Button>
        </span>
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
      className={() => cn(rowClass({ isActive: true }), 'gap-0 p-0', folded && 'bar:w-9')}
      row={(state) => <NewAreaRow parentId={parentId} depth={state.level - 1} />}
    />
  );
}

/** The key of the row a new area is typed into. */
const NEW_AREA = 'new-area';

function NewAreaRow({ parentId, depth }: { parentId: string | null; depth: number }) {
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
      className="relative flex min-w-0 flex-1 items-center gap-2.5 self-stretch pr-8 pl-[9px]"
      style={depth > 0 ? { paddingLeft: 9 + depth * 16 } : undefined}
      onBlur={(event) => {
        // Away from the row and its colours: what is typed is kept.
        const to = event.relatedTarget as Node | null;
        if (to && (rowRef.current?.contains(to) || panelRef.current?.contains(to))) return;
        if (!open) save();
      }}
    >
      <Button
        variant="ghost"
        size="xs"
        {...triggerProps}
        {...itemControlProps}
        aria-label="Farbe des Bereichs"
        title="Farbe"
        className={cn(sideBarMarkClass, 'size-6 rounded-badge px-0')}
      >
        <AreaAvatar area={{ name: name.trim() || '?', color }} size={24} />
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
        className="min-w-0 flex-1 h-7"
      />
      <span className="absolute top-1.5 right-1 flex">
        <Button
          aria-label="Anlegen (Enter)"
          size="icon-xs"
          variant="ghost"
          isDisabled={!name.trim() || create.isPending}
          onPress={save}
          {...itemControlProps}
          title="Anlegen (Enter)"
          className="text-muted-foreground"
        >
          <Icon name="check" />
        </Button>
      </span>
      {open && (
        <Popover
          {...popoverProps}
          placement="bottom start"
          offset={8}
          aria-labelledby={colorLabel}
          className="w-64 gap-2 overflow-y-auto p-1.5"
        >
          <span id={colorLabel} className="text-xs text-fg-subtle">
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
        cn(unread && !state.isCurrent && 'font-semibold text-fg', ROW_MENU_CLASS),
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
    <Icon name="groups" size={18} />
  ) : 'title' in chat ? (
    <AgentFace
      agent={chat}
      size={MARK_SIZE}
      showArea
      areas={ui.home?.areas}
      workspace={ui.workspace}
      working={chat.running}
      className="rounded-mark"
    />
  ) : chat.person ? (
    <PersonFace person={chat.person} size={MARK_SIZE} workspaceId={ui.workspace.id} />
  ) : (
    <Icon name="groups" size={18} />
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
        <TreeLink className={barLinkClass(folded)} aria-label={folded ? name : undefined}>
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
 * Cloud's start („Aktuell“) as the bar's first button: the ink of the bar, the same from every
 * page. `action`: „Neu“'s plus at its right end.
 */
function HomeButton({ action }: { action?: ReactNode }) {
  const ui = useCloud();
  const folded = use(Folded);
  // As the rows: under „Neu“'s page (`?neu=`) the page it was opened from is not where one is.
  const [params] = useSearchParams();
  // What is unread – the count of „Aktuell“'s „Ungelesen“, the same as Sender's start.
  const unread = useUnreadNow().unread.data?.items.length ?? 0;
  return (
    <BarStartLink
      to={routes.cloud(ui.workspace.id)}
      label="Aktuell"
      count={unread}
      away={isNewKind(params.get('neu'))}
      folded={folded}
      action={action}
    />
  );
}

/**
 * „Neu“: what can be made or brought here – into the open folder or area. A plus at the start's
 * right end, there on hover; a right click on the start opens it too (folded, the only way).
 */
function HomeWithNew() {
  const ui = useCloud();
  const actions = useCloudNewActions();
  const { open, show, close, triggerRef, triggerProps, menuId, focusFirst } = useMenuButton();
  const folded = use(Folded);
  // Folded, the plus is not there: the menu hangs from the start itself.
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Where the first group lands, over it – before the line to what is made.
  const placeEnds = actions.findIndex((action) => action.divider);
  const shown =
    placeEnds > 0
      ? actions.map((action, index) =>
          index === 0 ? { ...action, heading: `Nach „${ui.place.name}“` } : action,
        )
      : actions;
  return (
    <div
      ref={wrapperRef}
      className="relative flex min-w-0 flex-1"
      onContextMenu={(event) => {
        event.preventDefault();
        show();
      }}
    >
      <HomeButton action={<BarStartAction {...triggerProps} icon="add" label="Neu" />} />
      {/* Out of its corner at the bar's right edge, as wide as the bar; folded, over the page. */}
      <ActionMenuPopover
        id={menuId}
        label="Neu"
        actions={shown}
        open={open}
        onClose={close}
        triggerRef={folded ? wrapperRef : triggerRef}
        focusFirst={focusFirst}
        placement={folded ? 'bottom start' : 'bottom end'}
        className="w-57"
      />
    </div>
  );
}

/**
 * Cloud's side bar: its start with „Neu“, the lists across folders, the areas with their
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
        <span className="text-fg-muted">Speicher</span>
        <span className="text-xs text-fg-subtle tabular-nums">{usedText(home.storage)}</span>
      </span>
      <StorageBar storage={home.storage} className="h-1" />
    </>
  );
  // One row of the bar: its words and its bar, two lines in 36px.
  const footStorageRow = 'flex h-9 flex-col justify-center gap-1 rounded-control px-2.5';
  // Its parts – files, mail, attachments, the trash – in the tip over the bar or ring.
  const storageTip = home && (
    <span className="flex flex-col gap-1.5">
      <span>{`Speicher | ${usedText(home.storage)}`}</span>
      <StorageLegend storage={home.storage} />
    </span>
  );
  const footStorage = home && (
    <TooltipTrigger decorative className="flex">
      <div className={cn(footStorageRow, 'w-full')}>{footStorageBody}</div>
      <Tooltip placement="top start" className="max-w-64">
        {storageTip}
      </Tooltip>
    </TooltipTrigger>
  );
  // Folded, in the foot's column of icons: the ring alone, as big as its buttons.
  const footRing = home && (
    <TooltipTrigger decorative>
      <span className="flex h-9 w-9 items-center justify-center">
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
          with its path – „Aktuell“ then with its toolbar. */}
        {search && (
          <>
            <SideBarHead />
            <SideBarSearchRow search={search} onFold={onFold} />
          </>
        )}
        {/* Under its head one list that scrolls as a whole – places, areas, chats, a free row
          between them; no parts of their own to drag or scroll (the user, 2026-12-16). */}
        <div className="scrollbar-none flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto">
          {/* Cloud's start with „Neu“ as a plus at its end (folded: its right click). Who only
          looks (by their role in the workspace) makes nothing and has no own files: the start
          alone. */}
          <div className="flex shrink-0">
            {home?.ownFiles !== false ? <HomeWithNew /> : <HomeButton />}
          </div>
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
                  icon: 'autoAwesome',
                  shown: !inSender,
                  row: (
                    <NavRow to={routes.cloudAgents(workspace.id)} icon="autoAwesome">
                      Agenten
                    </NavRow>
                  ),
                },
                {
                  id: 'todos',
                  label: 'Aufgaben',
                  icon: 'checklist',
                  shown: !inSender,
                  row: (
                    <NavRow to={routes.cloudTodos(workspace.id)} icon="checklist" count={myTodos}>
                      Aufgaben
                    </NavRow>
                  ),
                },
                {
                  // Dropped on, it goes to one's own – as what comes in on „Dateien“'s „Alle“.
                  id: 'files',
                  label: 'Dateien',
                  icon: 'folder',
                  shown: !inSender,
                  available: home?.ownFiles !== false,
                  row: (
                    <NavRow
                      to={routes.cloudFiles(workspace.id)}
                      icon="folder"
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
                  icon: 'person',
                  shown: inSender,
                  row: (
                    <NavRow to={routes.cloudContacts(workspace.id)} icon="person">
                      Kontakte
                    </NavRow>
                  ),
                },
                {
                  // One's own notes – a folder in one's own files, so only where there are those
                  // (the id from when they were „Seiten“, so kept orders keep them).
                  id: 'pages',
                  label: 'Notizen',
                  icon: 'noteStack',
                  shown: !inSender,
                  available: home?.ownFiles !== false,
                  row: (
                    <NavRow to={routes.cloudNotes(workspace.id)} icon="noteStack">
                      Notizen
                    </NavRow>
                  ),
                },
                {
                  // Mail from outside – a colleague's lands in the chat with them.
                  id: 'mail',
                  label: 'Post',
                  icon: 'mail',
                  available: !!sender,
                  row: (
                    <NavRow
                      to={routes.cloudMail(workspace.id)}
                      icon="mail"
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
                  icon: 'edit',
                  available: !!sender,
                  row: (
                    <NavRow to={routes.cloudDrafts(workspace.id)} icon="edit" count={drafts.length}>
                      Entwürfe
                    </NavRow>
                  ),
                },
              ]}
            />
            {home && home.pins.length > 0 && (
              <>
                <p
                  className={cn(
                    'flex h-9 shrink-0 items-end pb-1.5 pl-2.5 text-caption font-semibold tracking-wider text-fg-subtle uppercase',
                    folded && foldedHide,
                  )}
                >
                  Angepinnt
                </p>
                {folded && (
                  <div className="mx-2 hidden h-9 items-center bar:flex">
                    <div className="flex-1 border-t border-hairline" />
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
          <div className="h-9 shrink-0" />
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
                  'flex h-9 items-center px-2.5 text-xs leading-4.5 text-fg-subtle',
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
              <div className="h-9 shrink-0" />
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
          <div className="mt-auto flex flex-col gap-1 pt-9">{storage}</div>
        )}
      </nav>
    </Folded>
  );
}
