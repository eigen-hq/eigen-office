import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  API_PREFIX,
  cloudAccessAtLeast,
  cloudExtension,
  cloudPaths,
  type CloudArea,
  type CloudNode,
} from '@slider/shared';
import { formatDateTime, formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { prefetchCloudList, prefetchCloudNode } from '@/lib/api/cloud';
import { CLOUD_FILE_PARAM, routes } from '@/lib/routes';
import {
  FolderPart,
  PointerTilt,
  ListSwitch,
  takeOut,
  usePeekCame,
  useFrameWipe,
  useLeftFiles,
  usePutBack,
  useTakenOut,
  WipeRow,
} from '@/components/motion';
import { SelectedMark } from '@/components/selection-marks';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps, type GridSelection } from '@/hooks/use-grid-selection';
import { useDragAndDrop, type DropItem } from 'react-aria-components';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { useMediaQuery } from '@/hooks/use-media-query';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { cn } from '@/lib/utils';
import { selectedCardClass, highlightedRowClass, selectedRowClass } from '@/lib/selection-classes';
import {
  pageRowClass,
  pageRowsClass,
  rowMarkClass,
  rowDotsClass,
  twoRowsClass,
  PLAIN_ROW_INSET,
} from '@/lib/page-row';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { usePictureRetry } from '../hooks/usePictureRetry';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
import { intoArea, openToWorkspace } from '../lib/areas';
import { useOnThisComputer } from '../lib/computer';
import { NODES_DRAG, nodesCarried } from '../lib/drag';
import { pageTitle } from '../lib/pages';
import {
  appFor,
  FILE_KINDS,
  shownAt,
  type CloudSort,
  type CloudView,
  type SortTurn,
} from '../lib/kinds';
import { DROP_FAILED, droppedItems } from '../lib/upload';
import { AgentAvatar } from './AgentAvatar';
import { areaColor } from '@/lib/accent';
import { AreaMark } from './AreaMark';
import { Fetching } from './Fetching';
import { FileIcon } from './FileIcon';
import { FileName } from './FileName';
import { NodeNameInput } from './NodeNameInput';
import { Button } from '@/components/ui/button';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { AvatarGroup } from '@/components/ui/avatar';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import type { useColumnSearch } from '@/hooks/use-column-search';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CheckCircleIcon,
  ClockCounterClockwiseIcon,
  FilesIcon,
  FolderIcon,
  LinkSimpleIcon,
  LockSimpleIcon,
  StarIcon,
  UsersIcon,
  WarningIcon,
} from '@phosphor-icons/react';

/**
 * What the columns beside the name say: in a folder, in a list across folders, in „Zuletzt“ (as
 * across, its time when opened or changed), in „Papierkorb“.
 */
export type BrowserMode = 'folder' | 'across' | 'recent' | 'trash';

/** Where each thing lies stands beside it. */
const saysWhere = (mode: BrowserMode) => mode === 'across' || mode === 'recent';

/**
 * The page's picks (`CloudPage`) as a list of files takes them: one set over every list of the
 * page (`useGridSelection`) – React Aria's GridList picks as the Finder does.
 */
export interface CloudItems extends GridSelection {
  /** Right click on one of several picked: their shared actions instead of its own. */
  onSelectionMenu: (at: { x: number; y: number }) => void;
  pickOne?: ((id: string) => void) | undefined;
  /** Nothing picked. */
  clear?: (() => void) | undefined;
}

interface BrowserProps {
  nodes: readonly CloudNode[];
  mode: BrowserMode;
  view: CloudView;
  selection: CloudItems;
  /** As rows, more under a name – where a chat's file would rather lie, with „Verschieben“. */
  aside?: ((node: CloudNode) => ReactNode) | undefined;
  /** The areas under the open one, first among the files as folders (`AreaFolder`). */
  areas?: readonly CloudArea[] | undefined;
  /** Where such an area opens: in „Dateien“ as a folder of it, else on its own page. */
  areaHref?: ((area: CloudArea) => string) | undefined;
  /** As rows, a header over the columns (`FilesHeader`): its buttons sort, its names search. */
  heads?: ListHeads | undefined;
  /** Where files dropped on the list between its items go (the open folder); unset, nowhere. */
  into?: CloudTarget | null | undefined;
  /** On a page that shows one place's files after another's (`ListSwitch`). */
  turn?: ListTurn | undefined;
}

/** Which place's files show, and what stands there without any. */
interface ListTurn {
  /** `null`: none – they load, or nothing lies there. */
  at: string | null;
  loading: boolean;
  /** While they load, or nothing lies there. */
  instead: ReactNode;
  /** Something lies there, but nothing of what was filtered or searched for. */
  none: ReactNode;
}

/** The rows' columns one can search in, by their head (`useColumnSearch`): empty, none. */
export const NO_FILE_COLUMNS = { name: '', place: '', person: '' };
type FileColumn = keyof typeof NO_FILE_COLUMNS;

interface ListHeads {
  sort: CloudSort;
  turn: SortTurn;
  onSort: (sort: CloudSort) => void;
  search: ReturnType<typeof useColumnSearch<FileColumn>>;
}

// ── A list of files, however it is drawn ────────────────────────────────────

/** Keys of what is no file among the files (`AreaFolder`): never picked, opened at a click. */
export const AREA_KEY = 'area:';

/** What a drag of files carries: their ids for the other pages of the app, their names as text. */
function dragItemOf(workspaceId: string, nodes: readonly CloudNode[]) {
  return {
    [NODES_DRAG]: nodesCarried(workspaceId, nodes),
    'text/plain': nodes.map((node) => node.name).join('\n'),
  };
}

/** What is in hand while files are dragged: the first one's name, and how many go. */
function DragPicture({ text }: { text: string }) {
  const names = text.split('\n');
  return (
    <Badge variant="secondary">
      <FilesIcon data-icon="inline-start" />
      {names[0]}
      {names.length > 1 && ` +${names.length - 1}`}
    </Badge>
  );
}

/**
 * Everything a list of files shares, rows, tiles or columns: the Finder's picking (a click picks,
 * a double click or Enter opens – a file the app has no page for its panel beside, as the menu's „Info“), dragging the picked out (onto a folder,
 * the side bar, a chat, the page beside) and taking drops – onto a folder, or between the items
 * into the open folder (`into`).
 */
