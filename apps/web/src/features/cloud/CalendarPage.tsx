import type { Calendar, Todo } from '@slider/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router';
import { useCalendarPage, useCalendars, useTodos } from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import { CLOUD_DAY_PARAM, CLOUD_VIEW_PARAM, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { CloudPage, LIST_AT_FOOT } from './components/CloudPage';
import { CalendarFilter } from './components/calendar/CalendarFilter';
import { CalendarToolbar, VIEW_KEYS } from './components/calendar/CalendarToolbar';
import { useHiddenCalendars } from './components/calendar/CalendarList';
import {
  AgendaView,
  MonthView,
  TimeGridView,
  YearView,
  type ViewProps,
} from './components/calendar/CalendarViews';
import {
  CalendarStrip,
  type StripHandle,
  type StripPage,
} from './components/calendar/CalendarStrip';
import { at, iso, startOfWeek, todayNoon } from './components/calendar/days';
import {
  CALENDAR_VIEWS,
  stepped,
  toEntries,
  viewDays,
  viewRange,
  type CalendarView,
} from './components/calendar/entries';
import { useShownEvent, type NewEvent } from './components/calendar/EventPanel';
import { useZoomGestures, ZOOM_CHAIN, zoomLevel } from './components/calendar/zoom';
import { useBusyDays } from './components/calendar/useBusyDays';
import { CalendarSourceTitle } from './components/calendar/CalendarSourceTitle';
import { hiddenIn, useCalendarSource, WORKSPACE_SOURCE } from './components/calendar/sources';
import { useSourceCover } from './components/calendar/useSourceCover';
import { useCloud } from './hooks/useCloud';
import { useStoredChoice } from './hooks/useStoredChoice';
import { overlayOpen } from '@/lib/overlays';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Spinner } from '@/components/ui/spinner';
import { Empty } from '@/components/ui/empty';
import { GearSixIcon, MailboxIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const VIEWS = {
  tag: TimeGridView,
  woche: TimeGridView,
  monat: MonthView,
  jahr: YearView,
  agenda: AgendaView,
} satisfies Record<CalendarView, (props: ViewProps) => React.ReactNode>;

/**
 * „Kalender“: the areas' calendars, one's own and the mail accounts' – by day, week, month, year or
 * as a list, with the weeks' numbers. Laid out as Post and Aufgaben: the sources as the title, in
 * the row under it the views as tabs, on its right the days shown and the filter (which calendars,
 * the to-dos as one of them). An event opens beside it; „Neuer Termin“, or a double click where nothing is, makes one.
 */
export function Component() {
  const ui = useCloud();
  const workspaceId = ui.workspace.id;
  const [params, setParams] = useSearchParams();
  const [lastView, setLastView] = useStoredChoice<CalendarView>(
    `slider.calendar.view:${workspaceId}`,
    CALENDAR_VIEWS,
    'monat',
  );
  const asked = params.get(CLOUD_VIEW_PARAM) as CalendarView | null;
  const view = asked && CALENDAR_VIEWS.includes(asked) ? asked : lastView;
  const day = params.get(CLOUD_DAY_PARAM);
  const anchor = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? at(day) : todayNoon();
  const calendars = useCalendars(workspaceId);
  const todos = useTodos(workspaceId);
  const { hidden, toggle } = useHiddenCalendars(workspaceId);
  // The source atop the page (`?quelle=`): its calendars alone, as one mailbox in Post.
  const source = useCalendarSource(calendars.data);
  const shownHidden = hiddenIn(hidden, calendars.data, source);
  const shownEvent = useShownEvent();
  const busy = useBusyDays(workspaceId, anchor, source);
  const { cover, coverActions } = useSourceCover(source);
  const leave = useNavigate();
  /** The day gone to while the page still shows the one before (the router's transition). */
  const going = useRef<Date | null>(null);
  useEffect(() => {
    going.current = null;
  }, [day]);
  /** `atOnce`: a glide was cut short for it, its strip is back on the page before – none of that shows. */
  const go = (next: { view?: CalendarView; day?: string | null }, atOnce = false) => {
    if (next.view) setLastView(next.view);
    if (next.day !== undefined) {
      const to = next.day ? at(next.day) : todayNoon();
      going.current = iso(to) === iso(anchor) ? null : to;
    }
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        if (next.view) after.set(CLOUD_VIEW_PARAM, next.view);
        if (next.day === null) after.delete(CLOUD_DAY_PARAM);
        else if (next.day) after.set(CLOUD_DAY_PARAM, next.day);
        return after;
      },
      { replace: true, flushSync: atOnce },
    );
  };
  const frameRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<StripHandle>(null);
  /**
   * The day one chose (a day's number, a pinch on a day, the side's small month): framed where a
   * view shows it. Paging, a year's month, another view choose none (the day they land on, a
   * month's 1st, is not one's).
   */
  const [chosen, setChosen] = useState<string | null>(null);
  /** The day a slide is for (a day picked in the next month stays picked, not the month's 1st). */
  const sliding = useRef<{ by: 1 | -1; day: string | null } | null>(null);
  /**
   * Another view or day, as everything asks for it (the views' switch, their keys, a day's number,
   * a pinch, the column's month): the page beside slides in, anything else is there at once.
   */
  const navigate = (
    nextView: CalendarView,
    nextDay: Date,
    { chosen: choosing = false }: { chosen?: boolean } = {},
  ) => {
    // A slide cut short by this (a zoom, a day further away) is for nothing any more.
    sliding.current = null;
    const cut = Boolean(stripRef.current?.halt());
    // Drawn before the page glides: the glide's clock runs from its start, a busy page would skip it.
    if (choosing) flushSync(() => setChosen(iso(nextDay)));
    const day = iso(nextDay) === iso(todayNoon()) ? null : iso(nextDay);
    if (nextView === view) {
      const target = pageKey(view, nextDay);
      if (target === pageKey(view, anchor)) return go({ day }, cut);
      for (const by of [1, -1] as const) {
        if (target !== pageKey(view, stepped(view, anchor, by))) continue;
        if (cut) break;
        sliding.current = { by, day };
        if (stripRef.current?.slide(by)) return;
        sliding.current = null;
      }
      return go({ day }, cut);
    }
    go({ view: nextView, day }, cut);
  };
  useZoomGestures(frameRef, (direction, x, y) => {
    const level = zoomLevel(view);
    const nextView = level === -1 ? undefined : ZOOM_CHAIN[level - direction];
    if (!nextView) return;
    // In: what is under the fingers (a day, a year's month); out: around the day one is on.
    const hit =
      direction === 1
        ? document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-day], [data-month]')
        : null;
    // The day one is on stays picked where it lies in the month pinched (its own month, say).
    const day = hit?.dataset.day
      ? at(hit.dataset.day)
      : hit?.dataset.month && hit.dataset.month !== iso(anchor).slice(0, 7)
        ? at(`${hit.dataset.month}-01`)
        : anchor;
    navigate(nextView, day, { chosen: Boolean(hit?.dataset.day) });
  });
  const step = (by: 1 | -1) => {
    const asked = sliding.current;
    sliding.current = null;
    // Pressed again before the last page was there: on from that one, at once.
    const on = stripRef.current?.halt();
    const from =
      going.current ??
      (on ? (asked ? (asked.day ? at(asked.day) : todayNoon()) : stepped(view, anchor, on)) : null);
    if (from) return go({ day: iso(stepped(view, from, by)) }, Boolean(on));
    if (!stripRef.current?.slide(by)) go({ day: iso(stepped(view, anchor, by)) });
  };
  const onStep = (by: 1 | -1) => {
    const asked = sliding.current;
    sliding.current = null;
    go({ day: asked?.by === by ? asked.day : iso(stepped(view, anchor, by)) });
  };
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'arrowright') {
      if ((event.target as HTMLElement).closest('[role="grid"], [role="group"], [role="tablist"]'))
        return;
      step(key === 'arrowleft' ? -1 : 1);
    } else if (key === 't') navigate(view, todayNoon());
    else if (VIEW_KEYS[key]) navigate(VIEW_KEYS[key], anchor);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const menu: MenuAction[] =
    source && source !== WORKSPACE_SOURCE
      ? [
          {
            label: t('Postfach verwalten'),
            icon: <MailboxIcon />,
            onSelect: () => void leave(routes.cloudMailAccounts(workspaceId, source)),
          },
        ]
      : coverActions;
  const canPut = (calendars.data ?? []).some((each) => each.canEdit);
  return (
    <CloudPage
      docTitle={t('Kalender')}
      title={<CalendarSourceTitle calendars={calendars.data} source={source} />}
      cover={cover}
      crumbs={[{ label: t('Kalender') }]}
      // On a mailbox's calendars the way to it, on „Alle“ the picture over the head. No way to the
      // calendars' settings: they are Post's „Einstellungen“ (the user, 2026-12-22).
      actions={
        menu.length > 0 && (
          <ActionMenu label={t('Einstellungen')} triggerIcon={GearSixIcon} actions={menu} />
        )
      }
      toolbar={
        <CalendarToolbar
          view={view}
          onView={(next) => navigate(next, anchor)}
          anchor={anchor}
          onDay={(next) => navigate(view, at(next), { chosen: true })}
          onToday={() => navigate(view, todayNoon())}
          onStep={step}
          busy={busy}
          onNew={
            canPut ? () => shownEvent.create({ day: shownEvent.day ?? iso(anchor) }) : undefined
          }
          filter={
            <CalendarFilter
              calendars={calendars.data ?? []}
              hidden={hidden}
              source={source}
              onToggle={toggle}
            />
          }
        />
      }
      nodes={[]}
      tab={{ of: 'kalender', at: [CALENDAR_VIEWS.indexOf(view)] }}
      fill
    >
      {() => (
        // The pages side by side (swiped through), pinched for another view (`zoom.ts`) – down to
        // the window's foot, as the lists.
        <div
          ref={frameRef}
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 touch-pan-x touch-pan-y flex-col',
            LIST_AT_FOOT,
          )}
        >
          {!calendars.data ? (
            <Empty aria-busy>
              <Spinner />
            </Empty>
          ) : (
            <CalendarStrip
              ref={stripRef}
              onStep={onStep}
              onStay={() => (sliding.current = null)}
              pages={
                ([-1, 0, 1] as const).map((by) => {
                  const day = by ? stepped(view, anchor, by) : anchor;
                  return {
                    key: pageKey(view, day),
                    node: (
                      <CalendarPane
                        workspaceId={workspaceId}
                        view={view}
                        anchor={day}
                        calendars={calendars.data}
                        todos={todos.data ?? []}
                        hidden={shownHidden}
                        picked={shownEvent.day ?? chosen}
                        onOpen={(nextView, nextDay) =>
                          // A day's number is a day chosen; a year's month is not (its 1st).
                          navigate(nextView, at(nextDay), { chosen: nextView === 'tag' })
                        }
                        onDay={shownEvent.showDay}
                        onNew={canPut ? shownEvent.create : null}
                      />
                    ),
                  };
                }) as [StripPage, StripPage, StripPage]
              }
            />
          )}
        </div>
      )}
    </CloudPage>
  );
}

