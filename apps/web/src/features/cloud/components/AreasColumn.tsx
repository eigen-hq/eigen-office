import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { ROW_MENU_CLASS, useRowMenus } from '@/hooks/use-row-menu';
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
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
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
  ArchiveIcon,
  CaretDownIcon,
  CaretUpIcon,
  LockSimpleIcon,
  PlusIcon,
  RowsPlusBottomIcon,
  UsersFourIcon,
} from '@phosphor-icons/react';
import { searchFold, type CloudArea } from '@slider/shared';
import { readJson, writeJson } from '@/lib/storage';
import { AreaMark } from './AreaMark';
import { CoverPicture } from './CloudPage';
import { COLUMN_WIDTH, ColumnFrame, NewRow, NoHits } from './ColumnFrame';
import { SortMenu } from './ListToolbar';
import { ColumnSearch } from './ColumnSearch';
import { CoverRow, CoverRowName } from './CoverRow';
import { AreaNameInput, NewAreaRowContent } from './NewAreaRow';
import {
  FoldMark,
  foldedAfter,
  MovingGridListItem,
  TabSlide,
  useCameIn,
  useMotionTiming,
} from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { useCloud } from '../hooks/useCloud';
import { useStoredChoice } from '../hooks/useStoredChoice';
import {
  areaCover,
  areaTabOf,
  canHaveAreasUnder,
  foundAreas,
  listedAreaRows,
  withClosedAreas,
  withOwnArea,
  type AreaTab,
} from '../lib/areas';
import { t } from '@/lib/i18n';

/** How the areas are listed (the user, 2026-12-21), kept in this browser. */
const AREA_SORTS = [
  { value: 'made', label: t('Wie angelegt') },
  { value: 'name', label: t('Name') },
  { value: 'active', label: t('Zuletzt aktiv') },
] as const;
type AreaSort = (typeof AREA_SORTS)[number]['value'];
const AREA_SORT_KEY = 'slider.community.areaSort';

export const useAreaSort = () =>
  useStoredChoice(
    AREA_SORT_KEY,
    AREA_SORTS.map((each) => each.value),
    'made',
  );

/** Its button: the list's order. */
export function AreaSortMenu({
  sort,
  onSort,
}: {
  sort: AreaSort;
  onSort: (sort: AreaSort) => void;
}) {
  return <SortMenu sorts={AREA_SORTS} sort={sort} onSort={onSort} />;
}

/** The areas in use, and those in „Archiv“ (the user, 2026-12-26). */
const AREA_TABS = [
  { value: 'areas', label: t('Bereiche'), icon: UsersFourIcon },
  { value: 'archive', label: t('Archiv'), icon: ArchiveIcon },
] as const;
export const areaTabPlace = (tab: AreaTab) => ({
  of: 'bereiche',
  at: [AREA_TABS.findIndex((each) => each.value === tab)],
});

export function AreaListTabs() {
  const { areaTab, setAreaTab } = useCloud();
  return (
    <SegmentedControl
      label={t('Bereiche zeigen')}
      segments={AREA_TABS}
      value={areaTab}
      onChange={setAreaTab}
    />
  );
}

/**
 * The areas in that order – each still under its own, the two from the start still first. As made,
 * Unterbereiche have the newest on top, where its name was typed (the user, 2026-12-26).
 */
