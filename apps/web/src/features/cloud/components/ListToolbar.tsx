import type { ReactNode } from 'react';
import { SegmentedControl } from '@/components/segmented-control';
import { ChoiceGroup } from '@/components/choice-group';
import { PageAction } from '@/components/page-action';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import {
  SORT_OPTIONS,
  TYPE_FILTERS,
  type CloudSort,
  type CloudView,
  type TypeFilter,
} from '../lib/kinds';
import { PageTools } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTightRow } from '@/hooks/use-tight-row';
import { PHONE_QUERY, useBarMenu } from '@/lib/path-end';
import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  ColumnsIcon,
  FunnelIcon,
  ListBulletsIcon,
  SquaresFourIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/** What the filter offers: the first keeps everything. */
interface ListFilter<Filter extends string> {
  value: Filter;
  label: string;
  icon?: PhosphorIcon;
  /** A picture of its own instead of an icon (an area's mark). */
  mark?: ReactNode;
  /** The one it lies under (an Unterbereich: its area) and whether it can be picked (`ChoiceOption`). */
  within?: string | null;
  pickable?: boolean;
}

type ViewSegment = { value: CloudView; label: string; icon: PhosphorIcon };

/** How files are drawn, „Spalten“ last: not everywhere. */
export const VIEW_SEGMENTS: readonly ViewSegment[] = [
  { value: 'list', label: 'Liste', icon: ListBulletsIcon },
  { value: 'tiles', label: 'Kacheln', icon: SquaresFourIcon },
  { value: 'columns', label: 'Spalten', icon: ColumnsIcon },
];

/** Narrower (px), the action keeps only its sign. */
const ROOM_FOR_NAME = 800;

/**
 * The row under the title, as „Aufgaben“'s (`TodoToolbar`) and Post's: on the left the page's tabs
 * (`lead`), on the right the search, what kind of files (`ListMenu`), the page's one action and,
 * always last (the user, 2026-12-24), how the list is drawn – on a phone in the menu, or without
 * tabs in their place. Without room – a file's details beside, a phone – the tabs keep their names
 * and scroll sideways (the user, 2026-12-23); only the action is asked for `tight`. Files unless a
 * page names its own filters and orders („Kontakte“).
 */
export function ListToolbar<Filter extends string = TypeFilter, Sort extends string = CloudSort>({
  lead,
  search,
  filter,
  filters = TYPE_FILTERS as unknown as readonly ListFilter<Filter>[],
  filterLabel = 'Art',
  onFilterChange,
  sort,
  sorts = SORT_OPTIONS as unknown as readonly { value: Sort; label: string }[],
  onSortChange,
  view,
  onViewChange,
  columns = false,
  action,
}: {
  lead?: ReactNode;
  /** The page's own search field (`ViewSearch`). */
  search?: ReactNode;
  filter?: Filter;
  filters?: readonly ListFilter<Filter>[];
  /** What it filters by, as its menu says it. */
  filterLabel?: string;
  onFilterChange?: (filter: Filter) => void;
  /** Where no header over the rows sorts (tiles, columns). */
  sort?: Sort;
  sorts?: readonly { value: Sort; label: string }[];
  onSortChange?: (sort: Sort) => void;
  /** Without them the page has only its rows: no switch. */
  view?: CloudView;
  onViewChange?: (view: CloudView) => void;
  /** The place can be shown as columns; elsewhere that choice shows as the list. */
  columns?: boolean;
  /** At the right end: „Hinzufügen“. */
  action?: (tight: boolean) => ReactNode;
}) {
  // The order in the menu with the filter: up in the path's row is no room for its field.
  const phone = useMediaQuery(PHONE_QUERY);
  const { row, tight } = useTightRow(ROOM_FOR_NAME);
  const segments = columns ? VIEW_SEGMENTS : VIEW_SEGMENTS.slice(0, 2);
  const shownAs = view === 'columns' && !columns ? 'list' : view;
  // Beside tabs a phone has them in the menu.
  const inMenu = phone && lead && shownAs && onViewChange;
  const views = shownAs && onViewChange && (
    <SegmentedControl<CloudView>
      label="Ansicht"
      // At the right end their signs alone; as a phone's only tabs, as on „Notizen“, with their names.
      iconOnly={!phone}
      value={shownAs}
      onChange={onViewChange}
      segments={segments}
    />
  );
  return (
    <div ref={row} className="flex min-w-0 shrink-0 items-center gap-2">
      <div className="flex max-w-full min-w-0">{lead ?? (phone && views)}</div>
      <PageTools className="pl-8">
        {search}
        {!phone && sort && onSortChange && (
          // A ghost button as the row's others, no field's frame (the user, 2026-12-24).
          <DropdownMenuTrigger>
            <Button variant="ghost" title="Sortieren nach" className="shrink-0">
              <span className="sr-only">Sortieren nach</span>
              {sorts.find((each) => each.value === sort)?.label}
              <CaretDownIcon data-icon="inline-end" />
            </Button>
            <DropdownMenu placement="bottom end" className="w-auto">
              <SortGroup sort={sort} sorts={sorts} onSortChange={onSortChange} />
            </DropdownMenu>
          </DropdownMenuTrigger>
        )}
        {((filter && onFilterChange) || (phone && sort && onSortChange) || inMenu) && (
          <ListMenu
            {...(inMenu && { views: segments, view: shownAs, onViewChange })}
            {...(filter && onFilterChange && { filter, filters, filterLabel, onFilterChange })}
            {...(phone && sort && onSortChange && { sort, sorts, onSortChange })}
          />
        )}
        {action?.(tight)}
        {!phone && views && <div className="flex shrink-0">{views}</div>}
      </PageTools>
    </div>
  );
}

