import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useNavigate } from 'react-router';
import { PageAlignHere } from '@/features/pages';
import { useMailThreads } from '@/lib/api';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import {
  chatsOf,
  DEFAULT_COVER,
  peopleWithoutChat,
  Unread,
  useSenderOrNull,
  withMailChats,
} from '@/features/sender';
import {
  GridList,
  GridListHeader,
  GridListItem,
  GridListSection,
  itemControlProps,
} from '@/components/ui/grid-list';
import { FieldSeparator } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/segmented-control';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { useDotsStart } from '@/components/page-dots';
import { BarHandle } from '@/shell/BarHandle';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import {
  CaretDownIcon,
  CaretUpIcon,
  ChatsCircleIcon,
  PlusIcon,
  RowsPlusBottomIcon,
  SortAscendingIcon,
  UsersFourIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { searchFold, type CloudArea } from '@slider/shared';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { readString, writeString } from '@/lib/storage';
import { AreaMark } from './components/AreaMark';
import { AreaContextMenu } from './components/AreaSettings';
import { ChatSign, chatName, conversationOf, useChatPath } from './components/ChatActions';
import { useKeptWidth } from './components/AgentAside';
import { useCommunityFloat } from './components/CommunityFloat';
import { CoverPicture } from './components/CloudPage';
import { ColumnSearch } from './components/ColumnSearch';
import { AreaNameInput, NewAreaRowContent } from './components/NewAreaRow';
import {
  GroupDraftList,
  GroupDraftProvider,
  NewGroupPage,
  useGroupDraft,
} from './components/GroupDraft';
import {
  PeopleWithoutChat,
  personRowId,
  unwritten,
  useChatWithPerson,
} from './components/PeopleWithoutChat';
import {
  Fold,
  FoldMark,
  MovingGridListItem,
  PageSwitch,
  useCameIn,
  useGlideOpen,
  useMotionTiming,
} from '@/components/motion';
import { useCloud } from './hooks/useCloud';
import { useAreaWide, useCommunityOpen } from './hooks/useCommunity';
import {
  areaCover,
  canHaveAreasUnder,
  COMMUNITY_QUERY,
  foundAreas,
  listedAreaRows,
  withOwnArea,
} from './lib/areas';

/** The column's tabs (the user, 2026-12-21): the areas, beside them the chats with people. */
const TABS = [
  { value: 'areas', label: 'Bereiche', icon: UsersFourIcon },
  // „Team“ (the user, 2026-12-21): the workspace's people and groups – not „Kontakte“, which are
  // mail addresses too.
  { value: 'chats', label: 'Team', icon: ChatsCircleIcon },
] as const;
type Tab = (typeof TABS)[number]['value'];

export { COMMUNITY_QUERY };

/**
 * „Gemeinschaft“ (the user, 2026-12-21): a column at the page's left – its tabs „Bereiche“ and
 * „Chats“ in the first row, the names under them – and the area or chat open beside it, each its
 * own page with its head. Every other page as it is.
 */
/** How the areas are listed (the user, 2026-12-21), kept in this browser. */
const AREA_SORTS = [
  { value: 'made', label: 'Wie angelegt' },
  { value: 'name', label: 'Name' },
  { value: 'active', label: 'Zuletzt aktiv' },
] as const;
type AreaSort = (typeof AREA_SORTS)[number]['value'];
const AREA_SORT_KEY = 'slider.community.areaSort';

function useAreaSort() {
  const [sort, setSort] = useState<AreaSort>(() => {
    const kept = readString(AREA_SORT_KEY);
    return AREA_SORTS.find((each) => each.value === kept)?.value ?? 'made';
  });
  const keep = (next: AreaSort) => {
    setSort(next);
    writeString(AREA_SORT_KEY, next);
  };
  return [sort, keep] as const;
}

/** The areas in that order – each still under its own, the two from the start still first. */
function sortedAreas(areas: readonly CloudArea[], sort: AreaSort): CloudArea[] {
  if (sort === 'made') return [...areas];
  const by =
    sort === 'name'
      ? (a: CloudArea, b: CloudArea) => a.name.localeCompare(b.name, 'de')
      : (a: CloudArea, b: CloudArea) => (b.activeAt ?? '').localeCompare(a.activeAt ?? '');
  return [...areas].sort(by);
}

/** The row a new area's name is typed into, where it will stand (no area has this id). */
const DRAFT_AREA = ':entwurf';

/**
 * The rows with the new one's among them (the user, 2026-12-21): under its area after the ones
 * already there, a step in; a new one at the top level at the end, where it is then listed.
 */
function withDraftRow(
  rows: { area: CloudArea; depth: number }[],
  draft: { parentId: string | null } | null,
): { area: CloudArea | null; depth: number }[] {
  if (!draft) return rows;
  const at = draft.parentId ? rows.findIndex(({ area }) => area.id === draft.parentId) : -1;
  if (at < 0) return [...rows, { area: null, depth: 0 }];
  const depth = rows[at]!.depth + 1;
  let end = at + 1;
  while (end < rows.length && rows[end]!.depth >= depth) end++;
  return [...rows.slice(0, end), { area: null, depth }, ...rows.slice(end)];
}

/** The areas opened to show those under them (the user, 2026-12-21), kept in this browser. */
const OPEN_AREAS_KEY = 'slider.community.openAreas';

function useOpenAreas(
  /** Open from the first show (the area above the one open beside): not opening a moment later. */
  also: string | null,
) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    let kept: string[] = [];
    try {
      const read: unknown = JSON.parse(readString(OPEN_AREAS_KEY) ?? '[]');
      if (Array.isArray(read)) kept = read.filter((id): id is string => typeof id === 'string');
    } catch {
      // Nothing kept: all closed.
    }
    return new Set(also ? [...kept, also] : kept);
  });
  const change = (id: string, to: boolean | null) =>
    setOpen((was) => {
      if (to !== null && was.has(id) === to) {
        // Open from the first show: kept so from now on.
        writeString(OPEN_AREAS_KEY, JSON.stringify([...was]));
        return was;
      }
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      writeString(OPEN_AREAS_KEY, JSON.stringify([...next]));
      return next;
    });
  return [open, change] as const;
}

