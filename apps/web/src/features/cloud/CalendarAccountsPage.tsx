import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { CalendarAccounts } from './components/calendar/CalendarAccounts';
import { useCloud } from './hooks/useCloud';

/** The calendar's „Konten“: the accounts whose calendars stand in it – as Post's „Postfächer“. */
export function Component() {
  const ui = useCloud();
  return (
    <CloudPage
      docTitle="Kalenderkonten"
      title="Konten"
      crumbs={[
        { label: 'Kalender', to: routes.cloudCalendar(ui.workspace.id) },
        { label: 'Konten' },
      ]}
      nodes={[]}
    >
      {() => <CalendarAccounts />}
    </CloudPage>
  );
}
