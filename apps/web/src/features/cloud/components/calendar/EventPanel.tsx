import type {
  Attachment,
  Calendar,
  CalendarEvent,
  CalendarEventChange,
  EventMeeting,
  EventRepeat,
  EventScope,
} from '@slider/shared';
import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode, useId } from 'react';
import { useSearchParams } from 'react-router';
import {
  useCalendarEvents,
  useCalendarPage,
  useCalendars,
  newEventId,
  useCreateEvent,
  useDeleteEvent,
  useHeldEvent,
  useTodos,
  useUpdateEvent,
} from '@/lib/api';
import { closeOnFieldEscape } from '@/lib/dom';
import { fullDayFormat } from '@/lib/format';
import { CLOUD_DAY_PARAM, CLOUD_EVENT_PARAM, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { writeString } from '@/lib/storage';
import { PanelPresence } from '@/components/motion';
import {
  PanelBody,
  PanelFact,
  PanelFoot,
  PanelHead,
  PanelNote,
  PanelSection,
  PanelTitleInput,
  PanelTool,
} from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import {
  AttachButton,
  AttachmentChips,
  SentAttachments,
  useAttachments,
} from '@/features/attachments';
import { useCloud } from '../../hooks/useCloud';
import { Picker, PickerLook, useShownTodo } from '../todos/TodoList';
import { AgendaRow } from './AgendaRow';
import { useHiddenCalendars } from './CalendarList';
import { CalendarPicker } from './CalendarPicker';
import { at, between, clock, iso, midnight, plus } from './days';
import { byDay, toEntries, viewRange } from './entries';
import { lastCalendarKey, plainEventCalendar } from '../../lib/event-calendar';
import { hiddenIn, sourceOf, useCalendarSource } from './sources';
import { MeetingField, meetingLinkIn } from './MeetingField';
import { RepeatField, ScopeDialog } from './RepeatField';
import { AiWords, WebTextarea } from '@/lib/links';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { Button } from '@/components/ui/button';
import { Calendar as MonthPicker } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { pageRowsClass } from '@/lib/page-row';
import { PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { locale, t } from '@/lib/i18n';

/** A new event's start, from where it was asked for: a day, and on a time grid its minute. */
export interface NewEvent {
  day: string;
  minutes?: number;
}

const NEW = 'neu';
const NEW_DAY = 'neu-tag';
const NEW_AT = 'neu-um';
/** A day clicked in the calendar: `?termin=tag&am=2026-11-27` – what is in it. */
const DAY = 'tag';
const DAY_AT = 'am';

/** The event beside the page (`?termin=`): one panel at a time – a to-do's or file's makes way. */
export function useShownEvent() {
  const [params, setParams] = useSearchParams();
  const id = params.get(CLOUD_EVENT_PARAM);
  const set = (next: string | null, draft?: NewEvent, day?: string) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        for (const each of SIDE_PANEL_PARAMS) after.delete(each);
        if (next) after.set(CLOUD_EVENT_PARAM, next);
        after.delete(NEW_DAY);
        after.delete(NEW_AT);
        after.delete(DAY_AT);
        if (day) after.set(DAY_AT, day);
        if (draft) {
          after.set(NEW_DAY, draft.day);
          if (draft.minutes !== undefined) after.set(NEW_AT, String(draft.minutes));
        }
        return after;
      },
      { replace: true },
    );
  const day = params.get(DAY_AT);
  return {
    id,
    /** The day shown beside, its entries listed. */
    day: id === DAY && day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    draft:
      id === NEW
        ? {
            day: params.get(NEW_DAY) ?? iso(new Date()),
            minutes: params.has(NEW_AT) ? Number(params.get(NEW_AT)) : undefined,
          }
        : null,
    toggle: (eventId: string) => set(id === eventId ? null : eventId),
    create: (draft: NewEvent) => set(NEW, draft),
    showDay: (next: string) => set(DAY, undefined, next),
    close: () => set(null),
  };
}

/** What the panel edits: an event's fields as typed, days and times apart. */
interface Fields {
  calendarId: string;
  title: string;
  location: string;
  notes: string;
  allDay: boolean;
  startDay: string;
  startTime: string;
  /** All-day: the last day (shown inclusive, kept exclusive). */
  endDay: string;
  endTime: string;
  meeting: EventMeeting | null;
  repeat: EventRepeat | null;
}