/**
 * The rows shown: an area's Unterbereiche only while it is open – or while one of them, or the new
 * one being typed, is what is open there.
 */
function openRows(
  rows: { area: CloudArea | null; depth: number }[],
  open: ReadonlySet<string>,
  shownAnyway: ReadonlySet<string>,
): { area: CloudArea | null; depth: number }[] {
  const shown: { area: CloudArea | null; depth: number }[] = [];
  // The depth below which rows are hidden: under a closed area.
  let hiddenBelow = Infinity;
  for (const row of rows) {
    if (row.depth <= hiddenBelow) hiddenBelow = Infinity;
    if (row.depth > hiddenBelow) continue;
    shown.push(row);
    if (row.area && !open.has(row.area.id) && !shownAnyway.has(row.area.id))
      hiddenBelow = row.depth;
  }
  return shown;
}

/** The column's width as one pulls it, kept in this browser. */
const COLUMN_WIDTH_KEY = 'slider.community.columnWidth';
/** Before it is pulled (or double-clicked back). */
// As wide as the side bar open (`w-64`, shadcn's 16rem – the user, 2026-12-22).
const COLUMN_WIDTH = 256;
const COLUMN_MIN = 192;
const COLUMN_MAX = 480;

export function Component() {
  return (
    <GroupDraftProvider>
      <Community />
    </GroupDraftProvider>
  );
}

function Community() {
  const ui = useCloud();
  const open = useCommunityOpen();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const { draft } = useGroupDraft();
  const areaWide = useAreaWide();
  // An area over the whole page (`AreaWideButton`): its areas come floating at the side bar
  // (`CommunityFloatCard`). What is typed or picked in it – an area's name, a new group's people –
  // brings it back beside the page meanwhile.
  const floats = !!areaWide?.wide && !ui.areaDraft && !ui.areaNaming && !draft;
  const shown = open.shown && wide;
  const beside = shown && !floats;
  const [width, setWidth] = useKeptWidth(COLUMN_WIDTH_KEY);
  const menu = useAreaMenu();
  const float = useCommunityFloat();
  const { setOn, setHeld } = float ?? {};
  useEffect(() => {
    setOn?.(floats);
    return () => setOn?.(false);
  }, [setOn, floats]);
  const menuOpen = !!menu.at;
  useEffect(() => {
    setHeld?.(menuOpen);
    return () => setHeld?.(false);
  }, [setHeld, menuOpen]);
  const column = {
    width: width ?? COLUMN_WIDTH,
    areaId: open.areaId,
    chatId: open.chatId,
    menuProps: menu.propsFor,
  };
  return (
    <>
      <div className={cn(shown && 'flex')}>
        {shown && <ColumnBeside open={beside} column={column} onWidth={setWidth} />}
        <div className={cn(shown && 'min-w-0 flex-1')}>
          {/* Beside the column a page's sheet stands on the title's edge, not in the window's middle. */}
          <PageAlignHere.Provider value={beside ? 'left' : null}>
            <CommunityPage beside={beside} />
          </PageAlignHere.Provider>
        </div>
      </div>
      {floats && float?.slot && createPortal(<CommunityColumn floating {...column} />, float.slot)}
      {/* Not in the column: floating, it is gone before a picture's picker opened here is done. */}
      <AreaContextMenu area={menu.area} at={menu.at} canCreate={!floats} onClose={menu.close} />
    </>
  );
}

