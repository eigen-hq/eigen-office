import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { DEFAULT_COVER } from '@/features/chat';
import {
  GridList,
  GridListHeader,
  GridListItem,
  GridListSection,
  itemControlProps,
} from '@/components/ui/grid-list';
import { FieldSeparator } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import {
  pageRowClass,
  pageRowsClass,
  rowMarkClass,
  rowHeightClass,
  twoRowsClass,
} from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import {
  CaretDownIcon,
  CaretUpIcon,
  PlusIcon,
  RowsPlusBottomIcon,
  SortAscendingIcon,
} from '@phosphor-icons/react';
import { searchFold, type CloudArea } from '@slider/shared';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { readString, writeString } from '@/lib/storage';
import { AreaMark } from './AreaMark';
import { CoverPicture } from './CloudPage';
import { ColumnFrame, NewRow, NoHits } from './ColumnFrame';
import { ColumnSearch } from './ColumnSearch';
import { AreaNameInput, NewAreaRowContent } from './NewAreaRow';
import { FoldMark, MovingGridListItem, useCameIn, useMotionTiming } from '@/components/motion';
import { useCloud } from '../hooks/useCloud';
import {
  areaCover,
  canHaveAreasUnder,
  foundAreas,
  listedAreaRows,
  withOwnArea,
} from '../lib/areas';

/** How the areas are listed (the user, 2026-12-21), kept in this browser. */
const AREA_SORTS = [
  { value: 'made', label: 'Wie angelegt' },
  { value: 'name', label: 'Name' },
  { value: 'active', label: 'Zuletzt aktiv' },
] as const;
type AreaSort = (typeof AREA_SORTS)[number]['value'];
const AREA_SORT_KEY = 'slider.community.areaSort';

