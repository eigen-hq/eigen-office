import type { ReactNode } from 'react';
import { BarMake } from '@/components/bar-actions';
import { SegmentedControl } from '@/components/segmented-control';
import { ChoiceGroup } from '@/components/choice-group';
import { FilterReset } from '@/components/filter-reset';
import { PageAction } from '@/components/page-action';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { SORT_OPTIONS, type CloudSort, type CloudView } from '../lib/kinds';
import { PageTools } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTightRow } from '@/hooks/use-tight-row';
import { PHONE_QUERY, useBarMenu } from '@/lib/path-end';
import {
  CaretDownIcon,
  ColumnsIcon,
  FunnelIcon,
  ListBulletsIcon,
  SortAscendingIcon,
  SquaresFourIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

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
const VIEW_SEGMENTS: readonly ViewSegment[] = [
  { value: 'list', label: t('Liste'), icon: ListBulletsIcon },
  { value: 'tiles', label: t('Kacheln'), icon: SquaresFourIcon },
  { value: 'columns', label: t('Spalten'), icon: ColumnsIcon },
];

/** Those a place offers: „Spalten“ where it has them, never on a phone (`useCloudView`). */
export function useViewSegments(columns = true) {
  const phone = useMediaQuery(PHONE_QUERY);
  return columns && !phone ? VIEW_SEGMENTS : VIEW_SEGMENTS.slice(0, 2);
}

/** Narrower (px), the action keeps only its sign. */
const ROOM_FOR_NAME = 800;

/**
 * The row under the title, as „Aufgaben“'s (`TodoToolbar`) and Post's: on the left the page's tabs
 * (`lead`), on the right the search, a page's own filter (`FilterMenu`), the page's one action and,
 * always last (the user, 2026-12-24), how the list is drawn – on a phone one button in the bar that
 * goes on to the next with every tap (the user, 2026-12-27), or without tabs in their place.
 * Without room – a file's details beside, a phone – the tabs keep their names and scroll sideways
 * (the user, 2026-12-23); only the action is asked for `tight`. Files have no filter by kind (the
 * user, 2026-12-27); „Kontakte“ names its own filters and orders.
 */
export function ListToolbar<Filter extends string = string, Sort extends string = CloudSort>({
  lead,
  search,
  filter,
  filters,
  filterLabel = '',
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
  const phone = useMediaQuery(PHONE_QUERY);
  const { row, tight } = useTightRow(ROOM_FOR_NAME);
  const segments = useViewSegments(columns);
  const shownAs = view === 'columns' && !columns ? 'list' : view;
  const views = shownAs && onViewChange && (
    <SegmentedControl<CloudView>
      label={t('Ansicht')}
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
            <Button variant="ghost" title={t('Sortieren nach')} className="shrink-0">
              <span className="sr-only">{t('Sortieren nach')}</span>
              {sorts.find((each) => each.value === sort)?.label}
              <CaretDownIcon data-icon="inline-end" />
            </Button>
            <DropdownMenu placement="bottom end" className="w-auto">
              <SortGroup sort={sort} sorts={sorts} onSortChange={onSortChange} />
            </DropdownMenu>
          </DropdownMenuTrigger>
        )}
        {/* On a phone left of the search in one dock, as what is made on Post or Bereiche. */}
        <BarMake>
          {filter && filters && onFilterChange && (
            <FilterMenu
              filter={filter}
              filters={filters}
              label={filterLabel}
              onFilterChange={onFilterChange}
            />
          )}
          {phone && lead && shownAs && onViewChange && (
            <ViewTurn views={segments} view={shownAs} onViewChange={onViewChange} />
          )}
          {action?.(tight)}
        </BarMake>
        {!phone && views && <div className="flex shrink-0">{views}</div>}
      </PageTools>
      {/* In the head, as every phone page's order (the user, 2026-12-25). */}
      {phone && sort && onSortChange && (
        <PageTools inHead>
          <SortMenu sorts={sorts} sort={sort} onSort={onSortChange} />
        </PageTools>
      )}
    </div>
  );
}

/** „Ansicht“ in the phone's bar: the sign of how the list is drawn, a tap draws it the next way. */
function ViewTurn({
  views,
  view,
  onViewChange,
}: {
  views: readonly ViewSegment[];
  view: CloudView;
  onViewChange: (view: CloudView) => void;
}) {
  const at = views.findIndex((each) => each.value === view);
  const now = views[at];
  const next = views[(at + 1) % views.length];
  if (!now || !next) return null;
  return (
    <PageAction
      icon={<now.icon />}
      label={t('Ansicht: {{label}}', { label: now.label })}
      word={t('Ansicht')}
      onPress={() => onViewChange(next.value)}
      className="shrink-0"
    />
  );
}

/**
 * „Filter“ as on „Aufgaben“ (`TodoFilter`) and in Post: its icon, a menu with its choices (`filters`) –
 * one picked, the icon is filled, which one its tooltip says.
 */
function FilterMenu<Filter extends string>({
  filter,
  filters,
  label,
  onFilterChange,
}: {
  filter: Filter;
  filters: readonly ListFilter<Filter>[];
  label: string;
  onFilterChange: (filter: Filter) => void;
}) {
  const barMenu = useBarMenu();
  const picked = filters.find((each) => each.value === filter);
  const all = filters[0];
  const named = !picked || picked === all ? null : t('Filter: {{label}}', { label: picked.label });
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon weight={named ? 'fill' : 'regular'} />}
        label={named ?? t('Nach {{label}} filtern', { label })}
        word={t('Filter')}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        <ChoiceGroup
          label={label}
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
        {named && all && <FilterReset onReset={() => onFilterChange(all.value)} />}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** The list's order as its sign alone: at the end of a column's search, on a phone in the page's head. */
export function SortMenu<Sort extends string>({
  sorts,
  sort,
  onSort,
}: {
  sorts: readonly { value: Sort; label: string }[];
  sort: Sort;
  onSort: (sort: Sort) => void;
}) {
  return (
    <DropdownMenuTrigger>
      <Button variant="ghost" size="icon" aria-label={t('Sortieren')} title={t('Sortieren')}>
        <SortAscendingIcon />
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        <SortGroup sort={sort} sorts={sorts} onSortChange={onSort} />
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** What the list is ordered by, one picked. */
function SortGroup<Sort extends string>({
  sort,
  sorts,
  onSortChange,
}: {
  sort: Sort;
  sorts: readonly { value: Sort; label: string }[];
  onSortChange: (sort: Sort) => void;
}) {
  return (
    <ChoiceGroup
      label={t('Sortieren nach')}
      options={sorts.map(({ value, label }) => ({ key: value, label }))}
      current={sort}
      onPick={(key) => {
        const next = sorts.find((each) => each.value === key);
        if (next) onSortChange(next.value);
      }}
    />
  );
}
