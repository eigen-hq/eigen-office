import { isOpenTodo } from '@slider/shared';
import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useMinute } from '@/hooks/use-minute';
import { dayFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { StatusMark } from '../todos/TodoMarks';
import { useShownTodo } from '../todos/TodoList';
import {
  clock,
  iso,
  midnight,
  monthDays,
  monthFormat,
  sameMonth,
  todayNoon,
  WEEKDAYS,
  weekNumber,
} from './days';
import { AgendaRow } from './AgendaRow';
import { byDay, type CalendarView, type Entry } from './entries';
import { useShownEvent, type NewEvent } from './EventPanel';
import { InlineButton } from '@/components/ui/link';
import { Button } from '@/components/ui/button';
import { pageRowClass, pageRowsClass, PLAIN_ROW_INSET } from '@/lib/page-row';
import { locale, t } from '@/lib/i18n';

/** What every view is given: its days, what lies in them, and where a click goes. */
export interface ViewProps {
  anchor: Date;
  days: Date[];
  entries: Entry[];
  /** The day one chose (its number, a pinch on it, the side's small month), framed; else `null`. */
  picked: string | null;
  /** Another view of a day (a day's number, „+3 weitere“, a day in the year). */
  onOpen: (view: CalendarView, day: string) => void;
  /** A click on a day: what is in it, beside (`EventPanel`'s day). */
  onDay: (day: string) => void;
  /** A double click: a new event where it was – `null` where nothing may be put in. */
  onNew: ((draft: NewEvent) => void) | null;
}

/**
 * A day's click and double click, as Apple's: a click shows the day beside, a double click makes a
 * new event where the first click was – the panel coming in moves the days under the second. On
 * what has a click of its own (an entry, a day's number, „+3“) a double click makes nothing.
 */
function useDayClicks(onDay: ViewProps['onDay'], onNew: ViewProps['onNew']) {
  const first = useRef<NewEvent | null>(null);
  return (where: (event: MouseEvent<HTMLElement>) => NewEvent) => ({
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.detail > 1) return;
      first.current = where(event);
      onDay(first.current.day);
    },
    onDoubleClick: onNew
      ? (event: MouseEvent<HTMLElement>) => {
          if ((event.target as HTMLElement).closest('button')) return;
          onNew(first.current ?? where(event));
        }
      : undefined,
  });
}

/** An entry's ground: its colour on the page's own – closed, the page's lines end at it. */
const tint = (color: string, percent: number) =>
  `color-mix(in srgb, ${color} ${percent}%, var(--background))`;

/** Whether an entry is open beside the page, and a click on it: opened, or closed again. */
function useOpenEntry() {
  const shownEvent = useShownEvent();
  const shownTodo = useShownTodo();
  return {
    isOpen: (entry: Entry) =>
      entry.event ? shownEvent.id === entry.event.id : shownTodo.id === entry.todo?.id,
    open: (entry: Entry) =>
      entry.event ? shownEvent.toggle(entry.event.id) : shownTodo.toggle(entry.todo!.id),
  };
}

function EntryChip({ entry }: { entry: Entry }) {
  const { isOpen, open } = useOpenEntry();
  const done = entry.todo && !isOpenTodo(entry.todo.status);
  const picked = isOpen(entry);
  return (
    <InlineButton
      aria-pressed={picked}
      onPress={() => open(entry)}
      // Not the click of the day around it.
      onClick={(event) => event.stopPropagation()}
      title={entry.allDay ? entry.title : `${clock(entry.start)} ${entry.title}`}
      style={{ '--entry': entry.color } as CSSProperties}
      className={cn(
        'flex h-5.5 w-full min-w-0 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-left text-xs',
        entry.allDay && !entry.todo
          ? 'bg-[color-mix(in_srgb,var(--entry)_22%,var(--background))] text-foreground'
          : '',
        picked && 'shadow-[inset_0_0_0_1.5px_var(--entry)]',
        done ? 'text-muted-foreground line-through decoration-muted-foreground' : 'text-foreground',
      )}
    >
      {entry.todo ? (
        <StatusMark status={entry.todo.status} size={12} />
      ) : (
        !entry.allDay && <span className="size-2 shrink-0 rounded-full bg-(--entry)" aria-hidden />
      )}
      {!entry.allDay && (
        // Only where the day is wide enough for its title too (not beside the side panel, not on a
        // phone).
        <span className="hidden shrink-0 text-muted-foreground tabular-nums @[8.5rem]:inline">
          {clock(entry.start)}
        </span>
      )}
      <span className="truncate">{entry.title}</span>
    </InlineButton>
  );
}

