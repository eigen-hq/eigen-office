import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  API_PREFIX,
  cloudAccessAtLeast,
  cloudPaths,
  type CloudArea,
  type CloudNode,
} from '@slider/shared';
import { SELECT_ID, selectableItemProps, type SelectableItems } from '@/lib/collection-selection';
import { formatDateTime, formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { prefetchCloudNode } from '@/lib/api/cloud';
import { routes } from '@/lib/routes';
import {
  Avatar,
  Badge,
  cn,
  ColumnLabel,
  ContextMenu,
  Icon,
  IconButton,
  ListHeader,
  Menu,
  highlightedCardClass,
  highlightedRowClass,
  SelectedMark,
  selectedRowClass,
  Tooltip,
  pageRowClass,
  pageRowsClass,
} from '@/ui';
import { useCloud, type CloudUi } from '../hooks/useCloud';
import { usePictureRetry } from '../hooks/usePictureRetry';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
import { folderColor } from '../lib/areas';
import { useOnThisComputer } from '../lib/computer';
import { flyStyle } from '../lib/fly';
import { carriesNodes, carryNodes, NODES_DRAG } from '../lib/drag';
import { FILE_KINDS } from '../lib/kinds';
import { pageTitle } from '../lib/pages';
import { folderSummary, type CloudSort, type CloudView, type SortTurn } from '../lib/kinds';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { AgentAvatar } from './AgentAvatar';
import { areaColor } from './AreaDot';
import { AreaMark } from './AreaMark';
import { Fetching } from './Fetching';
import { FileIcon } from './FileIcon';
import { FileName } from './FileName';
import { NodeNameInput } from './NodeNameInput';

/** What the columns beside the name say: in a folder, in a list across folders, in „Papierkorb“. */
export type BrowserMode = 'folder' | 'across' | 'trash';

/** The page's selection (`CloudPage`): `pickOne` makes a clicked file the one picked. */
export interface CloudItems extends SelectableItems {
  pickOne?: (id: string) => void;
  /** Nothing picked (stepped from a file to another kind of hit, `SearchResults`). */
  clear?: () => void;
}

interface BrowserProps {
  nodes: readonly CloudNode[];
  mode: BrowserMode;
  view: CloudView;
  selection: CloudItems;
  /** As rows, a line under a name – where the search found it in the file. */
  notes?: Readonly<Record<string, string>> | undefined;
  /** As rows, more under a name – where a chat's file would rather lie, with „Verschieben“. */
  aside?: ((node: CloudNode) => ReactNode) | undefined;
  /** As rows, no icon before a name: all of one kind („Notizen“), what they say tells them apart. */
  plain?: boolean;
  /**
   * More items first in the same list – `<li>`s drawn as rows (`ROW_GRID`) or tiles – what is not
   * a file in Cloud but lies with them (the deleted presentations in „Papierkorb“), picked with
   * them (`CloudPage`'s `along`).
   */
  lead?: ((view: 'list' | 'tiles', selection: CloudItems) => ReactNode) | undefined;
  /** As rows, a header over the columns (`FilesHeader`): a click sorts by one, a second turns it round. */
  sorting?: ListSorting | undefined;
  /**
   * As tiles, the first row left free – where rows have their header, the first tile stands
   * where the first row does. Off in a column of its own (beside an open note).
   */
  headRoom?: boolean;
}

export interface ListSorting {
  sort: CloudSort;
  turn: SortTurn;
  onSort: (sort: CloudSort) => void;
}

// ── One item, however it is drawn ───────────────────────────────────────────

/**
 * A file's clicks, the same wherever it stands: one click picks it – the selection, then, is this
 * one (`pick`) – and shows its details beside, a double click – or Enter on it – opens it
 * (`ui.open`). ⌘/Ctrl/Shift-clicks are the selection's.
 */
export function fileClicks(ui: CloudUi, node: CloudNode, pick?: (id: string) => void) {
  return {
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      // Enter on the name is a click without a pointer (`detail` 0): the double click. A page (a
      // note) opens at a click, as a folder – its details by a right click („Details“).
      if (event.detail === 0 || node.app === 'pages') return ui.open(node);
      // Safari leaves a clicked link unfocused: Enter and ↑/↓ are to find it.
      event.currentTarget.focus();
      pick?.(node.id);
      ui.openFile(node.id);
    },
    onDoubleClick: () => ui.open(node),
  };
}

/** Room around a dragged file's picture for its shadow (`--shadow-float`: 8 px down, 32 px blur). */
const PICTURE_MARGIN = 40;
/** How the others dragged along lie behind the one in hand: a small pile, turned a little. */
const PILE = [
  { turn: '-5deg', shift: '-6px 5px' },
  { turn: '4deg', shift: '7px 8px' },
] as const;

/**
 * What a dragged item is while it is away (`data-lifted` on its `li`, `useItem`): a file's
 * picture or a folder leaves an empty frame behind; a row stays, faint.
 */
const LIFTED_AWAY = 'transition-opacity group-data-lifted:opacity-0';
const LIFTED_FAINT = 'transition-opacity group-data-lifted:opacity-35';

