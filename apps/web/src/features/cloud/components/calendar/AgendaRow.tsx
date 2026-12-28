import { isOpenTodo } from '@slider/shared';
import { cn } from '@/lib/utils';
import { StatusMark } from '../todos/TodoMarks';
import { clock, iso } from './days';
import { entryDays, type Entry } from './entries';
import { InlineButton } from '@/components/ui/link';
import { pageRowClass, PLAIN_ROW_INSET } from '@/lib/page-row';
import { t } from '@/lib/i18n';

/** An entry as a row of a list of days (the agenda, a day beside): when, its mark, what, where. */
export function AgendaRow({
  entry,
  day,
  pressed,
  compact = false,
  onClick,
}: {
  entry: Entry;
  /** The day the row stands under: a timed entry over midnight shows its part of it. */
  day: string;
  pressed: boolean;
  /** Narrow (a day beside): the time tighter, the place left to the event. */
  compact?: boolean;
  onClick: () => void;
}) {
  const days = entryDays(entry);
  const when = entry.allDay
    ? days.length > 1
      ? t('Tag {{value}}/{{days}}', { value: days.indexOf(day) + 1, days: days.length })
      : t('Ganztägig')
    : `${iso(entry.start) === day ? clock(entry.start) : '00:00'} – ${iso(new Date(entry.end.getTime() - 1)) === day ? clock(entry.end) : '24:00'}`;
  return (
    <InlineButton
      aria-pressed={pressed}
      onPress={onClick}
      className={cn(
        // A row of the page's lists, led by words (`PLAIN_ROW_INSET`).
        pageRowClass,
        PLAIN_ROW_INSET,
        'flex w-full min-w-0 gap-3 text-left text-sm',
        pressed && 'bg-accent!',
      )}
    >
      <span
        className={cn('shrink-0 text-muted-foreground tabular-nums', compact ? 'w-24' : 'w-28')}
      >
        {when}
      </span>
      {entry.todo ? (
        <StatusMark status={entry.todo.status} size={14} />
      ) : (
        <span
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: entry.color }}
          aria-hidden
        />
      )}
      <span
        className={cn(
          'truncate',
          entry.todo && !isOpenTodo(entry.todo.status)
            ? 'text-muted-foreground line-through'
            : 'text-foreground',
        )}
      >
        {entry.title}
      </span>
      {entry.location && !compact && (
        <span className="truncate text-muted-foreground">{entry.location}</span>
      )}
      <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">{entry.place}</span>
    </InlineButton>
  );
}