/** A quiet ground under Saturday and Sunday, as the to-dos' timeline. */
const WEEKEND = 'bg-muted/60 dark:bg-muted/35';
const isWeekend = (day: Date) => day.getDay() % 6 === 0;

/** A day's number: today's red, a click opens the day. */
function DayNumber({
  day,
  faint = false,
  onOpen,
}: {
  day: Date;
  faint?: boolean;
  onOpen: ViewProps['onOpen'];
}) {
  const isToday = iso(day) === iso(todayNoon());
  return (
    <Button
      variant={isToday ? 'destructive' : 'ghost'}
      size="icon-xs"
      onPress={() => onOpen('tag', iso(day))}
      // Not the click of the day around it.
      onClick={(event) => event.stopPropagation()}
      aria-label={dayFormat.format(day)}
      aria-current={isToday ? 'date' : undefined}
      className={cn('tabular-nums', faint && !isToday && 'text-muted-foreground')}
    >
      {day.getDate()}
    </Button>
  );
}

/** The KW column's head and cells: narrow, faint, as Outlook's. */
const KW = 'flex w-9 shrink-0 justify-center text-xs text-muted-foreground tabular-nums';
const ENTRY_ROW = 24;
/** How many entries fit a day, by the month's number of weeks – known at once the next time
 * (a page swiped in starts with it): a month of five weeks fits more than one of six. */
const lastFit = new Map<number, number>();

/** The month: its weeks fill the page; a day shows as many entries as fit, the rest „+3“. */
export function MonthView({ anchor, days, entries, picked, onOpen, onDay, onNew }: ViewProps) {
  const clicks = useDayClicks(onDay, onNew);
  const gridRef = useRef<HTMLDivElement>(null);
  const weeks = days.length / 7;
  const [fit, setFit] = useState(() => lastFit.get(weeks) ?? 3);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const row = (grid.clientHeight - 36) / weeks;
      const fits = Math.max(1, Math.floor((row - 34) / ENTRY_ROW));
      lastFit.set(weeks, fits);
      setFit(fits);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [weeks]);
  const daysOf = byDay(entries);
  // The day one chose is framed – not today, its red number says it; a day one only paged or
  // zoomed onto (the month's 1st, say) is not.
  const framed = picked === iso(todayNoon()) ? null : picked;
  return (
    <div
      ref={gridRef}
      role="grid"
      aria-label={monthFormat.format(anchor)}
      // On the page itself, no box around it – its foot level with the side bar's (`LIST_FOOT_ROOM`).
      className="mb-[calc(0.5rem+var(--app-foot))] grid min-h-0 flex-1 overflow-hidden"
      style={{
        gridTemplateColumns: '2.25rem repeat(7, minmax(0, 1fr))',
        gridTemplateRows: `2.25rem repeat(${weeks}, minmax(0, 1fr))`,
      }}
    >
      <span aria-hidden className={cn(KW, 'h-8 items-center')}>
        {t('KW')}
      </span>
      {WEEKDAYS.map((weekday, index) => (
        <span
          key={weekday}
          aria-hidden
          className={cn(
            'flex items-center border-l border-transparent px-2.5 pb-1 text-xs text-muted-foreground',
            index > 4 && WEEKEND,
          )}
        >
          {weekday}
        </span>
      ))}
      {days.map((date, index) => {
        const key = iso(date);
        const here = daysOf.get(key) ?? [];
        const shown = here.length > fit ? here.slice(0, fit - 1) : here;
        const outside = !sameMonth(date, anchor);
        return [
          index % 7 === 0 && (
            <span key={`kw${key}`} aria-hidden className={cn(KW, 'border-t border-border pt-2.5')}>
              {weekNumber(date)}
            </span>
          ),
          <div
            key={key}
            role="gridcell"
            aria-label={`${dayFormat.format(date)}${here.length ? t(', {{here}} Einträge', { here: here.length }) : ''}`}
            data-day={key}
            {...clicks(() => ({ day: key }))}
            className={cn(
              '@container flex min-h-0 min-w-0 flex-col gap-0.5 overflow-hidden border-t border-l border-border p-1',
              isWeekend(date) && WEEKEND,
              key === framed && 'shadow-[inset_0_0_0_2px_var(--ring)]',
            )}
          >
            <DayNumber day={date} faint={outside} onOpen={onOpen} />
            {shown.map((entry) => (
              <EntryChip key={entry.key} entry={entry} />
            ))}
            {shown.length < here.length && (
              <Button
                variant="ghost"
                size="xs"
                onPress={() => onOpen('tag', key)}
                // Not the click of the day around it.
                onClick={(event) => event.stopPropagation()}
                className="justify-start text-muted-foreground"
              >
                {/* A phone's narrow day: only the count. */}
                <span className="@max-[4.5rem]:hidden">
                  {here.length - shown.length} {t('weitere')}
                </span>
                <span className="@min-[4.5rem]:hidden">+{here.length - shown.length}</span>
              </Button>
            )}
          </div>,
        ];
      })}
    </div>
  );
}

