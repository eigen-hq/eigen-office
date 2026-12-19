import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { PopoverInline } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { dayFormat, iso, todayNoon } from './days';
import { useBusyDays } from './useBusyDays';
import { Button } from '@/components/ui/button';
import { sideBarRow } from '@/shell/SideBar';
import { SidebarMenuButton } from '@/components/ui/sidebar';

const labelFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long' });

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
  row = false,
}: {
  workspaceId: string;
  /**
   * A side bar's row: as wide as the bar, icon, weekday and date where the rows' stand; its month
   * opens over it, as wide.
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
        <SidebarMenuButton
          onPress={() => go()}
          aria-label={`Kalender öffnen, heute ${dayFormat.format(today)}`}
          className={cn(sideBarRow({ isActive: false }), 'flex-1 tabular-nums')}
        >
          <Icon name="event" size={16} />
          {/* With the bar's width: the weekday written out, the date at the right end. */}
          <span className="truncate">{weekdayFormat.format(today)}</span>
          <span className="ml-auto shrink-0">{labelParts(today)[1]}</span>
        </SidebarMenuButton>
      ) : (
        <Button
          variant="ghost"
          onPress={() => go()}
          aria-label={`Kalender öffnen, heute ${dayFormat.format(today)}`}
          // On a phone the header has no room for the weekday, on the narrowest none for the date.
          size="lg"
          className="tabular-nums"
        >
          <Icon name="event" size={20} className="min-[360px]:hidden" />
          <span className="whitespace-pre max-sm:hidden">{labelParts(today)[0]}</span>
          <span className="max-[359px]:hidden">{labelParts(today)[1]}</span>
        </Button>
      )}
      {peek && (
        <PopoverInline
          role="dialog"
          aria-label="Kalender"
          // In the bar: over its row, as wide as the bar.
          className={
            row
              ? 'absolute right-0 bottom-full left-0 mb-0.5 origin-bottom'
              : 'absolute top-full right-0 mt-2 w-72'
          }
        >
          <Calendar
            key={iso(today)}
            value={null}
            onChange={(day) => go(day.toString())}
            // Days with something on them: shadcn's custom-day line under the number.
            renderCell={({ date, defaultChildren }) => (
              <>
                {defaultChildren}
                {marked?.has(date.toString()) && <span aria-hidden>•</span>}
              </>
            )}
            className={row ? 'w-full' : 'mx-auto'}
          />
        </PopoverInline>
      )}
    </div>
  );
}