/** One item's picture, as wide as `width`, for the dragged picture. */
function copyOf(paper: HTMLElement, width: number): HTMLElement {
  const box = paper.getBoundingClientRect();
  const copy = paper.cloneNode(true) as HTMLElement;
  copy.removeAttribute('data-paper');
  copy.removeAttribute('data-flown');
  const kind = paper.dataset.paper;
  const scale = kind === 'row' || box.width === 0 ? 1 : width / box.width;
  Object.assign(copy.style, {
    position: 'absolute',
    inset: 'auto',
    left: '0',
    top: '0',
    width: `${box.width * scale}px`,
    height: `${box.height * scale}px`,
    scale: '1',
    viewTransitionName: 'none',
  });
  if (kind === 'card') {
    // In hand it is the folder itself: its front with what peeks out of it and its name – not the
    // back that fills the card like a box, nor the ring of a selected one. Its front solid, the
    // glass has nothing behind it to blur; the shadow follows its shape.
    copy.querySelector('[data-folder-back]')?.remove();
    const flap = copy.querySelector<HTMLElement>('[data-flap-ground]');
    if (flap)
      flap.style.background = `color-mix(in srgb, ${flap.dataset.flapGround} 94%, transparent)`;
    Object.assign(copy.style, {
      boxShadow: 'none',
      filter: 'drop-shadow(0 8px 14px rgb(0 0 0 / 0.18))',
    });
  } else if (kind === 'row') {
    // A row's symbol and name, on a ground of their own – in the air there is no row around them.
    Object.assign(copy.style, {
      width: 'auto',
      height: 'auto',
      maxWidth: '320px',
      padding: '8px 14px 8px 10px',
      borderRadius: '12px',
      background: 'var(--color-glass-solid)',
      color: getComputedStyle(paper).color,
      boxShadow: 'var(--shadow-float)',
    });
  } else if (paper instanceof HTMLImageElement) {
    // A page has rounded corners only at its top (its foot is hidden in the frame), a picture none
    // of its own (its frame rounds it): out of the frame, all of them rounded.
    const frame = paper.closest<HTMLElement>('[data-flown]');
    const own = getComputedStyle(paper).borderTopLeftRadius;
    copy.style.borderRadius =
      parseFloat(own) > 0 ? own : frame ? getComputedStyle(frame).borderTopLeftRadius : '0';
  }
  return copy;
}

/**
 * What dragged items show under the pointer: copies of their pictures, out of sight – the one
 * grabbed on top, two of the others turned behind it, and how many go, as the Finder does. Not
 * the pictures themselves: Chrome paints all of the page within their box, and a document's page
 * reaches down under the tile's name, which then hung in the picture too.
 */
function pictureOf(grabbed: HTMLElement, others: readonly HTMLElement[], count: number) {
  const box = grabbed.getBoundingClientRect();
  const width = box.width;
  const pile = document.createElement('div');
  const copies = [
    ...others.slice(0, PILE.length).map((paper, at) => {
      const copy = copyOf(paper, width);
      const lie = PILE[at];
      if (lie) Object.assign(copy.style, { rotate: lie.turn, translate: lie.shift });
      return copy;
    }),
    copyOf(grabbed, width),
  ];
  // The furthest back first: the one grabbed lies on top.
  pile.append(...copies.slice(0, -1).reverse(), ...copies.slice(-1));
  pile.style.cssText = `position:relative;width:${width}px;height:${box.height}px`;
  if (count > 1) {
    const page = getComputedStyle(grabbed);
    const badge = document.createElement('span');
    badge.textContent = String(count);
    badge.style.cssText = [
      'position:absolute;top:-10px;right:-10px;min-width:26px;height:26px;padding:0 8px',
      'box-sizing:border-box;border-radius:999px;text-align:center;line-height:26px',
      `font:600 13px/26px ${page.fontFamily};font-variant-numeric:tabular-nums`,
      `background:${page.getPropertyValue('--selection') || 'var(--color-focus)'}`,
      `color:${page.getPropertyValue('--on-selection') || 'white'}`,
      'box-shadow:0 2px 6px rgb(0 0 0 / 0.25)',
    ].join(';');
    pile.append(badge);
  }
  const element = document.createElement('div');
  element.style.cssText = `position:fixed;top:0;left:-10000px;padding:${PICTURE_MARGIN}px;pointer-events:none`;
  element.append(pile);
  document.body.append(element);
  const at = (pointer: number, start: number, size: number) =>
    Math.min(Math.max(pointer - start, 0), size) + PICTURE_MARGIN;
  return {
    element,
    x: (pointer: number) => at(pointer, box.left, box.width),
    y: (pointer: number) => at(pointer, box.top, box.height),
  };
}

/** The `li` of a listed item, by its id. */
const itemOf = (id: string) => document.querySelector<HTMLElement>(`[${SELECT_ID}="${id}"]`);

/**
 * The dragged items go back into their frames: at once when the drag is given up (the browser
 * has slid the picture back), a moment after a drop – they leave the list meanwhile
 * (`leaveList`), as empty frames.
 */
function landWhenDone() {
  const land = () => {
    for (const item of document.querySelectorAll('[data-lifted]'))
      item.removeAttribute('data-lifted');
  };
  const end = (event: Event) => {
    window.removeEventListener('drop', end, true);
    window.removeEventListener('dragend', end, true);
    if (event.type === 'drop') setTimeout(land, 700);
    else land();
  };
  window.addEventListener('drop', end, true);
  window.addEventListener('dragend', end, true);
}