export function useFileList(
  nodes: readonly CloudNode[],
  selection: CloudItems,
  {
    into = null,
    areas = [],
    draggable = true,
    onPicked,
  }: {
    into?: CloudTarget | null | undefined;
    /** The areas among them as folders: what is dropped onto one goes there. */
    areas?: readonly CloudArea[] | undefined;
    draggable?: boolean;
    /** Picked alone (the columns open a folder beside). */
    onPicked?: ((node: CloudNode) => void) | undefined;
  } = {},
) {
  const ui = useCloud();
  const [params] = useSearchParams();
  const shownId = params.get(CLOUD_FILE_PARAM);
  const byId = (key: unknown) => nodes.find((node) => node.id === key);
  const editable = (node: CloudNode) => cloudAccessAtLeast(node.access, 'edit') && !node.deleted;
  const ids = nodes.map((node) => node.id);
  const phone = useMediaQuery(NARROW_QUERY);

  const drop = async (items: readonly DropItem[], target: CloudTarget) => {
    const moved = ui.dragged();
    if (moved.length > 0) {
      ui.setDragged([]);
      return ui.moveInto(moved, target);
    }
    // Out of another page of the app.
    const carried = items.find((item) => item.kind === 'text' && item.types.has(NODES_DRAG));
    if (carried?.kind === 'text') return ui.takeFrom(await carried.getText(NODES_DRAG), target);
    droppedItems(items).then(
      (files) => ui.upload(files, target),
      () => ui.notify(DROP_FAILED, 'danger'),
    );
  };
  const targetOf = (key: unknown): CloudTarget | null => {
    const area = areas.find((each) => `${AREA_KEY}${each.id}` === key);
    if (area) return intoArea(area);
    const node = byId(key);
    return node?.kind === 'folder' && editable(node)
      ? { parentId: node.id, name: node.name }
      : null;
  };

  const { dragAndDropHooks } = useDragAndDrop({
    // Not on a phone: held, a row opens its menu – „Verschieben“ is in it (the user, 2026-12-23).
    isDisabled: !draggable || phone,
    getItems: (keys) => {
      // The picked go – one of them grabbed, else the one grabbed alone (React Aria's keys).
      const dragged = nodes.filter((node) => keys.has(node.id) && editable(node));
      ui.setDragged(dragged);
      return dragged.length > 0 ? [dragItemOf(ui.workspace.id, dragged)] : [];
    },
    renderDragPreview: (items) => <DragPicture text={items[0]?.['text/plain'] ?? ''} />,
    onDragEnd: (event) => {
      // Still set: no place in this page took it – another page of the app may have.
      if (ui.dragged().length > 0 && event.dropOperation !== 'cancel') ui.sentAway();
      ui.setDragged([]);
    },
    acceptedDragTypes: 'all',
    shouldAcceptItemDrop: (target) =>
      !!targetOf(target.key) && !ui.dragged().some((each) => each.id === target.key),
    getDropOperation: (target, types, allowed) => {
      const moving = ui.dragged();
      if (target.type === 'root') {
        // Between the items: into the open folder – not what lies there already.
        if (
          !into ||
          (moving.length > 0 &&
            moving.every(
              (node) =>
                node.parentId === (into.parentId ?? null) &&
                // At a place's top: of this place, not of another one's.
                (!!into.parentId || node.areaId === (into.areaId ?? null)),
            ))
        )
          return 'cancel';
      }
      const wanted = moving.length > 0 || types.has(NODES_DRAG) ? 'move' : 'copy';
      return allowed.includes(wanted) ? wanted : (allowed[0] ?? 'cancel');
    },
    onItemDrop: (event) => {
      const target = targetOf(event.target.key);
      if (target) void drop(event.items, target);
    },
    onRootDrop: (event) => {
      if (into) void drop(event.items, into);
    },
  });

  return {
    ...gridSelectionProps(selection, ids),
    onSelectionChange: (keys: Parameters<GridSelection['select']>[0]) => {
      selection.select(keys, ids);
      const picked = keys === 'all' ? ids : [...keys];
      if (picked.length !== 1) return;
      const node = byId(picked[0]);
      if (!node) return;
      // Picked, nothing opens (the user, 2026-12-24): „Info“ is the menu's. Where it stands beside
      // already it follows what is picked – not a note, and in the trash nothing has any.
      if (shownId && !node.deleted && node.app !== 'pages') ui.openFile(node.id, true);
      onPicked?.(node);
    },
    onAction: (key: unknown) => {
      const node = byId(key);
      // Deleted things open nowhere – brought back first.
      if (!node || node.deleted) return;
      // A file the app has no page for: its panel beside, with its pages, „Öffnen“ and
      // „Herunterladen“ – never a download at once (the user, 2026-12-24).
      if (node.kind === 'file' && !appFor(node)) ui.openFile(node.id, !!shownId);
      else ui.open(node);
    },
    dragAndDropHooks,
  };
}

/** Its own presses: a press on a control in an item neither picks nor drags the item. */
const OWN_PRESSES = itemControlProps;

/**
 * What everything picked as files are shares, a file or not (Bibliothek's icons): picked or not, and
 * its menu – a right click's, a held finger's, Shift+F10's; on one of several picked, their shared one.
 */
export function usePickedItem({
  id,
  name,
  actions,
  selection,
}: {
  id: string;
  name: string;
  /** Asked for as the menu opens. */
  actions: () => readonly MenuAction[];
  selection: CloudItems;
}) {
  const rowMenu = useRowMenu();
  const selected = selection.selected.has(id);
  // One picked (a click, ↑/↓) is the one in hand: shown, not marked as a selection of several.
  const alone = selected && selection.selected.size === 1;
  const props = {
    id,
    [SELECT_ID]: id,
    ...rowMenu.captureProps,
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      // On one of several picked: what they can do together.
      if (selected && selection.selected.size > 1) {
        event.preventDefault();
        return selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
      }
      rowMenu.captureProps.onContextMenu(event);
    },
  };
  const menu = rowMenu.at && (
    <ActionContextMenu
      label={`Aktionen für „${name}“`}
      actions={actions()}
      at={rowMenu.at}
      onClose={rowMenu.close}
    />
  );
  const pick = () => selection.pickOne?.(id);
  return { selected, alone, props, menu, pick };
}

/** What a row, a tile and a column's row share: its menu, its look while picked or dropped onto. */
export function useItem(node: CloudNode, selection: CloudItems) {
  const ui = useCloud();
  const queryClient = useQueryClient();
  const item = usePickedItem({
    id: node.id,
    name: node.name,
    actions: () => ui.actionsFor([node]),
    selection,
  });
  const editable = cloudAccessAtLeast(node.access, 'edit') && !node.deleted;
  const extensions = useShowExtensions();
  // What „Info“ shows, or what lies in a folder, fetched ahead: chosen, it is there at once – not
  // for one deleted here (the focus comes back to its row as „Löschen“ closes).
  const ahead = () => {
    if (node.deleted || ui.gone.has(node.id)) return;
    if (node.kind === 'file') prefetchCloudNode(queryClient, ui.workspace.id, node.id);
    else prefetchCloudList(queryClient, ui.workspace.id, { scope: 'folder', folder: node.id });
  };
  const props = {
    ...item.props,
    textValue: shownName(node, extensions),
    ...(editable && { dragLabel: `„${node.name}“ ziehen` }),
    onMouseEnter: ahead,
    onFocus: ahead,
  };
  return { ...item, ui, editable, props };
}

/** The name – a field while it is renamed, its keys and presses its own. */
export function NodeName({
  node,
  className,
  onNamed,
  lines = 1,
}: {
  node: CloudNode;
  className?: string;
  /** Its field ended with Enter or Escape: picked then, as if clicked (the user, 2026-12-25). */
  onNamed?: () => void;
  /** On a card a long name may take a second line; in rows it is cut. */
  lines?: 1 | 2;
}) {
  const ui = useCloud();
  const at = useRef<HTMLSpanElement>(null);
  const renaming = ui.renaming?.where === 'list' && ui.renaming.id === node.id;
  const extensions = useShowExtensions();
  // Ended with Enter or Escape, the focus goes back to the item – the field it was on is gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    at.current?.closest<HTMLElement>('[role="row"]')?.focus();
  }, [renaming]);
  return (
    <span ref={at} className="contents">
      {renaming ? (
        <span
          className="contents"
          // The field's keys and presses are its own: no typing ahead, no pick, no drag.
          onKeyDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <NodeNameInput
            node={node}
            className={className}
            onDone={(hadFocus) => {
              refocus.current = hadFocus;
              if (hadFocus) onNamed?.();
            }}
          />
        </span>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            title={node.name}
            className={cn(
              lines === 2 ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'flex min-w-0',
              className,
            )}
          >
            {lines === 2 ? shownName(node, extensions) : <FileName node={node} />}
          </span>
          {node.deleted && <RefusedMark id={node.id} />}
        </span>
      )}
    </span>
  );
}