function sortedAreas(areas: readonly CloudArea[], sort: AreaSort): CloudArea[] {
  if (sort === 'made')
    return [
      ...areas.filter((area) => !area.parentId),
      ...areas
        .filter((area) => area.parentId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    ];
  // Nothing done in it yet: an Unterbereich counts from when it was made, so a new one is on top.
  const active = (area: CloudArea) => area.activeAt ?? (area.parentId ? area.createdAt : '');
  const by =
    sort === 'name'
      ? (a: CloudArea, b: CloudArea) => a.name.localeCompare(b.name, 'de')
      : (a: CloudArea, b: CloudArea) => active(b).localeCompare(active(a));
  return [...areas].sort(by);
}

/** The row a new area's name is typed into, where it will stand (no area has this id). */
const DRAFT_AREA = ':entwurf';

/**
 * The rows with the new one's among them (the user, 2026-12-21): right under its area, before the
 * ones already there (the user, 2026-12-26); at the top level at the end, where it is then listed.
 */
function withDraftRow(
  rows: { area: CloudArea; depth: number }[],
  draft: { parentId: string | null } | null,
): { area: CloudArea | null; depth: number }[] {
  if (!draft) return rows;
  const at = draft.parentId ? rows.findIndex(({ area }) => area.id === draft.parentId) : -1;
  if (at < 0) return [...rows, { area: null, depth: 0 }];
  const depth = rows[at]!.depth + 1;
  return [...rows.slice(0, at + 1), { area: null, depth }, ...rows.slice(at + 1)];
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
    // Nothing kept: all as at first.
    const set = readJson(
      key,
      (kept) =>
        new Set(
          Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [],
        ),
      new Set<string>(),
    );
    if (also && openFirst) set.delete(also);
    else if (also) set.add(also);
    return set;
  });
  const isOpen = (id: string) => turned.has(id) !== openFirst;
  const change = (id: string, to: boolean | null) =>
    setTurned((was) => {
      if (to !== null && (was.has(id) !== openFirst) === to) {
        // Open from the first show: kept so from now on.
        writeJson(key, [...was]);
        return was;
      }
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      writeJson(key, [...next]);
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
  const menu = useRowMenus<CloudArea>();
  const propsFor = (on: CloudArea) =>
    on.access === 'manage' || on.closed ? menu.propsFor(on).props : {};
  return { area: menu.of, at: menu.at, close: menu.close, propsFor };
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
  const areaDraft = floating || ui.areaTab === 'archive' ? null : ui.areaDraft;
  const areaNaming = floating ? null : ui.areaNaming;
  const navigate = useNavigate();
  // A new one's row stands among all the areas, not among a search's hits.
  const fold = areaDraft ? '' : searchFold(query.trim());
  useEffect(() => {
    if (areaDraft) onQuery('');
  }, [areaDraft, onQuery]);
  const all = withClosedAreas(ui.home) ?? [];
  const areas = all.filter((each) => areaTabOf(each) === ui.areaTab);
  // An Unterbereich opened beside: the area above it opens with it – and stays so, to close by hand.
  // Open from the column's first show: it stands with the list, not after it (they fought, the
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
      ids: areaDraft ? new Set(all.map((each) => each.id)) : before.ids,
    });
  }
  const made = (id: string) => !!before.ids && !before.ids.has(id);
  const listed = sortedAreas(areaDraft ? areas.filter((each) => !made(each.id)) : areas, sort);
  // Closed, its Unterbereiche shrink away first, as Post's rows (the user, 2026-12-21): still shown.
  const [closing, setClosing] = useState<ReadonlySet<string>>(() => new Set());
  const isClosing = (id: string) => closing.has(id) && !keptOpen(id);
  const unsearched = openRows(
    withDraftRow(listedAreaRows(listed), areaDraft),
    (id) => keptOpen(id) || closing.has(id),
    shownAnyway,
  );
  // Searched: the hits, each under its area, closed or not.
  const shownAreas: typeof unsearched = fold
    ? listedAreaRows(foundAreas(listed, fold))
    : unsearched;
  const { ms: motionMs, still } = useMotionTiming();
  const closingTimers = useRef(new Map<string, number>());
  const toggleArea = (id: string) => {
    if (keptOpen(id) && !still) {
      window.clearTimeout(closingTimers.current.get(id));
      setClosing((was) => new Set(was).add(id));
      closingTimers.current.set(
        id,
        window.setTimeout(() => {
          setClosing((was) => {
            const next = new Set(was);
            next.delete(id);
            return next;
          });
        }, foldedAfter(motionMs)),
      );
    }
    // Kept at once: one may be on another page before they are gone. Pressed again meanwhile they grow
    // back from where they are.
    changeArea(id, null);
  };
  const isOpenArea = (id: string) => keptOpen(id) || shownAnyway.has(id);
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
    return Boolean(before && before.length > 1 && !isClosing(keyOf(before[0]!.area)));
  };
  // What newly stands there grows in: Unterbereiche opened – not what a search brings back.
  const areasCame = useCameIn(unsearched.map(({ area }) => cameKey(area)));
  /** A row's motion: grown in when it came, shrinking away under an area closing. */
  const moving = (area: CloudArea | null) => ({
    slide: false,
    appear: areasCame.has(cameKey(area)) && !(area && made(area.id)),
    leave: isClosing(topOf.get(keyOf(area)) ?? '') && area?.id !== topOf.get(keyOf(area)),
  });
  const nameOf = (area: CloudArea) =>
    areaNaming === area.id ? (
      // „Umbenennen“: its name typed where it stands, as a new one's (`AreaNameInput`).
      <AreaNameInput area={area} />
    ) : (
      <CoverRowName>{area.name}</CoverRowName>
    );
  const areaRow = ({ area, depth }: { area: CloudArea | null; depth: number }) =>
    area === null ? (
      depth > 0 ? (
        // An Unterbereich's: growing in as the others under its area.
        <MovingGridListItem
          {...moving(null)}
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue={t('Neuer Bereich')}
          className={cn(pageRowClass, twoRowsClass, 'isolate flex items-start overflow-hidden')}
        >
          <NewAreaRowContent />
        </MovingGridListItem>
      ) : (
        // A top area's: no motion's height on it.
        <GridListItem
          key={DRAFT_AREA}
          id={DRAFT_AREA}
          textValue={t('Neuer Bereich')}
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
          <CoverPicture cover={areaCover(area, all) ?? DEFAULT_COVER} />
        </span>
        <span className={cn('flex min-w-0 flex-1 items-end gap-3', twoRowsClass)}>
          <span className={cn(rowMarkClass, rowHeightClass)}>
            <AreaMark area={area} />
          </span>
          {nameOf(area)}
          {area.closed && <ClosedMark />}
        </span>
      </MovingGridListItem>
    ) : (
      <CoverRow
        key={area.id}
        id={area.id}
        textValue={area.name}
        {...menuProps(area)}
        cover={areaCover(area, all) ?? DEFAULT_COVER}
        mark={<AreaMark area={area} />}
        isOpen={area.id === areaId}
        className="group/area"
      >
        {nameOf(area)}
        {area.closed && <ClosedMark />}
        {/* One under it, from its own row (the user, 2026-12-21): shown under the pointer,
                  with the keys on it, and on the open one. */}
        {canHaveAreasUnder(all, area) && (
          // In the first row, at its right end, over the picture (the user, 2026-12-21) – the
          // row's own inset from its edge (`PAGE_ROW_INSET`).
          <span
            {...itemControlProps}
            className="absolute top-0 right-1 flex h-8 pointer-coarse:h-9 items-center"
          >
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('Neuer Unterbereich in „{{name}}“', { name: area.name })}
              title={t('Neuer Unterbereich in „{{name}}“', { name: area.name })}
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
              // Said in its name, as the agents' – `aria-expanded` would give it a ground, unlike the plus.
              aria-label={t('Unterbereiche von „{{name}}“ {{value}}', {
                name: area.name,
                value: isOpenArea(area.id) ? t('zuklappen') : t('aufklappen'),
              })}
              title={isOpenArea(area.id) ? t('Zuklappen') : t('Aufklappen')}
              onPress={() => toggleArea(area.id)}
            >
              {isOpenArea(area.id) ? <CaretUpIcon /> : <CaretDownIcon />}
            </Button>
          </span>
        )}
      </CoverRow>
    );
  return (
    <GridList
      aria-label={t('Bereiche')}
      renderEmptyState={() =>
        fold ? (
          <NoHits />
        ) : ui.areaTab === 'archive' ? (
          <NoHits>{t('Nichts im Archiv')}</NoHits>
        ) : null
      }
      onAction={(id) => {
        // Not in it: who is, not what is in it.
        const closed = ui.home?.closedAreas?.find((each) => each.id === id);
        if (closed) ui.areaPeople(closed);
        else if (id !== DRAFT_AREA)
          void navigate(routes.cloudAreaStart(ui.workspace.id, String(id)));
      }}
      className={cn('w-full', pageRowsClass, className)}
    >
      {areaGroups.map((group, index) => (
        // After an opened area's Unterbereiche, before the next area: a line, one row high
        // as any (the user, 2026-12-21) – as above „Weitere Personen“; else no room at all.
        <GridListSection
          key={keyOf(group[0]!.area)}
          aria-label={group[0]!.area?.name ?? t('Neuer Bereich')}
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

/** On a private area an admin is not in: they see that it is there, not what is in it. */
function ClosedMark() {
  const words = t('Privat – du gehörst nicht dazu');
  return (
    <TooltipTrigger>
      <span
        role="img"
        aria-label={words}
        className={cn('flex shrink-0 items-center pr-1 text-muted-foreground', rowHeightClass)}
      >
        <LockSimpleIcon />
      </span>
      <Tooltip>{words}</Tooltip>
    </TooltipTrigger>
  );
}

/** „Bereiche“'s column: its tabs, its search and order, the list, at its foot „Neuer Bereich“. */
export function AreasColumn({
  areaId,
  menuProps,
  floating = false,
}: {
  /** The area open beside it. */
  areaId: string | null;
  /** A row's menu at the pointer. */
  menuProps: ReturnType<typeof useAreaMenu>['propsFor'];
  /** Over the page, from the side bar (`CommunityFloat`): as high as its card. */
  floating?: boolean;
}) {
  const ui = useCloud();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useAreaSort();
  const { areaTab, setAreaTab } = ui;
  // The area opened beside it is in the list shown, also once it is put away or brought back.
  const openArea = withOwnArea(ui.home)?.find((each) => each.id === areaId);
  const openTab = openArea && areaTabOf(openArea);
  useEffect(() => {
    if (openTab) setAreaTab(openTab);
  }, [areaId, openTab, setAreaTab]);
  return (
    <ColumnFrame
      title={t('Bereiche')}
      width={COLUMN_WIDTH}
      floating={floating}
      head={
        <div className="flex shrink-0">
          <AreaListTabs />
        </div>
      }
      action={<AreaSortMenu sort={sort} onSort={setSort} />}
      search={
        <ColumnSearch
          value={query}
          onChange={setQuery}
          label={t('Bereiche durchsuchen')}
          placeholder={t('Bereiche durchsuchen …')}
        />
      }
      foot={
        ui.home?.canCreateAreas &&
        areaTab === 'areas' && (
          <NewRow
            label={t('Neuer Bereich')}
            icon={RowsPlusBottomIcon}
            onAction={() => ui.newArea()}
          />
        )
      }
    >
      <TabSlide tab={areaTabPlace(areaTab)}>
        <AreasList
          key={areaTab}
          query={query}
          onQuery={setQuery}
          sort={sort}
          areaId={areaId}
          menuProps={menuProps}
          floating={floating}
        />
      </TabSlide>
    </ColumnFrame>
  );
}