/** The zone a series is walked in: the person's (its 9:00 stays 9:00 across DST). */
const ownZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function fieldsOf(event: CalendarEvent): Fields {
  const start = event.allDay ? at(event.start) : new Date(event.start);
  const end = event.allDay ? plus(at(event.end), -1) : new Date(event.end);
  return {
    calendarId: event.calendarId,
    title: event.title,
    location: event.location,
    notes: event.notes,
    allDay: event.allDay,
    startDay: iso(start),
    startTime: event.allDay ? '09:00' : clock(start),
    endDay: iso(end),
    endTime: event.allDay ? '10:00' : clock(end),
    meeting: event.meeting ?? null,
    repeat: event.repeat ?? null,
  };
}

const pad = (value: number) => String(value).padStart(2, '0');
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;

/** „9“, „930“, „9:30“, „9.30“ → „09:30“; anything else `null`. */
function parseTime(text: string): string | null {
  const digits = text.trim().replace(/\s*(uhr|h)$/i, '');
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(digits);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : null;
}

const instant = (day: string, time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  const date = midnight(at(day));
  date.setHours(hours ?? 0, minutes ?? 0);
  return date;
};

/** The fields as the server takes them; `null` where they do not make an event (end before start). */
function timing(fields: Fields) {
  if (fields.allDay) {
    if (fields.endDay < fields.startDay) return null;
    return { allDay: true, start: fields.startDay, end: iso(plus(at(fields.endDay), 1)) };
  }
  const start = instant(fields.startDay, fields.startTime);
  const end = instant(fields.endDay, fields.endTime);
  if (end <= start) return null;
  return { allDay: false, start: start.toISOString(), end: end.toISOString() };
}

/**
 * An event in the side panel beside the page, as a to-do: its title typed in place, when, where
 * and in which calendar under it. A change is kept at once; a new one is put in with Enter or
 * „Termin anlegen“. Esc or ✕ closes it.
 */
export function EventPanel() {
  const ui = useCloud();
  const shown = useShownEvent();
  const calendars = useCalendars(ui.workspace.id, shown.id !== null);
  const eventId = shown.id === DAY || shown.draft ? null : shown.id;
  const { event, loading } = useEventById(ui.workspace.id, eventId);
  useEscapeToClose(!!shown.id, shown.close);
  const { close } = shown;
  useEffect(() => {
    if (event === null) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is gone
  }, [event === null]);
  // It slides in once what it shows is there, as a file's.
  if (!shown.id || !calendars.data || loading)
    return <PanelPresence loading={!!shown.id && (calendars.isPending || loading)} />;
  if ((shown.id === DAY && !shown.day) || event === null) return <PanelPresence />;
  return (
    <PanelPresence>
      <SidePanel
        aria-label={shown.day ? t('Tag') : shown.draft ? t('Neuer Termin') : t('Termin')}
        onClose={shown.close}
      >
        {shown.day ? (
          <DayAgenda day={shown.day} calendars={calendars.data} onClose={shown.close} />
        ) : shown.draft ? (
          <NewEventForm
            key={`${shown.draft.day}:${shown.draft.minutes ?? ''}`}
            draft={shown.draft}
            calendars={calendars.data}
            onClose={shown.close}
            onCreated={shown.toggle}
          />
        ) : (
          <ShownEvent
            shownId={shown.id}
            found={event}
            calendars={calendars.data}
            onClose={shown.close}
            onMoved={shown.toggle}
          />
        )}
      </SidePanel>
    </PanelPresence>
  );
}

/**
 * A day clicked in the calendar, as Apple's: what is in it, each a click away; „Neuer Termin“ on
 * it (a double click on the day makes one at once).
 */
