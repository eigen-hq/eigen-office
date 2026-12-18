import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import { PRODUCT_NAME, type CloudNode } from '@slider/shared';
import { selectionStyle } from '@/lib/accent';
import { APP_NAMES, usePageApp } from '@/lib/apps';
import { isTypingTarget } from '@/lib/dom';
import { CLOUD_FILE_PARAM, CLOUD_TODO_PARAM } from '@/lib/routes';
import { hereLink, useCallHere } from '@/lib/call-here';
import { HeadRowProvider } from '@/lib/head-row';
import { isOnControl } from '@/lib/marquee-select';
import { useAccount } from '@/features/auth';
import { MenuButton, SenderMenuContext } from '@/features/sender';
import type { HeadKey } from '@slider/shared/page';
import { cn } from '@/lib/utils';
import { SelectionBar } from '@/components/selection-bar';
import { useGridSelection } from '@/hooks/use-grid-selection';
import { Icon } from '@/components/icon';
import { CoverPhotoHeadContext } from '../hooks/useCoverPhotoHead';
import { useHeadCover } from '../hooks/usePageCover';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { carriesNodes, NODES_DRAG } from '../lib/drag';
import { useFilesInto, useRowDrop } from './CloudSidebar';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { COVER_UNDER_PANEL, GIVE_WAY_TO_PANEL, PAGE_KEEPS_WIDTH } from '../lib/panel';
import { tabTitle } from '../lib/tab-title';
import type { CloudItems } from './FileBrowser';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';

export interface Crumb {
  label: string;
  /** Typed into in the path's place (the search's own words, `SearchResults`). */
  field?: ReactNode;
  to?: string;
  /** Where files and folders dragged onto it go, as onto the side bar's row – unset, nowhere. */
  into?: CloudTarget | undefined;
}

/** Of a page's items the agent of a call hears this many names. */
const HERE_ITEMS = 25;

/** Where one is in Cloud, as lines for the agent of one's call (`callHere`). */
function cloudHere(
  docTitle: string,
  crumbs: readonly Crumb[] | undefined,
  target: CloudTarget | null,
  nodes: readonly CloudNode[],
  selected: readonly CloudNode[],
): string {
  const path = [...(crumbs ?? []).map((crumb) => crumb.label), docTitle]
    .filter((label, index, all) => label !== all[index - 1])
    .join(' > ');
  const link = (node: CloudNode) =>
    hereLink(node.kind === 'folder' ? 'folder' : 'file', node.id, node.name);
  const lines = [
    `Cloud: ${path}${target?.parentId ? ` (${hereLink('folder', target.parentId, target.name)})` : ''}`,
  ];
  if (nodes.length > 0) {
    const names = nodes.slice(0, HERE_ITEMS).map((node) => node.name);
    lines.push(
      `Hier ${nodes.length === 1 ? 'liegt' : `liegen ${nodes.length}`}: ${names.join(', ')}${nodes.length > HERE_ITEMS ? ', …' : ''}`,
    );
  }
  if (selected.length > 0)
    lines.push(`Ausgewählt: ${selected.slice(0, HERE_ITEMS).map(link).join(', ')}`);
  return lines.join('\n');
}

/** A crumb leading back: a link, and – where it may take them – a place to drop files onto. */
function CrumbLink({ crumb, to }: { crumb: Crumb; to: string }) {
  const ui = useCloud();
  const filesInto = useFilesInto();
  const { into } = crumb;
  const drop = useRowDrop({
    enabled: !!into,
    self: into?.parentId,
    onNodes: (nodes) => {
      if (into) ui.moveInto(nodes, into);
    },
    onFiles: (data) => {
      if (into) filesInto(data, into);
    },
  });
  return (
    <Link
      to={to}
      className={cn(
        '-mx-1 truncate rounded-control-sm px-1 text-fg-subtle',
        drop.over && 'bg-selected text-fg ring-1 ring-focus',
      )}
      {...drop.handlers}
    >
      {crumb.label}
    </Link>
  );
}

