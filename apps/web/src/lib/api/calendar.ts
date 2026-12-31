import type {
  Attachment,
  Calendar,
  CalendarConnection,
  CalendarEvent,
  CalendarEventChange,
  CalendarEventInput,
  EventScope,
  MeResponse,
} from '@slider/shared';
import { useCallback, useSyncExternalStore } from 'react';
import {
  keepPreviousData,
  notifyManager,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '../api-client';
import type { Unsent } from '../kept-unsent';
import { queryKeys } from './keys';
import { mailKeys } from './mail';
import { unsentItems } from './unsent-items';
import { changeUnsent, goneIsDone, unsentChange, useUnsent, waitingUnsent } from './unsent';

/** Calendars (`services/calendars.ts`): the ones one sees, their events by range. */
export const calendarKeys = {
  all: (workspaceId: string) => ['calendar', workspaceId] as const,
  calendars: (workspaceId: string) => ['calendar', workspaceId, 'calendars'] as const,
  events: (workspaceId: string) => ['calendar', workspaceId, 'events'] as const,
  range: (workspaceId: string, from: string, to: string) =>
    ['calendar', workspaceId, 'events', from, to] as const,
};

/** Every calendar one sees – the areas', one's private one, sub-calendars, the mail accounts'. */
export function useCalendars(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: calendarKeys.calendars(workspaceId),
    queryFn: () => api.get<Calendar[]>(`/workspaces/${workspaceId}/calendars`),
    enabled,
    staleTime: 60_000,
  });
}

