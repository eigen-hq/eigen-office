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
  type ComponentProps,
  type CSSProperties,
  type Dispatch,
  type DragEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { useRowMenu } from '@/hooks/use-row-menu';
import {
  FadeSwitch,
  Fold,
  TabSlide,
  useFade,
  WITH_KEYBOARD,
  type TabPlace,
} from '@/components/motion';
import { createPortal } from 'react-dom';
import { useLocation, useSearchParams } from 'react-router';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb';
import { type CloudNode } from '@slider/shared';
import { selectionStyle } from '@/lib/accent';
import { APP_NAME } from '@/lib/app';
import { isTypingTarget } from '@/lib/dom';
import { CLOUD_FILE_PARAM, CLOUD_TODO_PARAM, routes } from '@/lib/routes';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { COVER_FADE, COVER_GLOW } from '@/lib/cover-fade';
import {
  HeadRowProvider,
  HeadStageProvider,
  UnderHeadProvider,
  type StageSize,
} from '@/lib/head-row';
import {
  PathEndProvider,
  PHONE_QUERY,
  SearchRowProvider,
  TabsEndProvider,
  useBarField,
  useBarOver,
} from '@/lib/path-end';
import { HistoryButtons } from './HistoryButtons';
import { PageBack } from './PageBack';
import { StatusBarGround } from './StatusBarGround';
import { isOnControl } from '@/lib/marquee-select';
import { useAccount } from '@/features/auth';
import { cn } from '@/lib/utils';
import { useHeadRide } from '@/hooks/use-head-ride';
import { CallControls, CallHeadPlace, useCallsOrNull } from '@/features/calls';
import { useMediaQuery } from '@/hooks/use-media-query';
import { SelectionBar, SelectionBarPlaceProvider } from '@/components/selection-bar';
import { useGridSelection } from '@/hooks/use-grid-selection';
import { useDayPart } from '@/hooks/use-day-part';
import { bannerUrl } from '@/lib/cover-banner';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { carriesNodes, NODES_DRAG } from '@/lib/cloud-drag';
import { useFilesInto, useRowDrop } from './CloudSidebar';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { useGiveWayToPanel, useRoomBesidePanel } from '../lib/panel';
import { tabTitle } from '../lib/tab-title';
import type { CloudItems } from './FileBrowser';
import { overlayOpen } from '@/lib/overlays';
import { ActionContextMenu, type MenuAction } from '@/components/action-menu';
import {
  FolderIcon,
  FolderSimplePlusIcon,
  InfoIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

export interface Crumb {
  label: string;
  to?: string;
  /** Where files and folders dragged onto it go, as onto the side bar's row – unset, nowhere. */
  into?: CloudTarget | undefined;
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
    <BreadcrumbLink
      href={to}
      // Ours: the drop's events – React Aria's link leaves them off its element.
      render={(props) => <a {...(props as ComponentProps<'a'>)} {...drop.handlers} />}
      className={cn('truncate', drop.over && 'text-foreground')}
    >
      {crumb.label}
    </BreadcrumbLink>
  );
}

export interface HeadCover {
  url: string;
  preset?: string | null;
}

