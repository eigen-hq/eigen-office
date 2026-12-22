import { useCalendars } from '@/lib/api';
import { desktopBridge } from '@/lib/desktop-bridge';
import { useCloud } from '../../hooks/useCloud';
import { cn } from '@/lib/utils';
import { PLAIN_ROW_INSET } from '@/lib/page-row';
import { LIST_AT_FOOT, LIST_FOOT_ROOM } from '../CloudPage';
import { CalendarFeed } from './CalendarFeed';
import { CalendarList, useHiddenCalendars } from './CalendarList';

/**
 * „Kalender“, a tab of Post's „Einstellungen“ – the calendar's settings stand nowhere else (the
 * user, 2026-12-22): the workspace's calendars and one's own – shown or not, made, renamed,
 * coloured, deleted – and the subscription. A mailbox's stand at the mailbox, a tab before.
 */
export function CalendarSettings() {
  const { workspace } = useCloud();
  const calendars = useCalendars(workspace.id).data;
  const { hidden, toggle } = useHiddenCalendars(workspace.id);
  if (!calendars) return null;
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-10 overflow-y-auto',
        LIST_AT_FOOT,
        LIST_FOOT_ROOM,
      )}
    >
      <CalendarList
        calendars={calendars.filter((calendar) => calendar.kind !== 'mail')}
        hidden={hidden}
        onToggle={toggle}
      />
      {/* The desktop app's server is this computer's: no calendar app elsewhere reaches it. */}
      {!desktopBridge() && (
        <div className={PLAIN_ROW_INSET}>
          <CalendarFeed />
        </div>
      )}
    </div>
  );
}
