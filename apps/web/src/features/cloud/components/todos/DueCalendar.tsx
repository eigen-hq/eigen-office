import { Calendar } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { iso, quickDays } from '../calendar/days';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { Separator } from '@/components/ui/separator';
import { locale, t } from '@/lib/i18n';

const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: 'short' });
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
  const quick = quickDays();
  // The likely days as a list to pick from (as `PickList`): the due one ticked – on a Monday the
  // first of two of that day –, a press picks, the ticked one too (it stays). „Kein Datum“ is no
  // day: pressed it clears.
  const ticked = quick.find(([, day]) => value === iso(day))?.[0];
  return (
    <>
      <ListBox
        aria-label={t('Tage')}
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
      >
        {quick.map(([label, day]) => (
          <ListBoxItem key={label} id={label} textValue={label}>
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="text-xs text-muted-foreground">{weekdayFormat.format(day)}</span>
          </ListBoxItem>
        ))}
        {value && (
          <ListBoxItem id={NONE} textValue={t('Kein Datum')}>
            <span className="min-w-0 flex-1 truncate">{t('Kein Datum')}</span>
          </ListBoxItem>
        )}
      </ListBox>
      <Separator />
      <Calendar
        value={dayValue(value)}
        onChange={(day) => onPick(day.toString())}
        className="mx-auto"
      />
    </>
  );
}