/** Everything a row, a tile and a folder card share: selecting, its menu, dragging, dropping. */
export function useItem(node: CloudNode, selection: CloudItems, nodes: readonly CloudNode[]) {
  const ui = useCloud();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const selected = selection.selected.has(node.id);
  // One picked (a click, ↑/↓) is the one in hand: shown, not marked as a selection of several.
  const alone = selected && selection.selected.size === 1;
  const editable = cloudAccessAtLeast(node.access, 'edit') && !node.deleted;
  const droppable = node.kind === 'folder' && editable;
  const accepts = (event: DragEvent) =>
    droppable &&
    (event.dataTransfer.types.includes('Files') ||
      (ui.dragged().length > 0
        ? !ui.dragged().some((each) => each.id === node.id)
        : // Out of another page of the app.
          carriesNodes(event.dataTransfer)));

  const props = {
    ...selectableItemProps(node.id, selection),
    onContextMenu: (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      setMenuAt({ x: event.clientX, y: event.clientY });
    },
    // Not while its name is a field: dragging there marks text.
    draggable: editable && ui.renaming?.id !== node.id,
    onDragStart: (event: DragEvent) => {
      // One of several picked: they all go; else just this one.
      const dragged = selected ? nodes.filter((each) => selection.selected.has(each.id)) : [node];
      ui.setDragged(dragged);
      // Only the files themselves are in hand, not their frames – grabbed where it was pressed,
      // the others dragged along piled behind it.
      const paper = event.currentTarget.querySelector<HTMLElement>('[data-paper]');
      if (paper) {
        const others = dragged.flatMap((each) => {
          const other =
            each.id === node.id
              ? null
              : itemOf(each.id)?.querySelector<HTMLElement>('[data-paper]');
          return other ? [other] : [];
        });
        const picture = pictureOf(paper, others, dragged.length);
        event.dataTransfer.setDragImage(
          picture.element,
          picture.x(event.clientX),
          picture.y(event.clientY),
        );
        // After the browser has taken its picture – hidden at once, it would carry nothing.
        setTimeout(() => {
          picture.element.remove();
          for (const each of dragged) itemOf(each.id)?.setAttribute('data-lifted', '');
        });
        landWhenDone();
      }
      // Moved within Cloud, pointed to from a chat's field (`useCloudDrop`).
      event.dataTransfer.effectAllowed = 'linkMove';
      event.dataTransfer.setData('text/plain', node.name);
      carryNodes(event.dataTransfer, ui.workspace.id, dragged);
    },
    onDragEnd: (event: DragEvent) => {
      // Still set: no place in this page took it – another page of the app may have.
      if (ui.dragged().length > 0 && event.dataTransfer.dropEffect !== 'none') ui.sentAway();
      ui.setDragged([]);
    },
    ...(droppable && {
      onDragOver: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect =
          ui.dragged().length > 0 || carriesNodes(event.dataTransfer) ? 'move' : 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const target = { parentId: node.id, name: node.name };
        const moved = ui.dragged();
        if (moved.length > 0) {
          ui.setDragged([]);
          ui.moveInto(moved, target);
        } else if (carriesNodes(event.dataTransfer)) {
          ui.takeFrom(event.dataTransfer.getData(NODES_DRAG), target);
        } else {
          droppedFiles(event.dataTransfer).then(
            (files) => ui.upload(files, target),
            () => ui.notify(DROP_FAILED, 'danger'),
          );
        }
      },
    }),
  };
  const menu = menuAt && (
    <ContextMenu
      label={`Aktionen für „${node.name}“`}
      actions={ui.actionsFor([node])}
      at={menuAt}
      onClose={() => setMenuAt(null)}
    />
  );
  return { ui, selected, alone, over, editable, props, menu };
}

/** The name as the one link of the item, stretched over all of it – a field while it is renamed. */
export function NameLink({
  node,
  className,
  onPick,
  pick,
  lines = 1,
}: {
  node: CloudNode;
  className?: string;
  /** A plain click on a file makes it the one picked (`CloudItems.pickOne`). */
  pick?: ((id: string) => void) | undefined;
  /** On a card a long name may take a second line; in rows it is cut. */
  lines?: 1 | 2;
  /** In columns: a plain click tells which row it was; a folder then opens beside, not as the page. */
  onPick?: (node: CloudNode) => void;
}) {
  const ui = useCloud();
  const queryClient = useQueryClient();
  const link = useRef<HTMLAnchorElement>(null);
  const renaming = ui.renaming?.where === 'list' && ui.renaming.id === node.id;
  // A file's details fetched ahead: clicked, they slide in at once.
  const ahead = () => {
    if (node.kind === 'file') prefetchCloudNode(queryClient, ui.workspace.id, node.id);
  };
  const extensions = useShowExtensions();
  // Ended with Enter or Escape, the focus goes back to the name – the field it was on is gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    link.current?.focus();
  }, [renaming]);
  if (renaming) {
    return (
      <NodeNameInput
        node={node}
        className={className}
        onDone={(hadFocus) => {
          refocus.current = hadFocus;
        }}
      />
    );
  }
  if (node.deleted) {
    // Deleted things open nowhere – brought back first. ↑/↓ put the focus here all the same
    // (`CloudPage`), as on a link's name – the next step goes on from it.
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span data-name tabIndex={-1} className="flex min-w-0 outline-none">
          <FileName node={node} className={className} />
        </span>
        <RefusedMark id={node.id} />
      </span>
    );
  }
  return (
    <Link
      ref={link}
      to={ui.hrefOf(node)}
      title={node.name}
      draggable={false}
      // ↑/↓ put the focus here (`CloudPage`).
      data-name
      onMouseEnter={ahead}
      onFocus={ahead}
      // A folder opens at a click (in columns beside); a file shows its details (`fileClicks`).
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        onPick?.(node);
        if (node.kind === 'file') return fileClicks(ui, node, pick).onClick(event);
        if (onPick) event.preventDefault();
        else if (node.kind === 'folder' && node.peek?.length) {
          // What peeks out of it slides to its place inside (`ui.open`).
          event.preventDefault();
          ui.open(node);
        }
      }}
      onDoubleClick={() => {
        if (node.kind === 'file' || onPick) ui.open(node);
      }}
      className={cn(
        lines === 2 ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'flex min-w-0',
        'outline-none after:absolute after:inset-0',
        className,
      )}
    >
      {lines === 2 ? shownName(node, extensions) : <FileName node={node} />}
    </Link>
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
      className={cn('flex size-5 shrink-0 items-center justify-center', !tint && 'text-fg-muted')}
      style={tint ? { color: tint } : undefined}
    >
      <Icon name="folder" size={18} />
    </span>
  );
}

/**
 * The front of a folder as a file's: on the left it stands at full height, a soft S over
 * `slope` px leads down to the right part, lower by `drop` (of its height) – no kink where it
 * leaves the top or meets the lower edge. Corners rounded by `radius` px.
 */