const HOUR = 48;
const minutesOf = (instant: Date, day: Date) =>
  Math.min(24 * 60, Math.max(0, (instant.getTime() - midnight(day).getTime()) / 60_000));

/** Side by side where they overlap, as every calendar does: each a column of its cluster. */
function layoutDay(entries: Entry[], day: Date) {
  const placed: { entry: Entry; top: number; bottom: number; column: number; columns: number }[] =
    [];
  let cluster: typeof placed = [];
  let clusterEnd = -1;
  const close = () => {
    const columns = Math.max(1, ...cluster.map((each) => each.column + 1));
    for (const each of cluster) each.columns = columns;
    cluster = [];
  };
  for (const entry of [...entries].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const top = minutesOf(entry.start, day);
    const bottom = Math.max(top + 20, minutesOf(entry.end, day));
    if (top >= clusterEnd) close();
    const taken = new Set(cluster.filter((each) => each.bottom > top).map((each) => each.column));
    let column = 0;
    while (taken.has(column)) column++;
    const one = { entry, top, bottom, column, columns: 1 };
    cluster.push(one);
    placed.push(one);
    clusterEnd = Math.max(clusterEnd, bottom);
  }
  close();
  return placed;
}

/**
 * Where the hours are scrolled to, shared by the days and weeks: the week swiped in beside and the
 * day zoomed into show the same hours (the events move only sideways).
 */
const hours = { top: null as number | null };