/** A file's symbol in a row – while „Öffnen“ fetches the file, that instead. */
export function RowIcon({ node, size = 32 }: { node: CloudNode; size?: 20 | 32 }) {
  const state = useCloud().fetching.get(node.id);
  return state ? (
    <Fetching state={state} size={size} />
  ) : node.kind === 'folder' ? (
    // In a list's 20px row a folder is the folder icon alone (the side bar's „Dateien“'s), in
    // its colour where it has one – no files peeking out.
    size === 20 ? (
      <FolderGlyph node={node} />
    ) : (
      <FolderMini node={node} size={size} />
    )
  ) : (
    <FileIcon kind={node.kind} type={node.fileType} size={size} />
  );
}

function FolderGlyph({ node }: { node: CloudNode }) {
  return <TintedFolderGlyph tint={useFolderTint(node)} />;
}

/** The folder icon of a row, in a colour where there is one (a folder's, an area's). */
function TintedFolderGlyph({ tint }: { tint: string | null }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-5 shrink-0 items-center justify-center',
        !tint && 'text-muted-foreground',
      )}
      style={tint ? { color: tint } : undefined}
    >
      <FolderIcon className="size-4 shrink-0" />
    </span>
  );
}

/**
 * The front of a folder as a file's: on the left it stands at full height, a soft S over
 * `slope` px leads down to the right part, lower by `drop` (of its height) – no kink where it
 * leaves the top or meets the lower edge. Corners rounded by `radius` (a CSS length).
 */
function flapShape({
  radius,
  slope,
  drop,
  tab,
  down = '0px',
  line = 0,
  rim = 0,
}: {
  radius: string;
  slope: number;
  drop: string;
  tab: string;
  /** Its upper edge this much lower: the folder open. */
  down?: string;
  /** Only its upper edge, as a line this many px thick. */
  line?: number;
  /** Only a line all around it, this many px thick, inside its edge. */
  rim?: number;
}): string {
  const near = radius;
  const far = `100% - ${radius}`;
  const corner = (x: string, y: string, from: number, lower: number, inset: number) =>
    Array.from({ length: 5 }, (_, step) => {
      const angle = ((from + step * 22.5) * Math.PI) / 180;
      const reach = `(${radius} - ${inset}px)`;
      return `calc(${x} + ${reach} * ${Math.cos(angle).toFixed(4)}) calc(${y} + ${reach} * ${Math.sin(angle).toFixed(4)} + ${lower}px)`;
    });
  const top = (lower = 0, inset = 0) => [
    ...corner(near, `${near} + ${down}`, 180, lower, inset),
    ...Array.from({ length: 17 }, (_, step) => {
      const t = step / 16;
      // Smoothstep: flat where it starts and where it ends.
      const fallen = t * t * (3 - 2 * t);
      // Square to the slope (a row's 36px over its width), so a line is as thick there as elsewhere.
      const steep = (36 / slope) * 6 * t * (1 - t);
      const across = inset / Math.hypot(1, steep);
      return `calc(${tab} + ${(slope * t - across * steep).toFixed(2)}px) calc(${drop} * ${fallen.toFixed(4)} + ${(lower + across).toFixed(2)}px + ${down})`;
    }),
    ...corner(far, `${drop} + ${radius} + ${down}`, 270, lower, inset),
  ];
  const around = (inset = 0) => [
    ...top(0, inset),
    ...corner(far, far, 0, 0, inset),
    ...corner(near, far, 90, 0, inset),
  ];
  if (line) return `polygon(${[...top(), ...top(line).reverse()].join(', ')})`;
  if (!rim) return `polygon(${around().join(', ')})`;
  // The outline and, within it, the hole.
  const [outer, inner] = [around(), around(rim)];
  return `polygon(evenodd, ${[...outer, outer[0], ...inner, inner[0]].join(', ')})`;
}
/**
 * A tile's flap, its steps on the row grid (the user, 2026-12-24 and 25): its left part starts with
 * the first row, its right one with the second (`FLAP_STEP` lower), the name stands in the fourth. In
 * a phone's one column – seven rows high – with the second, the third and the seventh.
 */
const FLAP_HEIGHT =
  'h-[calc(var(--row-height)*4_+_--spacing(3))] max-sm:h-[calc(var(--row-height)*6_+_--spacing(5))]';
const FLAP_STEP = '(var(--row-height) + var(--spacing))';
/** As round as the folder's back (`rounded-lg`, shadcn's buttons and fields). */
const FLAP_RADIUS = 'var(--radius-lg)';
/** Shut, and open: a row lower, so its steps stand on the rows then too (the user, 2026-12-25). */
const flapCut = (lines: { line?: number; rim?: number } = {}) => {
  const shape = { radius: FLAP_RADIUS, slope: 52, drop: FLAP_STEP, tab: '34%', ...lines };
  return { shut: flapShape(shape), open: flapShape({ ...shape, down: FLAP_STEP }) };
};
const CARD_FLAP = flapCut();
const CARD_FLAP_EDGE = flapCut({ line: 1 });
/** Picked: a line around the flap alone, as thick as other tiles' (`selectedCardClass`). */
const CARD_FLAP_RIM = flapCut({ rim: 2 });
/** What the flap is made of – opaque colours (the surfaces are see-through): the page's ground a step lighter, or the folder's colour a step towards the ground. */
const FLAP_GROUND = (tinted: boolean) =>
  tinted
    ? 'color-mix(in srgb, var(--folder) 62%, var(--background))'
    : 'color-mix(in srgb, var(--background), var(--foreground) 10%)';

/** A plain small folder's back – darker than its flap (`FLAP_GROUND`), so its front shows. */
const MINI_BACK = 'color-mix(in srgb, var(--background), var(--foreground) 26%)';

/** Where the two sheets of a small folder lie, back to front, and where they go on hover. */
const MINI_SHEETS = [
  'left-[12%] right-[22%] top-[6%]',
  'left-[22%] right-[10%] top-[18%]',
] as const;

/** The folder's colour as drawn: its own – areas have none (the user, 2026-12-21); `null` plain. */
function useFolderTint(node: CloudNode): string | null {
  return node.color ? areaColor(node.color) : null;
}

/**
 * The folder of the tiles (`FolderPicture`), small, for a row and beside a tile's name: its back – plain or in its colour
 * (its area's by default) –
 * its newest files peeking out and the frosted flap in front, which tips on the row's hover.
 */
function FolderMini({ node, size }: { node: CloudNode; size: 20 | 32 }) {
  const peek = (node.peek ?? []).slice(0, MINI_SHEETS.length).reverse();
  const tint = useFolderTint(node);
  const radius = size === 32 ? 7 : 5;
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <span
        className="relative isolate block w-full [perspective:160px]"
        style={
          {
            height: Math.round(size * 0.82),
            ...(tint ? { '--folder': tint } : {}),
          } as CSSProperties
        }
      >
        <span
          className={cn(
            'absolute inset-0',
            tint ? 'bg-(--folder)' : 'inset-ring inset-ring-border',
          )}
          // Plain, a step darker than its flap: else the two were one tone and the folder an
          // empty square in a row.
          style={{ borderRadius: radius, ...(tint ? {} : { background: MINI_BACK }) }}
        />
        {peek.map((file, at) => (
          <MiniSheet key={file.id} file={file} className={MINI_SHEETS[at] ?? MINI_SHEETS[0]} />
        ))}
        <span
          className={cn(
            'absolute inset-x-0 bottom-0 h-[70%] origin-bottom inset-ring inset-ring-white/20 backdrop-blur-[1.5px] backdrop-saturate-150',
          )}
          style={{
            background: `color-mix(in srgb, ${FLAP_GROUND(!!tint)} 78%, transparent)`,
            clipPath: flapShape({
              radius: `${radius}px`,
              slope: size === 32 ? 6 : 4,
              drop: '22%',
              tab: '36%',
            }),
          }}
        />
      </span>
    </span>
  );
}

