import type { ComponentProps, ReactNode } from 'react';
import { GridListItem } from '@/components/ui/grid-list';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import {
  PLAIN_ROW_INSET,
  pageRowClass,
  rowHeightClass,
  rowMarkClass,
  twoRowsClass,
} from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { CoverPicture, type HeadCover } from './CloudPage';

/**
 * A list's row with its own picture – an area's in „Bereiche“, a mailbox's in „Postfächer“: two of the
 * page's rows high (the user, 2026-12-21), the picture above as over its page's head, its mark
 * (a mailbox has none) and name in the second row, on the grid's rows.
 */
export function CoverRow({
  cover,
  mark,
  isOpen,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof GridListItem>, 'children'> & {
  /** None while it loads. */
  cover: HeadCover | null;
  /** None: its name begins where the head's words do. */
  mark?: ReactNode;
  /** Open beside the list. */
  isOpen: boolean;
  /** Its name (`CoverRowName`), and what stands after it. */
  children: ReactNode;
}) {
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        twoRowsClass,
        'isolate flex cursor-pointer items-end gap-3 overflow-hidden',
        !mark && PLAIN_ROW_INSET,
        ROW_MENU_CLASS,
        isOpen && openRowClass,
        className,
      )}
    >
      {cover && (
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <CoverPicture cover={cover} />
        </span>
      )}
      {mark && <span className={cn(rowMarkClass, rowHeightClass)}>{mark}</span>}
      {children}
    </GridListItem>
  );
}

/** The row's name, as wide as there is room. */
export function CoverRowName({ children }: { children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 truncate text-sm leading-8 pointer-coarse:leading-9">
      {children}
    </span>
  );
}