function flapShape(
  radius: number,
  slope: number,
  drop = '14.3%',
  tab = '42%',
  /** Only its upper edge, as a line this many px thick. */
  line = 0,
): string {
  const corner = (x: string, y: string, from: number, lower = 0) =>
    Array.from({ length: 5 }, (_, step) => {
      const angle = ((from + step * 22.5) * Math.PI) / 180;
      return `calc(${x} + ${(Math.cos(angle) * radius).toFixed(2)}px) calc(${y} + ${(Math.sin(angle) * radius + lower).toFixed(2)}px)`;
    });
  const near = `${radius}px`;
  const far = `100% - ${radius}px`;
  const top = (lower = 0) => [
    ...corner(near, near, 180, lower),
    ...Array.from({ length: 17 }, (_, step) => {
      const t = step / 16;
      // Smoothstep: flat where it starts and where it ends.
      const down = t * t * (3 - 2 * t);
      return `calc(${tab} + ${(slope * t).toFixed(2)}px) calc(${drop} * ${down.toFixed(4)} + ${lower}px)`;
    }),
    ...corner(far, `${drop} + ${radius}px`, 270, lower),
  ];
  const rest = line ? top(line).reverse() : [...corner(far, far, 0), ...corner(near, far, 90)];
  return `polygon(${[...top(), ...rest].join(', ')})`;
}
const CARD_FLAP = flapShape(14, 30, '14.3%', '38%');
const CARD_FLAP_EDGE = flapShape(14, 30, '14.3%', '38%', 1);
/** What the flap is made of – opaque colours (the surfaces are see-through): the page's ground a step lighter, or the folder's colour a step towards the ground. */
const FLAP_GROUND = (tinted: boolean) =>
  tinted
    ? 'color-mix(in srgb, var(--folder) 62%, var(--color-canvas))'
    : 'color-mix(in srgb, var(--color-canvas), var(--color-fg) 10%)';

/** A plain small folder's back – darker than its flap (`FLAP_GROUND`), so its front shows. */
const MINI_BACK = 'color-mix(in srgb, var(--color-canvas), var(--color-fg) 26%)';

/** Where the two sheets of a small folder lie, back to front, and where they go on hover. */
const MINI_SHEETS = [
  'left-[12%] right-[22%] top-[6%] group-hover:-translate-y-[14%] group-hover:-rotate-6',
  'left-[22%] right-[10%] top-[18%] group-hover:-translate-y-[10%] group-hover:rotate-3',
] as const;

/** The folder's colour as drawn (`folderColor`): its own, else its area's; `null` plain. */
function useFolderTint(node: CloudNode): string | null {
  const color = folderColor(node, useCloud().home?.areas);
  return color ? areaColor(color) : null;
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
            tint ? 'bg-(--folder)' : 'inset-ring inset-ring-hairline',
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
            'absolute inset-x-0 bottom-0 h-[70%] origin-bottom inset-ring inset-ring-white/20 backdrop-blur-[1.5px] backdrop-saturate-150 transition-transform duration-150 ease-out group-hover:[transform:rotateX(-24deg)] motion-reduce:transition-none',
          )}
          style={{
            background: `color-mix(in srgb, ${FLAP_GROUND(!!tint)} 78%, transparent)`,
            clipPath: flapShape(radius, size === 32 ? 6 : 4, '22%', '36%'),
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
        'absolute h-[80%] overflow-hidden rounded-[2px] bg-surface-1 ring-1 ring-black/10 transition-transform duration-150 ease-out motion-reduce:transition-none',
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
    <Tooltip label="Auf diesem Computer" decorative>
      <Icon
        name="offlinePin"
        size={14}
        className="shrink-0 text-fg-subtle"
        label="Auf diesem Computer"
      />
    </Tooltip>
  );
}

