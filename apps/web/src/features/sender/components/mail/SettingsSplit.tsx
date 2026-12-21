import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useDotsEnd } from '@/components/page-dots';
import { useKeptWidth } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { BarHandle } from '@/shell/BarHandle';

/** The list's width as pulled – one for the three tabs of Post's „Einstellungen“. */
const WIDTH_KEY = 'slider.mail.settingsListWidth';
/** What the list keeps at least. */
const LIST_MIN = 240;
/** What the open one beside it keeps at least. */
const DETAIL_MIN = 360;

/**
 * A tab of Post's „Einstellungen“ (Postfächer, Signaturen, Automatisch): its list, and with one
 * open the list narrower and that one beside it – a handle between them and no dots behind it, as
 * Post's list and its open mail (the user, 2026-12-21). Half and half until pulled; double-clicked
 * the handle goes back there.
 */
export function SettingsSplit({
  list,
  detail,
  listClassName,
  onListKeyDown,
}: {
  list: ReactNode;
  /** The one open beside the list; `null`: none, the list whole. */
  detail: ReactNode;
  listClassName?: string;
  onListKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useKeptWidth(WIDTH_KEY);
  const open = detail !== null && detail !== undefined && detail !== false;
  useDotsEnd(detailRef, open);
  return (
    <div className="relative flex min-h-0 flex-1 overflow-x-clip">
      <div
        ref={listRef}
        style={
          open ? { width: width ?? '50%', maxWidth: `calc(100% - ${DETAIL_MIN}px)` } : undefined
        }
        className={cn(
          'flex min-h-0 min-w-0 flex-col overflow-y-auto',
          open ? 'shrink-0' : 'flex-1',
          listClassName,
        )}
        onKeyDown={onListKeyDown}
      >
        {list}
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
        <div ref={detailRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
          {detail}
        </div>
      )}
    </div>
  );
}