function MiniSheet({
  file,
  className,
}: {
  file: NonNullable<CloudNode['peek']>[number];
  className: string;
}) {
  const picture = usePictureRetry(`${API_PREFIX}${cloudPaths.thumbnail(file.id, file.versionId)}`);
  const look = FILE_KINDS[file.fileType];
  const pictured =
    (file.thumbnail || file.fileType === 'image' || file.fileType === 'pdf') && !picture.failed;
  return (
    <span
      data-peek={file.id}
      className={cn(
        'absolute h-[80%] overflow-hidden rounded-[2px] bg-muted ring-1 ring-black/10',
        !pictured && look.tile,
        className,
      )}
    >
      {pictured && (
        <img
          src={picture.src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={picture.onError}
          className="size-full object-cover object-top"
        />
      )}
    </span>
  );
}

/** Cloud's app: the file's content is on this computer. */
function OnComputer({ node }: { node: CloudNode }) {
  const here = useOnThisComputer(useCloud().workspace.id).has(node.id);
  if (!here || node.deleted) return null;
  return (
    <TooltipTrigger>
      <CheckCircleIcon
        className="size-3.5 shrink-0 text-muted-foreground"
        aria-label="Auf diesem Computer"
        role="img"
      />
      <Tooltip>Auf diesem Computer</Tooltip>
    </TooltipTrigger>
  );
}

/** Clicks on an agent's mark are its own: they neither pick nor open the file under it. */
const AGENT_STILL = {
  'data-no-select': true,
  ...OWN_PRESSES,
  onClick: (event: MouseEvent) => event.stopPropagation(),
  onDoubleClick: (event: MouseEvent) => event.stopPropagation(),
};

/**
 * The agents at work on it – each on its own copy, the original stays as it is until their
 * A click goes to the agent, whose desk lists what it did.
 */
function AgentsAt({ node }: { node: CloudNode }) {
  const workspaceId = useCloud().workspace.id;
  const link =
    'relative z-10 flex shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50';
  return (node.agents ?? []).slice(0, 3).map((agent) => {
    const label = `Agent „${agent.title}“ arbeitet daran`;
    return (
      <Fragment key={agent.id}>
        <TooltipTrigger>
          <Link
            to={routes.cloudAgent(workspaceId, agent.id)}
            aria-label={`${label} | Agent öffnen`}
            {...AGENT_STILL}
            className={link}
          >
            <AgentAvatar id={agent.id} />
          </Link>
          <Tooltip>{label}</Tooltip>
        </TooltipTrigger>
      </Fragment>
    );
  });
}

/**
 * The same on a tile, where there is room to say it: a bar along the picture's lower edge with
 * the agents' faces and „Agent arbeitet“ – a click goes to the agent –, and for its person the
 * way to the work copy.
 */
function AgentsBar({ node }: { node: CloudNode }) {
  const workspaceId = useCloud().workspace.id;
  const agents = (node.agents ?? []).slice(0, 3);
  const [first] = agents;
  if (!first || node.deleted) return null;
  const words = agents.length === 1 ? 'Agent arbeitet' : `${agents.length} Agenten arbeiten`;
  const label = agents.length === 1 ? `Agent „${first.title}“ arbeitet daran` : `${words} daran`;
  const focus = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
  return (
    <span className="absolute inset-x-1.5 bottom-1.5 z-10 flex items-center gap-1 rounded-lg bg-black/60 p-1 text-white backdrop-blur-sm">
      {/* The agent takes the bar's width: the way to the work copy stands at its right end. */}
      <TooltipTrigger>
        <Link
          to={routes.cloudAgent(workspaceId, first.id)}
          aria-label={`${label} | Agent öffnen`}
          {...AGENT_STILL}
          className={cn('flex w-full min-w-0 flex-1 items-center gap-2 rounded-md', focus)}
        >
          <AvatarGroup className="shrink-0">
            {agents.map((agent) => (
              <AgentAvatar key={agent.id} id={agent.id} size="default" />
            ))}
          </AvatarGroup>
          <span className="truncate text-xs font-medium">{words}</span>
        </Link>
        <Tooltip>{label}</Tooltip>
      </TooltipTrigger>
    </span>
  );
}

/**
 * Beside a name in „Papierkorb“: why the last „Wiederherstellen“ or „Endgültig löschen“ left it
 * there (`CloudUi.refused`) – until it is acted on again.
 */
function RefusedMark({ id }: { id: string }) {
  const reason = useCloud().refused.get(id);
  if (!reason) return null;
  return (
    <TooltipTrigger>
      <WarningIcon className="size-3.5 shrink-0 text-amber-600" aria-label={reason} role="img" />
      <Tooltip className="max-w-64">{reason}</Tooltip>
    </TooltipTrigger>
  );
}

/** What else there is to know at a glance: a favourite, shared, by link, how many versions. */
export function Marks({ node }: { node: CloudNode }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {node.deleted && node.deleted.daysLeft <= 3 && <Badge variant="outline">bald weg</Badge>}
      <OnComputer node={node} />
      {node.starred && !node.deleted && (
        <StarIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-label="Favorit"
          role="img"
        />
      )}
      {node.shared.link && (
        <TooltipTrigger>
          <LinkSimpleIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-label="Per Link geteilt"
            role="img"
          />
          <Tooltip>Per Link geteilt</Tooltip>
        </TooltipTrigger>
      )}
      {node.shared.people > 0 && (
        <TooltipTrigger>
          <UsersIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-label="Geteilt"
            role="img"
          />
          <Tooltip>{`Mit ${node.shared.people === 1 ? 'einer Person' : `${node.shared.people} Personen`} geteilt`}</Tooltip>
        </TooltipTrigger>
      )}
      {!node.deleted && <AgentsAt node={node} />}
    </span>
  );
}

/**
 * At the end of a row or of a tile's name: in „Papierkorb“ the way back – its presses its own. A file
 * or folder shows no „…“, not under the pointer either (the user, 2026-12-25): its menu is the right
 * click's, a held finger's and Shift+F10's (`useItem`). A note has one (`menu`).
 */
export function ItemControls({
  node,
  className,
  menu = false,
}: {
  node: CloudNode;
  className?: string;
  menu?: boolean;
}) {
  const ui = useCloud();
  if (!menu && !node.deleted) return null;
  return (
    // `cn` does not merge: a tile's `absolute` would lose to `relative`, and the menu sat under
    // the picture, cut off.
    <span
      {...OWN_PRESSES}
      className={cn('z-10 flex items-center justify-end', className ?? 'relative')}
    >
      {node.deleted && (
        <Button
          aria-label={`„${node.name}“ wiederherstellen`}
          title="Wiederherstellen"
          size="icon"
          onPress={() => ui.restore([node])}
          variant="ghost"
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <ClockCounterClockwiseIcon />
        </Button>
      )}
      {menu && (
        <ActionMenu
          label={`Aktionen für „${node.name}“`}
          actions={ui.actionsFor([node])}
          className={rowDotsClass}
          triggerSize="icon-sm"
        />
      )}
    </span>
  );
}