/** A day or a week: the all-day row on top, the hours under it, scrolled to the morning. */
export function TimeGridView({ days, entries, onOpen, onDay, onNew }: ViewProps) {
  const clicks = useDayClicks(onDay, onNew);
  const scrollRef = useRef<HTMLDivElement>(null);
  // The current time as a red line, moved on each minute.
  const now = useMinute();
  const daysOf = byDay(entries);
  const columns = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  useLayoutEffect(() => {
    // The working day in sight, as Google's: from an hour before now, at most from 7.
    const hour = Math.min(7, Math.max(0, new Date().getHours() - 1));
    scrollRef.current?.scrollTo({ top: hours.top ?? Math.max(0, hour * HOUR - 12) });
  }, []);
  /** The pages beside follow (`CalendarStrip`): swiped in, they show the same hours. */
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || el.closest('[data-pane]')?.getAttribute('data-pane') !== '0') return;
    hours.top = el.scrollTop;
    for (const other of el.closest('[data-strip]')?.querySelectorAll<HTMLElement>('[data-hours]') ??
      []) {
      if (other !== el && Math.abs(other.scrollTop - el.scrollTop) > 1)
        other.scrollTop = el.scrollTop;
    }
  };
  const week = days.length > 1;
  return (
    <div className="head-room flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Head and hours keep the same room for the hours' scroll bar (shown always where macOS is
          set so): their columns line up. */}
      <div
        className="head-ride relative z-10 grid shrink-0 bg-background overflow-hidden border-b border-border [scrollbar-gutter:stable]"
        style={{ gridTemplateColumns: columns }}
      >
        <span
          aria-hidden
          className="flex items-end justify-center pb-1 text-xs text-muted-foreground tabular-nums"
        >
          {week ? t('KW {{weekNumber}}', { weekNumber: weekNumber(days[0]!) }) : ''}
        </span>
        {days.map((day) => {
          const key = iso(day);
          const allDay = (daysOf.get(key) ?? []).filter((entry) => entry.allDay);
          return (
            <div
              key={key}
              data-day={key}
              className={cn(
                'flex min-w-0 flex-col gap-0.5 border-l border-border p-1',
                week && isWeekend(day) && WEEKEND,
              )}
            >
              <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground max-sm:flex-col max-sm:gap-0">
                {week && <span>{WEEKDAYS[(day.getDay() + 6) % 7]}</span>}
                <DayNumber day={day} onOpen={onOpen} />
              </div>
              {allDay.map((entry) => (
                <EntryChip key={entry.key} entry={entry} />
              ))}
            </div>
          );
        })}
      </div>
      <div
        ref={scrollRef}
        data-hours
        onScroll={onScroll}
        className="head-list head-room min-h-0 flex-1 overflow-y-auto overscroll-y-contain pb-(--app-foot) [scrollbar-gutter:stable]"
      >
        <div className="relative grid" style={{ gridTemplateColumns: columns, height: 24 * HOUR }}>
          <div aria-hidden className="relative">
            {Array.from({ length: 23 }, (_, index) => (
              <span
                key={index}
                className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums"
                style={{ top: (index + 1) * HOUR }}
              >
                {String(index + 1).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {days.map((day) => {
            const key = iso(day);
            const timed = (daysOf.get(key) ?? []).filter((entry) => !entry.allDay);
            const isToday = key === iso(todayNoon());
            return (
              <div
                key={key}
                role="gridcell"
                aria-label={dayFormat.format(day)}
                data-day={key}
                {...clicks((event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  const half = Math.floor(((event.clientY - box.top) / HOUR) * 2);
                  return { day: key, minutes: Math.min(23 * 60 + 30, Math.max(0, half * 30)) };
                })}
                className={cn(
                  'relative border-l border-border bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_47px,var(--border)_47px,var(--border)_48px)]',
                  week && isWeekend(day) && WEEKEND,
                )}
              >
                {layoutDay(timed, day).map(({ entry, top, bottom, column, columns: of }) => (
                  <TimedEntry
                    key={entry.key}
                    entry={entry}
                    style={{
                      top: (top / 60) * HOUR,
                      height: Math.max(20, ((bottom - top) / 60) * HOUR - 2),
                      left: `calc(${(column / of) * 100}% + 2px)`,
                      width: `calc(${100 / of}% - 4px)`,
                    }}
                  />
                ))}
                {isToday && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive before:absolute before:-top-1 before:-left-1 before:size-2.5 before:rounded-full before:bg-destructive"
                    style={{ top: (minutesOf(now, day) / 60) * HOUR }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TimedEntry({ entry, style }: { entry: Entry; style: CSSProperties }) {
  const { isOpen, open } = useOpenEntry();
  const picked = isOpen(entry);
  const short = Number(style.height) < 40;
  return (
    <InlineButton
      aria-pressed={picked}
      onPress={() => open(entry)}
      // Not the click of the day around it.
      onClick={(event) => event.stopPropagation()}
      title={`${clock(entry.start)}–${clock(entry.end)} ${entry.title}`}
      style={{
        ...style,
        borderColor: entry.color,
        backgroundColor: tint(entry.color, picked ? 40 : 22),
      }}
      className={cn(
        'absolute flex min-w-0 flex-col overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs text-foreground',
        short && 'flex-row items-center gap-1.5',
        picked && 'z-10',
      )}
    >
      <span className="min-w-0 truncate font-medium">{entry.title}</span>
      <span className="min-w-0 truncate text-muted-foreground tabular-nums">
        {clock(entry.start)}
        {!short && entry.location ? ` | ${entry.location}` : ''}
      </span>
    </InlineButton>
  );
}

/** The year: its twelve months small, a dot under each day with something in it. */
export function YearView({ anchor, entries, onOpen }: ViewProps) {
  const daysOf = byDay(entries);
  const today = iso(todayNoon());
  const scrollRef = useRef<HTMLDivElement>(null);
  const month = iso(anchor).slice(0, 7);
  useLayoutEffect(() => {
    // The month one comes from in sight (zoomed out of November, November is there to land in).
    const scroller = scrollRef.current;
    const section = scroller?.querySelector<HTMLElement>(`[data-month="${month}"]`);
    if (!scroller || !section) return;
    const top = section.offsetTop - scroller.offsetTop;
    if (top + section.offsetHeight > scroller.scrollTop + scroller.clientHeight)
      scroller.scrollTop = top + section.offsetHeight - scroller.clientHeight;
  }, [month]);
  return (
    <div
      ref={scrollRef}
      className="head-list head-room min-h-0 flex-1 overflow-y-auto pb-[calc(0.5rem+var(--app-foot))]"
    >
      <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-5">
        {Array.from({ length: 12 }, (_, index) => {
          const month = new Date(anchor.getFullYear(), index, 1, 12);
          const days = monthDays(month);
          return (
            <section
              key={index}
              data-month={iso(month).slice(0, 7)}
              className="flex flex-col gap-1"
            >
              <Button
                variant="ghost"
                size="sm"
                onPress={() => onOpen('monat', iso(month))}
                aria-current={sameMonth(month, todayNoon()) ? 'date' : undefined}
                className="self-start"
              >
                {new Intl.DateTimeFormat(locale, { month: 'long' }).format(month)}
              </Button>
              <div className="grid grid-cols-[1.75rem_repeat(7,minmax(0,1fr))] text-center text-xs">
                <span aria-hidden className="text-muted-foreground">
                  {t('KW')}
                </span>
                {WEEKDAYS.map((weekday) => (
                  <span key={weekday} aria-hidden className="text-muted-foreground">
                    {weekday.slice(0, 1)}
                  </span>
                ))}
                {days.map((date, cell) => {
                  const key = iso(date);
                  const outside = !sameMonth(date, month);
                  const busy = !outside && daysOf.has(key);
                  return [
                    cell % 7 === 0 && (
                      <span
                        key={`kw${key}`}
                        aria-hidden
                        className="flex h-7 items-center justify-center text-muted-foreground tabular-nums"
                      >
                        {weekNumber(date)}
                      </span>
                    ),
                    outside ? (
                      <span key={key} aria-hidden />
                    ) : (
                      <Button
                        key={key}
                        variant={key === today ? 'destructive' : 'ghost'}
                        size="icon-sm"
                        onPress={() => onOpen('tag', key)}
                        aria-label={`${dayFormat.format(date)}${busy ? t(', {{length}} Einträge', { length: daysOf.get(key)!.length }) : ''}`}
                        data-day={key}
                        className="relative mx-auto tabular-nums"
                      >
                        {date.getDate()}
                        {busy && (
                          <span
                            aria-hidden
                            className={cn(
                              'absolute bottom-0.5 size-1 rounded-full',
                              'bg-muted-foreground',
                            )}
                          />
                        )}
                      </Button>
                    ),
                  ];
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const agendaDay = new Intl.DateTimeFormat(locale, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** The list: day by day what is coming, only days with something in them. */
export function AgendaView({ days, entries, onOpen }: ViewProps) {
  const { isOpen, open } = useOpenEntry();
  const daysOf = byDay(entries);
  const today = iso(todayNoon());
  const filled = days.filter((day) => daysOf.has(iso(day)));
  if (!filled.length) {
    return (
      <p className="px-3 text-sm text-muted-foreground">
        {t('In diesen vier Wochen steht nichts an.')}
      </p>
    );
  }
  return (
    <div className="head-list head-room flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-[calc(0.5rem+var(--app-foot))]">
      {filled.map((day) => {
        const key = iso(day);
        return (
          // On a phone the day stands over its entries: beside them nothing is left for the title.
          <section
            key={key}
            className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)]"
          >
            <InlineButton
              onPress={() => onOpen('tag', key)}
              className={cn(
                pageRowClass,
                PLAIN_ROW_INSET,
                'flex gap-2 self-start text-left text-sm whitespace-nowrap',
                key === today ? 'font-semibold text-destructive' : 'text-foreground',
              )}
            >
              {agendaDay.format(day)}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {t('KW')} {weekNumber(day)}
              </span>
            </InlineButton>
            <ul className={pageRowsClass}>
              {daysOf.get(key)!.map((entry) => (
                <li key={entry.key}>
                  <AgendaRow
                    entry={entry}
                    day={key}
                    pressed={isOpen(entry)}
                    onClick={() => open(entry)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