/**
 * An area's menu at the pointer – its „Einstellungen“ (`AreaContextMenu`): one for the column, with
 * the area it was opened on.
 */
function useAreaMenu() {
  const menu = useRowMenu();
  const [area, setArea] = useState<CloudArea | null>(null);
  const propsFor = (on: CloudArea) =>
    on.access === 'manage'
      ? {
          ...menu.props,
          onContextMenu: (event: MouseEvent<HTMLElement>) => {
            if (!event.shiftKey) setArea(on);
            menu.props.onContextMenu(event);
          },
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) setArea(on);
            menu.props.onKeyDown(event);
          },
          onPointerDown: (event: PointerEvent<HTMLElement>) => {
            if (event.pointerType !== 'mouse') setArea(on);
            menu.props.onPointerDown(event);
          },
        }
      : {};
  return { area, at: menu.at, close: menu.close, propsFor };
}

/** The room `BarHandle` takes after the column (`even`), in px. */
const HANDLE_ROOM = 16;

/** The column beside the page with its handle, gliding away as an area takes the whole page. */
function ColumnBeside({
  open,
  column,
  onWidth,
}: {
  open: boolean;
  column: Omit<ComponentProps<typeof CommunityColumn>, 'ref' | 'floating'>;
  onWidth: (width: number | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLElement>(null);
  const glide = useGlideOpen(open, column.width + HANDLE_ROOM);
  // No dots behind the names: they start after the column (the user, 2026-12-21).
  useDotsStart(boxRef, glide.there);
  if (!glide.there) return null;
  return (
    <div ref={boxRef} inert={!open} className={cn('flex', glide.className)} style={glide.style}>
      <CommunityColumn ref={columnRef} {...column} />
      {/* Between the names and the page, as between Post's list and a mail. */}
      <BarHandle
        axis="x"
        before
        even
        label="Breite der Liste"
        target={columnRef}
        min={COLUMN_MIN}
        max={() => COLUMN_MAX}
        onSize={onWidth}
        onReset={() => onWidth(null)}
      />
    </div>
  );
}

/** The page beside the column – a new group's while one is drafted there (`GroupDraft`). */
function CommunityPage({ beside }: { beside: boolean }) {
  const { draft } = useGroupDraft();
  return draft && beside ? <NewGroupPage draft={draft} /> : <Outlet />;
}

function CommunityColumn({
  ref,
  width,
  areaId,
  chatId,
  menuProps,
  floating = false,
}: {
  ref?: Ref<HTMLElement>;
  width: number;
  areaId: string | null;
  chatId: string | null;
  /** A row's menu at the pointer. */
  menuProps: ReturnType<typeof useAreaMenu>['propsFor'];
  /** Over the page, from the side bar (`CommunityFloatCard`): only the areas, to pick one. */
  floating?: boolean;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  // The tab with what is open (a chat: „Chats“); picked by hand, it stays until another opens.
  const at = chatId ?? areaId;
  const [picked, setPicked] = useState<{ tab: Tab; at: string | null } | null>(null);
  const tab: Tab = picked && picked.at === at ? picked.tab : chatId ? 'chats' : 'areas';
  const setTab = (next: Tab) => setPicked({ tab: next, at });
  // What the tab's list is searched for: on the other tab the field starts empty.
  const [search, setSearch] = useState<{ tab: Tab; text: string }>({ tab, text: '' });
  const query = search.tab === tab ? search.text : '';
  const fold = searchFold(query.trim());
  const areas = withOwnArea(ui.home) ?? [];
  const [sort, setSort] = useAreaSort();
  // An Unterbereich opened beside: the area above it opens with it – and stays so, to close by hand.
  // Open from the column's first show: it unfolds with the list, not after it (they fought, the
  // user 2026-12-21: „ruckelt“).
  const above = areas.find((each) => each.id === areaId)?.parentId ?? null;
  const [openAreas, changeArea] = useOpenAreas(above);
  useEffect(() => {
    if (above) changeArea(above, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per area opened
  }, [above]);
  // A new Unterbereich typed in: its area opens – and stays so once it is made, never closing and
  // opening again around it (the user, 2026-12-21).
  const draftUnder = ui.areaDraft?.parentId ?? null;
  useEffect(() => {
    if (draftUnder) changeArea(draftUnder, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per draft
  }, [draftUnder]);
  // Open anyway: the one a new Unterbereich is typed in.
  const shownAnyway = new Set(ui.areaDraft?.parentId ? [ui.areaDraft.parentId] : []);
  const hasUnder = new Set(areas.map((each) => each.parentId).filter((id): id is string => !!id));
  // The areas there when a new one's row opened: one made from it stays hidden until that row
  // goes, then stands in its place at once, not growing in – one row, only no longer typed in
  // (the user, 2026-12-21).
  const [before, setBefore] = useState<{
    draft: typeof ui.areaDraft;
    ids: ReadonlySet<string> | null;
  }>({ draft: null, ids: null });
  if (before.draft !== ui.areaDraft && (ui.areaDraft || before.draft)) {
    setBefore({
      draft: ui.areaDraft,
      ids: ui.areaDraft ? new Set(areas.map((each) => each.id)) : before.ids,
    });
    // A new one's row stands among all the areas, not among a search's hits.
    if (ui.areaDraft) setSearch({ tab, text: '' });
  }
  const made = (id: string) => !!before.ids && !before.ids.has(id);
  const listed = sortedAreas(ui.areaDraft ? areas.filter((each) => !made(each.id)) : areas, sort);
  const unsearched = openRows(
    withDraftRow(listedAreaRows(listed), ui.areaDraft),
    openAreas,
    shownAnyway,
  );
  // Searched: the hits, each under its area, closed or not.
  const shownAreas: typeof unsearched = fold
    ? listedAreaRows(foundAreas(listed, fold))
    : unsearched;
  // The chats with people and groups – what opens here (`chat/:id`); agents and mails have pages
  // of their own.
  const sender = useSenderOrNull();
  const threads = useMailThreads(ui.workspace.id).data;
  const chatPath = useChatPath();
  const chats = withMailChats(chatsOf(sender?.home), threads).filter(
    (chat) => conversationOf(chat) !== null && !unwritten(chat),
  );
  // Everyone of the workspace (the user, 2026-12-21): those not written with yet under a line.
  const people = peopleWithoutChat(sender?.home, { written: true });
  const chatWith = useChatWithPerson();
  const shownChats = fold
    ? chats.filter((chat) => searchFold(chatName(chat)).includes(fold))
    : chats;
  const shownPeople = fold
    ? people.filter((person) => searchFold(person.name).includes(fold))
    : people;
  const groupDraft = useGroupDraft();
  // Written in, a chat goes to the top; a person's first chat leaves them for it – the rows slide
  // and grow there, as Post's (the user, 2026-12-21).
  const came = useCameIn([
    ...chats.map((chat) => chat.id),
    ...people.map((person) => personRowId(person.id)),
  ]);
  // Closed, its Unterbereiche shrink away first, as Post's rows (the user, 2026-12-21).
  const { ms: motionMs, still } = useMotionTiming();
  const [closing, setClosing] = useState<ReadonlySet<string>>(() => new Set());
  const closingTimers = useRef(new Map<string, number>());
  const toggleArea = (id: string) => {
    const notClosing = () =>
      setClosing((was) => {
        const next = new Set(was);
        next.delete(id);
        return next;
      });
    const timer = closingTimers.current.get(id);
    if (timer !== undefined) {
      // Pressed again while they shrink away: they grow back from where they are.
      window.clearTimeout(timer);
      closingTimers.current.delete(id);
      return notClosing();
    }
    if (!openAreas.has(id) || still) return changeArea(id, null);
    setClosing((was) => new Set(was).add(id));
    closingTimers.current.set(
      id,
      window.setTimeout(() => {
        closingTimers.current.delete(id);
        changeArea(id, false);
        notClosing();
      }, motionMs),
    );
  };
  const isOpenArea = (id: string) => (openAreas.has(id) && !closing.has(id)) || shownAnyway.has(id);
  /** Each row's top area: its own, or the one it stands under. */
  const topOf = new Map<string, string>();
  let top = '';
  for (const { area, depth } of shownAreas) {
    if (area && depth === 0) top = area.id;
    topOf.set(area?.id ?? DRAFT_AREA, top);
  }
  const keyOf = (area: CloudArea | null) => area?.id ?? DRAFT_AREA;
  // To what grows in, one made from the new one's row is that row (`made`).
  const cameKey = (area: CloudArea | null) => (area && !made(area.id) ? area.id : DRAFT_AREA);
  // The rows in runs: a new run where an area follows the Unterbereiche of one opened.
  // Each top area with those under it: a section that stays (its rows never built anew), with a
  // line on top while the one before shows its Unterbereiche.
  const areaGroups = shownAreas.reduce<(typeof shownAreas)[]>((groups, row) => {
    if (groups.length === 0 || row.depth === 0) groups.push([row]);
    else groups[groups.length - 1]!.push(row);
    return groups;
  }, []);
  /** Whether the line above group `at` shows: the group before has Unterbereiche shown, not going. */
  const lineOpen = (at: number) => {
    const before = areaGroups[at - 1];
    return Boolean(before && before.length > 1 && !closing.has(keyOf(before[0]!.area)));
  };
  // What newly stands there grows in: Unterbereiche opened – not what a search brings back.
  const areasCame = useCameIn(unsearched.map(({ area }) => cameKey(area)));
  /** A row's motion: grown in when it came, shrinking away under an area closing. */
  const moving = (area: CloudArea | null) => ({
    slide: false,
    appear: areasCame.has(cameKey(area)) && !(area && made(area.id)),
    leave: closing.has(topOf.get(keyOf(area)) ?? '') && area?.id !== topOf.get(keyOf(area)),
  });
  const areaRow = ({ area, depth }: { area: CloudArea | null; depth: number }) =>
    area === null ? (
      depth > 0 ? (
        // An Unterbereich's: one row, growing in as the others under its area.
        <MovingGridListItem
          {...moving(null)}
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue="Neuer Bereich"
          className={cn(pageRowClass, 'isolate flex items-start gap-3 overflow-hidden')}
        >
          <NewAreaRowContent />
        </MovingGridListItem>
      ) : (
        // A top area's: two rows high – no motion's height on it.
        <GridListItem
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue="Neuer Bereich"
          className={cn(pageRowClass, 'isolate flex h-17 items-end gap-3 overflow-hidden')}
        >
          <NewAreaRowContent />
        </GridListItem>
      )
    ) : depth > 0 ? (
      // An Unterbereich (the user, 2026-12-21): one row high, its picture behind it, never a
      // step in. Picture, mark and name stand at the top at their full height while it folds – the
      // row only uncovers them; laid out by its height, the picture shifted and pushed the row past it.
      <MovingGridListItem
        {...moving(area)}
        key={area.id}
        id={area.id}
        textValue={area.name}
        {...menuProps(area)}
        className={cn(
          pageRowClass,
          'isolate flex cursor-pointer items-start gap-3 overflow-hidden',
          floating && 'bg-background shadow-md',
          ROW_MENU_CLASS,
          area.id === areaId && openRowClass,
        )}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-8 overflow-hidden"
        >
          <CoverPicture cover={areaCover(area, areas) ?? DEFAULT_COVER} />
        </span>
        <span className={rowMarkClass}>
          <AreaMark area={area} />
        </span>
        {ui.areaNaming === area.id ? (
          // „Umbenennen“: its name typed where it stands, as a new one's (`AreaNameInput`).
          <AreaNameInput area={area} />
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm leading-8">{area.name}</span>
        )}
      </MovingGridListItem>
    ) : (
      <GridListItem
        key={area.id}
        id={area.id}
        textValue={area.name}
        {...menuProps(area)}
        // Under its area, never a step in (the user, 2026-12-21): its place says it.
        // Two rows high (the user, 2026-12-21): its picture above, as over its page's head,
        // its mark and name in the second row, on the grid's rows.
        className={cn(
          pageRowClass,
          'group/area isolate flex h-17 cursor-pointer items-end gap-3 overflow-hidden',
          // Its picture runs out clear at its foot: over the page on a ground of its own, lifted
          // off it by a popover's shadow (the user, 2026-12-22).
          floating && 'bg-background shadow-md',
          ROW_MENU_CLASS,
          area.id === areaId && openRowClass,
        )}
      >
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <CoverPicture cover={areaCover(area, areas) ?? DEFAULT_COVER} />
        </span>
        <span className={rowMarkClass}>
          <AreaMark area={area} />
        </span>
        {ui.areaNaming === area.id ? (
          <AreaNameInput area={area} />
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm leading-8">{area.name}</span>
        )}
        {/* One under it, from its own row (the user, 2026-12-21): shown under the pointer,
                  with the keys on it, and on the open one. */}
        {!floating && canHaveAreasUnder(areas, area) && (
          // In the first row, at its right end, over the picture (the user, 2026-12-21) – the
          // row's own inset from its edge (`PAGE_ROW_INSET`).
          <span {...itemControlProps} className="absolute top-0 right-1 flex h-8 items-center">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Neuer Unterbereich in „${area.name}“`}
              title={`Neuer Unterbereich in „${area.name}“`}
              onPress={() => ui.newArea(area)}
              className={cn(
                area.id !== areaId &&
                  'opacity-0 group-hover/area:opacity-100 group-data-focus-visible/area:opacity-100 focus-visible:opacity-100',
              )}
            >
              <PlusIcon />
            </Button>
          </span>
        )}
        {/* Its Unterbereiche shown or not (the user, 2026-12-21) – kept in this browser; a search
            shows its hits among them anyway. */}
        {!fold && hasUnder.has(area.id) && (
          <span {...itemControlProps} className="flex h-8 shrink-0 items-center">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Unterbereiche von „${area.name}“`}
              aria-expanded={isOpenArea(area.id)}
              title={isOpenArea(area.id) ? 'Zuklappen' : 'Aufklappen'}
              onPress={() => toggleArea(area.id)}
            >
              {isOpenArea(area.id) ? <CaretUpIcon /> : <CaretDownIcon />}
            </Button>
          </span>
        )}
      </GridListItem>
    );
  const drafting = tab === 'chats' && !!groupDraft.draft;
  const noHits = () =>
    fold ? (
      <p className="flex h-8 items-center px-1 text-sm text-muted-foreground">Keine Treffer</p>
    ) : null;
  const areaList = (
    <GridList
      aria-label="Bereiche"
      renderEmptyState={noHits}
      onAction={(id) => {
        if (id !== DRAFT_AREA) void navigate(routes.cloudArea(ui.workspace.id, String(id)));
      }}
      className={cn('w-full', pageRowsClass)}
    >
      {areaGroups.map((group, index) => (
        // After an opened area's Unterbereiche, before the next area: a line, one row high
        // as any (the user, 2026-12-21) – as above „Weitere Personen“; else no room at all.
        <GridListSection
          key={keyOf(group[0]!.area)}
          aria-label={group[0]!.area?.name ?? 'Neuer Bereich'}
          className={pageRowsClass}
        >
          <GridListHeader>
            <FoldMark of="parent" open={lineOpen(index)} />
            <div className="flex h-8 items-center">
              <FieldSeparator className="w-full" />
            </div>
          </GridListHeader>
          {group.map(areaRow)}
        </GridListSection>
      ))}
    </GridList>
  );
  // Over the page only the areas (the user, 2026-12-22): no tabs, no search, nothing to make one.
  if (floating)
    return (
      <aside aria-label="Gemeinschaft" style={{ width }}>
        {areaList}
      </aside>
    );
  return (
    <aside
      ref={ref}
      aria-label="Gemeinschaft"
      style={{ width }}
      className="flex h-[calc(100dvh-var(--app-header)-8px)] shrink-0 flex-col gap-1 pb-2"
    >
      <div className="page-head flex min-h-8 items-center gap-2">
        <SegmentedControl
          label="Bereiche oder Team"
          segments={TABS}
          value={tab}
          onChange={setTab}
        />
        {tab === 'areas' && (
          <DropdownMenuTrigger>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto"
              aria-label="Sortieren"
              title="Sortieren"
            >
              <SortAscendingIcon />
            </Button>
            <DropdownMenu placement="bottom end" className="w-auto">
              <DropdownMenuGroup
                aria-label="Sortieren nach"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={[sort]}
                onSelectionChange={(keys) => {
                  const key = keys === 'all' ? undefined : [...keys][0];
                  const next = AREA_SORTS.find((each) => each.value === key);
                  if (next) setSort(next.value);
                }}
              >
                {AREA_SORTS.map((each) => (
                  <DropdownMenuItem key={each.value} id={each.value} textValue={each.label}>
                    {each.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenu>
          </DropdownMenuTrigger>
        )}
      </div>
      {/* The list's search in its first row (the user, 2026-12-22); while a group is drafted its own
          field to find people stands there (`GroupDraftList`). */}
      {!drafting && (
        <ColumnSearch
          key={tab}
          value={query}
          onChange={(text) => setSearch({ tab, text })}
          label={tab === 'areas' ? 'Bereiche durchsuchen' : 'Team durchsuchen'}
          placeholder={tab === 'areas' ? 'Bereiche durchsuchen …' : 'Team durchsuchen …'}
        />
      )}
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {/* Another tab: its list wipes in from its side, as Post's folders (the user, 2026-12-21). */}
        {/* As the page opens, its list unfolds from the top once it is there, as Aufgaben's and
            Post's (the user, 2026-12-21); the tabs switch sideways within it. */}
        <Fold open={!!ui.home} appear>
          <PageSwitch at={tab} way={tab === 'chats' ? 1 : -1}>
            {tab === 'areas' ? areaList : null}
            {tab === 'areas' || !sender ? null : groupDraft.draft ? (
              <GroupDraftList draft={groupDraft.draft} />
            ) : (
              <GridList
                aria-label="Team"
                renderEmptyState={noHits}
                onAction={(id) => {
                  if (chatWith(id)) return;
                  const chat = chats.find((each) => each.id === String(id));
                  if (chat) void navigate(chatPath(chat));
                }}
                className={cn('w-full', pageRowsClass)}
              >
                {shownChats.map((chat) => {
                  const conversation = conversationOf(chat);
                  return (
                    <MovingGridListItem
                      key={chat.id}
                      id={chat.id}
                      appear={came.has(chat.id)}
                      textValue={chatName(chat)}
                      className={cn(
                        pageRowClass,
                        'flex cursor-pointer gap-3',
                        chat.id === chatId && openRowClass,
                      )}
                    >
                      <span className={rowMarkClass}>
                        <ChatSign chat={chat} className="size-4 shrink-0" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{chatName(chat)}</span>
                      <Unread
                        count={conversation?.muted ? 0 : chat.unread}
                        mentioned={Boolean(conversation?.mentioned)}
                      />
                    </MovingGridListItem>
                  );
                })}
                <PeopleWithoutChat people={shownPeople} openChatId={chatId} came={came} />
              </GridList>
            )}
          </PageSwitch>
        </Fold>
      </div>
      {/* What makes a new one: always at the column's foot, level with the side bar's fold button,
          the list scrolling above it (the user, 2026-12-22). */}
      {tab === 'areas'
        ? ui.home?.canCreateAreas && (
            <NewRow label="Neuer Bereich" icon={RowsPlusBottomIcon} onAction={() => ui.newArea()} />
          )
        : sender &&
          !drafting && <NewRow label="Neue Gruppe" icon={PlusIcon} onAction={groupDraft.start} />}
    </aside>
  );
}

/** A row that makes a new one, its icon at the row's end (the user, 2026-12-21). */
function NewRow({
  label,
  icon: Icon,
  onAction,
}: {
  label: string;
  icon: PhosphorIcon;
  onAction: () => void;
}) {
  return (
    <GridList aria-label="Neu" onAction={onAction} className={cn('w-full shrink-0', pageRowsClass)}>
      <GridListItem
        id="neu"
        textValue={label}
        className={cn(pageRowClass, 'flex cursor-pointer gap-3')}
      >
        <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
        <span className={rowMarkClass}>
          <Icon />
        </span>
      </GridListItem>
    </GridList>
  );
}