function Where({ node }: { node: CloudNode }) {
  const ui = useCloud();
  const location = node.location;
  if (!location) return null;
  // One's own files: by one's name and picture, as an area by its mark (the side bar's).
  const own = isOwnFile(node, ui.userId);
  // In no area: by the workspace's mark, as its own area.
  const root =
    location.areaId === ui.home?.top?.id ||
    (ui.home?.areas.find((area) => area.id === location.areaId)?.root ?? false);
  const mark =
    location.areaName && location.areaColor ? (
      <AreaMark
        area={{ name: location.areaName, id: location.areaId ?? undefined, root }}
        size="md"
      />
    ) : own ? (
      <UserAvatar author={node.owner} size="sm" nativeTitle={false} />
    ) : null;
  return (
    <MarkedCells className="gap-2 text-sm text-muted-foreground" mark={mark}>
      <span className="truncate">{whereWords(node, ui.userId)}</span>
    </MarkedCells>
  );
}

const isOwnFile = (node: CloudNode, userId: string) =>
  node.areaId === null && node.owner.id === userId;

/** Where it lies, in words: its area or whose it is, then its folders. */
function whereWords(node: CloudNode, userId: string): string {
  if (!node.location) return '';
  // Reached only through a share: where it lies is its owner's business.
  const top = node.location.areaName ?? (isOwnFile(node, userId) ? node.owner.name : null);
  if (!top) return `Von ${node.owner.name}`;
  return [top, ...node.location.folders.map((folder) => folder.name)].join(' › ');
}

const personOf = (node: CloudNode) => (node.deleted ? node.deleted.by : node.updatedBy);

/** What a row says in a column searched in. */
export function fileColumnText(node: CloudNode, name: FileColumn, userId: string): string {
  if (name === 'name') return node.name;
  return name === 'place' ? whereWords(node, userId) : personOf(node).name;
}

function Person({ node }: { node: CloudNode }) {
  const author = personOf(node);
  return (
    <MarkedCells
      className="gap-2.5 text-sm text-muted-foreground"
      mark={<UserAvatar author={author} size="sm" nativeTitle={false} />}
    >
      <span className="truncate">{author.name}</span>
    </MarkedCells>
  );
}

// ── Rows ────────────────────────────────────────────────────────────────────

/** The columns of a row, by where it stands – for items drawn beside the files (`lead`). */
const ACROSS_GRID =
  'grid-cols-[minmax(0,1fr)_72px] bar-over:@max-xl:grid-cols-[minmax(0,1fr)_auto] @xl:grid-cols-[minmax(0,1fr)_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_112px_minmax(0,220px)_80px_72px]';
const ROW_GRID: Record<BrowserMode, string> = {
  folder:
    'grid-cols-[minmax(0,1fr)_72px] bar-over:@max-xl:grid-cols-[minmax(0,1fr)_auto] @xl:grid-cols-[minmax(0,1fr)_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_112px_184px_80px_72px]',
  across: ACROSS_GRID,
  recent: ACROSS_GRID,
  trash:
    'grid-cols-[minmax(0,1fr)_72px] bar-over:@max-xl:grid-cols-[minmax(0,1fr)_auto] @xl:grid-cols-[minmax(0,1fr)_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_112px_184px_80px_72px]',
};

/**
 * What stands in one column of a row: its list changing for another place's, it wipes inside that
 * column (`ListSwitch`), the row standing still. `inner`: how what is in it is laid out.
 */
function Cell({
  className,
  inner = 'block',
  title,
  children,
}: {
  className?: string;
  inner?: string;
  title?: string | undefined;
  children?: ReactNode;
}) {
  const { wiping, content } = useFrameWipe();
  return (
    <span className={cn(className, wiping && 'overflow-x-clip')} title={title}>
      <span {...content} className={cn(inner, content.className)}>
        {children}
      </span>
    </span>
  );
}

/**
 * A column of a mark and a name (a file's symbol, a person's picture), each in a frame of its own
 * (`Cell`): they wipe apart (the user, 2026-12-22). Wiping, the name has all the room beside it.
 */
function MarkedCells({
  className,
  mark,
  markInner = 'flex',
  children,
}: {
  className?: string;
  mark: ReactNode;
  /** How the mark's frame is laid out. */
  markInner?: string;
  children: ReactNode;
}) {
  const { wiping } = useFrameWipe();
  return (
    <span className={cn('flex min-w-0 items-center', className)}>
      {mark && (
        <Cell className="shrink-0" inner={markInner}>
          {mark}
        </Cell>
      )}
      <Cell className={cn('min-w-0', wiping && 'flex-1')} inner="flex min-w-0">
        {children}
      </Cell>
    </span>
  );
}

/**
 * The first column: the symbol, the name and right after it what else there is to know (`Marks`, an
 * area's lock) – as in the notes' list, never in a column no head names.
 */
function NameCell({
  mark,
  after,
  children,
}: {
  mark: ReactNode;
  after: ReactNode;
  children: ReactNode;
}) {
  const { wiping } = useFrameWipe();
  return (
    <MarkedCells
      // As wide as its name, never wider than its column – wiping, the name has all of it.
      className={cn('max-w-full gap-3', wiping ? 'w-full' : 'justify-self-start')}
      mark={mark}
      markInner={rowMarkClass}
    >
      <span className="flex min-w-0 items-center gap-2">
        {children}
        {after}
      </span>
    </MarkedCells>
  );
}

function FileRow({
  node,
  index,
  mode,
  selection,
  aside,
}: {
  node: CloudNode;
  index: number;
  mode: BrowserMode;
  selection: CloudItems;
  aside?: ReactNode;
}) {
  const { selected, alone, props, menu, pick } = useItem(node, selection);
  const when = shownAt(node);
  const more = Boolean(aside);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        'grid gap-x-3',
        ROW_MENU_CLASS,
        ROW_GRID[mode],
        // With more to say (a note's start, a found line) two of the bar's rows and the 4px
        // between: name and columns in the first, the rest under the name in the second.
        more && cn(twoRowsClass, 'grid-rows-2 gap-y-1'),
        selected && (alone ? highlightedRowClass : selectedRowClass),
        'data-drop-target:bg-accent data-drop-target:ring-1 data-drop-target:ring-ring/50',
      )}
    >
      <WipeRow index={index}>
        <NameCell mark={<RowIcon node={node} size={20} />} after={<Marks node={node} />}>
          <NodeName node={node} className="text-sm text-foreground" onNamed={pick} />
        </NameCell>
        {more && (
          // Right under the name, where it starts (after its mark's 24 and the 12 after it), in the
          // second row – one line or two, always there.
          <Cell
            className="col-span-full row-start-2 min-w-0 self-start"
            inner="flex min-w-0 items-start gap-2 pl-9"
          >
            {aside && <span {...OWN_PRESSES}>{aside}</span>}
          </Cell>
        )}
        <Cell
          className="min-w-0 text-sm text-muted-foreground @max-xl:hidden"
          inner="block truncate"
          title={formatDateTime(when)}
        >
          {formatRelativeTime(when)}
        </Cell>
        <span className="min-w-0 @max-4xl:hidden">
          {saysWhere(mode) ? <Where node={node} /> : <Person node={node} />}
        </span>
        <Cell className="text-right text-sm text-muted-foreground tabular-nums @max-4xl:hidden">
          {node.deleted
            ? `${node.deleted.daysLeft} ${node.deleted.daysLeft === 1 ? 'Tag' : 'Tage'}`
            : node.kind === 'folder' && node.sizeBytes === 0
              ? pluralize(node.fileCount ?? 0, 'Datei', 'Dateien')
              : formatFileSize(node.sizeBytes)}
        </Cell>
        <Cell>
          <ItemControls node={node} />
        </Cell>
      </WipeRow>
      {menu}
    </GridListItem>
  );
}

