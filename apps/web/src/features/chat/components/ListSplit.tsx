import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useDotsEnd } from '@/components/page-dots';
import { SelectionBarPlace } from '@/components/selection-bar';
import { useKeptWidth } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { BarHandle } from '@/shell/BarHandle';
import { useListToMiddle } from '../hooks/useListToMiddle';

/** What the list keeps at least. */
const LIST_MIN = 240;
/** What the open one beside it keeps at least. */
const DETAIL_MIN = 360;

/**
 * A list, and with one of it open the list narrower and that one beside it – a handle between them
 * and no dots behind it, as Post's list and its open mail (the user, 2026-12-21): Post's
 * „Einstellungen“ and „Agenten“. The handle in the window's middle until pulled; double-clicked it
 * goes back there.
 */
export function ListSplit({
  widthKey,
  list,
  detail,
  columnClassName,
  listClassName,
  detailClassName,
  onListKeyDown,
}: {
  /** The list's width as pulled is kept under it. */
  widthKey: string;
  list: ReactNode;
  /** The one open beside the list; `null`: none, the list whole. */
  detail: ReactNode;
  /** The list's column – what scrolls in it is the list (`listClassName`). */
  columnClassName?: string;
  listClassName?: string;
  detailClassName?: string;
  onListKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useKeptWidth(widthKey);
  const open = detail !== null && detail !== undefined && detail !== false;
  const middle = useListToMiddle(listRef, open && width === null, LIST_MIN);
  useDotsEnd(detailRef, open);
  return (
    <div className="relative flex min-h-0 flex-1 overflow-x-clip">
      <div
        ref={listRef}
        style={
          open
            ? { width: width ?? middle ?? '50%', maxWidth: `calc(100% - ${DETAIL_MIN}px)` }
            : undefined
        }
        className={cn(
          'relative flex min-h-0 min-w-0 flex-col',
          open ? 'shrink-0' : 'flex-1',
          columnClassName,
        )}
      >
        <div
          className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', listClassName)}
          onKeyDown={onListKeyDown}
        >
          {list}
        </div>
        {open && <SelectionBarPlace />}
      </div>
      {open && (
        <BarHandle
          axis="x"
          before
          even
          label="Breite der Liste"
          target={listRef}
          min={LIST_MIN}
          max={() =>
            Math.max(LIST_MIN, (listRef.current?.parentElement?.clientWidth ?? 0) - DETAIL_MIN)
          }
          onSize={setWidth}
          onReset={() => setWidth(null)}
        />
      )}
      {open && (
        <div
          ref={detailRef}
          className={cn('flex min-h-0 min-w-0 flex-1 flex-col', detailClassName)}
        >
          {detail}
        </div>
      )}
    </div>
  );
}