interface CloudPageProps {
  /** For the browser tab: `<docTitle> | <workspace> | Cloud`. */
  docTitle: string;
  title: ReactNode;
  /** Before the title: an area's colour, a folder's symbol. */
  lead?: ReactNode;
  /**
   * The path: from the side bar's row it lies under (a place there, or an area's way from the
   * workspace) to the page – never the workspace's name over a place of its own („Agenten“).
   */
  crumbs?: readonly Crumb[];
  /**
   * The side bar's row to light where the address does not say it: an area's agent or folder
   * lights its area, not „Agenten“ (or nothing). The path starts at that row too.
   */
  barRow?: string;
  subtitle?: ReactNode;
  /** Right of the title. */
  actions?: ReactNode;
  /** The row of tabs, filters and view switches under the header. */
  toolbar?: ReactNode;
  /**
   * The page's own first row (written in its content, `InHead`) stands in the head, in the
   * toolbar's place – on the picture, as Dateien's toolbar. Its bar of what is picked with it.
   */
  headRow?: boolean;
  /** What can be picked on this page – in the order it is shown. */
  nodes: readonly CloudNode[];
  /** Picked here instead of files: things that are not (the agents). */
  picks?: CloudPicks | undefined;
  /** Where dropped files and „Neuer Ordner“ go; `null`: nothing can be put here. */
  target?: CloudTarget | null;
  /**
   * The page's content is as high as the window leaves room, and its lists scroll inside
   * themselves (the start page) – otherwise everything under the header scrolls as one.
   */
  fill?: boolean;
  /**
   * A picture behind the path, the title and the toolbar – a page's „Hintergrundbild“: the
   * picture (`media`, it fills a rounded field) and what it owes (`credit`, top right on it).
   * Beside a column (`--head-shift`) it reaches over the column too.
   */
  cover?: {
    media: ReactNode;
    credit?: ReactNode;
    style?: CSSProperties;
    /** Over the picture and the head, as wide (its „Ausschnitt verschieben“). */
    over?: ReactNode;
  } | null;
  /**
   * A page without a file of its own: its picture kept by this name (`useHeadCover`), set from a
   * ⋯ beside its actions – where it brings no `cover` of its own.
   */
  head?: HeadKey | null;
  /** Its own cover's „Hintergrund suchen“ (`usePageCover`): over the page, which it hides. */
  coverPanel?: ReactNode;
  children: (selection: CloudSelection) => ReactNode;
}

/**
 * Things other than files picked on a page as files are – box, ⌘/Shift-click, ⌘A, Esc – with
 * their bar in the toolbar's place: their ids in the order shown (what a search leaves), what the
 * bar calls them, what can be done with those picked, and ⌫.
 */
export interface CloudPicks {
  ids: readonly string[];
  /** „Ausgewählte Agenten“. */
  label: string;
  actions: (ids: readonly string[]) => MenuAction[];
  /** „Löschen“ for ⌫: there only when every one picked is the caller's to delete – it asks. */
  remove: (ids: readonly string[]) => (() => void) | undefined;
  /**
   * One picked is shown beside the list (a mail, a to-do – as a file's details): no bar for it,
   * what can be done with it stands there.
   */
  beside?: boolean;
}

/**
 * What a page's lists need to pick as the Finder does (React Aria's GridLists, `useGridSelection`)
 * – files, or what a list picks instead (`picks`: agents, to-dos, mails, drafts) – and, on a page
 * without a toolbar, the `bar` of the picked ones to put where its first row stands (the start
 * page's search).
 */
interface CloudSelection extends CloudItems {
  bar: ReactNode;
}

const PagePicks = createContext<{
  register: Dispatch<SetStateAction<CloudPicks | null>>;
  selection: CloudSelection;
} | null>(null);

/**
 * Things other than files picked as files are, set up by the list that shows them wherever it
 * stands in a `CloudPage` – the page needn't know them: box over empty space, ⌘/Shift-click, ⌘A,
 * Esc, ⌫, the bar and a right click on the picked. Give it what is shown (in its order) and what
 * can be done with it; make the list a GridList with `gridSelectionProps(selection, ids)` (its
 * items carry `SELECT_ID`) and put `selection.bar` where the list's first row stands. Null
 * outside a `CloudPage` – the list shows as it is, unpicked (a click opens).
 */
