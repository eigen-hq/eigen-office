import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCalendars } from '@/lib/api';
import { CalendarAccounts } from './components/calendar/CalendarAccounts';
import { CalendarList, useHiddenCalendars } from './components/calendar/CalendarList';
import { useCloud } from './hooks/useCloud';

/**
 * The calendar's „Einstellungen“, as Post's: every calendar – shown or not, made, renamed, coloured,
 * deleted – and the accounts whose calendars stand in it.
 */
export function Component() {
  const ui = useCloud();
  const calendars = useCalendars(ui.workspace.id).data;
  const { hidden, toggle } = useHiddenCalendars(ui.workspace.id);
  return (
    <CloudPage
      docTitle="Kalendereinstellungen"
      title="Einstellungen"
      cover={null}
      crumbs={[
        { label: 'Kalender', to: routes.cloudCalendar(ui.workspace.id) },
        { label: 'Einstellungen' },
      ]}
      nodes={[]}
    >
      {() => (
        <div className="flex max-w-3xl flex-col gap-10">
          {calendars && <CalendarList calendars={calendars} hidden={hidden} onToggle={toggle} />}
          <CalendarAccounts />
        </div>
      )}
    </CloudPage>
  );
}
