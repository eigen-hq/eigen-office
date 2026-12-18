import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSidePanelMoved, stillToGive } from '@/lib/page-give';
import { SegmentedControl } from '@/components/segmented-control';
import { useWidthMorph } from '@/lib/useWidthMorph';

export type CollectionView = 'grid' | 'list';

interface ViewToolbarProps {
  /**
   * The filter: a `SegmentedControl` (its own pill), `iconOnly` when asked. `measure`: for the
   * invisible copy the row is fitted by – a count not known yet as wide as it gets, so its
   * coming changes nothing else in the row.
   */
  filter: (iconOnly: boolean, measure?: boolean) => ReactNode;
  /** Right next to the filter – "Neue Präsentation", "Neues Asset"; only its icon when asked. */
  action?: ((iconOnly: boolean) => ReactNode) | undefined;
  /** Left of the sort select – a `<search>` field, 352px wide (full width below sm). */
  search: ReactNode;
  /** The sort `Select`. */
  sort: ReactNode;
  /**
   * What `sort` holds for each of the filter's choices (Bibliothek: whose and the sort, none for
   * symbols). The row is fitted to the widest, so picking another choice never changes whether
   * filter and action show their labels or how wide the search is – only the sort part morphs.
   */
  sortVariants?: readonly ReactNode[] | undefined;
  view: CollectionView;
  onViewChange: (view: CollectionView) => void;
  /** What is shown is a list whatever the choice (a trash): the choice waits, greyed. */
  listOnly?: boolean;
}

/** 0 all labels, 1 the filter's icons only, 2 the action's icon only too. */
type Labels = 0 | 1 | 2;

/** `gap-2` between filter and action and between the two halves (px): 8 between groups. */
const GAP = 8;
/** The search's width (`ViewSearch`, 352px) and how narrow it gets before the row wraps. */
const SEARCH = 352;
const SEARCH_MIN = 200;
/** Folded to its magnifier (`ViewSearch`). */
const SEARCH_FOLDED = 36;

interface Fit {
  labels: Labels;
  /** The search's width while it is narrowed; none at its own width. */
  search?: number | undefined;
}

/**
 * The toolbar of a workspace's views (Projekte, Bibliothek): filter and action left, search,
 * sort and grid/list right. Both views share it, so switching between them (`WorkspaceViews`)
 * keeps it in place: each part (`data-view-part`) morphs to the other view's size and only what
 * is in it crossfades – see `styles/index.css`.
 *
 * One row as long as it fits: when it gets too narrow the filter drops its labels (icon and
 * count stay), then the action, then the search narrows (352 → 200px) – only then does anything
 * wrap. Measured on invisible copies of filter and action in either form and on the search's own
 * width, so the choice never flips back and forth – and with the widest sort (`sortVariants`),
 * so it never changes with the filter's choice either.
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
  const actionRef = useRef<HTMLDivElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);
  // The action dropping its label, another filter's selects: they grow and shrink, not jump.
  useWidthMorph(actionRef, true);
  useWidthMorph(sortRef, true);
  const [{ labels, search: searchWidth }, setFit] = useState<Fit>({ labels: 0 });
  const hasAction = action !== undefined;
  const variants = sortVariants?.length ?? 0;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const right = rightRef.current;
    const measure = measureRef.current;
    if (!root || !right || !measure) return;
    const width = (part: string) =>
      measure.querySelector(`[data-measure='${part}']`)?.getBoundingClientRect().width ?? 0;
    const choose = (): Fit => {
      // Beside a side panel coming or going: the width the row is heading for.
      const available = root.getBoundingClientRect().width + stillToGive(root);
      const left = (level: Labels) =>
        width(level >= 1 ? 'filter-icons' : 'filter') +
        (hasAction ? GAP + width(level >= 2 ? 'action-icon' : 'action') : 0);
      const levels: Labels[] = [0, 1, 2];
      const fitting = (room: number) => levels.find((level) => left(level) <= room) ?? 2;
      // Below sm search, sort and view always take their own rows.
      if (window.matchMedia('(width < 40rem)').matches) return { labels: fitting(available) };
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
        (searchOpen ? SEARCH : SEARCH_FOLDED) +
        sortMost -
        (sortNow ?? 0);
      if (left(2) + besides <= available) return { labels: fitting(available - besides) };
      const over = left(2) + besides - available;
      if (searchOpen && over <= SEARCH - SEARCH_MIN)
        return { labels: 2, search: Math.floor(SEARCH - over) };
      // Not even then: they wrap into their own row, filter and action have the whole first one.
      return { labels: fitting(available) };
    };
    const fit = () => {
      const next = choose();
      setFit((now) => (now.labels === next.labels && now.search === next.search ? now : next));
    };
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
  }, [hasAction, variants]);

  return (
    <div ref={rootRef} className="relative flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full min-w-0" data-view-part="filter">
          {filter(labels >= 1)}
        </div>
        {action && (
          <div ref={actionRef} className="flex" data-view-part="action">
            {action(labels >= 2)}
          </div>
        )}
      </div>
      {/* Below sm the search takes its own full-width row, sort and view sit under it. */}
      <div ref={rightRef} className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
        <div
          className="max-sm:basis-full"
          style={
            searchWidth === undefined
              ? undefined
              : ({ '--view-search-width': `${searchWidth}px` } as CSSProperties)
          }
          data-view-part="search"
        >
          {search}
        </div>
        <div ref={sortRef} className="flex" data-view-part="sort">
          {sort}
        </div>
        <SegmentedControl<CollectionView>
          label="Ansicht"
          iconOnly
          value={listOnly ? 'list' : view}
          onChange={onViewChange}
          segments={[
            { value: 'grid', label: 'Kachelansicht', icon: 'gridView', disabled: listOnly },
            { value: 'list', label: 'Listenansicht', icon: 'viewList', disabled: listOnly },
          ]}
          data-view-part="view"
        />
      </div>
      {/* The invisible copies the row is measured by – out of reach for focus and readers. */}
      <div
        ref={measureRef}
        aria-hidden
        inert
        className="pointer-events-none invisible absolute top-0 left-0 flex h-0 w-max overflow-hidden"
      >
        <div className="w-max shrink-0" data-measure="filter">
          {filter(false, true)}
        </div>
        <div className="w-max shrink-0" data-measure="filter-icons">
          {filter(true, true)}
        </div>
        {action && (
          <>
            <div className="flex w-max shrink-0" data-measure="action">
              {action(false)}
            </div>
            <div className="flex w-max shrink-0" data-measure="action-icon">
              {action(true)}
            </div>
          </>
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