export function usePagePicks(picks: CloudPicks): CloudSelection | null {
  const page = use(PagePicks);
  const register = page?.register;
  // Its actions see the list as it is now; only what is shown changes what the page picks from.
  const latest = useRef(picks);
  useLayoutEffect(() => {
    latest.current = picks;
  });
  const shown = `${picks.label}\n${picks.beside ? 1 : 0}\n${picks.ids.join('\n')}`;
  useLayoutEffect(() => {
    if (!register) return;
    const { ids, label, beside } = latest.current;
    const mine: CloudPicks = {
      ids,
      label,
      ...(beside !== undefined && { beside }),
      actions: (picked) => latest.current.actions(picked),
      remove: (picked) => latest.current.remove(picked),
    };
    register(mine);
    // Gone, it takes only its own back – not what another list put there since.
    return () => register((now) => (now === mine ? null : now));
  }, [register, shown]);
  return page?.selection ?? null;
}

/** A key for the page's picks: not while typing, nor over a dialog or a menu, nor taken already. */
const isPageKey = (event: KeyboardEvent) =>
  !event.defaultPrevented && !isTypingTarget(event.target) && !overlayOpen();

/**
 * ⌫ (Entf) on what a list picks asks to delete it, as files' – when all of it is one's to delete.
 * Asked first: the picks stay on „Abbrechen“ and leave with what goes.
 */
function deletePicked(
  removeOf: CloudPicks['remove'],
  ids: readonly string[],
  event: KeyboardEvent,
) {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return;
  if (ids.length === 0) return;
  const remove = removeOf(ids);
  if (!remove) return;
  event.preventDefault();
  remove();
}

/**
 * The bar of what is picked and the menu of a right click on it – the same over files and over
 * what a list picks, in Cloud and in Sender. Each action lets go of the picks once done: what it
 * was about is done – but a delete only asks: the picks stay on „Abbrechen“ and leave the list
 * with what goes.
 */
function usePickedBar({
  label,
  count,
  actions,
  clear,
  beside = false,
}: {
  label: string;
  count: number;
  actions: readonly MenuAction[];
  clear: () => void;
  /** The one picked stands in the details beside, with its actions there: no bar. */
  beside?: boolean;
}) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const done = actions.map((action) => ({
    ...action,
    onSelect: () => {
      action.onSelect();
      if (action.tone !== 'danger') clear();
    },
  }));
  return {
    bar:
      count > 0 && !beside ? (
        <SelectionBar label={label} count={count} actions={done} onClear={clear} />
      ) : null,
    menu:
      menuAt && count > 0 ? (
        <ActionContextMenu
          label={`Aktionen für ${count} ausgewählte Elemente`}
          actions={done}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      ) : null,
    onSelectionMenu: setMenuAt,
  };
}

/**
 * One page of Cloud: its header, and around its list everything lists share – picking several
 * (⌘/Shift-click, ⌘A, a dragged box) with their actions in the toolbar's place (nothing lies
 * over the list), ⌫ to delete,
 * a right click on empty space, and files dragged in from the desktop.
 */
/**
 * Where a page's picture lies: a rounded field around path, title and toolbar, 4px out on every
 * side – 6px short of the window's top and right edge (the column's 10px; with the side panel
 * open, of the panel): its field and row of choices as wide as the list under it. Its rows stay
 * level with the side bar's.
 */
// Its toolbar's 16px corners concentric with its 20px ones below (the user, 2026-12-16).
const COVER_BOX = 'absolute -inset-y-1 -right-1 left-[calc(-0.25rem-var(--head-shift,0px))]';

/**
 * A head with its picture behind (`CloudPage`'s, a conversation's): the picture, its credit in
 * the path's row under the title, and over both its „Ausschnitt verschieben“. Its words take `cover.style`.
 */
