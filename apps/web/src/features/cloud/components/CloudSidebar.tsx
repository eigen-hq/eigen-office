import {
  Fragment,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router';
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
import { routes } from '@/lib/routes';
import { BarHandle } from '@/shell/BarHandle';
import { BarStartAction, BarStartLink } from '@/shell/BarStartLink';
import { SideBarFoot, SideBarHead, SideBarSearchRow, useSearchUnfold } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import {
  areasHeight,
  SIDEBAR_MARK as MARK_SIZE,
  SIDEBAR_ROW_HEIGHT as ROW_HEIGHT,
  SideBarFolded as Folded,
  sideBarFoldedRow as foldedRow,
  sideBarHide as foldedHide,
  SideBarMark,
  sideBarMarkClass,
  sideBarNav,
  sideBarRow as rowClass,
  useAreasRoom,
  useSideBarSizes,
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
import {
  cn,
  ContextMenu,
  FloatingPanel,
  Icon,
  IconButton,
  MenuDivider,
  MenuItem,
  PopoverPanel,
  Tooltip,
  usePopover,
  type IconName,
  type MenuAction,
} from '@/ui';
import { OWN_FILES, useCloud, type CloudTarget } from '../hooks/useCloud';
import { areasShown, canHaveAreasUnder, isWorkspaceOwn } from '../lib/areas';
import { useBarSearch } from '../hooks/useBarSearch';
import { useClosedAreas } from '../hooks/useClosedAreas';
import { useCloudNewActions } from '../hooks/useNewActions';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { AreaColorPicker, freeAreaColor } from './AreaColorPicker';
import { areaColor, AreaAvatar } from './AreaDot';
import { AgentFace } from './AgentFace';
import { useDeleteAgentAction } from './AgentActions';
import { AreaMark } from './AreaMark';
import { StorageBar, StorageMeter, StorageRing, usedText } from './StorageMeter';
import { isMine } from './todos/order';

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

function NavRow({
  to,
  icon,
  end,
  count,
  className,
  onNodes,
  onFiles,
  children,
}: {
  to: string;
  icon: IconName;
  end?: boolean;
  count?: number;
  className?: string;
  /** With it the row is a place to drop what is dragged in the page. */
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  children: ReactNode;
}) {
  const drop = useRowDrop({ enabled: !!onNodes, onNodes: onNodes ?? (() => {}), onFiles });
  const folded = use(Folded);
  // „Neu“'s page stands over the page it was opened from (`?neu=`): that one is not where one is.
  const [params] = useSearchParams();
  const away = isNewKind(params.get('neu'));
  // An area's agent or folder lies under its area: „Agenten“ is not where one is then.
  const { barRow } = useCloud();
  const elsewhere = away || (barRow !== null && barRow !== to);
  return (
    <NavLink
      to={to}
      end={end}
      title={folded && typeof children === 'string' ? children : undefined}
      {...(elsewhere ? { 'aria-current': false as const } : {})}
      className={(state) =>
        cn(
          rowClass({ isActive: barRow === to || (state.isActive && !elsewhere) }),
          folded && foldedRow,
          drop.over && overClass,
          className,
        )
      }
      {...drop.handlers}
    >
      <Icon name={icon} size={18} />
      <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{children}</span>
      {count ? (
        <span className={cn('text-xs text-fg-subtle tabular-nums', folded && foldedHide)}>
          {count}
        </span>
      ) : null}
    </NavLink>
  );
}

/** A pinned folder: a link to it; a right click lets it go. */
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
      <NavLink
        to={routes.cloudFolder(ui.workspace.id, pin.id)}
        title={folded ? pin.name : undefined}
        className={(state) =>
          cn(rowClass(state), 'h-8', folded && foldedRow, drop.over && overClass)
        }
        {...drop.handlers}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
        }}
      >
        <Icon
          name="folder"
          size={18}
          style={pin.color ? { color: areaColor(pin.color) } : undefined}
        />
        <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{pin.name}</span>
      </NavLink>
      {menuAt && (
        <ContextMenu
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

/** An area in the side bar: a link, and a place to drop files and folders onto. */
function AreaRow({
  area,
  depth,
  open,
  onToggle,
}: {
  area: CloudArea;
  depth: number;
  /** Whether the areas under it show; `null`: it has none. */
  open: boolean | null;
  onToggle: () => void;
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
  const areaTo = routes.cloudArea(ui.workspace.id, area.id);
  return (
    <div className="group/area relative flex shrink-0 flex-col">
      <NavLink
        to={areaTo}
        title={folded ? area.name : undefined}
        {...(ui.barRow && ui.barRow !== areaTo ? { 'aria-current': false as const } : {})}
        className={(state) =>
          cn(
            // Its agents and folders, whose addresses are not under it, light it too.
            rowClass({ isActive: ui.barRow ? ui.barRow === areaTo : state.isActive }),
            folded && foldedRow,
            (toggles || adds) && 'pr-8',
            drop.over && overClass,
          )
        }
        {...drop.handlers}
        // An area under another stands in from it, a step per level (not as a dot alone).
        style={depth > 0 && !folded ? { paddingLeft: 10 + depth * 16 } : undefined}
        onContextMenu={(event) => {
          if (actions.length === 0) return;
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
        }}
      >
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
      </NavLink>
      {adds && (
        <span className="absolute top-1.5 right-1 flex">
          <IconButton
            icon="add"
            label="Neuer Bereich"
            size="xs"
            iconSize={16}
            variant="subtle"
            onClick={() => ui.newArea()}
          />
        </span>
      )}
      {toggles && (
        <button
          type="button"
          aria-expanded={open}
          aria-label={
            open
              ? `Unterbereiche von ${area.name} einklappen`
              : `Unterbereiche von ${area.name} ausklappen`
          }
          onClick={onToggle}
          className="absolute top-1.5 right-1 flex size-6 items-center justify-center rounded-chip text-fg-subtle transition-colors hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
        >
          <Icon name={open ? 'expandMore' : 'chevronRight'} size={16} />
        </button>
      )}
      {menuAt && (
        <ContextMenu
          label={`Aktionen für den Bereich ${area.name}`}
          actions={actions}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>
  );
}

/**
 * „Neuer Bereich“, „Neuer Unterbereich“: the row the new area will be, typed into where it stands
 * (as a calendar's name) instead of a dialog. Its mark opens the colours; the check or Enter
 * makes it, Esc drops it, leaving it keeps what is typed (nothing typed: dropped). Who sees it
 * and what it is for are said afterwards in „Bereich bearbeiten“.
 */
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
  const { open, close, triggerProps, triggerRef, panelRef, panelId } = usePopover({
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
      className={cn(rowClass({ isActive: true }), 'relative pr-8')}
      style={depth > 0 ? { paddingLeft: 10 + depth * 16 } : undefined}
      onBlur={(event) => {
        // Away from the row and its colours: what is typed is kept.
        const to = event.relatedTarget as Node | null;
        if (to && (rowRef.current?.contains(to) || panelRef.current?.contains(to))) return;
        if (!open) save();
      }}
    >
      <button
        type="button"
        {...triggerProps}
        aria-label="Farbe des Bereichs"
        title="Farbe"
        className={cn(
          sideBarMarkClass,
          'rounded-badge focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none',
        )}
        style={{ width: MARK_SIZE, height: MARK_SIZE }}
      >
        <AreaAvatar area={{ name: name.trim() || '?', color }} size={24} />
      </button>
      <input
        ref={inputRef}
        autoFocus
        aria-label={label}
        placeholder={parent ? 'Unterbereich' : 'Neuer Bereich'}
        maxLength={60}
        autoComplete="off"
        value={name}
        disabled={create.isPending}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            save();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            ui.endAreaDraft();
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
      />
      <span className="absolute top-1.5 right-1 flex">
        <IconButton
          icon="check"
          label="Anlegen (Enter)"
          size="xs"
          iconSize={16}
          variant="subtle"
          disabled={!name.trim() || create.isPending}
          onClick={save}
        />
      </span>
      {open && (
        <FloatingPanel
          ref={panelRef}
          id={panelId}
          anchor={triggerRef}
          role="dialog"
          aria-labelledby={colorLabel}
          padding="md"
          className="w-64 gap-2"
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
        </FloatingPanel>
      )}
    </div>
  );
}

/**
 * A person, group or agent one writes with – Sender's „Direkt“, under the areas. Its menu (right
 * click, long press) pins it to the top of the chats or lets it go. Files dragged onto it – from
 * the page or the computer – open the chat with them on the message being written.
 */
function ChatRow({
  chat,
  to,
  indent = false,
}: {
  chat: SenderChannel | SenderAgent | MailThreadSummary;
  to: string;
  /** Under a row it belongs to („Agenten“'s running ones). */
  indent?: boolean;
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
  const unread = count > 0 || mentioned;
  return (
    <>
      <NavLink
        to={to}
        title={folded ? name : undefined}
        {...menu.props}
        className={(state) =>
          cn(
            rowClass(state),
            'h-8 shrink-0',
            unread && !state.isActive && 'font-semibold text-fg',
            folded && foldedRow,
            indent && 'pl-[26px]',
            ROW_MENU_CLASS,
            drop.over && overClass,
          )
        }
        {...drop.handlers}
      >
        <SideBarMark>{mark}</SideBarMark>
        <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{name}</span>
        {chat.pinnedAt && <PinnedMark className={cn(folded && foldedHide)} />}
        {conversation?.muted && <MutedMark className={cn(folded && foldedHide)} />}
        <span className={cn('flex', folded && foldedHide)}>
          <Unread count={count} mentioned={mentioned} />
        </span>
      </NavLink>
      {menu.at && (
        <ContextMenu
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
  const { open, setOpen, close, wrapperRef, panelId, triggerProps } = usePopover({
    hasPopup: 'menu',
  });
  const folded = use(Folded);
  // Where the first group lands, under it – before the line to what is made.
  const placeEnds = actions.findIndex((action) => action.divider);
  return (
    <div
      ref={wrapperRef}
      className="relative flex min-w-0 flex-1"
      onContextMenu={(event) => {
        event.preventDefault();
        setOpen(true);
      }}
    >
      <HomeButton action={<BarStartAction {...triggerProps} icon="add" label="Neu" />} />
      {open && (
        // Open, out of its corner at the bar's right edge, as wide as the bar; folded, over the page.
        <PopoverPanel
          id={panelId}
          padding="md"
          align={folded ? 'start' : 'end'}
          className="w-57"
          role="menu"
        >
          {actions.map((action, index) => (
            <Fragment key={action.key ?? action.label}>
              {index === placeEnds && (
                <p className="px-2.5 pt-1 pb-1 text-caption text-fg-subtle">
                  Nach „{ui.place.name}“
                </p>
              )}
              {action.divider && <MenuDivider />}
              <MenuItem
                icon={action.icon}
                onClick={() => {
                  close();
                  action.onSelect();
                }}
              >
                {action.label}
              </MenuItem>
            </Fragment>
          ))}
        </PopoverPanel>
      )}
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
  search?: ((typing: boolean) => ReactNode) | undefined;
}) {
  const ui = useCloud();
  const { openSearch } = useBarSearch();
  const { typing, unfold } = useSearchUnfold(folded, onFold, openSearch);
  const sender = useSenderOrNull();
  const threads = useMailThreads(ui.workspace.id).data;
  const chats = withMailChats(chatsOf(sender?.home), threads);
  const drafts = useWorkspaceDrafts();
  // What is one's to do: one's own and an area's given to one – open.
  const todos = useTodos(ui.workspace.id).data ?? [];
  const myTodos = todos.filter((todo) => isMine(todo, ui.userId)).length;
  const filesInto = useFilesInto();
  const { workspace, home } = ui;
  const [closedAreas, toggleArea] = useClosedAreas();
  const shownAreas = areasShown(home?.areas ?? [], closedAreas);
  // A new area being typed stands where it will be: last under its parent (open for it), or last.
  const draft = folded ? null : ui.areaDraft;
  const parentAt = draft?.parentId
    ? shownAreas.findIndex(({ area }) => area.id === draft.parentId)
    : -1;
  let draftAfter = shownAreas.length - 1;
  let draftDepth = shownAreas.find(({ area }) => !area.root)?.depth ?? 0;
  if (parentAt >= 0) {
    const parentDepth = shownAreas[parentAt]!.depth;
    draftAfter = parentAt;
    while ((shownAreas[draftAfter + 1]?.depth ?? -1) > parentDepth) draftAfter += 1;
    draftDepth = parentDepth + 1;
  }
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
  const [sizes, setSizes] = useSideBarSizes(SIZES_KEY);
  const placesRef = useRef<HTMLDivElement>(null);
  const areasRef = useRef<HTMLDivElement>(null);
  const { eight, squeezed: areasSqueezed } = useAreasRoom(areasRef, shownAreas.length, folded);
  // „Übersicht“ is the admins' page: for them the meter is the way to it.
  const overviewTo = workspace.role === 'admin' ? routes.cloudOverview(workspace.id) : null;
  const storage = home && (
    <>
      {/* A row's box: its text where the rows' icons begin, as high as the ring's folded. No
            backing, hovered or open: „Speicher“ and its bar (folded its ring) are enough. */}
      <div className={cn(folded && foldedHide)}>
        {overviewTo ? (
          <NavLink
            to={overviewTo}
            title="Übersicht öffnen"
            className={cn('block rounded-chip', FOOT_BOX)}
          >
            <StorageMeter storage={home.storage} />
          </NavLink>
        ) : (
          <div className={FOOT_BOX}>
            <StorageMeter storage={home.storage} />
          </div>
        )}
      </div>
      {/* Folded there is no room for the bar: the same parts as a ring, in the middle of the
            icons' column (the tooltip's box is that wide, its content not by itself). The
            bubble starts at the bar's edge and runs over the page – centred it left the window. */}
      {folded && (
        <Tooltip label={`Speicher | ${usedText(home.storage)}`} align="start" decorative>
          {overviewTo ? (
            <NavLink
              to={overviewTo}
              aria-label="Übersicht öffnen"
              className="hidden h-[46px] w-full items-center justify-center rounded-chip bar:flex"
            >
              <StorageRing storage={home.storage} />
            </NavLink>
          ) : (
            <span className="hidden h-[46px] w-full items-center justify-center bar:flex">
              <StorageRing storage={home.storage} />
            </span>
          )}
        </Tooltip>
      )}
    </>
  );
  // In the foot's menu (`SideBarFoot`): one slim row – the words over a thin bar, its width.
  const footStorage = home && (
    <NavLink
      to={overviewTo ?? routes.cloud(ui.workspace.id)}
      title="Übersicht öffnen"
      className="flex flex-col gap-1.5 rounded-chip px-2.5 py-2 transition-colors hover:bg-hover"
    >
      <span className="flex items-baseline justify-between gap-2 text-sm whitespace-nowrap">
        <span className="text-fg-muted">Speicher</span>
        <span className="text-xs text-fg-subtle tabular-nums">{usedText(home.storage)}</span>
      </span>
      <StorageBar storage={home.storage} className="h-1" />
    </NavLink>
  );
  // Folded, in the foot's column of icons: the ring alone, as big as its buttons.
  const footRing = home && (
    <Tooltip label={`Speicher | ${usedText(home.storage)}`} align="start" decorative>
      <NavLink
        to={overviewTo ?? routes.cloud(ui.workspace.id)}
        aria-label="Übersicht öffnen"
        className="flex h-9 w-[38px] items-center justify-center rounded-chip transition-colors hover:bg-hover"
      >
        <StorageRing storage={home.storage} />
      </NavLink>
    </Tooltip>
  );
  return (
    <Folded value={folded}>
      <nav aria-label="Cloud" className={cn(sideBarNav(folded), className)}>
        {/* The app and the workspace level with the page's title, the fold button and the search
          with its path – „Aktuell“ then with its toolbar. */}
        {search && (
          <>
            <SideBarHead />
            <SideBarSearchRow search={search} onFold={onFold} typing={typing} />
          </>
        )}
        {/* Cloud's start with „Neu“ as a plus at its end (folded: its right click). Who only
          looks (by their role in the workspace) makes nothing and has no own files: the start
          alone. */}
        <div className="flex shrink-0">
          {home?.ownFiles !== false ? <HomeWithNew /> : <HomeButton />}
        </div>
        {/* The search for all of it – files, areas, chats, people – is the header's
          (`CloudLayout`). */}
        {/* The places, whole by default; the handle under them gives the areas more room. Open
              or folded at the same height. */}
        <div
          ref={placesRef}
          className="scrollbar-none mt-2 flex shrink-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto"
          style={sizes.places === null ? undefined : { height: sizes.places }}
        >
          {/* Right click › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
          <SideBarPlaces
            app="cloud"
            places={[
              {
                // What works shows at ✨ in the header (`AiSessions`), not here.
                id: 'agents',
                label: 'Agenten',
                icon: 'autoAwesome',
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
                // Everyone of the workspace – off at first (Sender has it on), „Anpassen“.
                id: 'contacts',
                label: 'Kontakte',
                icon: 'person',
                shown: false,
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
              {folded && <div className="mx-2 my-2 hidden border-t border-hairline bar:block" />}
              {home.pins.map((pin) => (
                <PinRow key={pin.id} pin={pin} />
              ))}
            </>
          )}
        </div>
        {/* The workspace's own, set apart by a line: the workspace as the home of its areas –
          no heading over them, a new one is made from its row. The lines are handles. */}
        <BarHandle
          label="Orte und Bereiche"
          target={placesRef}
          onSize={(height) => setSizes({ places: height })}
          onReset={() => setSizes({ places: null })}
        />
        {/* Areas and chats scroll each on their own: the areas show their first eight (or
              as many as the handle under them says), the chats take the rest. */}
        <div
          ref={areasRef}
          className="scrollbar-none flex min-h-0 shrink grow-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto"
          style={areasHeight(sizes, eight, !!sender && chats.length > 0)}
        >
          {/* One list of keyed rows: the new one keeps what is typed wherever it moves. */}
          {shownAreas.flatMap(({ area, depth, open }, index) => [
            <AreaRow
              key={area.id}
              area={area}
              depth={depth}
              open={open}
              onToggle={() => toggleArea(area.id)}
            />,
            ...(draft && draftAfter === index
              ? [<NewAreaRow key="new-area" parentId={draft.parentId} depth={draftDepth} />]
              : []),
          ])}
          {draft && shownAreas.length === 0 && <NewAreaRow parentId={draft.parentId} depth={0} />}
          {home && home.areas.length === 0 && !draft && (
            <p
              className={cn('px-2.5 py-1 text-xs leading-4.5 text-fg-subtle', folded && foldedHide)}
            >
              {home.canCreateAreas
                ? 'Noch kein Bereich. Leg einen für dein Team an.'
                : 'Noch kein Bereich für dich.'}
            </p>
          )}
        </div>
        {/* The chats outside the areas – people, groups, agents – set apart by a line as the
            areas are from the places; the header's search finds a person to start one with. */}
        {sender && chats.length > 0 && (
          <>
            {areasSqueezed ? (
              <div className="h-4 shrink-0" />
            ) : (
              <BarHandle
                label="Bereiche und Chats"
                target={areasRef}
                min={ROW_HEIGHT}
                onSize={(height) => setSizes({ areas: height })}
                // Back to the first eight – there, all of them.
                onReset={() => setSizes({ areas: sizes.areas === null ? 'all' : null })}
              />
            )}
            <div className="scrollbar-none flex min-h-0 flex-1 basis-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto">
              {chats.map((chat) => (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  to={
                    isMailChat(chat)
                      ? sender.mailThreadPath(chat.id)
                      : 'title' in chat
                        ? sender.agentPath(chat.id)
                        : sender.pathOf(chat)
                  }
                />
              ))}
            </div>
          </>
        )}
        {/* At its foot: the storage, under it one's profile with the date and the workspace (`SideBarFoot`). */}
        {search ? (
          <SideBarFoot onSearch={unfold}>{folded ? footRing : footStorage}</SideBarFoot>
        ) : (
          <div className="mt-auto flex flex-col gap-3 pt-8">{storage}</div>
        )}
      </nav>
    </Folded>
  );
}

const SIZES_KEY = 'slider.cloud.barSizes';