/**
 * Over the rows: what each column is (`ListHeader`) – its name searches in it, the button beside
 * sorts by it, again the other way round. In the rows' grid and hidden where their columns are. In „Papierkorb“ as its rows say it:
 * when and by whom deleted, how long it stays (not sorted by: that is when it was deleted).
 */
function FilesHeader({ mode, heads }: { mode: BrowserMode; heads: ListHeads }) {
  const sort = (by: CloudSort) => ({
    on: heads.sort === by,
    reversed: heads.turn === 'reversed',
    onSort: () => heads.onSort(by),
  });
  const { column } = heads.search;
  const trash = mode === 'trash';
  return (
    <ListHeader className={cn('grid gap-x-3', ROW_GRID[mode])}>
      <ColumnLabel label="Name" search={column('name')} sort={sort('name')} afterMark />
      <ColumnLabel
        label={trash ? 'Gelöscht' : mode === 'recent' ? 'Zuletzt' : 'Geändert'}
        sort={sort('changed')}
        className="@max-xl:hidden"
      />
      {saysWhere(mode) ? (
        <ColumnLabel
          label="Ort"
          search={column('place')}
          sort={sort('place')}
          className="@max-4xl:hidden"
        />
      ) : (
        <ColumnLabel
          label={trash ? 'Gelöscht von' : 'Person'}
          search={column('person')}
          sort={sort('person')}
          className="@max-4xl:hidden"
        />
      )}
      {trash ? (
        <ColumnLabel label="Bleibt" className="justify-end @max-4xl:hidden" />
      ) : (
        <ColumnLabel label="Größe" sort={sort('size')} className="justify-end @max-4xl:hidden" />
      )}
      <span aria-hidden />
    </ListHeader>
  );
}

// ── Cards and tiles ─────────────────────────────────────────────────────────

/** Where each of the sheets peeking out of a folder lies, back to front, and where it goes as that opens. */
const SHEETS = [
  { at: 'left-[9%] right-[13%] top-3', open: 'translateY(-0.375rem) rotate(-2deg)' },
  { at: 'left-[12%] right-[9%] top-5', open: 'translateY(-0.3125rem) rotate(2deg)' },
  { at: 'left-[7%] right-[11%] top-7', open: 'translateY(-0.25rem) rotate(-1deg)' },
] as const;

/** One file peeking out of its folder: its small picture, else its kind's colour and symbol. */
function Sheet({
  file,
  place,
  open,
}: {
  file: NonNullable<CloudNode['peek']>[number];
  place: (typeof SHEETS)[number];
  open: boolean;
}) {
  const picture = usePictureRetry(`${API_PREFIX}${cloudPaths.thumbnail(file.id, file.versionId)}`);
  const look = FILE_KINDS[file.fileType];
  const pictured =
    (file.thumbnail || file.fileType === 'image' || file.fileType === 'pdf') && !picture.failed;
  return (
    <FolderPart
      open={open}
      move={{ shut: 'none', open: place.open }}
      data-peek={file.id}
      className={cn(
        'absolute h-[72%] overflow-hidden rounded-md bg-muted shadow-lg ring-1 ring-black/10',
        place.at,
      )}
    >
      {pictured ? (
        <img
          src={picture.src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={picture.onError}
          className="size-full object-cover object-top"
        />
      ) : (
        <span className={cn('flex size-full items-start gap-1.5 p-2', look.tile, look.ink)}>
          <look.icon className="size-3.5 shrink-0" />
          <span className="mt-1 h-1 w-10 rounded-full bg-current opacity-40" />
        </span>
      )}
    </FolderPart>
  );
}

/**
 * A folder as a folder, as a tile's picture: a round back – plain, or in the folder's colour (its
 * area's by default) – the newest files peeking out, and a frosted flap in front that blurs them –
 * one guesses what is inside. Under the pointer the flap goes down a row and the sheets rise and fan
 * (`FolderPart`); picked, or a file dragged over, it stays open.
 */
function FolderPicture({ node, ...state }: { node: CloudNode; picked: boolean; over: boolean }) {
  return <FolderBack of={node.id} peek={node.peek ?? []} tint={useFolderTint(node)} {...state} />;
}

/** `FolderPicture` by what it shows: the files peeking out, its colour, picked, a file dragged over. */
export function FolderBack({
  of,
  peek,
  tint,
  picked,
  over,
}: {
  /** Which folder or area: opened, its files go from here to their tiles (`takeOut`), left, back. */
  of: string;
  peek: NonNullable<CloudNode['peek']>;
  tint: string | null;
  picked: boolean;
  over: boolean;
}) {
  const open = picked || over;
  const putBack = usePutBack();
  const shown = peek.slice(0, SHEETS.length);
  const back = usePeekCame(shown.map((file) => file.id));
  return (
    <span
      aria-hidden
      ref={putBack}
      data-peeks-of={of}
      // Behind the name (`-z-10` in the tile's `isolate`).
      className="pointer-events-none absolute inset-0 -z-10"
      style={tint ? ({ '--folder': tint } as CSSProperties) : undefined}
    >
      <span
        ref={back}
        data-folder-back
        className={cn(
          'absolute inset-0 rounded-lg',
          tint ? 'bg-(--folder)' : 'bg-muted inset-ring inset-ring-border',
        )}
      />
      {shown.reverse().map((file, at) => (
        <Sheet key={file.id} file={file} place={SHEETS[at] ?? SHEETS[0]} open={open} />
      ))}
      {/* The flap, cut as a file’s front. */}
      <span className={cn('absolute inset-x-0 bottom-0', FLAP_HEIGHT)}>
        {/* Glass at the top – one guesses what is inside – denser towards the bottom. */}
        <FolderPart
          open={open}
          cut={CARD_FLAP}
          data-flap-ground={FLAP_GROUND(!!tint)}
          style={{
            background: `linear-gradient(to bottom, color-mix(in srgb, ${FLAP_GROUND(!!tint)} 30%, transparent) 0%, color-mix(in srgb, ${FLAP_GROUND(!!tint)} 86%, transparent) 58%)`,
          }}
          className="absolute inset-0 backdrop-blur-[10px] backdrop-brightness-75 backdrop-saturate-150"
        />
        {/* Its edge: a light line along the cut. */}
        <FolderPart open={open} cut={CARD_FLAP_EDGE} className="absolute inset-0 bg-white/20" />
        {/* Picked: a line around the flap alone (the user, 2026-12-25) – there all the time, so it is
            where the flap is while that still goes down. */}
        <FolderPart
          open={open}
          cut={CARD_FLAP_RIM}
          className={cn('absolute inset-0 bg-primary', !picked && 'invisible')}
        />
      </span>
    </span>
  );
}

/**
 * What a file's tile shows, out to its edges – no mat around it (the user, 2026-12-24: „randlos“):
 * its small picture, a page's words, else its kind's colour with what it is („ZIP“) written on it.
 */
function FilePicture({ node, className }: { node: CloudNode; className?: string }) {
  const { src, failed, onError } = usePictureRetry(
    `${API_PREFIX}${cloudPaths.thumbnail(node.id, node.versionId)}`,
  );
  // Did not load, asked for again: what it is stands there meanwhile, never a broken picture.
  const [broken, setBroken] = useState(false);
  // A page (a note) by its words, as it reads.
  if (node.excerpt !== undefined && !node.deleted) {
    return (
      <span className={cn('flex size-full flex-col gap-1.5 p-3.5', className)}>
        <span className="truncate text-sm font-semibold text-foreground">
          {pageTitle(node.name)}
        </span>
        <span className="line-clamp-3 text-xs text-muted-foreground">{node.excerpt}</span>
      </span>
    );
  }
  // Pictures and PDFs draw theirs on first asking; everything else only once it is there.
  const may = node.thumbnail || node.fileType === 'image' || node.fileType === 'pdf';
  const pictured = may && !failed && !node.deleted;
  const look = FILE_KINDS[node.fileType ?? 'other'];
  const extension = cloudExtension(node.name);
  const kind = (
    <span className={cn('flex size-full items-end p-3.5', look.tile, look.ink, className)}>
      <span className="truncate text-xl font-semibold">
        {extension && extension.length <= 5 ? extension.toUpperCase() : look.label}
      </span>
    </span>
  );
  if (!pictured) return kind;
  return (
    <>
      {broken && kind}
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => {
          setBroken(true);
          onError();
        }}
        onLoad={() => setBroken(false)}
        // A document from the top of its first page, a picture from its middle.
        className={cn(
          'size-full object-cover',
          node.fileType !== 'image' && 'object-top',
          broken && 'invisible absolute',
          className,
        )}
      />
    </>
  );
}

