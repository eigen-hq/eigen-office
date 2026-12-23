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
import { PageTools } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY } from '@/lib/path-end';
import {
  ArrowsDownUpIcon,
  ColumnsIcon,
  FunnelIcon,
  ListBulletsIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';

/** Narrower (px), the action keeps only its sign. */
const ROOM_FOR_NAME = 800;

/**
 * The row under the title, as „Aufgaben“'s (`TodoToolbar`) and Post's: on the left the page's tabs
 * (`lead`) – or, without any, how the list is drawn –, on the right the search, how it is drawn,
 * what kind of files (`ListMenu`) and the page's one action. Without room – a file's details
 * beside, a phone – the tabs keep their names and scroll sideways (the user, 2026-12-23); only the
 * action is asked for `tight`.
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
  lead?: ReactNode;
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
  // The order in the menu with the filter: up in the path's row is no room for its field.
  const phone = useMediaQuery(PHONE_QUERY);
  const row = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => setTight(element.getBoundingClientRect().width < ROOM_FOR_NAME);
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
    <div ref={row} className="flex min-w-0 shrink-0 items-center gap-2">
      <div className="flex max-w-full min-w-0">{lead ?? views}</div>
      <PageTools className="pl-8">
        {search}
        {!phone && sort && onSortChange && (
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
        {((filter && onFilterChange) || (phone && sort && onSortChange)) && (
          <ListMenu
            {...(filter && onFilterChange && { filter, onFilterChange })}
            {...(phone && sort && onSortChange && { sort, onSortChange })}
          />
        )}
        {action?.(tight)}
      </PageTools>
    </div>
  );
}

/**
 * „Filter“ as on „Aufgaben“ (`TodoFilter`) and in Post: its icon, a menu with the kinds of files –
 * one picked, the icon stands on its ground, which one its tooltip says. On a phone the order is in
 * it too – or alone, where nothing filters.
 */
function ListMenu({
  filter,
  onFilterChange,
  sort,
  onSortChange,
}: {
  filter?: TypeFilter;
  onFilterChange?: (filter: TypeFilter) => void;
  sort?: CloudSort;
  onSortChange?: (sort: CloudSort) => void;
}) {
  const picked = TYPE_FILTERS.find((each) => each.value === filter);
  const named = !filter || filter === 'all' || !picked ? null : `Filter: ${picked.label}`;
  const label = named ?? (filter ? 'Nach Art filtern' : 'Sortieren nach');
  return (
    <DropdownMenuTrigger>
      <Button
        variant={named ? 'secondary' : 'ghost'}
        size="icon"
        aria-label={label}
        title={label}
        className="shrink-0"
      >
        {filter ? <FunnelIcon /> : <ArrowsDownUpIcon />}
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        {filter && onFilterChange && (
          <DropdownMenuGroup
            aria-label="Art"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[filter]}
            onSelectionChange={(keys) => {
              const key = keys === 'all' ? undefined : [...keys][0];
              const next = TYPE_FILTERS.find((each) => each.value === key);
              if (next) onFilterChange(next.value);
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
        )}
        {sort && onSortChange && (
          <DropdownMenuGroup
            aria-label="Sortieren nach"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[sort]}
            onSelectionChange={(keys) => {
              const key = keys === 'all' ? undefined : [...keys][0];
              const next = CLOUD_SORTS.find((each) => each === key);
              if (next) onSortChange(next);
            }}
          >
            <DropdownMenuLabel>Sortieren nach</DropdownMenuLabel>
            {CLOUD_SORTS.map((each) => (
              <DropdownMenuItem key={each} id={each}>
                {SORT_LABELS[each]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