/** A page's name in the strip: the same page keeps it while it moves from beside to the middle. */
function pageKey(view: CalendarView, day: Date) {
  switch (view) {
    case 'woche':
      return `woche:${iso(startOfWeek(day))}`;
    case 'monat':
      return `monat:${iso(day).slice(0, 7)}`;
    case 'jahr':
      return `jahr:${day.getFullYear()}`;
    default:
      return `${view}:${iso(day)}`;
  }
}

/** A page of the calendar: its days, and its events asked for alone (the ones beside ahead). */
function CalendarPane({
  workspaceId,
  view,
  anchor,
  calendars,
  todos,
  hidden,
  picked,
  onOpen,
  onDay,
  onNew,
}: {
  workspaceId: string;
  view: CalendarView;
  anchor: Date;
  calendars: readonly Calendar[];
  todos: readonly Todo[];
  hidden: ReadonlySet<string>;
  picked: ViewProps['picked'];
  onOpen: ViewProps['onOpen'];
  onDay: ViewProps['onDay'];
  onNew: ((draft: NewEvent) => void) | null;
}) {
  const range = viewRange(view, anchor);
  const events = useCalendarPage(workspaceId, range.from, range.to);
  const View = VIEWS[view];
  return (
    <View
      anchor={anchor}
      days={viewDays(view, anchor)}
      entries={toEntries(events.data ?? [], calendars, todos, hidden)}
      picked={picked}
      onOpen={onOpen}
      onDay={onDay}
      onNew={onNew}
    />
  );
}
