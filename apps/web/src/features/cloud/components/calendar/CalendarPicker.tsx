import type { Calendar } from '@slider/shared';
import { ListBoxHeader, ListBoxSection } from '@/components/ui/list-box';
import { useCloud } from '../../hooks/useCloud';
import { AreaMark } from '../AreaMark';
import { MeAvatar, Picker, PickItem, PickList } from '../todos/TodoList';
import { useCalendarGroups } from './CalendarList';
import { colorOf } from './entries';
import { EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * What stands before a calendar's name, as everywhere its place is named: an area's own calendar
 * its area's mark (the workspace's its logo), one's private one one's picture, a mailbox's the
 * mail sign; a sub-calendar its colour.
 */
function CalendarMark({ calendar }: { calendar: Calendar }) {
  const ui = useCloud();
  const area = calendar.areaId ? ui.home?.areas.find((each) => each.id === calendar.areaId) : null;
  let mark;
  if (calendar.kind === 'mail') {
    mark = <EnvelopeSimpleIcon className="size-3.5 shrink-0 text-muted-foreground" />;
  } else if (calendar.parentId) {
    mark = (
      <span
        aria-hidden
        className="size-2.5 rounded-full"
        style={{ backgroundColor: colorOf(calendar.color) }}
      />
    );
  } else if (area) {
    mark = <AreaMark area={area} />;
  } else {
    mark = <MeAvatar />;
  }
  return <span className="flex size-5 shrink-0 items-center justify-center">{mark}</span>;
}

/**
 * The calendar an event stands in, picked as the to-do's place is: grouped as beside the calendar
 * (the workspace's areas, „Meine Kalender“, each mailbox), each with its mark.
 */
export function CalendarPicker({
  value,
  calendars,
  disabled,
  onPick,
}: {
  value: string;
  /** The ones to pick from (those one may fill). */
  calendars: readonly Calendar[];
  disabled: boolean;
  onPick: (calendarId: string) => void;
}) {
  const groups = useCalendarGroups(calendars).groups.filter((each) => each.calendars.length > 0);
  const here = calendars.find((each) => each.id === value);
  return (
    <Picker
      wide
      fluid
      label={t('Kalender: {{name}}', { name: here?.name ?? '' })}
      disabled={disabled}
      trigger={
        <>
          {here && <CalendarMark calendar={here} />}
          <span className="truncate text-foreground">{here?.name}</span>
        </>
      }
    >
      {(close) => (
        <PickList
          label={t('Kalender')}
          picked={[value]}
          onPick={(id) => {
            close();
            if (id !== value) onPick(id);
          }}
        >
          {groups.map((group) => (
            <ListBoxSection key={group.key}>
              {group.title && <ListBoxHeader className="truncate">{group.title}</ListBoxHeader>}
              {group.calendars.map((calendar) => (
                <PickItem
                  key={calendar.id}
                  id={calendar.id}
                  label={calendar.name}
                  icon={<CalendarMark calendar={calendar} />}
                />
              ))}
            </ListBoxSection>
          ))}
        </PickList>
      )}
    </Picker>
  );
}
