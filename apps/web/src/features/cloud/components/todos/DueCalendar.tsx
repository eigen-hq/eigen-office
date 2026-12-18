import { Calendar } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { iso, plus, todayNoon } from '../calendar/days';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

/**
 * When a to-do is due, as Linear asks it: the likely days at the top, a month to pick from under
 * them. Picked, it closes.
 */
export function DueCalendar({
  value,
  onPick,
}: {
  value: string | null;
  onPick: (dueOn: string | null) => void;
}) {
  const today = todayNoon();
  const nextMonday = plus(today, (8 - today.getDay()) % 7 || 7);
  const quick: [string, Date][] = [
    ['Heute', today],
    ['Morgen', plus(today, 1)],
    ['Nächsten Montag', nextMonday],
    ['In einer Woche', plus(today, 7)],
  ];
  return (
    <>
      {quick.map(([label, day]) => (
        <Button
          key={label}
          variant="ghost"
          size="sm"
          aria-current={value === iso(day) ? 'true' : undefined}
          onPress={() => onPick(iso(day))}
          className={cn(
            'w-full justify-start font-normal text-sm',
            value === iso(day) && 'bg-muted',
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">{label}</span>
          <span className="text-xs text-fg-subtle">{weekdayFormat.format(day)}</span>
        </Button>
      ))}
      {value && (
        <Button
          variant="ghost"
          size="sm"
          onPress={() => onPick(null)}
          className="w-full justify-start font-normal text-sm"
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">Kein Datum</span>
        </Button>
      )}
      <Separator className="-mx-1 my-1" />
      <Calendar
        value={dayValue(value)}
        onChange={(day) => onPick(day.toString())}
        className="mx-auto bg-transparent"
      />
    </>
  );
}
