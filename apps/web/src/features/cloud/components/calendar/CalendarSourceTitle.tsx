import { mailboxLabels, type Calendar } from '@slider/shared';
import { AllMark, TitleChoice } from '@/components/title-choice';
import { MailboxMark } from '@/features/chat';
import { startViewSwitch, useViewSwitchTop } from '@/features/workspaces';
import { useSearchParam } from '@/hooks/use-search-param';
import { useCloud } from '../../hooks/useCloud';
import { WORKSPACE_SCOPE } from '../../lib/scopes';
import { PlaceMark } from '../PlaceTitle';
import { useCalendarAccounts } from './CalendarAccounts';
import { CALENDAR_SOURCE_PARAM, WORKSPACE_SOURCE } from './sources';
import { t } from '@/lib/i18n';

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
  const [, setSource] = useSearchParam(CALENDAR_SOURCE_PARAM, { replace: true });
  useViewSwitchTop(source ?? '');
  const accounts = useCalendarAccounts(ui.workspace.id, calendars) ?? [];
  if (accounts.length === 0) return <>{t('Kalender')}</>;
  const labels = mailboxLabels(accounts);
  const current = source ?? ALL;
  return (
    <TitleChoice
      label={t('Kalender')}
      groupLabel={t('Kalender')}
      options={[
        { key: ALL, label: t('Alle'), hint: t('Alle Kalender'), mark: <AllMark /> },
        {
          key: WORKSPACE_SOURCE,
          label: ui.workspace.name,
          hint: t('Kalender von {{name}}', { name: ui.workspace.name }),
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
        startViewSwitch();
        setSource(key === ALL ? null : key);
      }}
    />
  );
}
