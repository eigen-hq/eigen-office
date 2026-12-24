import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSidePanelMoved } from '@/lib/page-give';
import { SegmentedControl } from '@/components/segmented-control';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { rowMinHeightClass } from '@/lib/page-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { PageTools } from './PageTools';
import { PageAction } from '@/components/page-action';
import { ListBulletsIcon, SquaresFourIcon } from '@phosphor-icons/react';

type CollectionView = 'grid' | 'list';

interface ViewToolbarProps {
  /** The filter: a `SegmentedControl` – its names always there, too long for the row it scrolls. */
  filter: ReactNode;
  /** Right next to the filter – the area's select in „Kontakte“. */
  action?: ReactNode;
  /** Left of the sort select – a `<search>` field, 352px wide. */
  search: ReactNode;
  /** The sort `Select`. */
  sort: ReactNode;
  /**
   * What `sort` holds for each of the filter's choices (a sort for one, none for another). The
   * row is fitted to the widest, so picking another choice never changes how wide the search is.
   */
  sortVariants?: readonly ReactNode[] | undefined;
  view: CollectionView;
  onViewChange: (view: CollectionView) => void;
  /** What is shown is a list whatever the choice (a trash): the choice waits, greyed. */
  listOnly?: boolean;
}

/** `gap-2` between filter and action and between the two halves (px): 8 between groups. */
const GAP = 8;
/** The search's width (`ViewSearch`, 352px) and how narrow it gets before the row wraps. */
const SEARCH = 352;
const SEARCH_MIN = 200;
/** Folded to its magnifier (`ViewSearch`). */
const SEARCH_FOLDED = 32;

/**
 * A view's toolbar („Kontakte“, `usePeopleDirectory`): filter and action left, search, sort and
 * grid/list right.
 *
 * One row as long as it fits: when it gets too narrow the search narrows (352 → 200px), then
 * search, sort and grid/list wrap into a row of their own. Measured on invisible copies of filter
 * and action and on the search's own width, so the choice never flips back and forth – and with
 * the widest sort (`sortVariants`), so it never changes with the filter's choice either. A phone
 * has rows of its own (`PageTools`).
 */
export function ViewToolbar({
  filter,
  action,
  search,
  sort,
  sortVariants,
  view,
  onViewChange,
  listOnly = false,
}: ViewToolbarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  // The search's width while it is narrowed; none at its own width.
  const [searchWidth, setSearchWidth] = useState<number>();
  const hasAction = action != null;
  const variants = sortVariants?.length ?? 0;
  const phone = useMediaQuery(PHONE_QUERY);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const right = rightRef.current;
    const measure = measureRef.current;
    if (!root || !right || !measure) return;
    const width = (part: string) =>
      measure.querySelector(`[data-measure='${part}']`)?.getBoundingClientRect().width ?? 0;
    const choose = (): number | undefined => {
      const available = root.getBoundingClientRect().width;
      const left = width('filter') + (hasAction ? GAP + width('action') : 0);
      // Search, sort and view with the search at its own width open or folded – however narrow
      // it is now, mid-way included – and the sort as wide as it gets for any choice of the filter.
      const searchNow = right.querySelector('[data-view-part="search"]');
      const searchOpen = searchNow?.querySelector('search:not([data-open])') == null;
      const sortNow = right.querySelector('[data-view-part="sort"]')?.getBoundingClientRect().width;
      const sortMost = Math.max(
        sortNow ?? 0,
        ...Array.from({ length: variants }, (_, index) => width(`sort-${index}`)),
      );
      const besides =
        GAP +
        right.getBoundingClientRect().width -
        (searchNow?.getBoundingClientRect().width ?? SEARCH) +
        // In the path row (`usePathEnd`) it takes none of this row.
        (!searchNow?.querySelector('search') ? 0 : searchOpen ? SEARCH : SEARCH_FOLDED) +
        sortMost -
        (sortNow ?? 0);
      const over = left + besides - available;
      // Not even narrowed: they wrap into their own row.
      return over > 0 && searchOpen && over <= SEARCH - SEARCH_MIN
        ? Math.floor(SEARCH - over)
        : undefined;
    };
    const fit = () => setSearchWidth(choose());
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    observer.observe(right);
    for (const part of measure.children) observer.observe(part);
    const off = onSidePanelMoved(fit);
    return () => {
      observer.disconnect();
      off();
    };
  }, [hasAction, variants, phone]);

  const views = (
    <SegmentedControl<CollectionView>
      label="Ansicht"
      iconOnly
      value={listOnly ? 'list' : view}
      onChange={onViewChange}
      segments={[
        { value: 'grid', label: 'Kachelansicht', icon: SquaresFourIcon, disabled: listOnly },
        { value: 'list', label: 'Listenansicht', icon: ListBulletsIcon, disabled: listOnly },
      ]}
      data-view-part="view"
    />
  );
  // A phone: the filter in a row of its own, search and grid/list at the top (`PageTools`), the
  // selects under it.
  if (phone)
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <div className={cn(rowMinHeightClass, 'flex max-w-full min-w-0 items-center')}>
          {filter}
        </div>
        <div className={cn(rowMinHeightClass, 'flex min-w-0 items-center gap-2 empty:hidden')}>
          {action}
          {sort}
        </div>
        <PageTools>
          {search}
          {/* Two of them: the other one, a press away. */}
          {!listOnly && (
            <PageAction
              icon={view === 'list' ? <SquaresFourIcon /> : <ListBulletsIcon />}
              label={view === 'list' ? 'Kachelansicht' : 'Listenansicht'}
              word={view === 'list' ? 'Kacheln' : 'Liste'}
              onPress={() => onViewChange(view === 'list' ? 'grid' : 'list')}
            />
          )}
        </PageTools>
      </div>
    );

  return (
    <div
      ref={rootRef}
      className="relative flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pointer-coarse:*:min-h-9"
    >
      <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <div
          className={cn(rowMinHeightClass, 'flex max-w-full min-w-0 items-center')}
          data-view-part="filter"
        >
          {filter}
        </div>
        {action && (
          <div className={cn(rowMinHeightClass, 'flex items-center')} data-view-part="action">
            {action}
          </div>
        )}
      </div>
      <div ref={rightRef} className="flex items-center gap-2">
        <div
          // Empty while the search stands in the path row (`usePathEnd`).
          className="empty:hidden"
          style={
            searchWidth === undefined
              ? undefined
              : ({ '--view-search-width': `${searchWidth}px` } as CSSProperties)
          }
          data-view-part="search"
        >
          {search}
        </div>
        <div className="flex" data-view-part="sort">
          {sort}
        </div>
        {views}
      </div>
      {/* The invisible copies the row is measured by – out of reach for focus and readers. */}
      <div
        ref={measureRef}
        aria-hidden
        inert
        className="pointer-events-none invisible absolute top-0 left-0 flex h-0 w-max overflow-hidden"
      >
        <div className="w-max shrink-0" data-measure="filter">
          {filter}
        </div>
        {action && (
          <div className="flex w-max shrink-0" data-measure="action">
            {action}
          </div>
        )}
        {sortVariants?.map((variant, index) => (
          <div key={index} className="flex w-max shrink-0" data-measure={`sort-${index}`}>
            {variant}
          </div>
        ))}
      </div>
    </div>
  );
}