/** A tile: its list changing for another place's, what is in it wipes inside it (`Cell`). */
function TileFrame({ index, children }: { index: number; children: ReactNode }) {
  return (
    <WipeRow index={index}>
      <Cell className="flex flex-1 flex-col" inner={TILE_LAYOUT}>
        {children}
      </Cell>
    </WipeRow>
  );
}
/**
 * A tile is four rows high in all (the user, 2026-12-24), on the row grid (36px a step,
 * design-system.md) however wide: the picture three rows (a phone's one column six), 4px under it
 * the name in the fourth. `TILE_GRID` leaves one row free, so the next tile starts on a row again.
 */
export const TILE_LAYOUT = 'relative flex min-w-0 flex-1 flex-col gap-1';
export const TILE_PICTURE = 'h-26 max-sm:h-53 pointer-coarse:h-29 max-sm:pointer-coarse:h-59';
/** The name's row, a small line under the name in it too – there or not, tiles are of one height. */
export const TILE_CAPTION = 'flex h-8 min-w-0 items-center gap-1 pointer-coarse:h-9';
/** The words in it, in the row's middle: two lines reach 2px into the room over and under it. */
export const TILE_WORDS = 'flex min-w-0 flex-1 flex-col';
export const TILE_ITEM = 'group relative flex flex-col data-focus-visible:ring-0';
/** Where the keys are – not on a picked tile: its line says so already (the user, 2026-12-25). */
const TILE_FOCUS = 'group-data-focus-visible:ring-2 group-data-focus-visible:ring-ring/50';

/** The edge of a tile's picture: the keys' ring, something dragged over it. */
const tileFrame = (selected: boolean) =>
  cn(
    'rounded-lg',
    !selected && TILE_FOCUS,
    'group-data-drop-target:bg-accent group-data-drop-target:ring-2 group-data-drop-target:ring-ring/50',
  );

/**
 * A tile with a picture – a file's, and what Bibliothek holds besides (icons, colours, emoji): one
 * part, so all of them look and behave alike (the user, 2026-12-25). `item`: `usePickedItem`'s.
 */
export function PictureTile({
  item: { selected, alone, props, menu },
  index,
  picture,
  caption,
  textValue,
  onAction,
}: {
  item: Pick<ReturnType<typeof usePickedItem>, 'selected' | 'alone' | 'props' | 'menu'>;
  index: number;
  /** Out to the picture's edges. */
  picture: ReactNode;
  /** The name's row (`TILE_CAPTION`). */
  caption: ReactNode;
  /** Its name for typing ahead, where `props` has none. */
  textValue?: string;
  /** A double click or Enter, where the list has none for it. */
  onAction?: () => void;
}) {
  const takenOut = useTakenOut(props.id);
  return (
    <GridListItem
      {...(textValue !== undefined && { textValue })}
      {...(onAction && { onAction })}
      {...props}
      className={TILE_ITEM}
    >
      <TileFrame index={index}>
        <PointerTilt>
          {/* The ring stands on the picture, not around the tile with its name. */}
          <div
            ref={takenOut}
            data-file-picture={props.id}
            className={cn(
              'relative overflow-hidden bg-muted',
              TILE_PICTURE,
              // Its edge on the picture, as a folder's: the tile is no wider for it.
              selected
                ? selectedCardClass
                : 'after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-border',
              tileFrame(selected),
            )}
          >
            {/* Among several picked: marked. */}
            {selected && !alone && <SelectedMark />}
            {picture}
          </div>
        </PointerTilt>
        {caption}
        {menu}
      </TileFrame>
    </GridListItem>
  );
}

function FileTile({
  node,
  index,
  selection,
}: {
  node: CloudNode;
  index: number;
  selection: CloudItems;
}) {
  const item = useItem(node, selection);
  const { ui, selected, alone, props, menu, pick } = item;
  const fetching = ui.fetching.get(node.id);
  // Its name alone, in the tile's fourth row (the user, 2026-12-24): who and when stand in the rows
  // and the details.
  const caption = (padding?: string) => (
    <div className={cn(TILE_CAPTION, padding)}>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <NodeName node={node} className="text-sm font-medium text-foreground" onNamed={pick} />
        <OnComputer node={node} />
      </span>
      <ItemControls node={node} className="relative shrink-0" />
    </div>
  );
  if (node.kind === 'folder') {
    // As tall as a file's tile with its name under it – the name stands in the folder instead.
    return (
      <GridListItem {...props} className={TILE_ITEM}>
        {({ isDropTarget }) => (
          <TileFrame index={index}>
            <span aria-hidden className={TILE_PICTURE} />
            <span aria-hidden className={TILE_CAPTION} />
            {/* Picked, its line is around its flap (`FolderBack`). */}
            <div
              className={cn(
                'absolute inset-0 isolate flex flex-col justify-end',
                tileFrame(selected),
              )}
            >
              {/* Among several picked: marked (`SelectedMark`). */}
              {selected && !alone && <SelectedMark />}
              <FolderPicture node={node} picked={selected} over={!!isDropTarget} />
              {caption(PLAIN_ROW_INSET)}
              {fetching && (
                <span className="absolute inset-0 flex items-center justify-center">
                  <Fetching state={fetching} />
                </span>
              )}
            </div>
            {menu}
          </TileFrame>
        )}
      </GridListItem>
    );
  }
  return (
    <PictureTile
      item={item}
      index={index}
      picture={
        <>
          <FilePicture node={node} className={cn(fetching === 'loading' && 'brightness-50')} />
          {fetching && (
            <span className="absolute inset-0 flex items-center justify-center">
              <Fetching state={fetching} />
            </span>
          )}
          <AgentsBar node={node} />
        </>
      }
      caption={caption()}
    />
  );
}

// ── Areas among the files ───────────────────────────────────────────────────

/**
 * An area under the open one, among its files as a folder – with its avatar, not the folder icon
 * (the user, 2026-12-24), its files
 * counted; a click picks it, a double click or Enter opens its files, not its Startseite (`areas`,
 * the user, 2026-12-23 and 24), files dropped onto it go there. Picked alone only
 * (`useGridSelection`'s `alone`), not dragged and without a menu: it is no folder of Cloud, its
 * own menu stands on its page.
 */