function DayAgenda({
  day,
  calendars,
  onClose,
}: {
  day: string;
  calendars: Calendar[];
  onClose: () => void;
}) {
  const ui = useCloud();
  const workspaceId = ui.workspace.id;
  const shown = useShownEvent();
  const shownTodo = useShownTodo();
  const todos = useTodos(workspaceId);
  const { hidden } = useHiddenCalendars(workspaceId);
  const source = useCalendarSource(calendars);
  const range = viewRange('tag', at(day));
  const events = useCalendarPage(workspaceId, range.from, range.to);
  const entries =
    byDay(
      toEntries(
        events.data ?? [],
        calendars,
        todos.data ?? [],
        hiddenIn(hidden, calendars, source),
      ),
    ).get(day) ?? [];
  return (
    <Shell
      title={fullDayFormat.format(at(day))}
      closeLabel={t('Tag schließen (Esc)')}
      onClose={onClose}
      foot={
        calendars.some((each) => each.canEdit) && (
          <PanelTool label={t('Neuer Termin')} onPress={() => shown.create({ day })}>
            <PlusIcon />
          </PanelTool>
        )
      }
    >
      {entries.length > 0 ? (
        <ul className={pageRowsClass}>
          {entries.map((entry) => (
            <li key={entry.key}>
              <AgendaRow
                entry={entry}
                day={day}
                pressed={false}
                compact
                onClick={() =>
                  entry.event ? shown.toggle(entry.event.id) : shownTodo.toggle(entry.todo!.id)
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        events.data && <PanelNote>{t('An diesem Tag steht nichts an.')}</PanelNote>
      )}
    </Shell>
  );
}

/** The event itself; none where it could not be asked for. */
function ShownEvent({
  shownId,
  found,
  calendars,
  onClose,
  onMoved,
}: {
  /** The one asked for: the same form while the server gives it its own id. */
  shownId: string;
  found: CalendarEvent | undefined;
  calendars: Calendar[];
  onClose: () => void;
  /** Moved to or from a mailbox's calendar: it stays open under its new id. */
  onMoved: (id: string) => void;
}) {
  const ui = useCloud();
  const update = useUpdateEvent(ui.workspace.id);
  // Which of a series it changes, asked once while the panel stays open (a new series split
  // off from it – „following“ – is changed as a whole after).
  const [remembered, setRemembered] = useState<{ series: string; scope: EventScope } | null>(null);
  if (!found) return null;
  return (
    <EventForm
      key={shownId}
      event={found}
      calendars={calendars}
      onClose={onClose}
      scope={remembered && remembered.series === found.seriesId ? remembered.scope : null}
      onChange={(change, files) =>
        update.mutate(
          { id: found.id, change, ...(files && { files }) },
          {
            onSuccess: (event) => {
              if (change.scope && change.scope !== 'one' && event.seriesId) {
                setRemembered({
                  series: event.seriesId,
                  scope: change.scope === 'following' ? 'all' : change.scope,
                });
              }
              if (event.id !== found.id) onMoved(event.id);
            },
            onError: (error) => ui.notify(error.message, 'danger'),
          },
        )
      }
    />
  );
}

/** The event from the days around the page's; `null`: it is gone. No `id` never asks. */
function useEventById(
  workspaceId: string,
  id: string | null,
): { event: CalendarEvent | null | undefined; loading: boolean } {
  const [params] = useSearchParams();
  const day = params.get(CLOUD_DAY_PARAM);
  const around = day ? at(day) : new Date();
  const from = midnight(plus(around, -200)).toISOString();
  const to = midnight(plus(around, 200)).toISOString();
  const events = useCalendarEvents(workspaceId, from, to, id !== null);
  const found = useHeldEvent(workspaceId, id);
  // Not among the days before, still there while these load (`keepPreviousData`): not gone yet.
  const loading = id !== null && !found && (events.isPending || events.isPlaceholderData);
  return { event: found ?? (id && events.data && !loading ? null : undefined), loading };
}

function NewEventForm({
  draft,
  calendars,
  onClose,
  onCreated,
}: {
  draft: NewEvent;
  calendars: Calendar[];
  onClose: () => void;
  onCreated: (eventId: string) => void;
}) {
  const ui = useCloud();
  const create = useCreateEvent(ui.workspace.id);
  const [id] = useState(() => crypto.randomUUID());
  const source = useCalendarSource(calendars);
  const editable = calendars.filter((each) => each.canEdit);
  // In one source atop the page (`?quelle=`), one of its calendars: it stays in sight.
  const calendarId =
    plainEventCalendar(
      source ? calendars.filter((each) => sourceOf(each) === source) : calendars,
      ui.workspace.id,
    ) || plainEventCalendar(calendars, ui.workspace.id);
  const startMinutes = draft.minutes ?? 9 * 60;
  const [fields, setFields] = useState<Fields>({
    calendarId,
    title: '',
    location: '',
    notes: '',
    allDay: draft.minutes === undefined,
    startDay: draft.day,
    startTime: hhmm(startMinutes),
    endDay: startMinutes + 60 >= 24 * 60 ? iso(plus(at(draft.day), 1)) : draft.day,
    endTime: hhmm(startMinutes + 60),
    meeting: null,
    repeat: null,
  });
  // Files pasted into the notes or picked with the clip go on it when it is put in – not on a
  // mail calendar's (those live at the provider).
  const mailCalendar = !!editable.find((each) => each.id === fields.calendarId)?.mailAccountId;
  const attach = useAttachments({
    workspaceId: mailCalendar ? null : ui.workspace.id,
    onError: (message) => ui.notify(message, 'danger'),
  });
  const created = () =>
    onCreated(
      newEventId(
        id,
        calendars.find((each) => each.id === fields.calendarId),
      ),
    );
  // The server out of reach: it waits and is there already.
  const waits = create.isPending && (create.isPaused || create.failureCount > 0);
  useEffect(() => {
    if (waits) created();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it waits
  }, [waits]);
  const put = () => {
    // Enter twice: one event.
    if (create.isPending) return;
    const when = timing(fields);
    const title = fields.title.trim();
    if (!title) return ui.notify(t('Der Termin braucht einen Titel.'), 'danger');
    if (!when) return ui.notify(t('Der Termin endet vor seinem Beginn.'), 'danger');
    if (attach.busy) return ui.notify(t('Die Dateien laden noch hoch.'), 'danger');
    writeString(lastCalendarKey(ui.workspace.id), fields.calendarId);
    create.mutate(
      {
        id,
        calendarId: fields.calendarId,
        title,
        location: fields.location.trim(),
        notes: fields.notes,
        ...(fields.meeting && { meeting: fields.meeting }),
        ...(attach.enabled &&
          attach.ids.length > 0 && { attachments: attach.ids, files: attach.ready }),
        ...(fields.repeat && !mailCalendar && { repeat: fields.repeat, timeZone: ownZone() }),
        ...when,
      },
      {
        onSuccess: (event) => onCreated(event.id),
        onError: (error) => ui.notify(error.message, 'danger'),
      },
    );
  };
  if (!editable.length) {
    return (
      <Shell title={t('Neuer Termin')} onClose={onClose}>
        <PanelNote>{t('Du darfst in keinen Kalender etwas eintragen.')}</PanelNote>
      </Shell>
    );
  }
  return (
    <Shell
      title={t('Neuer Termin')}
      typed={<TitleField fields={fields} canEdit autoFocus onFields={setFields} onSubmit={put} />}
      onClose={onClose}
      foot={
        <>
          <AttachButton files={attach} size="icon" />
          <Button onPress={put} className="ml-auto">
            {t('Termin anlegen')}
          </Button>
        </>
      }
    >
      <Fields
        fields={fields}
        calendars={editable}
        canEdit
        onFields={setFields}
        onPaste={attach.onPaste}
        files={attach.enabled && <AttachmentChips files={attach} />}
      />
    </Shell>
  );
}

function EventForm({
  event,
  calendars,
  scope,
  onClose,
  onChange: send,
}: {
  event: CalendarEvent;
  calendars: Calendar[];
  /** One of a series: which of it a change means, once asked. */
  scope: EventScope | null;
  onClose: () => void;
  onChange: (change: CalendarEventChange, files?: Attachment[]) => void;
}) {
  const ui = useCloud();
  const remove = useDeleteEvent(ui.workspace.id);
  const [deleting, setDeleting] = useState(false);
  // One of a series changed: which of it, asked before it is sent (files are the series').
  const [asking, setAsking] = useState<CalendarEventChange | null>(null);
  const onChange = (change: CalendarEventChange) => {
    if (!event.seriesId) return send(change);
    if (scope && !(scope === 'one' && change.repeat !== undefined)) {
      return send({ ...change, scope });
    }
    setAsking(change);
  };
  const [fields, setFields] = useState(() => fieldsOf(event));
  // Changed elsewhere (live, in another tab, a file put on it): the fields that changed follow,
  // what is being typed in the others stays.
  const [seen, setSeen] = useState(event);
  if (seen !== event) {
    setSeen(event);
    const before = fieldsOf(seen);
    const changed = Object.entries(fieldsOf(event)).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name as keyof Fields]),
    );
    setFields((now) => ({ ...now, ...(Object.fromEntries(changed) as Partial<Fields>) }));
  }
  const calendar = calendars.find((each) => each.id === event.calendarId);
  const editable = calendars.filter((each) => each.canEdit);
  // Files pasted into the notes or picked with the clip: up, they are on it at once. A mail
  // calendar's events live at the provider – no files there.
  const [deletingFile, setDeletingFile] = useState<Attachment | null>(null);
  const attach = useAttachments({
    workspaceId: event.canEdit && !calendar?.mailAccountId ? ui.workspace.id : null,
    onError: (message) => ui.notify(message, 'danger'),
  });
  // Files are the series' – never asked which of it.
  const setFiles = (files: Attachment[]) =>
    send(
      {
        attachments: files.map((one) => one.id),
        ...(event.seriesId && { scope: 'all' as const }),
      },
      files,
    );
  const upCount = attach.busy ? 0 : attach.ready.length;
  useEffect(() => {
    if (upCount === 0) return;
    const files = [...(event.attachments ?? []), ...attach.ready];
    attach.clear();
    setFiles(files);
    // Only once all are up; `event` is the one shown now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upCount]);
  /** Keeps what changed: text on leaving its field, the rest at once. */
  const keep = (next: Fields) => {
    setFields(next);
    const change: CalendarEventChange = {};
    const before = fieldsOf(event);
    if (next.calendarId !== before.calendarId) change.calendarId = next.calendarId;
    if (next.title.trim() && next.title.trim() !== event.title) change.title = next.title.trim();
    if (next.location.trim() !== event.location) change.location = next.location.trim();
    if (next.notes !== event.notes) change.notes = next.notes;
    if (JSON.stringify(next.meeting) !== JSON.stringify(before.meeting)) {
      change.meeting = next.meeting;
    }
    if (JSON.stringify(next.repeat) !== JSON.stringify(before.repeat)) {
      change.repeat = next.repeat;
      if (next.repeat) change.timeZone = ownZone();
    }
    const when = timing(next);
    const was = timing(before);
    if (when && JSON.stringify(when) !== JSON.stringify(was)) Object.assign(change, when);
    if (!when && JSON.stringify(next) !== JSON.stringify(before)) {
      ui.notify(t('Der Termin endet vor seinem Beginn.'), 'danger');
      setFields(before);
      return;
    }
    if (Object.keys(change).length) onChange(change);
  };
  return (
    <Shell
      title={event.title}
      typed={
        event.canEdit && <TitleField fields={fields} canEdit onFields={setFields} onKeep={keep} />
      }
      onClose={onClose}
      foot={
        event.canEdit && (
          <>
            <AttachButton files={attach} size="icon" />
            <PanelTool label={t('Löschen')} apart onPress={() => setDeleting(true)}>
              <TrashIcon />
            </PanelTool>
          </>
        )
      }
    >
      <Fields
        fields={fields}
        calendars={editable.length ? editable : calendar ? [calendar] : []}
        canEdit={event.canEdit}
        createdBy={event.createdBy?.name}
        previews={!!calendar && !calendar.mailAccountId}
        plainLinks={event.plainLinks}
        onFields={setFields}
        onKeep={keep}
        onPaste={attach.onPaste}
        files={
          (event.attachments?.length || attach.enabled) && (
            <>
              <SentAttachments
                attachments={event.attachments}
                onDelete={attach.enabled ? setDeletingFile : undefined}
              />
              <AttachmentChips files={attach} />
            </>
          )
        }
      />
      {deletingFile && (
        <ConfirmDialog
          title={t('„{{name}}“ löschen?', { name: deletingFile.name })}
          description={t('Die Datei geht vom Termin und wird gelöscht.')}
          confirmLabel={t('Löschen')}
          onClose={() => setDeletingFile(null)}
          onConfirm={() => {
            const gone = deletingFile;
            setDeletingFile(null);
            setFiles((event.attachments ?? []).filter((one) => one.id !== gone.id));
          }}
        />
      )}
      {asking && (
        <ScopeDialog
          title={event.title}
          deleting={false}
          wholeOnly={asking.repeat !== undefined}
          onClose={() => {
            setAsking(null);
            setFields(fieldsOf(event));
          }}
          onPick={(picked) => {
            setAsking(null);
            send({ ...asking, scope: picked });
          }}
        />
      )}
      {deleting && event.seriesId && (
        <ScopeDialog
          title={event.title}
          deleting
          wholeOnly={false}
          onClose={() => setDeleting(false)}
          onPick={(picked) => {
            setDeleting(false);
            onClose();
            remove
              .mutateAsync({ event, scope: picked })
              .catch((error: Error) => ui.notify(error.message, 'danger'));
          }}
        />
      )}
      {deleting && !event.seriesId && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title={t('„{{title}}“ löschen?', { title: event.title })}
          description={t('Der Termin ist dann für alle weg.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onConfirm={() => {
            setDeleting(false);
            onClose();
            remove
              .mutateAsync({ event })
              .catch((error: Error) => ui.notify(error.message, 'danger'));
          }}
        />
      )}
    </Shell>
  );
}

function Shell({
  title,
  typed,
  closeLabel = t('Termin schließen (Esc)'),
  foot,
  onClose,
  children,
}: {
  title: string;
  /** Its title as a field, who may change it. */
  typed?: ReactNode;
  closeLabel?: string;
  /** What one does with it, the panel's last row. */
  foot?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => closeOnFieldEscape(event, onClose)}
    >
      <PanelHead
        title={title}
        typed={typed || undefined}
        closeLabel={closeLabel}
        onClose={onClose}
      />
      <PickerLook value="value">
        <PanelBody>{children}</PanelBody>
      </PickerLook>
      {foot && <PanelFoot>{foot}</PanelFoot>}
    </div>
  );
}

/** The event's title, typed in the panel's head. */
function TitleField({
  fields,
  canEdit,
  autoFocus = false,
  onFields,
  onKeep,
  onSubmit,
}: {
  fields: Fields;
  canEdit: boolean;
  autoFocus?: boolean;
  /** As typed. */
  onFields: (fields: Fields) => void;
  /** To be kept, the field left. */
  onKeep?: (fields: Fields) => void;
  /** Enter: a new one is put in. */
  onSubmit?: () => void;
}) {
  // The panel takes the focus as it opens (`SidePanel`); a new one's title takes it after.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);
  return (
    <PanelTitleInput
      ref={field}
      value={fields.title}
      readOnly={!canEdit}
      onChange={(event) => onFields({ ...fields, title: event.target.value })}
      onBlur={() => onKeep?.(fields)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (onSubmit) onSubmit();
        else event.currentTarget.blur();
      }}
      maxLength={300}
      placeholder={onSubmit ? t('Neuer Termin') : t('Titel')}
      aria-label={t('Titel')}
    />
  );
}