export function CoverHead({
  cover,
  className,
  children,
}: {
  cover: CloudPageProps['cover'];
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-page-head="" className={cn('relative', cover && 'isolate', className)}>
      {cover && (
        <div
          data-page-cover=""
          className={cn('pointer-events-none -z-10', COVER_BOX, COVER_UNDER_PANEL)}
        >
          {cover.media}
        </div>
      )}
      {cover?.credit && (
        <div
          className={cn(
            'absolute top-9 right-0 z-(--z-overlay) flex h-8 max-w-64 items-center justify-end',
            GIVE_WAY_TO_PANEL,
          )}
          style={cover.style}
        >
          {cover.credit}
        </div>
      )}
      {children}
      {cover?.over && (
        <div className={cn('z-(--z-overlay)', COVER_BOX, COVER_UNDER_PANEL)} style={cover.style}>
          {cover.over}
        </div>
      )}
    </div>
  );
}

/**
 * A chat's or a mail's column on a `fill` page: down over the page's bottom room (24px) to 8px
 * above the window's foot, so its field stands as the side bar's and the dock's last button
 * (the user, 2026-12-17).
 */
export const FIELD_AT_FOOT = '-mb-4';

export function CloudPage({
  docTitle,
  title,
  lead,
  crumbs,
  barRow,
  subtitle,
  actions,
  toolbar,
  headRow = false,
  nodes,
  picks: ownPicks,
  target = null,
  fill = false,
  cover: given = null,
  coverPanel,
  head = null,
  children,
}: CloudPageProps) {
  const ui = useCloud();
  // „Hintergrund suchen“ takes the head (the user, 2026-12-16): its field where the toolbar
  // stands, „Fotos von …“ beside it in the path, only the photos under it – the page waits hidden.
  const [photoField, setPhotoField] = useState<HTMLElement | null>(null);
  const [photoCredit, setPhotoCredit] = useState<HTMLElement | null>(null);
  const [photoSearch, setPhotoSearch] = useState<{ close: () => void } | null>(null);
  const searchingPhotos = photoSearch !== null;
  const openPhotos = useCallback((close: () => void) => setPhotoSearch({ close }), []);
  const donePhotos = useCallback(() => setPhotoSearch(null), []);
  const photoHead = useMemo(
    () => ({ field: photoField, credit: photoCredit, open: openPhotos, done: donePhotos }),
    [photoField, photoCredit, openPhotos, donePhotos],
  );
  const headCover = useHeadCover(given ? null : head, {
    workspaceId: ui.workspace.id,
    rootAreaId: ui.home?.areas.find((area) => area.root)?.id,
    notify: ui.notify,
  });
  const cover = given ?? headCover.cover;
  const allActions =
    actions || headCover.actions.length > 0 ? (
      <>
        {actions}
        {headCover.actions.length > 0 && (
          <ActionMenu label="Aktionen für diese Seite" actions={headCover.actions} />
        )}
      </>
    ) : null;
  // Where the page's own first row goes (`headRow`).
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null);
  // What a list in the page picks for itself (`usePagePicks`) – where the page names none and
  // picks no files of its own.
  const [listPicks, setListPicks] = useState<CloudPicks | null>(null);
  const picks = ownPicks ?? (nodes.length === 0 ? listPicks : null) ?? undefined;
  const { user } = useAccount();
  // The tab carries the app's name; on a page between the apps the product's.
  const pageApp = usePageApp();
  const appName = pageApp ? APP_NAMES[pageApp] : PRODUCT_NAME;
  // The window never scrolls: header, tabs and side bar stay, the content scrolls under them.
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Picked on React Aria's GridLists (`useGridSelection`): files, or what a list picks instead
  // (`picks`: agents, to-dos, mails, drafts).
  const fileIds = useMemo(() => nodes.map((node) => node.id), [nodes]);
  const selection = useGridSelection(picks ? picks.ids : fileIds, contentRef, scrollRef);
  const selected = nodes.filter((node) => selection.selected.has(node.id));
  // How many are picked – files, or what the page picks instead.
  const count = picks ? selection.selectedIds.length : selected.length;
  // In a call, its agent knows where one is in Cloud and what is picked („die hier“).
  useCallHere('cloud', cloudHere(docTitle, crumbs, target, nodes, selected));
  // The file (or to-do) whose details stand beside: picked with one click, it is the selection –
  // emptied by Esc, its details go too. A click beside the items or another page lets go of the
  // pick only: the panel closes by ✕ or Esc alone (`useKeptPanel`); a file deleted takes its own
  // (`Preview`).
  const [params, setParams] = useSearchParams();
  const shownId = params.get(CLOUD_FILE_PARAM) ?? params.get(CLOUD_TODO_PARAM);
  const before = useRef<ReadonlySet<string>>(new Set());
  // What was picked when the selection was emptied, and when – the address may follow a click a
  // moment after the pick (a ⌫ right after the click came before the details did).
  const unpicked = useRef<{ ids: ReadonlySet<string>; at: number } | null>(null);
  // When Esc was last pressed: the selection's own Esc may hear it before the details' does.
  const escAt = useRef(0);
  useEffect(() => {
    const note = (event: KeyboardEvent) => {
      if (event.key === 'Escape') escAt.current = Date.now();
    };
    window.addEventListener('keydown', note, true);
    return () => window.removeEventListener('keydown', note, true);
  }, []);
  const closeDetails = useCallback(
    () =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete(CLOUD_FILE_PARAM);
          next.delete(CLOUD_TODO_PARAM);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  useEffect(() => {
    const now = selection.selected;
    if (now.size > 0) unpicked.current = null;
    else if (before.current.size > 0 && Date.now() - escAt.current < 500)
      unpicked.current = { ids: before.current, at: Date.now() };
    before.current = now;
    const gone = unpicked.current;
    if (shownId && gone?.ids.has(shownId) && Date.now() - gone.at < 2000) {
      unpicked.current = null;
      closeDetails();
    }
  }, [selection.selected, shownId, closeDetails]);
  // And the other way: its details closed (Esc, ✕), the file picked for them is let go too – one
  // Esc ends both, whichever listener hears it first (the details' stays from page to page).
  const shownBefore = useRef(shownId);
  const onDetailsGone = useEffectEvent((was: string) => {
    if (selection.selected.size === 1 && selection.selected.has(was)) selection.clear();
  });
  useEffect(() => {
    const was = shownBefore.current;
    shownBefore.current = shownId;
    if (was && !shownId) onDetailsGone(was);
  }, [shownId]);
  const [pageMenuAt, setPageMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // „Neu“ in the side bar puts things where this page is.
  const { setPlace } = ui;
  const targetKey = target ? `${target.parentId ?? ''}:${target.areaId ?? ''}:${target.name}` : '';
  useEffect(() => {
    setPlace(target);
    return () => setPlace(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `targetKey` stands for `target`
  }, [setPlace, targetKey]);
  // The side bar lights where this page lies – before it is painted, so no other row flashes.
  const { setBarRow } = ui;
  useLayoutEffect(() => {
    setBarRow(barRow ?? null);
    return () => setBarRow(null);
  }, [setBarRow, barRow]);

  // ⌫ (Entf) on what is picked; ↑/↓, Enter and a double click are the lists' own (GridList).
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isPageKey(event)) return;
    if (picks) return deletePicked(picks.remove, selection.selectedIds, event);
    if (selected.length === 0) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      // As the menu: only when every one of them is the caller's to delete.
      if (!ui.actionsFor(selected).some((action) => action.tone === 'danger')) return;
      event.preventDefault();
      // Asked first; the picks stay on „Abbrechen“ and leave with what goes.
      if (selected[0]?.deleted) ui.purge(selected);
      else ui.trash(selected);
    }
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // „Details“ only while they are not beside already.
  const detailsShown = selected.length === 1 && selected[0]?.id === shownId;
  // In the toolbar's place; what does not fit beside the details
  // goes behind its „…“.
  const picked = usePickedBar({
    label: picks?.label ?? 'Ausgewählte Dateien',
    count,
    actions: picks
      ? picks.actions(selection.selectedIds)
      : ui.actionsFor(selected).filter((action) => !(detailsShown && action.label === 'Details')),
    clear: selection.clear,
    // One file picked: its details open with it (`useFileList`), what can be done with it stands
    // there – no „1 ausgewählt“ over the list (the user, 2026-12-16). By its kind, not by the
    // details' address: that comes a render later, and the toolbar would blink. As for a mail or
    // a to-do shown beside (`picks.beside`).
    beside: count === 1 && (picks ? !!picks.beside : selected[0]?.kind === 'file'),
  });
  const selectionBar = picked.bar;
  const items: CloudSelection = {
    selected: selection.selected,
    select: selection.select,
    pickOne: selection.pickOne,
    clear: selection.clear,
    onSelectionMenu: picked.onSelectionMenu,
    bar: toolbar && !headRow ? null : selectionBar,
  };
  const pageActions: MenuAction[] = target
    ? [
        { label: 'Neuer Ordner', icon: 'folder', onSelect: () => ui.newFolder(target) },
        { label: 'Dateien hochladen …', icon: 'upload', onSelect: () => ui.pickAndUpload(target) },
        {
          label: 'Ordner hochladen …',
          icon: 'driveFolderUpload',
          onSelect: () => ui.pickAndUpload(target, true),
        },
        ...(ui.tidy
          ? [
              {
                label: 'Aufräumen',
                icon: 'autoAwesome' as const,
                divider: true,
                onSelect: () => ui.tidy?.(target),
              },
            ]
          : []),
      ]
    : [];

  // From the desktop, or – in the app – out of the page beside this one.
  const fromOtherPage = (event: DragEvent) => carriesNodes(event.dataTransfer);
  const fromDesktop = (event: DragEvent) =>
    target !== null &&
    ui.dragged().length === 0 &&
    (event.dataTransfer.types.includes('Files') || fromOtherPage(event));
  // However the drag ends – dropped on a folder (which takes it for itself), beside the page,
  // or given up outside the window – the frame goes: the page's own `drop` hears only its own.
  useEffect(() => {
    if (!dragOver) return;
    const end = () => setDragOver(false);
    const left = (event: globalThis.DragEvent) => {
      if (event.relatedTarget === null) end();
    };
    window.addEventListener('drop', end, true);
    window.addEventListener('dragend', end, true);
    window.addEventListener('dragleave', left, true);
    return () => {
      window.removeEventListener('drop', end, true);
      window.removeEventListener('dragend', end, true);
      window.removeEventListener('dragleave', left, true);
    };
  }, [dragOver]);

  const drop = {
    onDragEnter: (event: DragEvent) => {
      if (fromDesktop(event)) setDragOver(true);
    },
    onDragOver: (event: DragEvent) => {
      if (!fromDesktop(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = fromOtherPage(event) ? 'move' : 'copy';
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
    },
    onDrop: (event: DragEvent) => {
      setDragOver(false);
      if (!fromDesktop(event) || !target) return;
      event.preventDefault();
      if (fromOtherPage(event)) ui.takeFrom(event.dataTransfer.getData(NODES_DRAG), target);
      else {
        droppedFiles(event.dataTransfer).then(
          (files) => ui.upload(files, target),
          () => ui.notify(DROP_FAILED, 'danger'),
        );
      }
    },
  };

  const header = (
    <header
      className={cn(
        // On a phone one line: the tabs scroll beside the title, the actions keep their icons.
        'flex shrink-0 flex-wrap items-start justify-between gap-x-6 gap-y-3 max-sm:flex-nowrap max-sm:items-center max-sm:gap-x-3',
        GIVE_WAY_TO_PANEL,
        // A page beside a column (an open note's notes, `--head-shift`): its path and title
        // start where the content does, over the column – where the column's own page had them.
        'ml-[calc(0px-var(--head-shift,0px))]',
        // Its words 10px in, as what stands in the field under them and the lists' marks.
        'pl-2.5',
      )}
      style={cover?.style}
    >
      <div className="flex min-w-0 flex-col gap-1 max-sm:flex-1">
        {/* As high as a button (`Hochladen`): the actions beside never push the title down. */}
        <div className="flex min-h-8 min-w-0 items-center gap-3">
          {/* Below lg: the side bar's places, as at the start of Sender's heads. */}
          <MenuButton />
          {/* As high as the title's words (28px), on its line. On a picture as far from its edge as
                from its top (8px) – its corners concentric with the picture's (16 − 8) – a person's
                or agent's picture in its button too (`data-mark`). */}
          {lead && cover ? (
            <span className="-ml-1.5 flex shrink-0 [&_[data-mark]]:rounded-chip! [&>*]:rounded-chip!">
              {lead}
            </span>
          ) : (
            lead
          )}
          {/* Words stand right of the title, on its line; under
                it only where the window is too narrow. */}
          {/* One row of the bar high (32): its 28px words on a 32px line, not `leading-tight`'s 35. */}
          <hgroup className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="-m-1 min-w-0 truncate p-1 text-display leading-8 font-semibold tracking-tight text-fg">
              {title}
            </h1>
            {typeof subtitle === 'string' && (
              <p className="min-w-0 truncate text-body text-fg-subtle">{subtitle}</p>
            )}
          </hgroup>
        </div>
        {/* Anything but words (an agent's chat tabs) stands under the title, as it is. */}
        {typeof subtitle === 'string' ? null : subtitle}
      </div>
      {/* Pushed to the right also where a long title wraps them onto a line of their own. On a
            phone only their icons, the words stay their names (`aria`). */}
      {allActions && (
        <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:gap-1 max-sm:[&_:is(button,a):has(>svg):not([data-popover-panel]_*)]:gap-0 max-sm:[&_:is(button,a):has(>svg):not([data-popover-panel]_*)]:px-2.5 max-sm:[&_:is(button,a):has(>svg):not([data-popover-panel]_*)]:text-[0px]">
          {allActions}
        </div>
      )}
    </header>
  );
  // The path, in the row under the title – level with the side bar's fold button and search, so
  // the toolbar under it stands on „Aktuell“. There without a path too: the toolbar never moves –
  // then a bare row, no empty „Pfad“ for screen readers.
  const PathRow = crumbs?.length ? 'nav' : 'div';
  const path = (
    <PathRow
      aria-label={crumbs?.length ? 'Pfad' : undefined}
      className={cn(
        // The side bar's fold row's height and place (44–76): its words in that row's middle,
        // as big as a picture's credit beside them (`PageCoverCredit`).
        'mt-1 flex h-8 min-w-0 shrink-0 items-center gap-1 pl-2.5 text-xs',
        'ml-[calc(0px-var(--head-shift,0px))]',
        // On a picture its credit right of it.
        cover?.credit && 'mr-72',
        GIVE_WAY_TO_PANEL,
      )}
      style={cover?.style}
    >
      {crumbs?.map((crumb, index) => (
        <span key={index} className="flex min-w-0 items-center gap-1">
          {index > 0 && <Icon name="chevronRight" size={14} className="shrink-0 text-fg-faint" />}
          {crumb.to ? (
            <CrumbLink crumb={crumb} to={crumb.to} />
          ) : (
            (crumb.field ?? <span className="truncate text-fg">{crumb.label}</span>)
          )}
        </span>
      ))}
      {searchingPhotos && (
        <>
          <span className="flex min-w-0 items-center gap-1">
            {crumbs?.length ? (
              <Icon name="chevronRight" size={14} className="shrink-0 text-fg-faint" />
            ) : null}
            <span className="truncate text-fg">Hintergrund suchen</span>
          </span>
          <span ref={setPhotoCredit} className="ml-2 shrink-0" />
        </>
      )}
    </PathRow>
  );
  const tools = (
    <>
      {/* Its filters level with the side bar's „Aktuell“: the title's row stands on the app's, the
          path on the fold button's. Without a toolbar the page's own first row (a field, a
          choice, a list) stands there (the scroll's room above, below). */}
      {(toolbar || headRow || searchingPhotos) && (
        <div
          className={cn('mt-1 flex shrink-0 flex-col gap-3', GIVE_WAY_TO_PANEL)}
          style={cover?.style}
        >
          {searchingPhotos ? (
            <div className="flex min-w-0 items-center gap-2">
              <div ref={setPhotoField} className="min-w-0 flex-1" />
              <Button
                aria-label="Schließen"
                onPress={() => photoSearch?.close()}
                variant="ghost"
                size="icon"
                title="Schließen"
              >
                <Icon name="close" />
              </Button>
            </div>
          ) : headRow ? (
            toolbar
          ) : (
            (selectionBar ?? toolbar)
          )}
          {/* As high as a row of controls while its page is still on its way (a chat before
              its channels came): the head never grows by it a moment later. */}
          {headRow && (
            <div
              ref={setHeadSlot}
              className={cn('flex min-h-8 min-w-0 flex-col gap-3', searchingPhotos && 'hidden')}
            />
          )}
        </div>
      )}
    </>
  );

  return (
    <CoverPhotoHeadContext.Provider value={photoHead}>
      <div
        // As high as the window leaves under the app's header (none, wide) and the column's 8px.
        className="relative flex h-[calc(100dvh-var(--app-header)-8px)] flex-col gap-5"
        // An empty list's picture stands at the same height on every page (`Empty`).
        data-empty-frame=""
        style={selectionStyle(user.color)}
        onMouseDown={selection.onMouseDown}
        onContextMenu={(event: MouseEvent) => {
          if (event.defaultPrevented || isOnControl(event.target) || pageActions.length === 0)
            return;
          event.preventDefault();
          setPageMenuAt({ x: event.clientX, y: event.clientY });
        }}
        {...drop}
      >
        <title>{tabTitle(docTitle, ui.workspace.name, appName)}</title>
        {/* Its picker and question – outside the head, whose words stand light on a picture. */}
        {headCover.extra}
        {/* The head where it stands on every page; a picture only lies behind it – from under the
            app's header down under the toolbar, over a column beside too (`--head-shift`). */}
        <CoverHead cover={cover} className="flex shrink-0 flex-col">
          {header}
          {path}
          {tools}
        </CoverHead>
        <div
          ref={scrollRef}
          // Room around, so a focus ring, a card that grows or a floating field's shadow (the
          // agents' order field) is not cut: up to the title above, towards the side bar, and as
          // far right as both layouts' padding goes. What Tab scrolls to keeps its ring's room.
          // The bar's rows are 36px (32 and 4 between): without a toolbar 4px above, so the first
          // row is level with the side bar's „Aktuell“; under one 4px, its first row level with the
          // bar's next (as „Agenten“ under „Aktuell“) – 8px under a picture (its 4 and 4).
          className={cn(
            '-mt-5 -mr-4 -ml-6 min-h-0 flex-1 scroll-py-2 overflow-x-hidden overflow-y-auto overscroll-contain pr-4 pb-6 pl-6',
            toolbar || headRow ? (cover ? 'pt-2' : 'pt-1') : 'pt-1',
          )}
        >
          <div
            ref={contentRef}
            className={cn(
              'relative flex flex-col gap-5',
              // Its width at once when a panel comes or goes, while the column eases (`panel.ts`).
              PAGE_KEEPS_WIDTH,
              fill ? 'h-full min-h-[560px]' : 'min-h-full',
            )}
          >
            {headCover.panel}
            {coverPanel}
            {/* Hidden, not gone, while photos are searched: closed, the page is as it was. */}
            <div className={searchingPhotos ? 'hidden' : 'contents'}>
              {/* The head has the menu's button: a conversation shown in the page (an area's chat,
                  a mail beside the list) brings none of its own. */}
              <SenderMenuContext.Provider value={null}>
                <PagePicks value={{ register: setListPicks, selection: items }}>
                  <HeadRowProvider value={headRow ? { slot: headSlot } : null}>
                    {children(items)}
                  </HeadRowProvider>
                </PagePicks>
              </SenderMenuContext.Provider>
              {selection.box}
            </div>
          </div>
        </div>

        {picked.menu}
        {pageMenuAt && (
          <ActionContextMenu
            label="Aktionen für diesen Ort"
            actions={pageActions}
            at={pageMenuAt}
            onClose={() => setPageMenuAt(null)}
          />
        )}
        {/* Over the page while files are dragged in from the desktop. */}
        <div
          aria-hidden
          className={cn(
            'pointer-events-none fixed inset-3 z-(--z-panel) flex items-center justify-center rounded-panel border-2 border-dashed border-fg',
            dragOver ? 'opacity-100' : 'opacity-0',
          )}
        >
          <span className="drop-glow absolute inset-0 rounded-panel" />
          <span className="glass relative rounded-chip px-4 py-2 text-body font-medium text-fg">
            Loslassen zum Hochladen nach „{target?.name}“
          </span>
        </div>
      </div>
    </CoverPhotoHeadContext.Provider>
  );
}