interface CloudPageProps {
  /**
   * A picture over the head (a mailbox's, the user, 2026-12-19): it runs out into the page's
   * ground; `null`: none, its row still kept (a page that can have one); left out: no row for one.
   */
  cover?: HeadCover | null;
  /** What never has one (a mail): on a phone no row is kept for it. */
  neverCover?: boolean;
  /**
   * Which of its tabs shows: another one's page comes in from the side as the last one goes out
   * (`TabSlide`). Left out: a page without tabs over it.
   */
  tab?: TabPlace | undefined;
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
   * toolbar's place, as Dateien's toolbar. `if-needed`: often
   * there is none (a chat's topic) – no room is kept for it.
   */
  headRow?: boolean | 'if-needed';
  /**
   * On a phone the search floats over the bar at the lower edge, always open (`useBarField`; the
   * user, 2026-12-24) – folded it is a circle in it; `over`: it stays a row over it.
   */
  searchRow?: boolean | 'over';
  /** What can be picked on this page – in the order it is shown. */
  nodes: readonly CloudNode[];
  /** The areas shown among them as folders, by their keys (`areaKey`): picked too, one at a time. */
  areaKeys?: readonly string[] | undefined;
  /** Picked here instead of files: things that are not (the agents). */
  picks?: CloudPicks | undefined;
  /** Where dropped files and „Neuer Ordner“ go; `null`: nothing can be put here. */
  target?: CloudTarget | null;
  /** The folder or area (`areaKey`) open: „Info“ in the page's own menu shows its details. */
  info?: string | undefined;
  /**
   * The page's content is as high as the window leaves room, and its lists scroll inside
   * themselves (the start page) – otherwise everything under the header scrolls as one.
   */
  fill?: boolean;
  /**
   * What is picked from stands in a column at the page's left, over its whole height, as „Bereiche“'s
   * (Notizen, the user, 2026-12-25): the head and what is open are beside it.
   */
  column?: ((selection: CloudItems) => ReactNode) | undefined;
  children: (selection: CloudItems) => ReactNode;
}

/**
 * Things other than files picked on a page as files are – box, ⌘/Shift-click, ⌘A, Esc – with
 * their bar at the page's foot: their ids in the order shown (what a search leaves), what the
 * bar calls them, what can be done with those picked, and ⌫.
 */
export interface CloudPicks {
  ids: readonly string[];
  /** „Ausgewählte Agenten“. */
  label: string;
  actions: (ids: readonly string[]) => MenuAction[];
  /** „Löschen“ for ⌫: there only when every one picked is the caller's to delete – it asks. */
  remove: (ids: readonly string[]) => (() => void) | undefined;
}

const PagePicks = createContext<{
  register: Dispatch<SetStateAction<CloudPicks | null>>;
  selection: CloudItems;
} | null>(null);

/**
 * Things other than files picked as files are, set up by the list that shows them wherever it
 * stands in a `CloudPage` – the page needn't know them: box over empty space, ⌘/Shift-click, ⌘A,
 * Esc, ⌫, the bar and a right click on the picked. Give it what is shown (in its order) and what
 * can be done with it; make the list a GridList with `gridSelectionProps(selection, ids)` (its
 * items carry `SELECT_ID`). Null outside a `CloudPage` – the list shows as it is, unpicked (a click
 * opens).
 */
export function usePagePicks(picks: CloudPicks): CloudItems | null {
  const page = use(PagePicks);
  const register = page?.register;
  // Its actions see the list as it is now; only what is shown changes what the page picks from.
  const latest = useRef(picks);
  useLayoutEffect(() => {
    latest.current = picks;
  });
  const shown = `${picks.label}\n${picks.ids.join('\n')}`;
  useLayoutEffect(() => {
    if (!register) return;
    const { ids, label } = latest.current;
    const mine: CloudPicks = {
      ids,
      label,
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
 * what a list picks. The bar only from two on (the user, 2026-12-25): what can be done with one is
 * in its right click's menu. Each action lets go of the picks once done: what it
 * was about is done – but a delete only asks: the picks stay on „Abbrechen“ and leave the list
 * with what goes.
 */
function usePickedBar({
  label,
  count,
  actions,
  clear,
}: {
  label: string;
  count: number;
  actions: readonly MenuAction[];
  clear: () => void;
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
      count > 1 ? (
        <SelectionBar
          label={label}
          count={count}
          actions={done}
          onClear={clear}
          className="pointer-events-auto"
        />
      ) : null,
    menu:
      menuAt && count > 0 ? (
        <ActionContextMenu
          label={t('Aktionen für {{number}} ausgewählte Elemente', { number: count })}
          actions={done}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      ) : null,
    onSelectionMenu: setMenuAt,
  };
}

/**
 * A chat's or a mail's column on a `fill` page: down over the page's bottom room (24px) to 8px
 * above the window's foot, so its field stands as the side bar's and the dock's last button
 * (the user, 2026-12-17).
 */
export const FIELD_AT_FOOT = '-mb-4';
/**
 * A list that scrolls in itself on a `fill` page: down over the page's bottom room (24px) to the
 * window's foot – its rows roll away there, not over a strip (the user, 2026-12-19). On a phone
 * under its bar too, which floats over them (`--app-foot`); `LIST_FOOT_ROOM` ends them above it.
 */
export const LIST_AT_FOOT = '-mb-[calc(1.5rem+var(--app-foot))]';

/**
 * Its scroller's end: room below the last row – scrolled down, it ends where the side bar's
 * lowest button does, 8px over the window's foot (the user, 2026-12-19) – over the bar of what is
 * picked while that floats there (`--picked-foot`).
 */
export const LIST_FOOT_ROOM = 'pb-[calc(0.5rem+var(--app-foot)+var(--picked-foot,0px))]';

/** Our banners carry their motif in the upper half: a wide, flat head cuts them at the foot, not at the top. */
const BANNER_POSITION = 'object-[50%_25%]';

/** Over a picture's top edge the ground behind the status bar runs into it (`CoverLayers`' `ground`). */
const COVER_GROUND =
  'linear-gradient(to bottom, black var(--page-top), transparent calc(var(--page-top) * 1.25))';

/**
 * A cover's picture over its own glow (`COVER_FADE`, `COVER_GLOW`). Neither mask repeats: where a row
 * ends within a pixel, the next one's top drew the picture there again – a thin line under the row.
 */
function CoverLayers({
  url,
  position,
  ground = false,
  className,
  style,
}: {
  url: string;
  /** Which part stays where the head is flatter than the picture (`object-*`) – none: its middle. */
  position?: string;
  /**
   * Its ground goes on over it, behind an iPhone's status bar (`--page-top`): the picture's first
   * pixels drawn out upwards – what it shows stays below the clock (the user, 2026-12-23).
   */
  ground?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={cn('absolute inset-0', className)} style={style}>
      <img
        src={url}
        alt=""
        draggable={false}
        className={cn(
          'absolute inset-0 size-full scale-110 mask-no-repeat object-cover blur-2xl brightness-125 saturate-150 dark:brightness-75',
          position,
        )}
        style={{ maskImage: COVER_GLOW }}
      />
      <img
        src={url}
        alt=""
        draggable={false}
        className={cn('absolute inset-0 size-full mask-no-repeat object-cover', position)}
        style={{ maskImage: COVER_FADE }}
      />
      {ground && (
        <div
          className="absolute inset-x-0 -top-(--page-top) bottom-0 bar-beside:hidden"
          style={{ maskImage: COVER_GROUND }}
        >
          {/* Blurred once drawn out, past every edge: no light rim, no streaks. */}
          <div className="absolute -inset-x-12 -top-12 bottom-0 blur-xl">
            <img
              src={url}
              alt=""
              draggable={false}
              className={cn(
                'h-[calc(100%-var(--page-top)-3rem)] w-full origin-top scale-y-2000 object-cover',
                position,
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A head's picture as the head draws it – one of the app's banners in the light of the hour,
 * crossing with the theme, or one's own – running out at its foot. Also small, in an area's row
 * („Gemeinschaft“, the user, 2026-12-21).
 */
export function CoverPicture({
  cover,
  ground = false,
}: {
  cover: HeadCover;
  /** Over a page: its ground also behind a phone's status bar (`CoverLayers`). */
  ground?: boolean;
}) {
  const dayPart = useDayPart();
  // Überblenden as everywhere (`useFade`): light and dark crossing with the theme.
  const fade = useFade();
  return cover.preset ? (
    // One of the app's banners: its light and its dark picture, one over the other,
    // crossing with the theme (the user, 2026-12-20).
    <>
      <CoverLayers
        url={bannerUrl(cover.preset, 'hell', dayPart)}
        position={BANNER_POSITION}
        ground={ground}
        className={cn('opacity-100 dark:opacity-0', fade.className)}
        style={fade.style}
      />
      <CoverLayers
        url={bannerUrl(cover.preset, 'dunkel', dayPart)}
        position={BANNER_POSITION}
        ground={ground}
        className={cn('opacity-0 dark:opacity-100', fade.className)}
        style={fade.style}
      />
    </>
  ) : (
    <CoverLayers url={cover.url} ground={ground} />
  );
}

/**
 * A head with a picture has all its buttons in the full ink, in its first row and beside the tabs
 * (the user, 2026-12-25) – that is enough: no ground, shadow or blur behind them (tried and taken
 * out, the blur had a hard edge under a phone's status bar).
 */
const COVER_INK = '[--head-ink:var(--foreground)]';

/**
 * A phone's head measured as its tab changes, before anything in it reads where it stands (drawn before
 * the head, its effect runs first): the next tab's column names may be higher, and the line under the
 * tabs went to its new place from as far above or below.
 */
function HeadMeasured({ at, measure }: { at: string; measure: () => void }) {
  useLayoutEffect(measure, [at, measure]);
  return null;
}

/**
 * One page of Cloud: its header, and around its list everything lists share – picking several
 * (⌘/Shift-click, ⌘A, a dragged box) with their actions in a bar floating at the foot (the user,
 * 2026-12-25), ⌫ to delete, a right click on empty space, and files dragged in from the desktop.
 */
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
  searchRow = false,
  nodes,
  areaKeys,
  picks: ownPicks,
  target = null,
  info,
  fill = false,
  cover = null,
  neverCover = false,
  tab,
  column,
  children,
}: CloudPageProps) {
  const ui = useCloud();
  const barField = useBarField();
  const barOver = useBarOver();
  const [tabsEnd, setTabsEnd] = useState<HTMLElement | null>(null);
  // Where the page's own first row goes (`headRow`).
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null);
  const [pathEnd, setPathEnd] = useState<HTMLElement | null>(null);
  // A list's column with something open beside it: the bar of what is picked stands under it.
  const [barPlace, setBarPlace] = useState<HTMLElement | null>(null);
  // What a list in the page picks for itself (`usePagePicks`) – where the page names none and
  // picks no files of its own.
  const [listPicks, setListPicks] = useState<CloudPicks | null>(null);
  const picks = ownPicks ?? (nodes.length === 0 ? listPicks : null) ?? undefined;
  const { user } = useAccount();
  // The window never scrolls: header, tabs and side bar stay, the content scrolls under them.
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  // Picked on React Aria's GridLists (`useGridSelection`): files, or what a list picks instead
  // (`picks`: agents, to-dos, mails, drafts).
  const fileIds = useMemo(() => nodes.map((node) => node.id), [nodes]);
  const selection = useGridSelection(
    picks ? picks.ids : fileIds,
    column ? columnRef : contentRef,
    scrollRef,
    picks ? undefined : areaKeys,
  );
  const selected = nodes.filter((node) => selection.selected.has(node.id));
  // How many are picked – files, or what the page picks instead.
  const count = picks ? selection.selectedIds.length : selected.length;
  // The file whose „Info“ (or the to-do whose details) stands beside: picked, it is the selection –
  // emptied by Esc, that goes too. A click beside the items or another page lets go of the
  // pick only: the panel closes by ✕ or Esc alone (`useKeptPanel`); a file deleted takes its own
  // (`Preview`).
  const [params, setParams] = useSearchParams();
  const shownId = params.get(CLOUD_FILE_PARAM) ?? params.get(CLOUD_TODO_PARAM);
  const before = useRef<ReadonlySet<string>>(new Set());
  const shownBefore = useRef(shownId);
  // What was picked when the selection was emptied beside open details, and when – those follow a
  // pick, and the address may a moment later. None open: an „Info“ right after is asked for.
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
    else if (
      before.current.size > 0 &&
      (shownId || shownBefore.current) &&
      Date.now() - escAt.current < 500
    )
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
  const onDetailsGone = useEffectEvent((was: string) => {
    if (selection.selected.size === 1 && selection.selected.has(was)) selection.clear();
  });
  useEffect(() => {
    const was = shownBefore.current;
    shownBefore.current = shownId;
    if (was && !shownId) onDetailsGone(was);
  }, [shownId]);
  const pageMenu = useRowMenu({ unless: isOnControl });
  const [dragOver, setDragOver] = useState(false);

  // What is new or pasted goes where this page is.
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
      // Into the trash at once; for good it is asked first. The picks leave with what goes.
      if (selected[0]?.deleted) ui.purge(selected);
      else ui.trash(selected);
    }
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Floating at the page's foot; what does not fit beside the details goes behind its „…“.
  const picked = usePickedBar({
    label: picks?.label ?? t('Ausgewählte Dateien'),
    count,
    actions: picks ? picks.actions(selection.selectedIds) : ui.actionsFor(selected),
    clear: selection.clear,
  });
  const { selected: pickedSet, select, pickOne, pickAcross, clear } = selection;
  const { onSelectionMenu } = picked;
  const items = useMemo<CloudItems>(
    () => ({ selected: pickedSet, select, pickOne, pickAcross, clear, onSelectionMenu }),
    [pickedSet, select, pickOne, pickAcross, clear, onSelectionMenu],
  );
  const pagePicks = useMemo(() => ({ register: setListPicks, selection: items }), [items]);
  // Kept while only the page's own state changes (its list telling what is picked from as it comes):
  // a long list is not drawn a second time for it.
  const content = useMemo(() => children(items), [children, items]);
  const pageActions: MenuAction[] = [
    ...(target
      ? [
          { label: t('Neuer Ordner'), icon: <FolderIcon />, onSelect: () => ui.newFolder(target) },
          {
            label: t('Dateien hochladen …'),
            icon: <UploadSimpleIcon />,
            onSelect: () => ui.pickAndUpload(target),
          },
          {
            label: t('Ordner hochladen …'),
            icon: <FolderSimplePlusIcon />,
            onSelect: () => ui.pickAndUpload(target, true),
          },
        ]
      : []),
    ...(info
      ? [
          {
            label: t('Info'),
            icon: <InfoIcon />,
            divider: !!target,
            onSelect: () => ui.openFile(info),
          },
        ]
      : []),
  ];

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

  // A page that can have a picture (`cover`): its path and its actions in the head's first row,
  // over the picture's top; a row of the picture alone; its title under it, on the tools – as
  // high with a picture or without (the user, 2026-12-20).
  const coverPage = cover !== undefined;
  // Beside a side panel the head's buttons move left, the picture and the page stay.
  const giveWay = useGiveWayToPanel();
  const room = useRoomBesidePanel();
  const tabsUnderTitle = subtitle != null && typeof subtitle !== 'string';
  // A picture's page with tabs under its title (an area's): its search at the tabs' end, as Post's
  // in its folders' row (the user, 2026-12-21) – the path row keeps the actions alone. On a phone
  // every page has it in the path row, beside its other tools (`PageTools`).
  const phone = useMediaQuery(PHONE_QUERY);
  const searchInTabs = coverPage && tabsUnderTitle && !phone;
  // Over a phone's bar the head has no path row, and no button at its left: back leads the bar alone
  // (the user, 2026-12-26). In its first row are the page's buttons, at the right; the title stands
  // in the third, on the picture, and goes up beside them with the list (`useHeadRide`). An area's stands
  // in the second and stays: its tabs scroll each for themselves, and the head would change its height
  // from one to the next.
  const overBar = useMediaQuery(NARROW_QUERY) && phone;
  const { pathname } = useLocation();
  const headStays = pathname.startsWith(routes.cloudArea(ui.workspace.id, ''));
  const rides = overBar && !headStays;
  const headAt = [pathname, tab?.of, ...(tab?.at ?? [])].join('|');
  const {
    page: pageRef,
    home: headHome,
    host: headHost,
    measure: measureHead,
  } = useHeadRide(rides, headAt);
  // What stands in the head's place for a while (`OnHeadStage`).
  const [stageSlot, setStageSlot] = useState<HTMLElement | null>(null);
  const [stageSize, setStageSize] = useState<StageSize | null>(null);
  const [stageStands, setStageStands] = useState(false);
  if (stageSize && !stageStands) setStageStands(true);
  const stageFade = useFade();
  // The call of this conversation stands there too, on all of an area's pages (the user, 2026-12-31) –
  // over the tabs, which stay, its buttons at their end: a call goes on for long. The camera has the head before it.
  const call = useCallsOrNull()?.docked;
  const callHere =
    coverPage &&
    !phone &&
    !!call &&
    (tab?.of === `chat/${call.channelId}` ||
      (call.areaId !== null && tab?.of === `bereich/${call.areaId}`));
  const headTaken = stageSize !== null || callHere;
  // The head does not go back for it: what stood on the stage goes at once.
  if (callHere && !stageSize && stageStands) setStageStands(false);
  const stage = useMemo(
    () => ({ slot: stageSlot, standing: stageStands, show: setStageSize }),
    [stageSlot, stageStands],
  );
  // What the page keeps between its head and its list (`UnderHead`): in the head, it sticks with it.
  const [underHead] = useState(() => {
    const element = document.createElement('div');
    // Its columns are as many as fit the head (`@container`), as in the list they stand over.
    element.className = '@container flex flex-col gap-3 pt-1 empty:hidden';
    return element;
  });
  const underHeadPlace = useCallback(
    (place: HTMLElement | null) => {
      place?.append(underHead);
      measureHead();
    },
    [underHead, measureHead],
  );
  const searchSlot = (
    <div
      ref={setPathEnd}
      className={cn(
        'flex flex-1 items-center justify-end gap-2 pl-8 max-sm:gap-1 max-sm:pl-2',
        // Beside the tabs never narrower than its buttons: too little room, and the tabs scroll.
        !searchInTabs && 'min-w-0',
      )}
    />
  );
  // As high as a button (`Hochladen`): the actions beside never push the title down.
  const heading = (
    <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
      {/* As high as the title's words (28px), on its line. */}
      {lead}
      {/* Words stand right of the title, on its line; under
          it only where the window is too narrow. */}
      <hgroup
        className={cn(
          'flex min-w-0 items-baseline gap-x-3 gap-y-1',
          // One row, as high at every width: the list under it counts on that (`head-room`).
          !rides && 'flex-wrap',
        )}
      >
        <h1 className="-m-1 min-w-0 truncate p-1 text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {typeof subtitle === 'string' && (
          <p className="min-w-0 truncate text-sm text-muted-foreground">{subtitle}</p>
        )}
      </hgroup>
    </div>
  );
  const tabsRow = subtitle && (
    <div className="flex min-w-0 items-center pointer-coarse:min-h-9">
      <div className="grid min-w-0 flex-1 grid-cols-1">{subtitle}</div>
      {/* What the tabs' menu fills (`TabsEnd`), under the head's last button. */}
      {phone && <div ref={setTabsEnd} className="flex shrink-0 pr-1.5 pl-2 empty:hidden" />}
    </div>
  );
  // As wide as they are, the title ends before them.
  const headButtonsRef = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const page = element.closest<HTMLElement>('[data-head-rides]');
    const measure = () => page?.style.setProperty('--head-buttons', `${element.offsetWidth}px`);
    measure();
    const sized = new ResizeObserver(measure);
    sized.observe(element, { box: 'border-box' });
    return () => sized.disconnect();
  }, []);
  const headButtons = (
    <>
      <div ref={setPathEnd} className="flex items-center gap-1 empty:hidden" />
      {actions}
    </>
  );
  const phoneHead = (
    <header
      className={cn(
        // One element for each part, wherever it stands: moved to another row, a field in it (a
        // name being typed) keeps the focus.
        'relative grid',
        // A mail's words start at the edge, its title over them.
        !neverCover && 'pl-2.5',
        rides
          ? 'grid-cols-[minmax(0,1fr)_var(--head-buttons,0px)]'
          : 'grid-cols-[minmax(0,1fr)_auto]',
        coverPage ? 'mt-1.5' : 'mt-1',
      )}
    >
      <PageBack crumbs={crumbs} barOnly />
      <div className="col-start-2 row-start-1 flex min-h-9 items-center gap-1 pr-1.5 pl-2">
        {/* They stay as the head goes up: over it, not in it (`page-head` below). */}
        {!rides && headButtons}
      </div>
      {!headStays && !neverCover && (
        <div aria-hidden className="col-span-full row-start-2 mt-1 h-9" />
      )}
      <div
        className={cn(
          'row-start-3 mt-1 min-w-0',
          // Left of the buttons it goes up beside, from the start: no other width on the way.
          rides ? 'col-start-1' : 'col-span-full',
        )}
      >
        {heading}
      </div>
      {tabsUnderTitle && <div className="col-span-full row-start-4 mt-1 min-w-0">{tabsRow}</div>}
    </header>
  );
  const header = (
    <header
      style={giveWay.style}
      className={cn(
        // On a phone one line: the tabs scroll beside the title, the actions keep their icons.
        'flex shrink-0 flex-wrap items-start justify-between gap-x-6 gap-y-3 max-sm:flex-nowrap max-sm:items-center max-sm:gap-x-3',
        giveWay.className,
        // Its words 10px in, as what stands in the field under them and the lists' marks.
        'pl-2.5',
      )}
    >
      <div className={cn('flex min-w-0 flex-col gap-1 max-sm:flex-1', searchInTabs && 'flex-1')}>
        <div>
          <div
            inert={headTaken}
            style={stageFade.style}
            className={cn(stageFade.className, headTaken && 'opacity-0')}
          >
            {heading}
          </div>
          {/* The head grows to eight rows, then twelve – as far as a low window leaves its field. */}
          <Fold open={headTaken} onClosed={() => setStageStands(false)}>
            <div className="h-[clamp(3rem,calc(100dvh-31.25rem),9rem)]" />
          </Fold>
          <Fold open={stageSize === 'tall'}>
            <div className="h-[clamp(0rem,calc(100dvh-40.25rem),9rem)]" />
          </Fold>
        </div>
        {/* Anything but words (an agent's chat tabs) stands under the title, as it is. */}
        <div
          inert={stageSize !== null}
          style={stageFade.style}
          className={cn('empty:hidden', stageFade.className, stageSize !== null && 'opacity-0')}
        >
          {typeof subtitle === 'string' ? null : searchInTabs ? (
            <div className="flex min-w-0 items-center pointer-coarse:min-h-9">
              {subtitle}
              {searchSlot}
              {callHere && !stageSize && <CallControls className="pr-1.5 pl-2" />}
            </div>
          ) : (
            tabsRow
          )}
        </div>
      </div>
      {/* Pushed to the right also where a long title wraps them onto a line of their own. */}
      {actions && !coverPage && (
        <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </header>
  );
  // The path, in the row under the title – level with the side bar's fold button and search, so
  // the toolbar under it stands on „Aktuell“. There without a path too: the toolbar never moves –
  // then a bare row, no empty „Pfad“ for screen readers.
  // „Zurück“ and „Vor“ before it (`HistoryButtons`), then shadcn's breadcrumb, on one line – in a
  // computer's window as narrow as a phone a button back in their place (`PageBack`).
  const path = (
    <div
      style={giveWay.style}
      className={cn(
        // The side bar's fold row's height and place (44–76): its words in that row's middle.
        'group/path flex h-8 pointer-coarse:h-9 min-w-0 shrink-0 items-center',
        // The first button's sign over the title's first letter (10px in).
        'pl-0.5',
        // On a phone the page's tools stand here: clear of the picture's edge and round.
        'max-sm:pr-1.5',
        // No side bar beside it to stand level with, but a picture to the screen's edges.
        coverPage && 'bar-over:mt-1.5',
        !coverPage && 'mt-1',
        giveWay.className,
      )}
    >
      {phone ? (
        // The open search takes its room.
        <div className="flex shrink-0 group-has-[search[data-open]]/path:hidden">
          <PageBack crumbs={crumbs} />
        </div>
      ) : (
        <div
          className={cn(
            'flex min-w-0 items-center gap-2',
            // The path's grey words in the full ink too (`COVER_INK`).
            cover && '[--muted-foreground:var(--foreground)]',
          )}
        >
          <HistoryButtons />
          {crumbs?.length ? (
            <Breadcrumb aria-label={t('Pfad')} className="min-w-0">
              <BreadcrumbList className="flex-nowrap">
                {crumbs.map((crumb, index) => (
                  <BreadcrumbItem key={index} id={index} className="min-w-0">
                    {crumb.to ? (
                      <CrumbLink crumb={crumb} to={crumb.to} />
                    ) : (
                      <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                    )}
                  </BreadcrumbItem>
                ))}
              </BreadcrumbList>
            </Breadcrumb>
          ) : null}
        </div>
      )}
      {/* The page's search, at the row's end (`ViewSearch`, `usePathEnd`): open, it grows into
          all the room the breadcrumbs leave, a row's height (32px) apart from them. */}
      {searchInTabs ? <div className="flex-1" /> : searchSlot}
      {coverPage && actions && (
        <div className="ml-2 flex shrink-0 items-center gap-2 max-sm:ml-1 max-sm:group-has-[search[data-open]]/path:hidden">
          {actions}
        </div>
      )}
    </div>
  );
  // Its filters level with the side bar's „Aktuell“: the title's row stands on the app's, the path on
  // the fold button's. Without a toolbar the page's own first row (a field, a choice, a list) stands
  // there (the scroll's room above, below).
  const tools = (toolbar || headRow) && (
    <div
      {...{ [WITH_KEYBOARD]: '' }}
      style={giveWay.style}
      className={cn(
        // Not the page's own row: on a phone it may be empty (a chat's actions stand beside the
        // bar) and takes no room then.
        'mt-1 flex shrink-0 flex-col gap-3 pointer-coarse:*:not-data-head-slot:min-h-9',
        // Nor its margin: what is under it stood 4px off the side bar's rows.
        !toolbar && headRow === 'if-needed' && 'not-has-[[data-head-slot]>:not(:empty)]:mt-0',
        giveWay.className,
      )}
    >
      {toolbar}
      {/* As high as a row of controls while its page is still on its way (a chat before
              its channels came): the head never grows by it a moment later. */}
      {headRow && (
        <div
          ref={setHeadSlot}
          data-head-slot=""
          className={cn(
            'flex min-w-0 flex-col gap-3 pointer-coarse:*:min-h-9',
            headRow !== 'if-needed' && 'sm:min-h-8 sm:pointer-coarse:min-h-9',
          )}
        />
      )}
    </div>
  );

  const headParts = (
    <>
      <div className="relative isolate flex flex-col">
        {/* Its picture (`cover`): one row more above the head's own, running out into the
              page's ground towards its tools – the head's words and buttons stand on the page's
              own colours, in light and dark alike (the user, 2026-12-20). There without one too:
              the last page's fades out in it, the next one's in (the user, 2026-12-25). */}
        <div
          aria-hidden
          {...{ [WITH_KEYBOARD]: 'height' }}
          // On a phone to the screen's edges, no corners cut (the user, 2026-12-23).
          className={cn(
            'pointer-events-none absolute -inset-x-2 -top-(--page-top) bottom-0 -z-10 bar-beside:inset-x-0 bar-beside:top-0 bar-beside:rounded-t-lg',
            !rides && 'overflow-hidden',
          )}
        >
          <FadeSwitch at={cover ? (cover.preset ?? cover.url) : ''}>
            {cover && (
              <div className="absolute inset-x-0 top-(--page-top) bottom-0 bar-beside:top-0">
                {/* Cut off here in a head that stands in its list: the ground drawn out of the picture
                    would make the list longer. What goes on over it as the list is pulled down is not. */}
                <div className="absolute inset-x-0 -top-(--page-top) bottom-0 overflow-hidden bar-beside:top-0">
                  <div className="absolute inset-x-0 top-(--page-top) bottom-0 bar-beside:top-0">
                    <CoverPicture cover={cover} ground />
                  </div>
                </div>
                <StatusBarGround cover={cover} />
              </div>
            )}
          </FadeSwitch>
        </div>
        {overBar ? (
          phoneHead
        ) : coverPage ? (
          <>
            {/* Out of sight while something is on the stage (`OnHeadStage`) or a call is here, their
                room kept. */}
            <div
              inert={headTaken}
              style={stageFade.style}
              className={cn('flex flex-col', stageFade.className, headTaken && 'opacity-0')}
            >
              {path}
              {/* Over a small tablet's keyboard the head is its two rows of words alone: the room
                      is the page's. */}
              <div
                aria-hidden
                className="mt-1 h-8 pointer-coarse:h-9 shrink-0 bar-over:in-data-keyboard:hidden"
              />
            </div>
            <div {...{ [WITH_KEYBOARD]: '' }} className="mt-1 flex flex-col">
              {header}
            </div>
            {callHere && !stageSize && (
              <div
                style={giveWay.style}
                className={cn(
                  'pointer-events-none absolute inset-x-0 top-0 bottom-9 flex flex-col pointer-coarse:bottom-10',
                  giveWay.className,
                )}
              >
                <CallHeadPlace className="min-h-0 flex-1" />
              </div>
            )}
            <div
              style={giveWay.style}
              className={cn(
                'absolute inset-0',
                giveWay.className,
                stageSize === null && 'pointer-events-none',
              )}
            >
              <div
                ref={setStageSlot}
                style={stageFade.style}
                className={cn(
                  'relative size-full overflow-clip rounded-t-lg [container-type:size]',
                  stageFade.className,
                  stageSize === null && 'opacity-0',
                )}
              />
            </div>
          </>
        ) : (
          <>
            {header}
            {path}
          </>
        )}
        {!tabsUnderTitle && tools}
      </div>
      {/* Tabs under the title (an area's views): the picture ends under them, as under
              Post's tabs – the page's own tools stand below it, on the page's ground. */}
      {tabsUnderTitle && tools}
    </>
  );

  return (
    <PathEndProvider value={pathEnd}>
      <SearchRowProvider
        value={searchRow && phone ? (searchRow === 'over' ? barOver : barField) : null}
      >
        <TabsEndProvider value={phone && tabsUnderTitle ? { slot: tabsEnd } : null}>
          <div
            ref={pageRef}
            // As high as the window leaves under the column's 8px and over the phone's bar.
            className={cn(
              'relative flex h-[calc(100dvh-var(--app-foot)-var(--page-top))]',
              !column && 'flex-col gap-5',
              // The room the bar of what is picked takes: what scrolls under it ends above it.
              picked.bar && '[--picked-foot:2.75rem]',
            )}
            // An empty list's picture stands at the same height on every page (`Empty`).
            data-empty-frame=""
            // Without a row for a picture: the title goes up by one (index.css).
            {...(rides && { 'data-head-rides': neverCover ? 'row' : '' })}
            style={selectionStyle(user.color)}
            onMouseDown={selection.onMouseDown}
            {...(pageActions.length > 0 && pageMenu.groundProps)}
            {...drop}
          >
            <title>{tabTitle(docTitle, ui.workspace.name, APP_NAME)}</title>
            {column && (
              <SelectionBarPlaceProvider value={setBarPlace}>
                <div ref={columnRef} className="relative flex shrink-0">
                  {column(items)}
                  {selection.box}
                </div>
              </SelectionBarPlaceProvider>
            )}
            <div className={column ? 'flex min-w-0 flex-1 flex-col gap-5' : 'contents'}>
              <div
                className={cn(
                  'page-head flex shrink-0 flex-col',
                  cover && COVER_INK,
                  // Over the head in its list (`useHeadRide`): its buttons alone, a finger beside them is on
                  // the list.
                  rides && 'pointer-events-none relative z-20',
                )}
              >
                {rides ? (
                  <>
                    <HeadMeasured at={headAt} measure={measureHead} />
                    <div ref={headHome} className="flex h-(--head-height) flex-col justify-end" />
                    <div
                      ref={headButtonsRef}
                      className={cn(
                        'pointer-events-auto absolute right-0 z-20 flex min-h-9 items-center gap-1 pr-1.5 pl-2',
                        coverPage ? 'top-1.5' : 'top-1',
                      )}
                    >
                      {headButtons}
                    </div>
                    {createPortal(
                      <div className={cn('page-head isolate flex flex-col', cover && COVER_INK)}>
                        {/* The list goes by under it. */}
                        <div
                          aria-hidden
                          data-head-ground=""
                          className="absolute -inset-x-2 -top-(--page-top) bottom-0 -z-10 bg-background"
                        />
                        {headParts}
                        <div ref={underHeadPlace} className="contents" />
                      </div>,
                      headHost,
                    )}
                  </>
                ) : (
                  headParts
                )}
              </div>
              <div
                ref={scrollRef}
                data-page-scroll=""
                // Room around, so a focus ring, a card that grows or a floating field's shadow (the
                // agents' order field) is not cut: up to the title above, towards the side bar, and as
                // far right as the layout's padding goes (`CloudLayout`: 8px) – to the
                // window's edge and no further, or its scroll bar is cut off there. What Tab scrolls to
                // keeps its ring's room.
                // The bar's rows are 36px (32 and 4 between): without a toolbar 4px above, so the first
                // row is level with the side bar's „Aktuell“; under one 4px, its first row level with the
                // bar's next (as „Agenten“ under „Aktuell“).
                // Beside a side panel it goes sideways too (`useRoomBesidePanel`), also from over what
                // scrolls in it – gone sideways it ends at the page's left edge: in that room to the
                // left its cards lay over the side bar (the user, 2026-12-27).
                onScroll={({ currentTarget }) =>
                  currentTarget.toggleAttribute('data-aside', currentTarget.scrollLeft > 0)
                }
                className={cn(
                  'data-aside:[clip-path:inset(0_0_0_1.5rem)]',
                  // Up behind a phone's head (`head-room`): it cuts off what scrolls in it, too.
                  'mt-[calc(-1.25rem-var(--head-room))] pt-[calc(0.25rem+var(--head-room))]',
                  !fill && 'head-list',
                  '-mr-2 -ml-6 -mb-(--app-foot) min-h-0 flex-1 scroll-pt-2 scroll-pb-[calc(0.5rem+var(--app-foot)+var(--picked-foot,0px))] overflow-x-hidden overflow-y-auto overscroll-contain pr-2 pl-6 beside-panel:overflow-x-auto beside-panel:**:overscroll-x-auto',
                  // A `fill` page keeps its height: its lists end above the bar themselves (`LIST_FOOT_ROOM`).
                  fill
                    ? 'pb-[calc(1.5rem+var(--app-foot))]'
                    : 'pb-[calc(1.5rem+var(--app-foot)+var(--picked-foot,0px))]',
                )}
              >
                <div
                  ref={contentRef}
                  {...{ [WITH_KEYBOARD]: '' }}
                  // A `fill` page is as high as the window leaves it – a low one too, or a chat's field
                  // would stand under its edge; its columns scroll in themselves. A phone has less, a small
                  // one or over its keyboard, and the field stays in sight over the bar.
                  className={cn(
                    'relative flex flex-col gap-5',
                    fill
                      ? 'h-full min-h-80 in-data-keyboard:min-h-0 bar-over:min-h-0'
                      : 'min-h-full',
                  )}
                >
                  <PagePicks value={pagePicks}>
                    <UnderHeadProvider value={rides ? underHead : null}>
                      <HeadStageProvider value={coverPage && !phone ? stage : null}>
                        <HeadRowProvider value={headRow ? { slot: headSlot } : null}>
                          <SelectionBarPlaceProvider value={setBarPlace}>
                            {tab ? (
                              <TabSlide
                                tab={tab}
                                fill={fill}
                                className={cn('gap-5', fill && 'head-room')}
                              >
                                {content}
                              </TabSlide>
                            ) : (
                              content
                            )}
                          </SelectionBarPlaceProvider>
                        </HeadRowProvider>
                      </HeadStageProvider>
                    </UnderHeadProvider>
                  </PagePicks>
                  {!column && selection.box}
                  {/* Beside a side panel the page scrolls sideways, out from under it. */}
                  <div aria-hidden {...room} />
                </div>
              </div>
            </div>

            {/* Its buttons level with the side bar's lowest one; clear of a side panel, as the head. */}
            {picked.bar && barPlace && createPortal(picked.bar, barPlace)}
            {picked.bar && !barPlace && (
              <div
                style={giveWay.style}
                className={cn(
                  'pointer-events-none absolute inset-x-0 bottom-1 z-20 flex justify-center',
                  giveWay.className,
                )}
              >
                {picked.bar}
              </div>
            )}
            {picked.menu}
            {pageMenu.at && (
              <ActionContextMenu
                label={t('Aktionen für diesen Ort')}
                actions={pageActions}
                at={pageMenu.at}
                onClose={pageMenu.close}
              />
            )}
            {/* Over the page while files are dragged in from the desktop. */}
            <div
              aria-hidden
              className={cn(
                'pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-foreground',
                dragOver ? 'opacity-100' : 'opacity-0',
              )}
            >
              <span className="rounded-md bg-popover px-4 py-2 text-sm font-medium text-popover-foreground shadow-md">
                {t('Loslassen zum Hochladen nach „{{name}}“', { name: target?.name })}
              </span>
            </div>
          </div>
        </TabsEndProvider>
      </SearchRowProvider>
    </PathEndProvider>
  );
}