function AreaFolder({
  area,
  href,
  index,
  view,
  mode,
  selected,
}: {
  area: CloudArea;
  href: string;
  index: number;
  view: 'list' | 'tiles';
  mode: BrowserMode;
  selected: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ui = useCloud();
  const files = pluralize(area.fileCount, 'Datei', 'Dateien');
  const lock = !openToWorkspace(ui.home?.areas ?? [], area) && (
    <LockSimpleIcon
      className="size-3.5 shrink-0 text-muted-foreground"
      aria-label="Nur für seine Personen"
      role="img"
    />
  );
  const name = (className: string) => (
    <span title={area.name} className={cn('flex min-w-0', className)}>
      <span className="truncate">{area.name}</span>
    </span>
  );
  const props = {
    id: `${AREA_KEY}${area.id}`,
    textValue: area.name,
    // As a folder's (`useItem`).
    onMouseEnter: () =>
      prefetchCloudList(queryClient, area.workspaceId, { scope: 'folder', area: area.id }),
    onAction: () => {
      takeOut(area.id);
      void navigate(href);
    },
  };
  if (view === 'list') {
    return (
      <GridListItem
        {...props}
        className={cn(
          pageRowClass,
          'grid gap-x-3',
          ROW_GRID[mode],
          selected && highlightedRowClass,
          'data-drop-target:bg-accent data-drop-target:ring-1 data-drop-target:ring-ring/50',
        )}
      >
        <WipeRow index={index}>
          <NameCell mark={<AreaMark area={area} />} after={lock}>
            {name('text-sm text-foreground')}
          </NameCell>
          <Cell
            className="min-w-0 text-sm text-muted-foreground @max-xl:hidden"
            inner="block truncate"
            title={area.activeAt ? formatDateTime(area.activeAt) : undefined}
          >
            {area.activeAt ? formatRelativeTime(area.activeAt) : ''}
          </Cell>
          <span className="min-w-0 @max-4xl:hidden" />
          <Cell className="text-right text-sm text-muted-foreground tabular-nums @max-4xl:hidden">
            {area.sizeBytes === 0 ? files : formatFileSize(area.sizeBytes)}
          </Cell>
          <span aria-hidden />
        </WipeRow>
      </GridListItem>
    );
  }
  // As a folder's tile (`FileTile`): as tall as a file's with its name, the name in the folder.
  return (
    <GridListItem {...props} className={TILE_ITEM}>
      {({ isDropTarget }) => (
        <TileFrame index={index}>
          <span aria-hidden className={TILE_PICTURE} />
          <span aria-hidden className={TILE_CAPTION} />
          <div
            className={cn(
              'absolute inset-0 isolate flex flex-col justify-end rounded-lg',
              !selected && TILE_FOCUS,
              'group-data-drop-target:bg-accent group-data-drop-target:ring-2 group-data-drop-target:ring-ring/50',
            )}
          >
            {/* Areas have no colour (the user, 2026-12-21): a plain folder. */}
            <FolderBack
              of={area.id}
              peek={area.peek ?? []}
              tint={null}
              picked={selected}
              over={!!isDropTarget}
            />
            {/* Its mark 4px from the edge, as in a row; the lock at the other end (the user, 2026-12-24). */}
            <div className={cn(TILE_CAPTION, 'gap-1.5 pr-2.5 pl-1')}>
              <AreaMark area={area} />
              {name('flex-1 text-sm font-medium text-foreground')}
              {lock}
            </div>
          </div>
        </TileFrame>
      )}
    </GridListItem>
  );
}

// ── The collection ──────────────────────────────────────────────────────────

/** Tiles side by side on every page – files, notes, agents, to-dos, people: one size. */
export const TILE_GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(188px,1fr))] gap-x-4 gap-y-10 pointer-coarse:gap-y-11';

/**
 * Files and folders of one list – as rows or as tiles, the same items either way, picked as in
 * the Finder (`useFileList`): a click picks, ⌘/⇧-click and a box dragged
 * over empty space pick more, a double click or Enter opens, a right click opens the menu,
 * dragging onto a folder moves there. Folders come first (`sortNodes`), in the same grid or list
 * as the files; the areas under the open one before them (`areas`).
 */
export function FileBrowser({
  nodes,
  mode,
  view,
  selection,
  aside,
  areas = [],
  areaHref = (area) => routes.cloudArea(area.workspaceId, area.id),
  heads,
  into,
  turn,
}: BrowserProps) {
  const list = useFileList(nodes, selection, { into, areas, draggable: mode !== 'trash' });
  useLeftFiles();
  const tiles = view === 'tiles';
  const shownAs = tiles ? 'tiles' : 'list';
  const grid = (className: string) => (
    <GridList
      aria-label="Dateien"
      layout={tiles ? 'grid' : 'stack'}
      {...list}
      className={className}
    >
      {areas.map((area, index) => (
        <AreaFolder
          key={area.id}
          area={area}
          href={areaHref(area)}
          index={index}
          view={shownAs}
          mode={mode}
          selected={selection.selected.has(`${AREA_KEY}${area.id}`)}
        />
      ))}
      {nodes.map((node, index) =>
        tiles ? (
          <FileTile key={node.id} node={node} index={areas.length + index} selection={selection} />
        ) : (
          <FileRow
            key={node.id}
            node={node}
            index={areas.length + index}
            mode={mode}
            selection={selection}
            aside={aside?.(node)}
          />
        ),
      )}
    </GridList>
  );
  const none = nodes.length === 0 && areas.length === 0;
  const searching = heads?.search.searching;
  if (turn) {
    const { at, loading, instead } = turn;
    return (
      <ListSwitch
        at={at}
        loading={loading}
        instead={instead}
        // Its columns by the room it has – narrower beside the details' panel than the window.
        className="@container"
        head={
          !tiles && heads && (!none || searching || at === null) ? (
            <FilesHeader mode={mode} heads={heads} />
          ) : undefined
        }
      >
        {!none ? grid(tiles ? TILE_GRID : pageRowsClass) : searching ? <NoColumnHits /> : turn.none}
      </ListSwitch>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {(!none || heads?.search.searching) &&
        (tiles ? (
          grid(TILE_GRID)
        ) : (
          // Its columns by the room it has – narrower beside the details' panel than the window.
          <div className="@container">
            {heads && <FilesHeader mode={mode} heads={heads} />}
            {none ? <NoColumnHits /> : grid(pageRowsClass)}
          </div>
        ))}
    </div>
  );
}

/** Rows, under the room their header will take (`ListHeader`), and tiles while a list loads. */
export function FileBrowserSkeleton({ view, rows = 6 }: { view: CloudView; rows?: number }) {
  if (view === 'tiles') {
    return (
      <div aria-hidden className={TILE_GRID}>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className={TILE_LAYOUT}>
            <Skeleton className={TILE_PICTURE} />
            <div className={TILE_CAPTION}>
              <div className={TILE_WORDS}>
                <Skeleton className="h-4 w-2/3" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden className={cn(pageRowsClass, 'pt-9 pointer-coarse:pt-10')}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={cn(pageRowClass, 'flex gap-3')}>
          <span className={rowMarkClass}>
            <Skeleton className="size-5" />
          </span>
          <Skeleton className="h-4" style={{ width: `${28 + ((index * 17) % 30)}%` }} />
        </div>
      ))}
    </div>
  );
}
