import { isOpenTodo } from '@slider/shared';
import { useCalendarEvents, useCalendars, useTodos } from '@/lib/api';
import { useHiddenCalendars } from './CalendarList';
import { addMonths, midnight } from './days';
import { byDay, toEntries } from './entries';
import { hiddenIn } from './sources';

/**
 * The days with something on them around `center` (the month before to the month after): an
 * event in a calendar one shows, an open to-do due – the small month's dots. `source`: the
 * calendar page's (`sources.ts`), its calendars alone.
 */
export function useBusyDays(
  workspaceId: string,
  center: Date,
  enabled = true,
  source: string | null = null,
) {
  const from = midnight(addMonths(center, -1)).toISOString();
  const to = midnight(addMonths(center, 2)).toISOString();
  const calendars = useCalendars(workspaceId, enabled);
  const events = useCalendarEvents(workspaceId, from, to, enabled);
  const todos = useTodos(workspaceId, null, enabled);
  const { hidden } = useHiddenCalendars(workspaceId);
  const open = (todos.data ?? []).filter((todo) => isOpenTodo(todo.status));
  return new Set(
    byDay(
      toEntries(
        events.data ?? [],
        calendars.data ?? [],
        open,
        hiddenIn(hidden, calendars.data, source),
      ),
    ).keys(),
  ) as ReadonlySet<string>;
}