/** Clicks on an agent's mark are its own: they neither pick nor open the file under it. */
const AGENT_STILL = {
  'data-no-select': true,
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
    'relative z-(--z-raised) flex shrink-0 rounded-control-sm outline-none focus-visible:ring-2 focus-visible:ring-focus';
  return (node.agents ?? []).slice(0, 3).map((agent) => {
    const label = `Agent „${agent.title}“ arbeitet daran`;
    return (
      <Fragment key={agent.id}>
        <Tooltip label={label} decorative>
          <Link
            to={routes.cloudAgent(workspaceId, agent.id)}
            aria-label={`${label} | Agent öffnen`}
            {...AGENT_STILL}
            className={link}
          >
            <AgentAvatar id={agent.id} size={24} />
          </Link>
        </Tooltip>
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
  const focus = 'outline-none focus-visible:ring-2 focus-visible:ring-white';
  return (
    <span className="absolute inset-x-1.5 bottom-1.5 z-(--z-raised) flex items-center gap-1 rounded-control bg-scrim p-1 text-white backdrop-blur-sm">
      {/* The agent takes the bar's width: the way to the work copy stands at its right end. */}
      <Tooltip label={label} decorative display="flex" className="min-w-0 flex-1">
        <Link
          to={routes.cloudAgent(workspaceId, first.id)}
          aria-label={`${label} | Agent öffnen`}
          {...AGENT_STILL}
          className={cn('flex w-full min-w-0 items-center gap-2 rounded-control-sm', focus)}
        >
          <span className="flex shrink-0">
            {agents.map((agent) => (
              <AgentAvatar
                key={agent.id}
                id={agent.id}
                size={28}
                className="-ml-2 ring-1 ring-black/20 first:ml-0"
              />
            ))}
          </span>
          <span className="truncate text-xs font-medium">{words}</span>
        </Link>
      </Tooltip>
    </span>
  );
}

/**
 * Beside a name in „Papierkorb“: why the last „Wiederherstellen“ or „Endgültig löschen“ left it
 * there (`CloudUi.refused`) – until it is acted on again.
 */
export function RefusedMark({ id }: { id: string }) {
  const reason = useCloud().refused.get(id);
  if (!reason) return null;
  return (
    <Tooltip label={reason} maxWidth={64} decorative className="shrink-0">
      <Icon name="warning" size={14} className="text-warning" label={reason} />
    </Tooltip>
  );
}

/** What else there is to know at a glance: shared, by link, how many versions. */
export function Marks({ node }: { node: CloudNode }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {node.deleted && node.deleted.daysLeft <= 3 && <Badge tone="warning">bald weg</Badge>}
      <OnComputer node={node} />
      {node.shared.link && (
        <Tooltip label="Per Link geteilt" decorative>
          <Icon name="link" size={14} className="text-fg-subtle" label="Per Link geteilt" />
        </Tooltip>
      )}
      {node.shared.people > 0 && (
        <Tooltip
          label={`Mit ${node.shared.people === 1 ? 'einer Person' : `${node.shared.people} Personen`} geteilt`}
          decorative
        >
          <Icon name="groups" size={14} className="text-fg-subtle" label="Geteilt" />
        </Tooltip>
      )}
      {!node.deleted && <AgentsAt node={node} />}
    </span>
  );
}

/** The menu (in „Papierkorb“ the way back too) at the end of a row or in a tile's corner – above the stretched link. */
function ItemControls({ node, className }: { node: CloudNode; className?: string }) {
  const ui = useCloud();
  return (
    // `cn` does not merge: a tile's `absolute` would lose to `relative`, and the menu sat under
    // the picture, cut off.
    <span className={cn('z-(--z-raised) flex items-center justify-end', className ?? 'relative')}>
      {node.deleted && (
        <IconButton
          icon="history"
          label={`„${node.name}“ wiederherstellen`}
          title="Wiederherstellen"
          size="sm"
          iconSize={18}
          onClick={() => ui.restore([node])}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        />
      )}
      <Menu label={`Aktionen für „${node.name}“`} actions={ui.actionsFor([node])} />
    </span>
  );
}

function Where({ node }: { node: CloudNode }) {
  const ui = useCloud();
  const location = node.location;
  if (!location) return null;
  const folders = location.folders.map((folder) => folder.name);
  // One's own files: by one's name and picture, as an area by its mark (the side bar's).
  const own = node.areaId === null && node.owner.id === ui.userId;
  // Reached only through a share: where it lies is its owner's business.
  const top = location.areaName ?? (own ? node.owner.name : null);
  const root = ui.home?.areas.find((area) => area.id === location.areaId)?.root ?? false;
  return (
    <span className="flex min-w-0 items-center gap-2 text-body text-fg-muted">
      {location.areaName && location.areaColor ? (
        <AreaMark area={{ name: location.areaName, color: location.areaColor, root }} size="md" />
      ) : (
        own && <Avatar author={node.owner} size={24} nativeTitle={false} />
      )}
      <span className="truncate">
        {top ? [top, ...folders].join(' › ') : `Von ${node.owner.name}`}
      </span>
    </span>
  );
}

function Person({ node }: { node: CloudNode }) {
  const author = node.deleted ? node.deleted.by : node.updatedBy;
  return (
    <span className="flex min-w-0 items-center gap-2.5 text-body text-fg-muted">
      <Avatar author={author} size={24} nativeTitle={false} />
      <span className="truncate">{author.name}</span>
    </span>
  );
}

// ── Rows ────────────────────────────────────────────────────────────────────

/** The columns of a row, by where it stands – for items drawn beside the files (`lead`). */
export const ROW_GRID: Record<BrowserMode, string> = {
  folder:
    'grid-cols-[minmax(0,1fr)_auto_72px] @xl:grid-cols-[minmax(0,1fr)_auto_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_auto_112px_184px_80px_72px]',
  across:
    'grid-cols-[minmax(0,1fr)_auto_72px] @xl:grid-cols-[minmax(0,1fr)_auto_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_auto_112px_minmax(0,220px)_80px_72px]',
  trash:
    'grid-cols-[minmax(0,1fr)_auto_72px] @xl:grid-cols-[minmax(0,1fr)_auto_112px_72px] @4xl:grid-cols-[minmax(0,1fr)_auto_112px_184px_80px_72px]',
};

function FileRow({
  node,
  nodes,
  mode,
  selection,
  note,
  aside,
  plain = false,
}: {
  node: CloudNode;
  nodes: readonly CloudNode[];
  mode: BrowserMode;
  selection: CloudItems;
  note?: string | undefined;
  aside?: ReactNode;
  plain?: boolean;
}) {
  const { selected, alone, over, props, menu } = useItem(node, selection, nodes);
  const when = node.deleted?.at ?? node.updatedAt;
  const more = Boolean(note || aside);
  return (
    <li
      {...props}
      className={cn(
        pageRowClass,
        'grid gap-x-3 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus',
        ROW_GRID[mode],
        // With more to say (a note's start, a found line) two of the bar's rows and the 2px
        // between: name and columns in the first, the rest under the name in the second.
        more && 'h-[4.625rem]! grid-rows-[2.25rem_2.25rem] gap-y-0.5',
        selected && (alone ? highlightedRowClass : selectedRowClass),
        over && 'bg-selected ring-1 ring-focus',
      )}
    >
      {/* As wide as its name, never wider than its column. */}
      <div
        data-grip
        data-paper="row"
        className={cn(
          'flex max-w-full min-w-0 items-center gap-2.5 justify-self-start',
          LIFTED_FAINT,
        )}
      >
        {!plain && <RowIcon node={node} size={20} />}
        <NameLink node={node} pick={selection.pickOne} className="text-sm text-fg" />
      </div>
      {more && (
        // Right under the name, where it starts (after its icon's 20 and the 10 after it): 4px up
        // into the second row, its two lines then end 8px over the row's foot – one line or two,
        // always there.
        <span
          className={cn(
            'col-span-full row-start-2 -mt-1 flex min-w-0 items-start gap-2 self-start',
            !plain && 'pl-[30px]',
          )}
        >
          {note && (
            <span className="line-clamp-2 min-w-0 text-xs text-fg-subtle" title={note}>
              {note}
            </span>
          )}
          {aside}
        </span>
      )}
      <Marks node={node} />
      <span
        className="truncate text-body text-fg-muted @max-xl:hidden"
        title={formatDateTime(when)}
      >
        {formatRelativeTime(when)}
      </span>
      <span className="min-w-0 @max-4xl:hidden">
        {mode === 'across' ? <Where node={node} /> : <Person node={node} />}
      </span>
      <span className="text-right text-body text-fg-subtle tabular-nums @max-4xl:hidden">
        {node.deleted
          ? `${node.deleted.daysLeft} ${node.deleted.daysLeft === 1 ? 'Tag' : 'Tage'}`
          : node.kind === 'folder' && node.sizeBytes === 0
            ? pluralize(node.fileCount ?? 0, 'Datei', 'Dateien')
            : formatFileSize(node.sizeBytes)}
      </span>
      <ItemControls node={node} />
      {menu}
    </li>
  );
}

/**
 * Over the rows: what each column is (`ListHeader`) – a click sorts by it, a second the other way
 * round. In the rows' grid and hidden where their columns are. In „Papierkorb“ as its rows say it:
 * when and by whom deleted, how long it stays (not sorted by: that is when it was deleted).
 */
function FilesHeader({ mode, sorting }: { mode: BrowserMode; sorting: ListSorting }) {
  const sort = (by: CloudSort) => ({
    on: sorting.sort === by,
    reversed: sorting.turn === 'reversed',
    onSort: () => sorting.onSort(by),
  });
  const trash = mode === 'trash';
  return (
    <ListHeader className={cn('grid gap-x-3', ROW_GRID[mode])}>
      <ColumnLabel label="Name" sort={sort('name')} />
      <span aria-hidden />
      <ColumnLabel
        label={trash ? 'Gelöscht' : 'Geändert'}
        sort={sort('changed')}
        className="@max-xl:hidden"
      />
      {mode === 'across' ? (
        <ColumnLabel label="Ort" sort={sort('place')} className="@max-4xl:hidden" />
      ) : (
        <ColumnLabel
          label={trash ? 'Gelöscht von' : 'Person'}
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

/** Where each of the sheets peeking out of a folder lies, back to front, and where it goes on hover. */
const SHEETS = [
  'left-[9%] right-[13%] top-3 group-hover:-translate-y-3 group-hover:-rotate-3',
  'left-[12%] right-[9%] top-5 group-hover:-translate-y-2.5 group-hover:rotate-2',
  'left-[7%] right-[11%] top-7 group-hover:-translate-y-2 group-hover:-rotate-1',
] as const;

/** One file peeking out of its folder: its small picture, else its kind's colour and symbol. */
function Sheet({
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
        'absolute h-[72%] overflow-hidden rounded-control-sm bg-surface-1 shadow-float ring-1 ring-black/10 transition-transform duration-150 ease-out motion-reduce:transition-none',
        className,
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
          <Icon name={look.icon} size={14} />
          <span className="mt-1 h-1 w-10 rounded-full bg-current opacity-40" />
        </span>
      )}
    </span>
  );
}

/**
 * A folder as a folder, as a tile's picture: a round back – plain, or in the folder's colour (its
 * area's by default) – the newest files peeking out, and a frosted flap in front that blurs them –
 * one guesses what is inside. On hover the flap tips forward and the sheets rise and fan; a file
 * dragged over tips it further.
 */
function FolderPicture({ node, over }: { node: CloudNode; over: boolean }) {
  return <FolderBack peek={node.peek ?? []} tint={useFolderTint(node)} over={over} />;
}

/** `FolderPicture` by what it shows: the files peeking out, its colour, a file dragged over. */
function FolderBack({
  peek,
  tint,
  over,
}: {
  peek: NonNullable<CloudNode['peek']>;
  tint: string | null;
  over: boolean;
}) {
  return (
    <span
      aria-hidden
      // Behind the name (`-z-10` in the tile's `isolate`). The perspective stands on the flap's own
      // parent – higher up it would not reach it, and the flap would only shrink instead of tipping.
      className="pointer-events-none absolute inset-0 -z-10 [perspective-origin:50%_100%] [perspective:520px]"
      style={tint ? ({ '--folder': tint } as CSSProperties) : undefined}
    >
      <span
        data-folder-back
        className={cn(
          'absolute inset-0 rounded-panel',
          tint ? 'bg-(--folder)' : 'bg-surface-2 inset-ring inset-ring-hairline',
        )}
      />
      {peek
        .slice(0, SHEETS.length)
        .reverse()
        .map((file, at) => (
          <Sheet key={file.id} file={file} className={SHEETS[at] ?? SHEETS[0]} />
        ))}
      {/* The flap: frosted glass, hinged at the bottom, cut as a file's front. */}
      <span
        className={cn(
          'absolute inset-x-0 bottom-0 h-[70%] origin-bottom transition-transform duration-150 ease-out group-hover:[transform:rotateX(-22deg)] motion-reduce:transition-none',
          over && '[transform:rotateX(-32deg)]',
        )}
      >
        {/* Glass at the top – one guesses what is inside – denser towards the bottom. */}
        <span
          data-flap-ground={FLAP_GROUND(!!tint)}
          style={{
            clipPath: CARD_FLAP,
            background: `linear-gradient(to bottom, color-mix(in srgb, ${FLAP_GROUND(!!tint)} 30%, transparent) 0%, color-mix(in srgb, ${FLAP_GROUND(!!tint)} 86%, transparent) 58%)`,
          }}
          className="absolute inset-0 backdrop-blur-[10px] backdrop-brightness-75 backdrop-saturate-150"
        />
        {/* Its edge: a light line along the cut. */}
        <span style={{ clipPath: CARD_FLAP_EDGE }} className="absolute inset-0 bg-white/20" />
      </span>
    </span>
  );
}

/** A file's small picture where there is one, else its symbol on a quiet ground. */
export function FilePicture({ node, className }: { node: CloudNode; className?: string }) {
  const { src, failed, onError } = usePictureRetry(
    `${API_PREFIX}${cloudPaths.thumbnail(node.id, node.versionId)}`,
  );
  // Dragged away (`useItem`): the frame stays, the file – `data-paper`, the drag's picture – is gone.
  const away = LIFTED_AWAY;
  // Pictures and PDFs draw theirs on first asking; everything else only once it is there.
  const may = node.thumbnail || node.fileType === 'image' || node.fileType === 'pdf';
  // A page (a note) by its words: the top of the sheet, as it reads.
  if (node.kind === 'file' && node.excerpt !== undefined && !node.deleted) {
    return (
      <span className={cn('block size-full overflow-hidden px-[10%] pt-[8%]', className)}>
        <span
          data-paper
          className={cn(
            'flex size-full flex-col gap-1.5 rounded-t-thumb bg-surface-2 px-3.5 pt-3 shadow-float',
            away,
          )}
        >
          <span className="truncate text-sm font-semibold text-fg">{pageTitle(node.name)}</span>
          <span className="line-clamp-4 text-xs leading-relaxed text-fg-muted">{node.excerpt}</span>
        </span>
      </span>
    );
  }
  if (node.kind === 'file' && may && !failed && !node.deleted) {
    // A picture fills its tile; a document shows as the top of its first page, lying on it.
    return node.fileType === 'image' ? (
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        data-paper
        onError={onError}
        className={cn('size-full object-cover', className, away)}
      />
    ) : (
      <span className={cn('block size-full overflow-hidden px-[14%] pt-[9%]', className)}>
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          data-paper
          onError={onError}
          className={cn('w-full rounded-t-thumb shadow-float', away)}
        />
      </span>
    );
  }
  return (
    <span className={cn('flex size-full items-center justify-center', className)}>
      <span data-paper className={cn('flex', away)}>
        <FileIcon kind={node.kind} type={node.fileType} size={56} />
      </span>
    </span>
  );
}

function FileTile({
  node,
  nodes,
  mode,
  selection,
}: {
  node: CloudNode;
  nodes: readonly CloudNode[];
  mode: BrowserMode;
  selection: CloudItems;
}) {
  const { ui, selected, alone, over, props, menu } = useItem(node, selection, nodes);
  const fetching = ui.fetching.get(node.id);
  const when = node.deleted?.at ?? node.updatedAt;
  const folder = node.kind === 'folder';
  const meta: ReactNode = folder
    ? folderSummary(node, formatFileSize(node.sizeBytes))
    : `${mode === 'trash' ? node.deleted?.by.name : node.updatedBy.name} | ${formatRelativeTime(when)}`;
  const name = (
    <span className="flex min-w-0 items-center gap-1.5">
      <NameLink node={node} pick={selection.pickOne} className="text-body font-medium text-fg" />
      <OnComputer node={node} />
    </span>
  );
  // Its „…“ as a row's, plain beside the name (on the hover) – not over the picture.
  const caption = (padding: string) => (
    <div className={cn('flex min-w-0 items-center gap-1', padding)}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {name}
        <span className="truncate text-xs text-fg-muted">{meta}</span>
      </div>
      <ItemControls
        node={node}
        className="relative -mr-1.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100"
      />
    </div>
  );
  const frame = cn(
    'rounded-panel transition-[scale,background-color,opacity] duration-200 group-has-[a:focus-visible]:ring-2 group-has-[a:focus-visible]:ring-focus',
    selected && (alone ? highlightedCardClass : 'scale-[0.97] ring-2 ring-(--selection)!'),
    over && 'bg-selected ring-2 ring-focus!',
  );
  if (folder) {
    // As tall as a file's tile with its name under it – the name stands in the folder instead.
    return (
      <li {...props} className="group relative flex flex-col gap-2.5">
        <span aria-hidden className="invisible aspect-[5/3]" />
        <span aria-hidden className="invisible flex flex-col gap-0.5 px-0.5">
          <span className="text-body font-medium">&nbsp;</span>
          <span className="text-xs">&nbsp;</span>
        </span>
        {/* Where the folder lay while it is dragged away – as a file's frame, empty. */}
        <span
          aria-hidden
          className="absolute inset-0 rounded-panel bg-surface-1 opacity-0 inset-ring inset-ring-hairline transition-opacity group-data-lifted:opacity-100"
        />
        {/* The name's link reaches over the whole folder: its box is the nearest placed one. */}
        <div
          data-flown
          data-paper="card"
          style={flyStyle(node.id)}
          className={cn(
            'absolute inset-0 isolate flex flex-col justify-end group-data-lifted:opacity-0',
            frame,
          )}
        >
          {/* Among several picked: marked as Präsentationen are. */}
          {selected && !alone && <SelectedMark />}
          <FolderPicture node={node} over={over} />
          {caption('pl-3.5 pr-2 pb-3')}
          {fetching && (
            <span className="absolute inset-0 flex items-center justify-center">
              <Fetching state={fetching} />
            </span>
          )}
        </div>
        {menu}
      </li>
    );
  }
  return (
    <li {...props} className="group relative flex flex-col gap-2.5">
      <div
        data-flown
        style={flyStyle(node.id)}
        className={cn(
          'relative aspect-[5/3] overflow-hidden bg-surface-1 group-hover:bg-surface-2',
          // Its edge is a shadow too: it would take the place of the picked ring.
          !(selected && !alone) && 'ring-hairline',
          frame,
        )}
      >
        {selected && !alone && <SelectedMark />}
        <FilePicture
          node={node}
          className={cn(
            'transition-[scale,filter] duration-300 ease-emphasized',
            fetching === 'loading' && 'scale-95 brightness-50',
          )}
        />
        {fetching && (
          <span className="absolute inset-0 flex items-center justify-center">
            <Fetching state={fetching} />
          </span>
        )}
        <AgentsBar node={node} />
      </div>
      {caption('px-0.5')}
      {menu}
    </li>
  );
}

// ── Areas among the files ───────────────────────────────────────────────────

/**
 * An area under the open one, among its files as a folder – the area's colour, its files
 * counted, a click opens it (`lead`). Not picked, dragged or with a menu: it is no folder of Cloud,
 * its own menu stands on its page.
 */
export function AreaFolder({
  area,
  view,
  mode,
}: {
  area: CloudArea;
  view: 'list' | 'tiles';
  mode: BrowserMode;
}) {
  const tint = areaColor(area.color);
  const files = pluralize(area.fileCount, 'Datei', 'Dateien');
  const lock = area.visibility === 'members' && (
    <Icon name="lock" size={14} className="text-fg-subtle" label="Nur für seine Personen" />
  );
  const name = (className: string) => (
    <Link
      to={routes.cloudArea(area.workspaceId, area.id)}
      title={area.name}
      draggable={false}
      data-name
      className={cn('flex min-w-0 outline-none after:absolute after:inset-0', className)}
    >
      <span className="truncate">{area.name}</span>
    </Link>
  );
  if (view === 'list') {
    return (
      <li
        className={cn(
          pageRowClass,
          'grid gap-x-3 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus',
          ROW_GRID[mode],
        )}
      >
        <div className="flex max-w-full min-w-0 items-center gap-2.5 justify-self-start">
          <TintedFolderGlyph tint={tint} />
          {name('text-sm text-fg')}
        </div>
        <span className="flex shrink-0 items-center gap-1.5">{lock}</span>
        <span
          className="truncate text-body text-fg-muted @max-xl:hidden"
          title={area.activeAt ? formatDateTime(area.activeAt) : undefined}
        >
          {area.activeAt ? formatRelativeTime(area.activeAt) : ''}
        </span>
        <span className="min-w-0 @max-4xl:hidden" />
        <span className="text-right text-body text-fg-subtle tabular-nums @max-4xl:hidden">
          {area.sizeBytes === 0 ? files : formatFileSize(area.sizeBytes)}
        </span>
        <span aria-hidden />
      </li>
    );
  }
  // As a folder's tile (`FileTile`): as tall as a file's with its name, the name in the folder.
  return (
    <li className="group relative flex flex-col gap-2.5">
      <span aria-hidden className="invisible aspect-[5/3]" />
      <span aria-hidden className="invisible flex flex-col gap-0.5 px-0.5">
        <span className="text-body font-medium">&nbsp;</span>
        <span className="text-xs">&nbsp;</span>
      </span>
      <div className="absolute inset-0 isolate flex flex-col justify-end rounded-panel group-has-[a:focus-visible]:ring-2 group-has-[a:focus-visible]:ring-focus">
        <FolderBack peek={[]} tint={tint} over={false} />
        <div className="flex min-w-0 flex-col gap-0.5 pr-2 pb-3 pl-3.5">
          <span className="flex min-w-0 items-center gap-1.5">
            {name('text-body font-medium text-fg')}
            {lock}
          </span>
          <span className="truncate text-xs text-fg-muted">
            {area.sizeBytes > 0 ? `${files} | ${formatFileSize(area.sizeBytes)}` : files}
          </span>
        </div>
      </div>
    </li>
  );
}

// ── The collection ──────────────────────────────────────────────────────────

export const TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(188px,1fr))] gap-x-4 gap-y-6';
/** Over tiles a row left free, as high as the rows' header (`ListHeader`): the head breathes. */
export const TILES_HEAD_ROOM = 'pt-9';

/**
 * Files and folders of one list – as rows or as tiles, the same items either way: a click
 * opens a folder and shows a file's details (a double click or Enter opens it), ⌘/Shift-click
 * and a dragged box select, a right click opens the menu, dragging onto a
 * folder moves there. Folders come first (`sortNodes`), in the same grid or list as the files.
 */
export function FileBrowser({
  nodes,
  mode,
  view,
  selection,
  notes,
  aside,
  plain,
  lead,
  sorting,
  headRoom = true,
}: BrowserProps) {
  const first = lead?.(view === 'tiles' ? 'tiles' : 'list', selection);
  return (
    <div className="flex flex-col gap-5">
      {(nodes.length > 0 || first) &&
        (view === 'tiles' ? (
          <ul aria-label="Dateien" className={cn(TILE_GRID, headRoom && TILES_HEAD_ROOM)}>
            {first}
            {nodes.map((node) => (
              <FileTile key={node.id} node={node} nodes={nodes} mode={mode} selection={selection} />
            ))}
          </ul>
        ) : (
          // Its columns by the room it has – narrower beside the details' panel than the window.
          <div className="@container">
            {sorting && <FilesHeader mode={mode} sorting={sorting} />}
            <ul aria-label="Dateien" className={pageRowsClass}>
              {first}
              {nodes.map((node) => (
                <FileRow
                  key={node.id}
                  node={node}
                  nodes={nodes}
                  mode={mode}
                  selection={selection}
                  note={notes?.[node.id] || undefined}
                  aside={aside?.(node)}
                  plain={plain}
                />
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}

/** Rows and tiles while a list loads. */
export function FileBrowserSkeleton({
  view,
  rows = 6,
  headed = true,
}: {
  view: CloudView;
  rows?: number;
  /** Room for the header the rows will have (`FilesHeader`), or the tiles' free row. */
  headed?: boolean;
}) {
  if (view === 'tiles') {
    return (
      <div aria-hidden className={cn(TILE_GRID, headed && TILES_HEAD_ROOM)}>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex flex-col gap-2.5">
            <div className="skeleton aspect-[5/3] rounded-panel" />
            <div className="skeleton h-4 w-2/3 rounded-mark" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden className={cn(pageRowsClass, headed && 'pt-9')}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-9 items-center gap-2.5 px-3">
          <div className="skeleton size-5 rounded-mark" />
          <div
            className="skeleton h-4 rounded-mark"
            style={{ width: `${28 + ((index * 17) % 30)}%` }}
          />
        </div>
      ))}
    </div>
  );
}
