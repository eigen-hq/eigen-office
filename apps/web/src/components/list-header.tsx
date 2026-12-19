import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PAGE_ROW_INSET } from '@/lib/page-row';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';

/**
 * Over a page's rows (`pageRowClass`): what each column is – a plain header, no icons, 32px as a
 * row, 4px over the first as between rows (the side bar's 36px). Laid out as its rows are (`className`: their `grid-cols-…` or `flex` and gap), each label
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
    <div role="row" className={cn('mb-1 h-8 items-center select-none', inset, className)}>
      {children}
    </div>
  );
}

/** A sort a column header carries: it is on, which way, and a click sorts by it (again: turned). */
interface ColumnSort {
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
        // shadcn's ghost button (`components/ui/button.tsx`), its text where the plain labels stand.
        // The sorted column shows its direction (shadcn's data table: an arrow beside the name).
        <Button
          variant="ghost"
          size="xs"
          onPress={sort.onSort}
          className="-mx-2 min-w-0 justify-start"
        >
          <span className="truncate">{label}</span>
          {sort.on &&
            (sort.reversed ? (
              <IconChevronDown data-icon="inline-end" />
            ) : (
              <IconChevronUp data-icon="inline-end" />
            ))}
        </Button>
      ) : (
        <span className="truncate py-0.5 text-xs text-muted-foreground">{label}</span>
      )}
    </span>
  );
}
