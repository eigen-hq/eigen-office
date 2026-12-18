import { parseDate } from '@internationalized/date';
import { cn } from '@/lib/utils';
import { Calendar as CalendarPrimitive } from '@/components/ui/calendar';
import { usePickAgain } from '@/hooks/use-pick-again';

/**
 * A month to pick a day from (shadcn's calendar on React Aria): the due date's picker, the
 * header's date, an event's day, the calendar's side bar. Days are `2026-11-25`; the arrows step
 * through the days, Enter picks, the header's arrows page the months. A pick of the picked day
 * counts too – the panels close on it.
 */
export function Calendar({
  value,
  onPick,
  marked,
  min,
  label,
  fill = false,
  className,
}: {
  /** The picked day, filled; its month shows first. */
  value: string | null;
  onPick: (day: string) => void;
  /** Days with something on them (an event, a to-do due): a dot under the number. */
  marked?: ReadonlySet<string>;
  /** The first day that can be picked. */
  min?: string;
  /** Accessible name; React Aria's (the month shown) by default. */
  label?: string;
  /** As wide as what holds it (a side bar), the days spread out. */
  fill?: boolean;
  className?: string;
}) {
  const { picked, pickAgain } = usePickAgain(() => {
    if (value) onPick(value);
  });
  return (
    <div className={cn('flex justify-center', className)} {...pickAgain}>
      <CalendarPrimitive
        aria-label={label}
        value={value ? parseDate(value) : null}
        minValue={min ? parseDate(min) : undefined}
        onChange={(day) => {
          picked();
          onPick(day.toString());
        }}
        renderCell={({ date, defaultChildren }) => (
          <>
            {defaultChildren}
            {marked?.has(date.toString()) && (
              <i aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-current" />
            )}
          </>
        )}
        className={cn('bg-transparent', fill && 'w-full')}
      />
    </div>
  );
}
