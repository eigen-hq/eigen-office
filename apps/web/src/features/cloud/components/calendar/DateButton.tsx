import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { Button, cn, Icon, PopoverPanel } from '@/ui';
import { dayFormat, iso, todayNoon } from './days';
import { MonthGrid } from './MonthGrid';
import { useBusyDays } from './useBusyDays';

const labelFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** „Do., 26. Nov.“ as its weekday („Do., “) and the rest. */
function labelParts(day: Date): [string, string] {
  const label = labelFormat.format(day);
  const at = label.indexOf(' ') + 1;
  return [label.slice(0, at), label.slice(at)];
}

/** Today, and again after midnight while the page stays open. */
function useToday() {
  const [today, setToday] = useState(todayNoon);
  useEffect(() => {
    const next = new Date(today);
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 1, 0);
    const timer = window.setTimeout(() => setToday(todayNoon()), next.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [today]);
  return today;
}

/** How long the pointer rests on the date before the small month shows, and lingers after. */
const PEEK_AFTER_MS = 250;
const PEEK_UNTIL_MS = 150;

/**
 * Today's date in the app's header (Cloud, Sender): a click opens the calendar as a page of Cloud.
 * Resting the pointer on it shows a small month – a dot where an event is or a to-do is due; a day
 * there opens the calendar on it.
 */
export function DateButton({
  workspaceId,
  short = false,
  row = false,
}: {
  workspaceId: string;
  /** Without the weekday: at the side bar's foot, beside one's name. */
  short?: boolean;
  /**
   * A side bar's row: as wide as the bar, icon, weekday and date where the rows' stand; its month
   * opens beside the bar, one level further out.
   */
  row?: boolean;
}) {
  const today = useToday();
  const navigate = useNavigate();
  const [peek, setPeek] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const later = (show: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek(show), show ? PEEK_AFTER_MS : PEEK_UNTIL_MS);
  };
  const marked = useBusyDays(workspaceId, today, peek);
  const go = (day?: string) => {
    window.clearTimeout(timer.current);
    setPeek(false);
    void navigate(routes.cloudCalendar(workspaceId, day));
  };
  return (
    <div
      className={cn('relative flex', row ? 'min-w-0 flex-1' : 'shrink-0')}
      // A mouse only: a touch is a click and opens the calendar.
      onPointerEnter={(event) => event.pointerType === 'mouse' && later(true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && later(false)}
    >
      {row ? (
        <button
          type="button"
          onClick={() => go()}
          aria-label={`Kalender öffnen, heute ${dayFormat.format(today)}`}
          className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-chip px-2.5 text-sm text-fg-muted tabular-nums transition-colors hover:bg-hover hover:text-fg"
        >
          <Icon name="event" size={18} />
          <span className="truncate whitespace-pre">{labelParts(today).join('')}</span>
        </button>
      ) : (
        <Button
          variant="ghost"
          weight="normal"
          onClick={() => go()}
          aria-label={`Kalender öffnen, heute ${dayFormat.format(today)}`}
          // On a phone the header has no room for the weekday, on the narrowest none for the date.
          className={cn('tabular-nums max-sm:px-2', short && 'px-2')}
        >
          <Icon name="event" size={20} className="min-[360px]:hidden" />
          <span className={cn('whitespace-pre max-sm:hidden', short && 'hidden')}>
            {labelParts(today)[0]}
          </span>
          <span className="max-[359px]:hidden">{labelParts(today)[1]}</span>
        </Button>
      )}
      {peek && (
        <PopoverPanel
          role="dialog"
          aria-label="Kalender"
          align="end"
          padding="md"
          {...(row && { position: 'none' as const })}
          className={cn(
            'w-72',
            row && 'absolute bottom-0 left-full z-(--z-popover) ml-2 origin-bottom-left',
          )}
        >
          <MonthGrid key={iso(today)} value={null} onPick={go} marked={marked} />
        </PopoverPanel>
      )}
    </div>
  );
}
