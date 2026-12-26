import type { ReactNode, Ref } from 'react';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SelectionBarPlace } from '@/components/selection-bar';
import { CallPlace } from '@/features/calls';
import { pageRowClass, pageRowsClass, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { UnderHead } from '@/lib/head-row';
import { cn } from '@/lib/utils';
import { SortAscendingIcon, type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';
import { useKeptWidth } from './AgentAside';
import { LIST_AT_FOOT, LIST_FOOT_ROOM } from './CloudPage';
import { SortGroup } from './ListToolbar';

/** The column's width as one pulls it, kept in this browser. */
const COLUMN_WIDTH_KEY = 'slider.community.columnWidth';
/** Before it is pulled (or double-clicked back). */
// As wide as the side bar open (`w-64`, shadcn's 16rem – the user, 2026-12-22).
const COLUMN_WIDTH = 256;
/** How far the column can be pulled, in px. */
export const COLUMN_MIN = 192;
export const COLUMN_MAX = 480;

/** „Bereiche“'s, „Team“'s and „Notizen“'s, beside the page and over it: one width. */
export function useColumnWidth() {
  const [width, setWidth] = useKeptWidth(COLUMN_WIDTH_KEY);
  return [width ?? COLUMN_WIDTH, setWidth] as const;
}

/**
 * The column at the page's left that „Bereiche“, „Team“ and „Notizen“ share: the list's search in its first row
 * – no name over it, the side bar says it (the user, 2026-12-22) –, the list, and at its foot what
 * makes a new one.
 */
export function ColumnFrame({
  ref,
  title,
  width,
  floating = false,
  inPage = false,
  head,
  action,
  search,
  foot,
  children,
}: {
  ref?: Ref<HTMLElement> | undefined;
  /** Its name, for screen readers. */
  title: string;
  /** None: as wide as there is room (the list alone, narrow). */
  width?: number | undefined;
  /** Over the page, from the side bar (`CommunityFloat`): as high as its card. */
  floating?: boolean;
  /**
   * „Notizen“'s: beside its page's head as high as the page (`CloudPage`'s `column`), without a `width`
   * under that head, as high as the room there (`fill`).
   */
  inPage?: boolean;
  /** Its first row, over the search: its tabs („Notizen“; the user, 2026-12-25). */
  head?: ReactNode;
  /** At the end of the search's row (the user, 2026-12-22). */
  action?: ReactNode;
  search: ReactNode;
  /** Always at the column's foot, level with the side bar's fold button, the list scrolling above
      it (the user, 2026-12-22). */
  foot: ReactNode;
  children: ReactNode;
}) {
  const ui = useCloud();
  return (
    <aside
      ref={ref}
      aria-label={title}
      style={{ width }}
      className={cn(
        'flex flex-col gap-1',
        // Over the page beside it, whose scroll area reaches 24px back under it (`CloudPage`'s `-ml-6`).
        width === undefined ? 'min-w-0 flex-1' : 'relative z-10 shrink-0',
        inPage
          ? width === undefined
            ? cn('relative min-h-0', LIST_AT_FOOT, LIST_FOOT_ROOM)
            : 'pb-[calc(0.5rem+var(--picked-foot,0px))]'
          : 'pb-2',
        !inPage && (floating ? 'h-full' : 'h-[calc(100dvh-var(--app-foot)-var(--page-top))]'),
      )}
    >
      {head}
      {search && (
        <UnderHead className="flex items-center">
          <div className="min-w-0 flex-1">{search}</div>
          {action}
        </UnderHead>
      )}
      <div className="head-list head-room -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {ui.home && children}
      </div>
      {/* The call one is in, over what makes a new one (the user, 2026-12-22). */}
      {!floating && !inPage && <CallPlace name="column" />}
      {foot}
      {inPage && width !== undefined && <SelectionBarPlace />}
    </aside>
  );
}

/** The button at the search's end: the list's order. */
export function ColumnSort<Sort extends string>({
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
      <Button variant="ghost" size="icon" aria-label="Sortieren" title="Sortieren">
        <SortAscendingIcon />
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        <SortGroup sort={sort} sorts={sorts} onSortChange={onSort} />
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** A column's search without a hit – or what else says that nothing is listed. */
export function NoHits({ children = 'Keine Treffer' }: { children?: ReactNode }) {
  return (
    <p className={cn('flex items-center px-1 text-sm text-muted-foreground', rowHeightClass)}>
      {children}
    </p>
  );
}

/** A row at a column's foot that makes a new one – or leaves that again –, its icon at the row's end (the user, 2026-12-21). */
export function NewRow({
  label,
  icon: Icon,
  isDisabled = false,
  onAction,
}: {
  label: string;
  icon: PhosphorIcon;
  isDisabled?: boolean;
  onAction: () => void;
}) {
  return (
    <GridList
      aria-label={label}
      onAction={onAction}
      className={cn('w-full shrink-0', pageRowsClass)}
    >
      <GridListItem
        id="neu"
        textValue={label}
        isDisabled={isDisabled}
        className={cn(
          pageRowClass,
          'flex cursor-pointer gap-3 data-disabled:pointer-events-none data-disabled:opacity-50',
        )}
      >
        <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
        <span className={rowMarkClass}>
          <Icon />
        </span>
      </GridListItem>
    </GridList>
  );
}
