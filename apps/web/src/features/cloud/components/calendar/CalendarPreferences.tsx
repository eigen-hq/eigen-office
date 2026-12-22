import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useCalendars } from '@/lib/api';
import { useActiveWorkspace } from '@/features/workspaces';
import { desktopBridge } from '@/lib/desktop-bridge';
import { routes } from '@/lib/routes';
import { LinkButton } from '@/components/ui/button';
import { SettingGroup, SettingPart, SettingRow } from '@/components/setting-rows';
import { CalendarFeed } from './CalendarFeed';
import { CalendarList, useHiddenCalendars } from './CalendarList';

/**
 * „Kalender“ in `/einstellungen` (the user, 2026-12-22; before a page of the calendar's own): the
 * workspace's calendars and one's own – shown or not, made, renamed, coloured, deleted –, the
 * subscription, and the way to the mailboxes, which keep their calendars themselves.
 */
export function CalendarPreferences() {
  const workspace = useActiveWorkspace();
  return workspace && <Group key={workspace.id} workspaceId={workspace.id} />;
}

function Group({ workspaceId }: { workspaceId: string }) {
  const calendars = useCalendars(workspaceId).data;
  const { hidden, toggle } = useHiddenCalendars(workspaceId);
  // Led here (`#kalender`), the list just arrived made the page longer: there only now.
  const led = useLocation().hash === '#kalender';
  const there = !!calendars;
  useEffect(() => {
    if (led && there) document.getElementById('kalender')?.scrollIntoView();
  }, [led, there]);
  const own = calendars?.filter((calendar) => calendar.kind !== 'mail') ?? [];
  return (
    <SettingGroup id="kalender" title="Kalender">
      {calendars && (
        <SettingPart words={['Meine Kalender', 'Aufgaben', ...own.map(({ name }) => name)]}>
          <CalendarList calendars={own} hidden={hidden} onToggle={toggle} />
        </SettingPart>
      )}
      <SettingRow label="Kalender deiner Postfächer">
        <LinkButton href={routes.cloudMailAccounts(workspaceId)} variant="outline">
          In Post verwalten
        </LinkButton>
      </SettingRow>
      {/* The desktop app's server is this computer's: no calendar app elsewhere reaches it. */}
      {!desktopBridge() && <CalendarFeed />}
    </SettingGroup>
  );
}
