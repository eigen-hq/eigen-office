import { Link, useSearchParams } from 'react-router';
import { mailboxLabels, type Calendar } from '@slider/shared';
import { startViewSwitch, useViewSwitchTop, VIEW_LINK_CLASS } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { useCloud } from '../../hooks/useCloud';
import { useCalendarAccounts } from './CalendarAccounts';
import { CALENDAR_SOURCE_PARAM, WORKSPACE_SOURCE } from './sources';

/**
 * The calendar's sources as the page's title, as Post's mailboxes: „Alle“ first, the workspace's
 * own calendars by its name, then each account with calendars by its mailbox's name
 * (`mailboxLabels`) – the open one large, the others smaller links; Only one source: „Kalender“.
 * Day, view and the open event stay as they are; too many for a phone: the row scrolls.
 */
export function CalendarSourceTabs({
  calendars,
  source,
}: {
  calendars: readonly Calendar[] | undefined;
  source: string | null;
}) {
  const ui = useCloud();
  const [params] = useSearchParams();
  useViewSwitchTop(source ?? '');
  const accounts = (useCalendarAccounts(ui.workspace.id, calendars) ?? []).filter(
    (account) => account.calendars.length > 0,
  );
  if (accounts.length === 0) return <>Kalender</>;
  const labels = mailboxLabels(accounts);
  const tabs = [
    { id: null, label: 'Alle', title: 'Alle Kalender' },
    { id: WORKSPACE_SOURCE, label: ui.workspace.name, title: `Kalender von ${ui.workspace.name}` },
    ...accounts.map((account) => ({
      id: account.id,
      label: labels.get(account.id) ?? account.address,
      title: account.address,
    })),
  ];
  const hrefOf = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set(CALENDAR_SOURCE_PARAM, id);
    else next.delete(CALENDAR_SOURCE_PARAM);
    const query = next.toString();
    return query ? `?${query}` : '?';
  };
  return (
    // On a phone the row fades out at its end: there is more to scroll to.
    <span className="-m-1 flex min-w-0 items-baseline gap-5 overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none] max-sm:pr-8 max-sm:mask-r-from-80%">
      {tabs.map((tab) => {
        return tab.id === source ? (
          <span key={tab.id ?? ''} aria-current="page" title={tab.title} className="shrink-0">
            {tab.label}
          </span>
        ) : (
          <Link
            key={tab.id ?? ''}
            to={hrefOf(tab.id)}
            replace
            onClick={startViewSwitch}
            title={tab.title}
            className={cn(
              VIEW_LINK_CLASS,
              'shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </span>
  );
}