const eventsIn = (workspaceId: string, from: string, to: string) =>
  api.get<CalendarEvent[]>(
    `/workspaces/${workspaceId}/calendar-events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
  );

/** A day's slack on either side: whole-day events are kept by their dates, not instants. */
const inRange = (event: CalendarEvent, from: string, to: string) =>
  Date.parse(event.end) >= Date.parse(from) - 86_400_000 &&
  Date.parse(event.start) <= Date.parse(to) + 86_400_000;

/** The events overlapping [from, to) (ISO instants); the last range stays while the next loads. */
export function useCalendarEvents(workspaceId: string, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: calendarKeys.range(workspaceId, from, to),
    queryFn: () => eventsIn(workspaceId, from, to),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled,
  });
}

/**
 * A page of the calendar (a day, a week, a month, a year): its events, and while they load what
 * any other range already holds of them – zoomed from the month into a week, its events are
 * there at once and move to their places instead of popping in.
 */
export function useCalendarPage(workspaceId: string, from: string, to: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: calendarKeys.range(workspaceId, from, to),
    queryFn: () => eventsIn(workspaceId, from, to),
    staleTime: 30_000,
    placeholderData: () => {
      const seen = new Map<string, CalendarEvent>();
      for (const [, list] of queryClient.getQueriesData<CalendarEvent[]>({
        queryKey: calendarKeys.events(workspaceId),
      })) {
        for (const event of list ?? []) {
          if (inRange(event, from, to)) seen.set(event.id, event);
        }
      }
      return seen.size ? [...seen.values()] : undefined;
    },
  });
}

/** An event as any range held has it – without a connection the one asked for may not be there. */
export function useHeldEvent(workspaceId: string, id: string | null) {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    useCallback(
      (changed) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
      [queryClient],
    ),
    () => {
      if (id === null) return undefined;
      const lists = queryClient
        .getQueriesData<CalendarEvent[]>({ queryKey: calendarKeys.events(workspaceId) })
        .map(([, list]) => list ?? []);
      for (const list of lists) {
        // One made here that repeats is known by its series' id until the server named it.
        const found = list.find((each) => each.id === id || each.seriesId === id);
        if (found) return found;
      }
      return undefined;
    },
  );
}

/** One's calendars without a mailbox (a mailbox removed in Post while its calendars stayed). */
export function useCalendarConnections(workspaceId: string) {
  return useQuery({
    queryKey: [...calendarKeys.all(workspaceId), 'connections'] as const,
    queryFn: () => api.get<CalendarConnection[]>(`/workspaces/${workspaceId}/calendar-connections`),
    staleTime: 60_000,
  });
}

/**
 * Removes an account's calendars („Entfernen“ on „Konten“): a mailbox stays in Post, calendars
 * alone go with them. At the provider all stays.
 */
export function useRemoveAccountCalendars(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => api.delete(`/mail/accounts/${accountId}/calendars`),
    onSettled: () =>
      Promise.all([
        settle(queryClient, workspaceId)(),
        queryClient.invalidateQueries({ queryKey: mailKeys.accounts(workspaceId) }),
      ]),
  });
}

/** A mailbox's calendars on again. */
export function useAddAccountCalendars(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => api.post<void>(`/mail/accounts/${accountId}/calendars`),
    onSettled: () =>
      Promise.all([
        settle(queryClient, workspaceId)(),
        queryClient.invalidateQueries({ queryKey: mailKeys.accounts(workspaceId) }),
      ]),
  });
}

function updateEvents(
  queryClient: QueryClient,
  workspaceId: string,
  change: (list: CalendarEvent[]) => CalendarEvent[],
) {
  queryClient.setQueriesData<CalendarEvent[]>(
    { queryKey: calendarKeys.events(workspaceId) },
    (list) => (list ? change(list) : list),
  );
}

const settle = (queryClient: QueryClient, workspaceId: string) => () =>
  queryClient.invalidateQueries({ queryKey: calendarKeys.all(workspaceId) });

/** The live stream said calendars or events changed: fetched anew. */
export function calendarChanged(queryClient: QueryClient, workspaceId: string) {
  void queryClient.invalidateQueries({ queryKey: calendarKeys.all(workspaceId) });
}

const calendarKinds = unsentItems<EventArgs, Calendar>({
  name: 'calendar',
  over: ['calendar'],
  // With the events: one goes into a calendar made just before it.
  scope: ({ workspaceId }) => `calendar ${workspaceId}`,
  keyOf: ({ workspaceId }) => calendarKeys.calendars(workspaceId),
  create: (_args, { id, parentId, name }) =>
    api.post<Calendar>('/calendars', { id, parentId, name }),
  change: (id, change) => api.patch(`/calendars/${id}`, change),
  remove: (id) => api.delete(`/calendars/${id}`),
  gone: (queryClient, { workspaceId }, id) => {
    queryClient.setQueryData<Calendar[]>(calendarKeys.calendars(workspaceId), (list) =>
      list?.filter((each) => each.parentId !== id),
    );
    updateEvents(queryClient, workspaceId, (list) => list.filter((each) => each.calendarId !== id));
  },
  settle: (queryClient, { workspaceId }) => void settle(queryClient, workspaceId)(),
});

/** One under another, there at once and kept until the server has it. */
export function useCreateCalendar(workspaceId: string) {
  const { mutate } = useUnsent(calendarKinds.added, { workspaceId });
  return (parent: Calendar, name: string) =>
    mutate({
      ...parent,
      id: crypto.randomUUID(),
      parentId: parent.id,
      name,
      canManage: true,
      canDelete: true,
    });
}

/** One in a mail account: its provider makes it, so not without a connection. */
export function useCreateMailCalendar(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { mailAccountId: string; name: string }) =>
      api.post<Calendar>('/calendars', input),
    onSuccess: (calendar) =>
      queryClient.setQueryData<Calendar[]>(calendarKeys.calendars(workspaceId), (list) =>
        list && !list.some((each) => each.id === calendar.id) ? [...list, calendar] : list,
      ),
    onSettled: settle(queryClient, workspaceId),
  });
}

/** Renamed or coloured. */
export const useUpdateCalendar = (workspaceId: string) =>
  useUnsent(calendarKinds.changed, { workspaceId });

export const useDeleteCalendar = (workspaceId: string) =>
  useUnsent(calendarKinds.deleted, { workspaceId });

interface EventArgs {
  workspaceId: string;
}
const eventLine = ({ workspaceId }: EventArgs) => `calendar ${workspaceId}`;
const settleEvents = (queryClient: QueryClient, { workspaceId }: EventArgs) =>
  void settle(queryClient, workspaceId)();

/** `files`: those `attachments` names, shown at once. */
type EventMade = CalendarEventInput & { id: string; files?: Attachment[] };

/** The id a new event will have: in a mailbox's calendar it is the provider's. */
export const newEventId = (id: string, calendar: Calendar | undefined) =>
  calendar?.mailAccountId ? `mail:${calendar.id}:${id}` : id;

const eventCreate = unsentChange<EventArgs, EventMade, CalendarEvent>({
  name: 'event-create',
  over: ['calendar'],
  scope: eventLine,
  idOf: ({ id }) => id,
  send: ({ input: { files: _files, ...input } }) =>
    api.post<CalendarEvent>('/calendar-events', input),
  // A series shows its first one: the others come with the answer.
  show: (queryClient, { args: { workspaceId }, input }) => {
    const calendar = queryClient
      .getQueryData<Calendar[]>(calendarKeys.calendars(workspaceId))
      ?.find((each) => each.id === input.calendarId);
    const event: CalendarEvent = {
      id: newEventId(input.id, calendar),
      calendarId: input.calendarId,
      title: input.title,
      location: input.location ?? '',
      notes: input.notes ?? '',
      allDay: input.allDay,
      start: input.start,
      end: input.end,
      canEdit: true,
      createdBy: queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author ?? null,
      attachments: input.files ?? [],
      meeting: input.meeting ?? null,
      repeat: input.repeat ?? null,
    };
    for (const [key, list] of queryClient.getQueriesData<CalendarEvent[]>({
      queryKey: calendarKeys.events(workspaceId),
    })) {
      if (!list || list.some((each) => each.id === event.id || each.seriesId === event.id))
        continue;
      if (inRange(event, String(key[3]), String(key[4])))
        queryClient.setQueryData(key, [...list, event]);
    }
  },
  placed: (queryClient, { args: { workspaceId }, input }, event) =>
    updateEvents(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === input.id || each.id === event.id ? event : each)),
    ),
  settle: settleEvents,
});

export const useCreateEvent = (workspaceId: string) => useUnsent(eventCreate, { workspaceId });

/**
 * An event's id in a path: a mail calendar's (`mail:<calendar>:<provider's id>`) may hold `/`.
 */
const eventPath = (id: string) => `/calendar-events/${encodeURIComponent(id)}`;

/** Whether what is done to `one` of a series is done to `each` too. */
const goesAlong = (each: CalendarEvent, one?: CalendarEvent, scope?: EventScope) =>
  !!one?.seriesId &&
  each.seriesId === one.seriesId &&
  (scope === 'all' || (scope === 'following' && each.start >= one.start));

interface EventEdit {
  id: string;
  change: CalendarEventChange;
  /** The files `change.attachments` names, shown at once. */
  files?: Attachment[];
}
interface EventGone {
  event: CalendarEvent;
  scope?: EventScope;
}

/**
 * Changed, it may be another event: one out of its series, the following as a series of their own,
 * moved between a mailbox's calendar and another. What waits behind it is about that one then.
 */
function followEvent({ input: { id, change } }: Unsent<EventArgs, EventEdit>, now: CalendarEvent) {
  if (now.id === id) return;
  const [series, stamp] = id.split('@');
  const renamed = (other: string) => {
    if (other === id) return now.id;
    const [its, day] = other.split('@');
    return change.scope === 'following' && now.seriesId && its === series && day && day > stamp!
      ? `${now.seriesId}@${day}`
      : other;
  };
  for (const entry of waitingUnsent()) {
    if (entry.kind === eventUpdate.name) {
      const waits = entry as Unsent<EventArgs, EventEdit>;
      changeUnsent<EventArgs, EventEdit>(entry.id, { id: renamed(waits.input.id) });
    } else if (entry.kind === eventDelete.name) {
      const { event } = (entry as Unsent<EventArgs, EventGone>).input;
      changeUnsent<EventArgs, EventGone>(entry.id, { event: { ...event, id: renamed(event.id) } });
    }
  }
}

/**
 * A change shows at once – title, time, calendar. Moved between a mailbox's calendar and another,
 * it comes back under a new id (made there, deleted here): it takes the old one's place.
 */
const eventUpdate = unsentChange<EventArgs, EventEdit, CalendarEvent>({
  name: 'event-update',
  over: ['calendar'],
  scope: eventLine,
  send: ({ id: newId, input: { id, change } }) =>
    api.patch<CalendarEvent>(eventPath(id), { ...change, newId }),
  show: (queryClient, { args: { workspaceId }, input: { id, change, files } }) => {
    const { attachments: _ids, scope, timeZone: _zone, ...rest } = change;
    // Of a series, the following or all: what it says shows on them at once, its times (and
    // the rule) on this one – the rest comes with the answer.
    const { start: _start, end: _end, allDay: _allDay, repeat: _repeat, ...words } = rest;
    updateEvents(queryClient, workspaceId, (list) => {
      const one = list.find((each) => each.id === id);
      if (!one) return list;
      return list.map((each) =>
        each.id === id
          ? { ...each, ...rest, ...(files && { attachments: files }) }
          : goesAlong(each, one, scope)
            ? { ...each, ...words }
            : each,
      );
    });
  },
  placed: (queryClient, entry, event) => {
    followEvent(entry, event);
    updateEvents(queryClient, entry.args.workspaceId, (list) =>
      list.map((each) => (each.id === entry.input.id ? event : each)),
    );
  },
  settle: settleEvents,
});

export const useUpdateEvent = (workspaceId: string) => useUnsent(eventUpdate, { workspaceId });

/** Deleted at once – one of a series as `scope` says: it, it and the ones after, all of it. */
const eventDelete = unsentChange<EventArgs, EventGone>({
  name: 'event-delete',
  over: ['calendar'],
  scope: eventLine,
  send: ({ input: { event, scope } }) =>
    goneIsDone(api.delete(`${eventPath(event.id)}${scope ? `?scope=${scope}` : ''}`)),
  show: (queryClient, { args: { workspaceId }, input: { event, scope } }) =>
    updateEvents(queryClient, workspaceId, (list) =>
      list.some((each) => each.id === event.id || goesAlong(each, event, scope))
        ? list.filter((each) => each.id !== event.id && !goesAlong(each, event, scope))
        : list,
    ),
  settle: settleEvents,
});

export const useDeleteEvent = (workspaceId: string) => useUnsent(eventDelete, { workspaceId });

/** One's link to subscribe to one's calendars of the workspace (Apple's, Google's) – made once. */
export function useCalendarFeed(workspaceId: string) {
  return useQuery({
    queryKey: [...calendarKeys.all(workspaceId), 'feed'] as const,
    queryFn: () => api.get<{ url: string }>(`/workspaces/${workspaceId}/calendar-feed`),
    staleTime: Infinity,
  });
}

/** A new link: the old one ends, where it was subscribed nothing comes any more. */
export function useRenewCalendarFeed(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ url: string }>(`/workspaces/${workspaceId}/calendar-feed`),
    onSuccess: (feed) => queryClient.setQueryData([...calendarKeys.all(workspaceId), 'feed'], feed),
  });
}
