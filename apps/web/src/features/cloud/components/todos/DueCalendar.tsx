import { Calendar } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { iso, plus, todayNoon } from '../calendar/days';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { Separator } from '@/components/ui/separator';

const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
/** „Kein Datum“'s key – no day's label. */
const NONE = ':kein';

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
  // The likely days as a list to pick from (as `PickList`): the due one ticked – on a Monday the
  // first of two of that day –, a press picks, the ticked one too (it stays). „Kein Datum“ is no
  // day: pressed it clears.
  const ticked = quick.find(([, day]) => value === iso(day))?.[0];
  return (
    <>
      <ListBox
        aria-label="Tage"
        selectionMode="single"
        selectedKeys={ticked ? [ticked] : []}
        escapeKeyBehavior="none"
        autoFocus
        onSelectionChange={(keys) => {
          if (keys === 'all') return;
          const key = [...keys][0] ?? ticked;
          if (key === NONE) return onPick(null);
          const day = quick.find(([label]) => label === key)?.[1];
          if (day) onPick(iso(day));
        }}
        className="-m-1"
      >
        {quick.map(([label, day]) => (
          <ListBoxItem key={label} id={label} textValue={label} className="h-7">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="text-xs text-fg-subtle">{weekdayFormat.format(day)}</span>
          </ListBoxItem>
        ))}
        {value && (
          <ListBoxItem id={NONE} textValue="Kein Datum" className="h-7">
            <span className="min-w-0 flex-1 truncate">Kein Datum</span>
          </ListBoxItem>
        )}
      </ListBox>
      <Separator className="-mx-1 my-1" />
      <Calendar
        value={dayValue(value)}
        onChange={(day) => onPick(day.toString())}
        className="mx-auto bg-transparent"
      />
    </>
  );
}
