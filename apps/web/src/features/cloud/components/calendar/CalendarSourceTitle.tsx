import { useSearchParams } from 'react-router';
import { mailboxLabels, type Calendar } from '@slider/shared';
import { AllMark, TitleChoice } from '@/components/title-choice';
import { MailboxMark } from '@/features/chat';
import { startViewSwitch, useViewSwitchTop } from '@/features/workspaces';
import { useCloud } from '../../hooks/useCloud';
import { WORKSPACE_SCOPE } from '../../lib/scopes';
import { PlaceMark } from '../PlaceTitle';
import { useCalendarAccounts } from './CalendarAccounts';
import { CALENDAR_SOURCE_PARAM, WORKSPACE_SOURCE } from './sources';

/** „Alle“ in the choice – in the address no source at all. */
const ALL = 'alle';

/**
 * The calendar's open source as the page's title, as Post's mailbox (`MailboxTitle`): a click lists
 * the others – „Alle“ first, the workspace's own calendars by its name, then each account with
 * calendars by its mailbox's name (`mailboxLabels`). Only one source: „Kalender“.
 * Day, view and the open event stay as they are.
 */
export function CalendarSourceTitle({
  calendars,
  source,
}: {
  calendars: readonly Calendar[] | undefined;
  source: string | null;
}) {
  const ui = useCloud();
  const [params, setParams] = useSearchParams();
  useViewSwitchTop(source ?? '');
  const accounts = (useCalendarAccounts(ui.workspace.id, calendars) ?? []).filter(
    (account) => account.calendars.length > 0,
  );
  if (accounts.length === 0) return <>Kalender</>;
  const labels = mailboxLabels(accounts);
  const current = source ?? ALL;
  return (
    <TitleChoice
      label="Kalender"
      groupLabel="Kalender"
      options={[
        { key: ALL, label: 'Alle', hint: 'Alle Kalender', mark: <AllMark /> },
        {
          key: WORKSPACE_SOURCE,
          label: ui.workspace.name,
          hint: `Kalender von ${ui.workspace.name}`,
          mark: <PlaceMark scope={WORKSPACE_SCOPE} />,
        },
        ...accounts.map((account) => {
          const label = labels.get(account.id) ?? account.address;
          return {
            key: account.id,
            label,
            hint: account.address,
            mark: <MailboxMark label={label} />,
          };
        }),
      ]}
      current={current}
      onPick={(key) => {
        if (key === current) return;
        const next = new URLSearchParams(params);
        if (key === ALL) next.delete(CALENDAR_SOURCE_PARAM);
        else next.set(CALENDAR_SOURCE_PARAM, key);
        startViewSwitch();
        setParams(next, { replace: true });
      }}
    />
  );
}