const dayLabel = new Intl.DateTimeFormat(locale, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function Fields({
  fields,
  calendars,
  canEdit,
  previews = true,
  plainLinks = false,
  createdBy,
  onFields,
  onKeep = onFields,
  onPaste,
  files,
}: {
  fields: Fields;
  calendars: Calendar[];
  canEdit: boolean;
  createdBy?: string | undefined;
  /**
   * The notes' web addresses as chips and cards (fetched by the server). Not a mail calendar's:
   * their notes are often an organizer's invitation (one-time, RSVP and „seen“ links).
   */
  previews?: boolean;
  /** An AI wrote (in) the notes: their addresses stay plain links. */
  plainLinks?: boolean;
  /** As typed. */
  onFields: (fields: Fields) => void;
  /** To be kept (a field left, a pick). */
  onKeep?: (fields: Fields) => void;
  /** Files pasted into the notes. */
  onPaste?: ((event: ClipboardEvent<HTMLTextAreaElement>) => void) | undefined;
  /** Under the notes: its files and the clip. */
  files?: ReactNode;
}) {
  const switchId = useId();
  // Notes from outside (a mail calendar's) stay the plain field: nothing in them is fetched.
  const Notes = previews ? WebTextarea : Textarea;
  const set = (change: Partial<Fields>) => onKeep({ ...fields, ...change });
  const mailCalendar = !!calendars.find((each) => each.id === fields.calendarId)?.mailAccountId;
  const placeId = useId();

  return (
    <>
      <PanelFact label={t('Kalender')} control>
        <CalendarPicker
          value={fields.calendarId}
          calendars={calendars}
          disabled={!canEdit || calendars.length < 2}
          onPick={(calendarId) => set({ calendarId })}
        />
      </PanelFact>
      <PanelFact label={t('Ganztägig')} htmlFor={switchId} control>
        <Switch
          id={switchId}
          size="sm"
          isSelected={fields.allDay}
          onChange={(allDay) => set({ allDay })}
          isDisabled={!canEdit}
        />
      </PanelFact>
      <When
        label={t('Beginn')}
        day={fields.startDay}
        time={fields.allDay ? null : fields.startTime}
        disabled={!canEdit}
        onDay={(startDay) => {
          // The end moves along, as every calendar's: the length stays.
          const shift = between(at(fields.startDay), at(startDay));
          set({ startDay, endDay: iso(plus(at(fields.endDay), shift)) });
        }}
        onTime={(startTime) => {
          const length =
            instant(fields.endDay, fields.endTime).getTime() -
            instant(fields.startDay, fields.startTime).getTime();
          const end = new Date(
            instant(fields.startDay, startTime).getTime() + Math.max(length, 15 * 60_000),
          );
          set({ startTime, endDay: iso(end), endTime: clock(end) });
        }}
      />
      <When
        label={t('Ende')}
        day={fields.endDay}
        time={fields.allDay ? null : fields.endTime}
        disabled={!canEdit}
        onDay={(endDay) => set({ endDay })}
        onTime={(endTime) => set({ endTime })}
      />
      {/* A mailbox's calendar repeats at its provider: not set here. */}
      {!mailCalendar && (canEdit || fields.repeat) && (
        <RepeatField
          repeat={fields.repeat}
          firstDay={fields.startDay}
          disabled={!canEdit}
          onChange={(repeat) => set({ repeat })}
        />
      )}
      <MeetingField
        meeting={fields.meeting}
        canEdit={canEdit}
        callsAllowed={!mailCalendar}
        onChange={(meeting) => set({ meeting })}
      />
      <PanelFact label={t('Ort')} htmlFor={placeId} control>
        <Textarea
          id={placeId}
          rows={1}
          value={fields.location}
          readOnly={!canEdit}
          onChange={(event) =>
            onFields({ ...fields, location: event.target.value.replace(/\n/g, ' ') })
          }
          onBlur={() => {
            // A meeting's link typed or pasted as the place becomes the meeting (not over a call).
            const found = fields.meeting?.kind === 'call' ? null : meetingLinkIn(fields.location);
            onKeep(
              found
                ? { ...fields, location: found.rest, meeting: { kind: 'link', url: found.url } }
                : fields,
            );
          }}
          maxLength={500}
          placeholder={canEdit ? t('Ort oder Link hinzufügen') : t('Kein Ort')}
        />
      </PanelFact>
      {createdBy && <PanelFact label={t('Angelegt von')}>{createdBy}</PanelFact>}
      <PanelSection title={t('Notizen')}>
        <AiWords ai={plainLinks}>
          <Notes
            rows={1}
            value={fields.notes}
            readOnly={!canEdit}
            onChange={(event) => onFields({ ...fields, notes: event.target.value })}
            onBlur={() => onKeep(fields)}
            onPaste={onPaste}
            placeholder={canEdit ? t('Notizen hinzufügen …') : t('Keine Notizen')}
            aria-label={t('Notizen')}
          />
        </AiWords>
        {files}
      </PanelSection>
    </>
  );
}

/** A day (a month to pick from) and, not all-day, a time typed as one says it („930“). */
function When({
  label,
  day,
  time,
  disabled,
  onDay,
  onTime,
}: {
  label: string;
  day: string;
  time: string | null;
  disabled: boolean;
  onDay: (day: string) => void;
  onTime: (time: string) => void;
}) {
  const [typed, setTyped] = useState(time ?? '');
  const [seen, setSeen] = useState(time);
  if (seen !== time) {
    setSeen(time);
    setTyped(time ?? '');
  }
  const leave = () => {
    const parsed = parseTime(typed);
    if (parsed && parsed !== time) onTime(parsed);
    else setTyped(time ?? '');
  };
  return (
    <PanelFact label={label} control>
      <Picker
        label={t('{{label}}: Tag', { label })}
        calendar
        disabled={disabled}
        trigger={<span className="text-foreground tabular-nums">{dayLabel.format(at(day))}</span>}
      >
        {(close) => (
          <MonthPicker
            value={dayValue(day)}
            onChange={(next) => {
              close();
              onDay(next.toString());
            }}
            className="mx-auto"
          />
        )}
      </Picker>
      {time !== null && (
        <Input
          value={typed}
          disabled={disabled}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={leave}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          inputMode="numeric"
          aria-label={t('{{label}}: Uhrzeit', { label })}
          // Typed as spoken („930“, „9.30“): a text field, read on leaving it.
          className="w-16 tabular-nums"
        />
      )}
    </PanelFact>
  );
}