/**
 * „Filter“ as on „Aufgaben“ (`TodoFilter`) and in Post: its icon, a menu with the kinds (`filters`) –
 * one picked, the icon stands on its ground, which one its tooltip says. On a phone the order is in
 * it too – or alone, where nothing filters –, and beside tabs how the list is drawn.
 */
function ListMenu<Filter extends string, Sort extends string>({
  views,
  view,
  onViewChange,
  filter,
  filters = [],
  filterLabel = '',
  onFilterChange,
  sort,
  sorts = [],
  onSortChange,
}: {
  /** How the list is drawn, on a phone. */
  views?: readonly ViewSegment[];
  view?: CloudView;
  onViewChange?: (view: CloudView) => void;
  filter?: Filter;
  filters?: readonly ListFilter<Filter>[];
  filterLabel?: string;
  onFilterChange?: (filter: Filter) => void;
  sort?: Sort;
  sorts?: readonly { value: Sort; label: string }[];
  onSortChange?: (sort: Sort) => void;
}) {
  const barMenu = useBarMenu();
  // Each part under its heading, where there is more than one.
  const headed =
    [views && onViewChange, filter && onFilterChange, sort && onSortChange].filter(Boolean).length >
    1;
  const picked = filters.find((each) => each.value === filter);
  const named = !picked || picked === filters[0] ? null : `Filter: ${picked.label}`;
  const label =
    named ?? (views ? 'Ansicht' : filter ? `Nach ${filterLabel} filtern` : 'Sortieren nach');
  const ShownAs = views?.find((each) => each.value === view)?.icon ?? ListBulletsIcon;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={views ? <ShownAs /> : filter ? <FunnelIcon /> : <ArrowsDownUpIcon />}
        label={label}
        word={views ? 'Ansicht' : filter ? 'Filter' : 'Sortieren'}
        on={named !== null}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        {views && view && onViewChange && (
          <ChoiceGroup
            label="Ansicht"
            {...(headed && { heading: 'Ansicht' })}
            options={views.map(({ value, label, icon: Icon }) => ({
              key: value,
              label,
              mark: <Icon />,
            }))}
            current={view}
            onPick={(key) => {
              const next = views.find((each) => each.value === key);
              if (next) onViewChange(next.value);
            }}
          />
        )}
        {filter && onFilterChange && (
          <ChoiceGroup
            label={filterLabel}
            {...(headed && { heading: filterLabel })}
            options={filters.map(({ value, label, icon: Icon, mark, within, pickable }) => ({
              key: value,
              label,
              mark: mark ?? (Icon && <Icon />),
              within,
              pickable,
            }))}
            current={filter}
            onPick={(key) => {
              const next = filters.find((each) => each.value === key);
              if (next) onFilterChange(next.value);
            }}
            leftwards
          />
        )}
        {sort && onSortChange && (
          <SortGroup sort={sort} sorts={sorts} onSortChange={onSortChange} headed={headed} />
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** What the list is ordered by, one picked. */
export function SortGroup<Sort extends string>({
  sort,
  sorts,
  onSortChange,
  headed = false,
}: {
  sort: Sort;
  sorts: readonly { value: Sort; label: string }[];
  onSortChange: (sort: Sort) => void;
  headed?: boolean;
}) {
  return (
    <ChoiceGroup
      label="Sortieren nach"
      {...(headed && { heading: 'Sortieren nach' })}
      options={sorts.map(({ value, label }) => ({ key: value, label }))}
      current={sort}
      onPick={(key) => {
        const next = sorts.find((each) => each.value === key);
        if (next) onSortChange(next.value);
      }}
    />
  );
}
