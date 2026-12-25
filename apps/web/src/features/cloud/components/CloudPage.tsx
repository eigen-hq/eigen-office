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
  type MouseEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  FadeSwitch,
  TabSlide,
  useFade,
  useStepAside,
  WITH_KEYBOARD,
  type TabPlace,
} from '@/components/motion';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';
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
import { CLOUD_FILE_PARAM, CLOUD_TODO_PARAM } from '@/lib/routes';
import { hereLink, useCallHere } from '@/lib/call-here';
import { HeadRowProvider } from '@/lib/head-row';
import {
  PathEndProvider,
  PHONE_QUERY,
  SearchRowProvider,
  TabsEndProvider,
  useBarField,
} from '@/lib/path-end';
import { HistoryButtons } from './HistoryButtons';
import { PageBack } from './PageBack';
import { StatusBarGround } from './StatusBarGround';
import { isOnControl } from '@/lib/marquee-select';
import { useAccount } from '@/features/auth';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { SelectionBar, SelectionBarPlaceProvider } from '@/components/selection-bar';
import { useGridSelection } from '@/hooks/use-grid-selection';
import { useDayPart } from '@/hooks/use-day-part';
import { bannerUrl } from '@/lib/cover-banner';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { carriesNodes, NODES_DRAG } from '../lib/drag';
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
  SparkleIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react';

export interface Crumb {
  label: string;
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
  const labels = (crumbs ?? []).map((crumb) => crumb.label);
  // An area's tab is named by the area, which stands in its path already.
  const path = (labels.includes(docTitle) ? labels : [...labels, docTitle])
    .filter((label, index, all) => label !== all[index - 1])
    .join(' > ');
  const link = (node: CloudNode) =>
    hereLink(node.kind === 'folder' ? 'folder' : 'file', node.id, node.name);
  const lines = [
    `${APP_NAME}: ${path}${target?.parentId ? ` (${hereLink('folder', target.parentId, target.name)})` : ''}`,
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

interface CloudPageProps {
  /**
   * A picture over the head (a mailbox's, the user, 2026-12-19) – `dark`, its tone, is not
   * used here: the picture runs out into the page's ground; `null`: none, its row still kept
   * (a page that can have one); left out: no row for one.
   */
  cover?: { url: string; dark: boolean | null; preset?: string | null } | null;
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
   * user, 2026-12-24).
   */
  searchRow?: boolean;
  /** What can be picked on this page – in the order it is shown. */
  nodes: readonly CloudNode[];
  /** The areas shown among them as folders, by their keys (`AREA_KEY`): picked too, one at a time. */
  areaKeys?: readonly string[] | undefined;
  /** Picked here instead of files: things that are not (the agents). */
  picks?: CloudPicks | undefined;
  /** Where dropped files and „Neuer Ordner“ go; `null`: nothing can be put here. */
  target?: CloudTarget | null;
  /**
   * The page's content is as high as the window leaves room, and its lists scroll inside
   * themselves (the start page) – otherwise everything under the header scrolls as one.
   */
  fill?: boolean;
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
 * (⌘/Shift-click, ⌘A, a dragged box) with their actions in a bar floating at the foot (the user,
 * 2026-12-25), ⌫ to delete, a right click on empty space, and files dragged in from the desktop.
 */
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

/** Eased stops from fully there (`from`%) to gone (`to`%), as a mask: smooth-step, no hard edge. */
const easedFade = (from: number, to: number) =>
  `linear-gradient(to bottom, ${[
    [0, 1],
    [0, 1],
    [0.17, 0.9],
    [0.34, 0.7],
    [0.5, 0.45],
    [0.67, 0.22],
    [0.84, 0.07],
    [1, 0],
  ]
    .map(
      ([at, alpha], index) =>
        `rgb(0 0 0 / ${alpha}) ${index === 0 ? 0 : from + at! * (to - from)}%`,
    )
    .join(', ')})`;

/**
 * The cover runs out at the bottom not by fading to white over it but by its own colours turning
 * light: the picture itself gives way early (`COVER_FADE`) to a blurred, brighter, more saturated
 * copy of it (`COVER_GLOW`, its glow), which then runs into the page's ground – the colours pale
 * towards white instead of greying (the user, 2026-12-20). In the dark the glow darkens instead.
 */
const COVER_FADE = easedFade(20, 80);
const COVER_GLOW = easedFade(45, 100);

/** Our banners carry their motif in the upper half: a wide, flat head cuts them at the foot, not at the top. */
const BANNER_POSITION = 'object-[50%_25%]';

/** Over a picture's top edge the ground behind the status bar runs into it (`CoverLayers`' `ground`). */
const COVER_GROUND =
  'linear-gradient(to bottom, black var(--page-top), transparent calc(var(--page-top) * 1.25))';

/** A cover's picture over its own glow (`COVER_FADE`, `COVER_GLOW`). */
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
          'absolute inset-0 size-full scale-110 object-cover blur-2xl brightness-125 saturate-150 dark:brightness-75',
          position,
        )}
        style={{ maskImage: COVER_GLOW }}
      />
      <img
        src={url}
        alt=""
        draggable={false}
        className={cn('absolute inset-0 size-full object-cover', position)}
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
  cover: { url: string; dark: boolean | null; preset?: string | null };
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
 * The picture is quiet behind what stands in its first row (the user, 2026-12-25): blurred there in
 * its own colours, as wide as the words before it (the nearest `relative`) and running out softly –
 * no line of the motif through them, the rest of it as sharp as ever. No ground and no shadow of
 * another colour: that was not wanted (2026-12-24). Beside a side panel the row ends before the
 * picture does: at the right it goes on under the panel, as the row steps aside – no edge of its own.
 */