export function useAreaSort() {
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

/** Its button: the list's order. */
export function AreaSortMenu({
  sort,
  onSort,
}: {
  sort: AreaSort;
  onSort: (sort: AreaSort) => void;
}) {
  return (
    <DropdownMenuTrigger>
      <Button variant="ghost" size="icon" aria-label="Sortieren" title="Sortieren">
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
            if (next) onSort(next.value);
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
  );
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

/**
 * The areas opened to show those under them (the user, 2026-12-21), kept in this browser. Where the
 * list is the page itself all are open at first (the user, 2026-12-23): there the closed ones are kept.
 */
const OPEN_AREAS_KEY = 'slider.community.openAreas';
const CLOSED_AREAS_KEY = 'slider.community.closedAreas';

function useOpenAreas(
  /** Open from the first show (the area above the one open beside): not opening a moment later. */
  also: string | null,
  /** All open till one closes them. */
  openFirst: boolean,
) {
  const key = openFirst ? CLOSED_AREAS_KEY : OPEN_AREAS_KEY;
  // Those that are not as all are at first.
  const [turned, setTurned] = useState<ReadonlySet<string>>(() => {
    let kept: string[] = [];
    try {
      const read: unknown = JSON.parse(readString(key) ?? '[]');
      if (Array.isArray(read)) kept = read.filter((id): id is string => typeof id === 'string');
    } catch {
      // Nothing kept: all as at first.
    }
    const set = new Set(kept);
    if (also && openFirst) set.delete(also);
    else if (also) set.add(also);
    return set;
  });
  const isOpen = (id: string) => turned.has(id) !== openFirst;
  const change = (id: string, to: boolean | null) =>
    setTurned((was) => {
      if (to !== null && (was.has(id) !== openFirst) === to) {
        // Open from the first show: kept so from now on.
        writeString(key, JSON.stringify([...was]));
        return was;
      }
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      writeString(key, JSON.stringify([...next]));
      return next;
    });
  return [isOpen, change] as const;
}

/**
 * The rows shown: an area's Unterbereiche only while it is open – or while one of them, or the new
 * one being typed, is what is open there.
 */
function openRows(
  rows: { area: CloudArea | null; depth: number }[],
  isOpen: (id: string) => boolean,
  shownAnyway: ReadonlySet<string>,
): { area: CloudArea | null; depth: number }[] {
  const shown: { area: CloudArea | null; depth: number }[] = [];
  // The depth below which rows are hidden: under a closed area.
  let hiddenBelow = Infinity;
  for (const row of rows) {
    if (row.depth <= hiddenBelow) hiddenBelow = Infinity;
    if (row.depth > hiddenBelow) continue;
    shown.push(row);
    if (row.area && !isOpen(row.area.id) && !shownAnyway.has(row.area.id)) hiddenBelow = row.depth;
  }
  return shown;
}

/**
 * An area's menu at the pointer – its „Einstellungen“ (`AreaContextMenu`): one for the column, with
 * the area it was opened on.
 */
export function useAreaMenu() {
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

/**
 * Every area with its picture, its Unterbereiche under it, folded or not: in the column beside a page
 * and, where there is no room for one, as the page itself (`AreasPage`; the user, 2026-12-23).
 */
export function AreasList({
  query,
  onQuery,
  sort,
  areaId = null,
  menuProps,
  floating = false,
  openFirst = false,
  className,
}: {
  /** What is searched for. */
  query: string;
  onQuery: (query: string) => void;
  sort: AreaSort;
  /** The area open beside it. */
  areaId?: string | null;
  /** A row's menu at the pointer. */
  menuProps: ReturnType<typeof useAreaMenu>['propsFor'];
  /** Over the page, from the side bar (`CommunityFloat`). */
  floating?: boolean;
  /** Every area shows its Unterbereiche till one closes it. */
  openFirst?: boolean;
  className?: string;
}) {
  const ui = useCloud();
  // A name is typed in the column beside the page: floating, it is on its way out by then – two
  // fields would fight for the focus.
  const areaDraft = floating ? null : ui.areaDraft;
  const areaNaming = floating ? null : ui.areaNaming;
  const navigate = useNavigate();
  // A new one's row stands among all the areas, not among a search's hits.
  const fold = areaDraft ? '' : searchFold(query.trim());
  useEffect(() => {
    if (areaDraft) onQuery('');
  }, [areaDraft, onQuery]);
  const areas = withOwnArea(ui.home) ?? [];
  // An Unterbereich opened beside: the area above it opens with it – and stays so, to close by hand.
  // Open from the column's first show: it unfolds with the list, not after it (they fought, the
  // user 2026-12-21: „ruckelt“).
  const above = areas.find((each) => each.id === areaId)?.parentId ?? null;
  const [keptOpen, changeArea] = useOpenAreas(above, openFirst);
  useEffect(() => {
    if (above) changeArea(above, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per area opened
  }, [above]);
  // A new Unterbereich typed in: its area opens – and stays so once it is made, never closing and
  // opening again around it (the user, 2026-12-21).
  const draftUnder = areaDraft?.parentId ?? null;
  useEffect(() => {
    if (draftUnder) changeArea(draftUnder, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per draft
  }, [draftUnder]);
  // Open anyway: the one a new Unterbereich is typed in.
  const shownAnyway = new Set(areaDraft?.parentId ? [areaDraft.parentId] : []);
  const hasUnder = new Set(areas.map((each) => each.parentId).filter((id): id is string => !!id));
  // The areas there when a new one's row opened: one made from it stays hidden until that row
  // goes, then stands in its place at once, not growing in – one row, only no longer typed in
  // (the user, 2026-12-21).
  const [before, setBefore] = useState<{
    draft: typeof ui.areaDraft;
    ids: ReadonlySet<string> | null;
  }>({ draft: null, ids: null });
  if (before.draft !== areaDraft && (areaDraft || before.draft)) {
    setBefore({
      draft: areaDraft,
      ids: areaDraft ? new Set(areas.map((each) => each.id)) : before.ids,
    });
  }
  const made = (id: string) => !!before.ids && !before.ids.has(id);
  const listed = sortedAreas(areaDraft ? areas.filter((each) => !made(each.id)) : areas, sort);
  const unsearched = openRows(
    withDraftRow(listedAreaRows(listed), areaDraft),
    keptOpen,
    shownAnyway,
  );
  // Searched: the hits, each under its area, closed or not.
  const shownAreas: typeof unsearched = fold
    ? listedAreaRows(foundAreas(listed, fold))
    : unsearched;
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
    if (!keptOpen(id) || still) return changeArea(id, null);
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
  const isOpenArea = (id: string) => (keptOpen(id) && !closing.has(id)) || shownAnyway.has(id);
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
        // An Unterbereich's: growing in as the others under its area.
        <MovingGridListItem
          {...moving(null)}
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue="Neuer Bereich"
          className={cn(pageRowClass, twoRowsClass, 'isolate flex items-start overflow-hidden')}
        >
          <NewAreaRowContent />
        </MovingGridListItem>
      ) : (
        // A top area's: no motion's height on it.
        <GridListItem
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue="Neuer Bereich"
          className={cn(pageRowClass, twoRowsClass, 'isolate flex items-end gap-3 overflow-hidden')}
        >
          <NewAreaRowContent />
        </GridListItem>
      )
    ) : depth > 0 ? (
      // An Unterbereich: two rows high as its area (the user, 2026-12-24), never a step in.
      // Picture, mark and name stand at the top at their full height while it folds – the row
      // only uncovers them; laid out by its height, the picture shifted and pushed the row past it.
      <MovingGridListItem
        {...moving(area)}
        key={area.id}
        id={area.id}
        textValue={area.name}
        {...menuProps(area)}
        className={cn(
          pageRowClass,
          twoRowsClass,
          'isolate flex cursor-pointer items-start overflow-hidden',
          ROW_MENU_CLASS,
          area.id === areaId && openRowClass,
        )}
      >
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden',
            twoRowsClass,
          )}
        >
          <CoverPicture cover={areaCover(area, areas) ?? DEFAULT_COVER} />
        </span>
        <span className={cn('flex min-w-0 flex-1 items-end gap-3', twoRowsClass)}>
          <span className={cn(rowMarkClass, rowHeightClass)}>
            <AreaMark area={area} />
          </span>
          {areaNaming === area.id ? (
            // „Umbenennen“: its name typed where it stands, as a new one's (`AreaNameInput`).
            <AreaNameInput area={area} />
          ) : (
            <span className="min-w-0 flex-1 truncate text-sm leading-8 pointer-coarse:leading-9">
              {area.name}
            </span>
          )}
        </span>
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
          twoRowsClass,
          'group/area isolate flex cursor-pointer items-end gap-3 overflow-hidden',
          ROW_MENU_CLASS,
          area.id === areaId && openRowClass,
        )}
      >
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <CoverPicture cover={areaCover(area, areas) ?? DEFAULT_COVER} />
        </span>
        <span className={cn(rowMarkClass, rowHeightClass)}>
          <AreaMark area={area} />
        </span>
        {areaNaming === area.id ? (
          <AreaNameInput area={area} />
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm leading-8 pointer-coarse:leading-9">
            {area.name}
          </span>
        )}
        {/* One under it, from its own row (the user, 2026-12-21): shown under the pointer,
                  with the keys on it, and on the open one. */}
        {canHaveAreasUnder(areas, area) && (
          // In the first row, at its right end, over the picture (the user, 2026-12-21) – the
          // row's own inset from its edge (`PAGE_ROW_INSET`).
          <span
            {...itemControlProps}
            className="absolute top-0 right-1 flex h-8 pointer-coarse:h-9 items-center"
          >
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Neuer Unterbereich in „${area.name}“`}
              title={`Neuer Unterbereich in „${area.name}“`}
              onPress={() => ui.newArea(area)}
              className={cn(
                area.id !== areaId &&
                  'opacity-0 group-hover/area:opacity-100 group-data-focus-visible/area:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100',
              )}
            >
              <PlusIcon />
            </Button>
          </span>
        )}
        {/* Its Unterbereiche shown or not (the user, 2026-12-21) – kept in this browser; a search
            shows its hits among them anyway. */}
        {!fold && hasUnder.has(area.id) && (
          <span {...itemControlProps} className="flex h-8 pointer-coarse:h-9 shrink-0 items-center">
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
  return (
    <GridList
      aria-label="Bereiche"
      renderEmptyState={() => (fold ? <NoHits /> : null)}
      onAction={(id) => {
        if (id !== DRAFT_AREA) void navigate(routes.cloudAreaStart(ui.workspace.id, String(id)));
      }}
      className={cn('w-full', pageRowsClass, className)}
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
            <div className={cn('flex items-center', rowHeightClass)}>
              <FieldSeparator className="w-full" />
            </div>
          </GridListHeader>
          {group.map(areaRow)}
        </GridListSection>
      ))}
    </GridList>
  );
}

/** „Bereiche“'s column: its search and order, the list, at its foot „Neuer Bereich“. */
export function AreasColumn({
  ref,
  width,
  areaId,
  menuProps,
  floating = false,
  appear = false,
}: {
  ref?: Ref<HTMLElement>;
  width: number;
  /** The area open beside it. */
  areaId: string | null;
  /** A row's menu at the pointer. */
  menuProps: ReturnType<typeof useAreaMenu>['propsFor'];
  /** Over the page, from the side bar (`CommunityFloat`): as high as its card. */
  floating?: boolean;
  /** Its list unfolds from the top as it comes. */
  appear?: boolean;
}) {
  const ui = useCloud();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useAreaSort();
  return (
    <ColumnFrame
      ref={ref}
      title="Bereiche"
      width={width}
      floating={floating}
      appear={appear}
      action={<AreaSortMenu sort={sort} onSort={setSort} />}
      search={
        <ColumnSearch
          value={query}
          onChange={setQuery}
          label="Bereiche durchsuchen"
          placeholder="Bereiche durchsuchen …"
        />
      }
      foot={
        ui.home?.canCreateAreas && (
          <NewRow label="Neuer Bereich" icon={RowsPlusBottomIcon} onAction={() => ui.newArea()} />
        )
      }
    >
      <AreasList
        query={query}
        onQuery={setQuery}
        sort={sort}
        areaId={areaId}
        menuProps={menuProps}
        floating={floating}
      />
    </ColumnFrame>
  );
}
