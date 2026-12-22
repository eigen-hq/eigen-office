import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SegmentedControl } from '@/components/segmented-control';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CLOUD_SORTS,
  SORT_LABELS,
  TYPE_FILTERS,
  type CloudSort,
  type CloudView,
  type TypeFilter,
} from '../lib/kinds';
import { ColumnsIcon, FunnelIcon, ListBulletsIcon, SquaresFourIcon } from '@phosphor-icons/react';

/** Narrower (px), tabs and action keep only their signs: with all names the row no longer fits. */
const ROOM_FOR_NAMES = 800;

/**
 * The row under the title, as „Aufgaben“'s (`TodoToolbar`) and Post's: on the left the page's tabs
 * (`lead`) – or, without any, how the list is drawn –, on the right the search, how it is drawn,
 * what kind of files (`TypeFilterMenu`) and the page's one action. Without room for their names –
 * a file's details beside, a phone – tabs and action are asked for `tight`.
 */
export function ListToolbar({
  lead,
  search,
  filter,
  onFilterChange,
  sort,
  onSortChange,
  view,
  onViewChange,
  columns = false,
  action,
}: {
  lead?: ((tight: boolean) => ReactNode) | undefined;
  /** The page's own search field (`ViewSearch`). */
  search?: ReactNode;
  filter?: TypeFilter;
  onFilterChange?: (filter: TypeFilter) => void;
  /** Where no header over the rows sorts (tiles, columns). */
  sort?: CloudSort;
  onSortChange?: (sort: CloudSort) => void;
  /** Without them the page has only its rows: no switch. */
  view?: CloudView;
  onViewChange?: (view: CloudView) => void;
  /** The place can be shown as columns; elsewhere that choice shows as the list. */
  columns?: boolean;
  /** At the right end: „Hinzufügen“. */
  action?: (tight: boolean) => ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => setTight(element.getBoundingClientRect().width < ROOM_FOR_NAMES);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const views = view && onViewChange && (
    <SegmentedControl<CloudView>
      label="Ansicht"
      // Beside tabs their signs alone; as the row's only tabs, as on „Notizen“, with their names.
      iconOnly={!!lead}
      value={view === 'columns' && !columns ? 'list' : view}
      onChange={onViewChange}
      segments={[
        { value: 'list', label: 'Liste', icon: ListBulletsIcon },
        { value: 'tiles', label: 'Kacheln', icon: SquaresFourIcon },
        ...(columns ? [{ value: 'columns' as const, label: 'Spalten', icon: ColumnsIcon }] : []),
      ]}
    />
  );
  return (
    <div ref={row} className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
      <div className="flex max-w-full min-w-0">{lead?.(tight) ?? views}</div>
      <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
        {search}
        {sort && onSortChange && (
          <Select
            aria-label="Sortieren nach"
            value={sort}
            onChange={(key) => onSortChange(key as CloudSort)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {CLOUD_SORTS.map((each) => (
                  <SelectItem key={each} id={each}>
                    {SORT_LABELS[each]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {lead && views && <div className="flex shrink-0">{views}</div>}
        {filter && onFilterChange && <TypeFilterMenu filter={filter} onChange={onFilterChange} />}
        {action?.(tight)}
      </div>
    </div>
  );
}

/**
 * „Filter“ as on „Aufgaben“ (`TodoFilter`) and in Post: its icon, a menu with the kinds of files –
 * one picked, the icon stands on its ground, which one its tooltip says.
 */
function TypeFilterMenu({
  filter,
  onChange,
}: {
  filter: TypeFilter;
  onChange: (filter: TypeFilter) => void;
}) {
  const picked = TYPE_FILTERS.find((each) => each.value === filter);
  const named = filter === 'all' || !picked ? null : `Filter: ${picked.label}`;
  return (
    <DropdownMenuTrigger>
      <Button
        variant={named ? 'secondary' : 'ghost'}
        size="icon"
        aria-label={named ?? 'Nach Art filtern'}
        title={named ?? 'Nach Art filtern'}
        className="shrink-0"
      >
        <FunnelIcon />
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        <DropdownMenuGroup
          aria-label="Art"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const key = keys === 'all' ? undefined : [...keys][0];
            const next = TYPE_FILTERS.find((each) => each.value === key);
            if (next) onChange(next.value);
          }}
        >
          <DropdownMenuLabel>Art</DropdownMenuLabel>
          {TYPE_FILTERS.map(({ value, label, icon: Icon }) => (
            <DropdownMenuItem key={value} id={value} textValue={label}>
              <Icon />
              <span>{label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