function QuietPicture({ side, className }: { side: 'left' | 'right'; className?: string }) {
  const { style } = useStepAside();
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute top-0 -bottom-6 -z-10 backdrop-blur-lg bar-over:-top-1.5',
        side === 'left'
          ? '-right-24 -left-0.5 rounded-tl-lg bar-over:-left-2.5 bar-over:rounded-none'
          : 'right-0 box-content rounded-tr-lg transition-[margin-right,padding-right] beside-panel:-mr-[calc(2rem*(1-var(--panel-away,0)))] beside-panel:rounded-none beside-panel:pr-[calc(2rem*(1-var(--panel-away,0)))] bar-over:-right-2 bar-over:rounded-none',
        className,
      )}
      style={{
        ...(side === 'right' && style),
        maskImage: `linear-gradient(to bottom, black 50%, transparent), linear-gradient(to ${side === 'left' ? 'right' : 'left'}, black calc(100% - 7rem), transparent)`,
        maskComposite: 'intersect',
      }}
    />
  );
}

/**
 * A head with a picture has all its buttons in the full ink, in its first row and beside the tabs
 * (the user, 2026-12-25).
 */
const COVER_INK = '[--head-ink:var(--foreground)]';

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
  fill = false,
  cover = null,
  tab,
  children,
}: CloudPageProps) {
  const ui = useCloud();
  const barField = useBarField();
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
  // Picked on React Aria's GridLists (`useGridSelection`): files, or what a list picks instead
  // (`picks`: agents, to-dos, mails, drafts).
  const fileIds = useMemo(() => nodes.map((node) => node.id), [nodes]);
  const selection = useGridSelection(
    picks ? picks.ids : fileIds,
    contentRef,
    scrollRef,
    picks ? undefined : areaKeys,
  );
  const selected = nodes.filter((node) => selection.selected.has(node.id));
  // How many are picked – files, or what the page picks instead.
  const count = picks ? selection.selectedIds.length : selected.length;
  // In a call, its agent knows where one is in Cloud and what is picked („die hier“).
  useCallHere('cloud', cloudHere(docTitle, crumbs, target, nodes, selected));
  // The file whose „Info“ (or the to-do whose details) stands beside: picked, it is the selection –
  // emptied by Esc, that goes too. A click beside the items or another page lets go of the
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
    label: picks?.label ?? 'Ausgewählte Dateien',
    count,
    actions: picks
      ? picks.actions(selection.selectedIds)
      : // „Info“ is the right click's alone (the user, 2026-12-24).
        ui.actionsFor(selected).filter((action) => action.label !== 'Info'),
    clear: selection.clear,
  });
  const items: CloudItems = {
    selected: selection.selected,
    select: selection.select,
    pickOne: selection.pickOne,
    clear: selection.clear,
    onSelectionMenu: picked.onSelectionMenu,
  };
  const pageActions: MenuAction[] = target
    ? [
        { label: 'Neuer Ordner', icon: <FolderIcon />, onSelect: () => ui.newFolder(target) },
        {
          label: 'Dateien hochladen …',
          icon: <UploadSimpleIcon />,
          onSelect: () => ui.pickAndUpload(target),
        },
        {
          label: 'Ordner hochladen …',
          icon: <FolderSimplePlusIcon />,
          onSelect: () => ui.pickAndUpload(target, true),
        },
        ...(ui.tidy
          ? [
              {
                label: 'Aufräumen',
                icon: <SparkleIcon />,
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
  const searchSlot = (
    <div
      ref={setPathEnd}
      className={cn(
        'flex flex-1 items-center justify-end gap-2 pl-8 max-sm:gap-1 max-sm:pl-2',
        // Beside the tabs never narrower than its buttons: too little room, and the tabs scroll.
        !searchInTabs && 'peer/slot min-w-0',
      )}
    />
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
        {/* As high as a button (`Hochladen`): the actions beside never push the title down. */}
        <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
          {/* As high as the title's words (28px), on its line. */}
          {lead}
          {/* Words stand right of the title, on its line; under
                it only where the window is too narrow. */}
          <hgroup className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="-m-1 min-w-0 truncate p-1 text-2xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {typeof subtitle === 'string' && (
              <p className="min-w-0 truncate text-sm text-muted-foreground">{subtitle}</p>
            )}
          </hgroup>
        </div>
        {/* Anything but words (an agent's chat tabs) stands under the title, as it is. */}
        {typeof subtitle === 'string' ? null : searchInTabs ? (
          <div className="flex min-w-0 items-center pointer-coarse:min-h-9">
            {subtitle}
            {searchSlot}
          </div>
        ) : (
          subtitle && (
            <div className="flex min-w-0 items-center pointer-coarse:min-h-9">
              <div className="grid min-w-0 flex-1 grid-cols-1">{subtitle}</div>
              {/* What the tabs' menu fills (`TabsEnd`), under the head's last button. */}
              {phone && <div ref={setTabsEnd} className="flex shrink-0 pr-1.5 pl-2 empty:hidden" />}
            </div>
          )
        )}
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
  // „Zurück“ and „Vor“ before it (`HistoryButtons`), then shadcn's breadcrumb, on one line – on a
  // phone a button back in their place (`PageBack`).
  const path = (
    <div
      style={giveWay.style}
      className={cn(
        // The side bar's fold row's height and place (44–76): its words in that row's middle.
        'group/path relative flex h-8 pointer-coarse:h-9 min-w-0 shrink-0 items-center',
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
        <div className="relative flex shrink-0 group-has-[search[data-open]]/path:hidden">
          {cover && <QuietPicture side="left" />}
          <PageBack crumbs={crumbs} />
        </div>
      ) : (
        <div
          className={cn(
            'relative flex min-w-0 items-center gap-2',
            // The path's grey words in the full ink too (`COVER_INK`).
            cover && '[--muted-foreground:var(--foreground)]',
          )}
        >
          {cover && <QuietPicture side="left" />}
          <HistoryButtons />
          {crumbs?.length ? (
            <Breadcrumb aria-label="Pfad" className="min-w-0">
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
      {/* The slot is as wide as the row, not as its buttons: a width for three of them, all of it
          under the open search. */}
      {cover && !searchInTabs && (
        <QuietPicture
          side="right"
          className={cn(
            'w-56 group-has-[search[data-open]]/path:w-full',
            // Nor where all that is in it stands beside the phone's bar.
            !actions && 'peer-[:not(:has(>:not(:empty)))]/slot:hidden',
          )}
        />
      )}
      {coverPage && actions && (
        <div className="relative ml-2 flex shrink-0 items-center gap-2 max-sm:ml-1 max-sm:group-has-[search[data-open]]/path:hidden">
          {cover && searchInTabs && <QuietPicture side="right" className="-left-24" />}
          {actions}
        </div>
      )}
    </div>
  );
  const tools = (
    <>
      {/* Its filters level with the side bar's „Aktuell“: the title's row stands on the app's, the
          path on the fold button's. Without a toolbar the page's own first row (a field, a
          choice, a list) stands there (the scroll's room above, below). */}
      {(toolbar || headRow) && (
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
      )}
    </>
  );

  return (
    <PathEndProvider value={pathEnd}>
      <SearchRowProvider value={searchRow && phone ? barField : null}>
        <TabsEndProvider value={phone && tabsUnderTitle ? { slot: tabsEnd } : null}>
          <div
            // As high as the window leaves under the app's header (none, wide) and the column's 8px.
            className={cn(
              'relative flex h-[calc(100dvh-var(--app-header)-var(--app-foot)-var(--page-top))] flex-col gap-5',
              // The room the bar of what is picked takes: what scrolls under it ends above it.
              picked.bar && '[--picked-foot:2.75rem]',
            )}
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
            <title>{tabTitle(docTitle, ui.workspace.name, APP_NAME)}</title>
            {/* The head where it stands on every page. */}
            <div className={cn('page-head flex shrink-0 flex-col', cover && COVER_INK)}>
              <div className="relative isolate flex flex-col">
                {/* Its picture (`cover`): one row more above the head's own, running out into the
              page's ground towards its tools – the head's words and buttons stand on the page's
              own colours, in light and dark alike (the user, 2026-12-20). There without one too:
              the last page's fades out in it, the next one's in (the user, 2026-12-25). */}
                <div
                  aria-hidden
                  {...{ [WITH_KEYBOARD]: 'height' }}
                  // On a phone to the screen's edges, no corners cut (the user, 2026-12-23).
                  className="pointer-events-none absolute -inset-x-2 -top-(--page-top) bottom-0 -z-10 overflow-hidden bar-beside:inset-x-0 bar-beside:top-0 bar-beside:rounded-t-lg"
                >
                  <FadeSwitch at={cover ? (cover.preset ?? cover.url) : ''}>
                    {cover && (
                      <div className="absolute inset-x-0 top-(--page-top) bottom-0 bar-beside:top-0">
                        <CoverPicture cover={cover} ground />
                        <StatusBarGround cover={cover} />
                      </div>
                    )}
                  </FadeSwitch>
                </div>
                {coverPage ? (
                  <>
                    {path}
                    {/* Over a phone's keyboard the head is its two rows of words alone: the room is the
                    page's. */}
                    <div
                      aria-hidden
                      className="mt-1 h-8 pointer-coarse:h-9 shrink-0 bar-over:in-data-keyboard:hidden"
                    />
                    <div {...{ [WITH_KEYBOARD]: '' }} className="mt-1 flex flex-col">
                      {header}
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
              // scrolls in it.
              className={cn(
                '-mt-5 -mr-2 -ml-6 -mb-(--app-foot) min-h-0 flex-1 scroll-pt-2 scroll-pb-[calc(0.5rem+var(--app-foot)+var(--picked-foot,0px))] overflow-x-hidden overflow-y-auto overscroll-contain pt-1 pr-2 pl-6 beside-panel:overflow-x-auto beside-panel:**:overscroll-x-auto',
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
                  fill ? 'h-full min-h-80 in-data-keyboard:min-h-0 bar-over:min-h-0' : 'min-h-full',
                )}
              >
                <PagePicks value={{ register: setListPicks, selection: items }}>
                  <HeadRowProvider value={headRow ? { slot: headSlot } : null}>
                    <SelectionBarPlaceProvider value={setBarPlace}>
                      {tab ? (
                        <TabSlide tab={tab} fill={fill} className="gap-5">
                          {children(items)}
                        </TabSlide>
                      ) : (
                        children(items)
                      )}
                    </SelectionBarPlaceProvider>
                  </HeadRowProvider>
                </PagePicks>
                {selection.box}
                {/* Beside a side panel the page scrolls sideways, out from under it. */}
                <div aria-hidden {...room} />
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
                'pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-foreground',
                dragOver ? 'opacity-100' : 'opacity-0',
              )}
            >
              <span className="rounded-md bg-popover px-4 py-2 text-sm font-medium text-popover-foreground shadow-md">
                Loslassen zum Hochladen nach „{target?.name}“
              </span>
            </div>
          </div>
        </TabsEndProvider>
      </SearchRowProvider>
    </PathEndProvider>
  );
}
