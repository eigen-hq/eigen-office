import type { ReactNode } from 'react';
import { cn } from './cn';
import { PAGE_ROW_INSET } from './page-row';

/**
 * Over a page's rows (`pageRowClass`): what each column is – a plain header, no icons, 36px as a
 * row. Laid out as its rows are (`className`: their `grid-cols-…` or `flex` and gap), each label
 * hidden where its column is. Its height is what tiles leave free over them (`TILES_HEAD_ROOM`):
 * switched between rows and tiles, the first thing stands in one place.
 */
export function ListHeader({
  className,
  inset = PAGE_ROW_INSET,
  children,
}: {
  className?: string;
  /** Its inset, as its rows' (`PAGE_ROW_INSET`). */
  inset?: string;
  children: ReactNode;
}) {
  return (
    <div role="row" className={cn('h-9 items-center select-none', inset, className)}>
      {children}
    </div>
  );
}

/** A sort a column header carries: it is on, which way, and a click sorts by it (again: turned). */
export interface ColumnSort {
  on: boolean;
  reversed: boolean;
  onSort: () => void;
}

/** One column's name – a button that sorts where the list sorts by it, else a plain label. */
export function ColumnLabel({
  label,
  sort,
  afterMark = false,
  className,
}: {
  label: string;
  sort?: ColumnSort | undefined;
  /** The first column: over the rows' names, after their mark (`rowMarkClass` and `gap-3`). */
  afterMark?: boolean;
  className?: string;
}) {
  return (
    <span
      role="columnheader"
      aria-sort={
        sort ? (sort.on ? (sort.reversed ? 'descending' : 'ascending') : 'none') : undefined
      }
      className={cn('flex min-w-0', afterMark && 'pl-9', className)}
    >
      {sort ? (
        <button
          type="button"
          onClick={sort.onSort}
          className={cn(
            '-mx-1.5 truncate rounded-chip px-1.5 py-0.5 text-xs focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none',
            sort.on ? 'font-medium text-fg' : 'text-fg-subtle',
          )}
        >
          {label}
        </button>
      ) : (
        <span className="truncate py-0.5 text-xs text-fg-subtle">{label}</span>
      )}
    </span>
  );
}
