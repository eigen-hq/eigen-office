import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from 'react-aria-components';
import {
  CalendarBlankIcon,
  CalendarDotIcon,
  CalendarDotsIcon,
  CalendarPlusIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ColumnsIcon,
  ListBulletsIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { HeadButton } from '@/components/head-button';
import { SegmentedControl } from '@/components/segmented-control';
import { PageAction } from '@/components/page-action';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { PageTools } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { dayValue } from '@/lib/date-values';
import { cn } from '@/lib/utils';
import { rowMinHeightClass } from '@/lib/page-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { iso, todayNoon } from './days';
import { CALENDAR_VIEWS, VIEW_LABELS, viewTitle, type CalendarView } from './entries';

/** Keys as Google's calendar: T today, ← → back and on, D W M J A the views. */
export const VIEW_KEYS: Record<string, CalendarView> = {
  d: 'tag',
  w: 'woche',
  m: 'monat',
  j: 'jahr',
  a: 'agenda',
};

const VIEW_SEGMENTS = CALENDAR_VIEWS.map((view) => ({
  value: view,
  label: VIEW_LABELS[view],
  icon: (
    {
      tag: CalendarDotIcon,
      woche: ColumnsIcon,
      monat: CalendarDotsIcon,
      jahr: CalendarBlankIcon,
      agenda: ListBulletsIcon,
    } satisfies Record<CalendarView, PhosphorIcon>
  )[view],
  title: `${VIEW_LABELS[view]} (${Object.keys(VIEW_KEYS)
    .find((key) => VIEW_KEYS[key] === view)!
    .toUpperCase()})`,
}));

/** Narrower (px), „Neuer Termin“ keeps only its sign – as Dateien's action (`ListToolbar`). */
const ROOM_FOR_NAME = 920;

/**
 * The row under the title, as Aufgaben's (`TodoToolbar`) and Post's: the views as tabs; on the
 * right the days shown, „Heute“, back and on, the filter and „Neuer Termin“. Without room
 * – an event beside, a phone – the views keep their names and scroll sideways (the user,
 * 2026-12-23); that button stands as its sign.
 */
export function CalendarToolbar({
  view,
  onView,
  anchor,
  onDay,
  onToday,
  onStep,
  busy,
  filter,
  onNew,
}: {
  view: CalendarView;
  onView: (view: CalendarView) => void;
  anchor: Date;
  /** A day picked in the small month. */
  onDay: (day: string) => void;
  onToday: () => void;
  onStep: (by: 1 | -1) => void;
  /** The days with something on them (`useBusyDays`). */
  busy: ReadonlySet<string>;
  filter: ReactNode;
  /** An event on the day one is on; none where one may put none in. */
  onNew?: (() => void) | undefined;
}) {
  const phone = useMediaQuery(PHONE_QUERY);
  const today = iso(anchor) === iso(todayNoon());
  const row = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => setTight(element.getBoundingClientRect().width < ROOM_FOR_NAME);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={row}
      className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-col max-sm:items-stretch max-sm:gap-1"
    >
      <div className={cn(rowMinHeightClass, 'flex max-w-full min-w-0 items-center')}>
        <SegmentedControl label="Ansicht" value={view} onChange={onView} segments={VIEW_SEGMENTS} />
      </div>
      <div
        className={cn(
          rowMinHeightClass,
          'flex flex-1 items-center justify-end gap-2 max-sm:min-w-0',
        )}
      >
        <PeriodPicker title={viewTitle(view, anchor)} anchor={anchor} busy={busy} onPick={onDay} />
        {!phone && (
          <Button variant="ghost" isDisabled={today} onPress={onToday} title="Heute (T)">
            Heute
          </Button>
        )}
        <div role="group" aria-label="Blättern" className="flex shrink-0 items-center gap-1">
          <Button
            aria-label="Zurück (←)"
            size="icon"
            onPress={() => onStep(-1)}
            variant="ghost"
            title="Zurück (←)"
          >
            <CaretLeftIcon />
          </Button>
          <Button
            aria-label="Weiter (→)"
            size="icon"
            onPress={() => onStep(1)}
            variant="ghost"
            title="Weiter (→)"
          >
            <CaretRightIcon />
          </Button>
        </div>
        {!phone && filter}
      </div>
      {/* On a phone at the top (`PageTools`), the days shown in a line of their own. */}
      {(phone || onNew) && (
        <PageTools className="flex-none">
          {phone && (
            <PageAction
              icon={<CalendarDotIcon />}
              label="Heute"
              word="Heute"
              isDisabled={today}
              onPress={onToday}
            />
          )}
          {phone && filter}
          {onNew && (
            <HeadButton
              label="Neuer Termin"
              icon={CalendarPlusIcon}
              tight={tight}
              onPress={onNew}
            />
          )}
        </PageTools>
      )}
    </div>
  );
}

/**
 * The days shown, as the head says them („Dezember 2026“) – a click opens the small month to go to
 * another day, a dot where something is.
 */
function PeriodPicker({
  title,
  anchor,
  busy,
  onPick,
}: {
  title: string;
  anchor: Date;
  busy: ReadonlySet<string>;
  onPick: (day: string) => void;
}) {
  return (
    <h2 className="flex min-w-0" aria-live="polite">
      <PopoverTrigger>
        <Button variant="ghost" title="Zu einem Tag" className="min-w-0 shrink tabular-nums">
          <span className="truncate">{title}</span>
          <CaretDownIcon data-icon="inline-end" />
        </Button>
        <Popover placement="bottom end" className="w-auto">
          <Dialog aria-label="Zu einem Tag" className="outline-hidden">
            {({ close }) => (
              <Calendar
                autoFocus
                value={dayValue(iso(anchor))}
                onChange={(day) => {
                  close();
                  onPick(day.toString());
                }}
                // Days with something on them: shadcn's custom-day line under the number.
                renderCell={({ date, defaultChildren }) => (
                  <>
                    {defaultChildren}
                    {busy.has(date.toString()) && <span aria-hidden>•</span>}
                  </>
                )}
              />
            )}
          </Dialog>
        </Popover>
      </PopoverTrigger>
    </h2>
  );
}
