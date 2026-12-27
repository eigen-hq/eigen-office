import { useNavigate, useSearchParams } from 'react-router';
import { ALL_MAILBOXES } from '@slider/shared';
import {
  CalendarBlankIcon,
  EnvelopeSimpleIcon,
  GearSixIcon,
  LightningIcon,
  MailboxIcon,
  SignatureIcon,
} from '@phosphor-icons/react';
import { ActionMenu } from '@/components/action-menu';
import {
  MailAccounts,
  MailAutoRules,
  MailSignatures,
  NewAutoRuleButton,
  NewMailboxButton,
  NewSignatureButton,
  useMailView,
} from '@/features/chat';
import { SegmentedControl } from '@/components/segmented-control';
import { useCalendars, useMailAutoRules, useMailSignatures } from '@/lib/api';
import { PAGE_COVERS } from '@/lib/page-covers';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { CalendarSettings } from './components/calendar/CalendarSettings';
import { useCloud } from './hooks/useCloud';
import { PageTools } from '@/features/workspaces';

/** The tab in its address (`?tab=signaturen`): „Postfächer“ without. */
const TAB_PARAM = 'tab';
const TABS = [
  { value: 'postfaecher', label: 'Postfächer', icon: EnvelopeSimpleIcon },
  { value: 'kalender', label: 'Kalender', icon: CalendarBlankIcon },
  { value: 'signaturen', label: 'Signaturen', icon: SignatureIcon },
  { value: 'automatisch', label: 'Automatisch', icon: LightningIcon },
] as const;
type Tab = (typeof TABS)[number]['value'];

/**
 * Post's „Einstellungen“ (the user, 2026-12-20), as Post looks – Post's own picture over the head,
 * never a mailbox's (the user, 2026-12-26), its tabs under it, each its rows, one opened in the right
 * half. „Kalender“ among them: the calendars' settings stand only here (the user, 2026-12-22).
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get(TAB_PARAM);
  const tab: Tab = TABS.find((each) => each.value === asked)?.value ?? 'postfaecher';
  // Slid in once its rows are there: what each tab reads itself, asked for as the page opens.
  const signatures = useMailSignatures(ui.workspace.id);
  const rules = useMailAutoRules(ui.workspace.id);
  const calendars = useCalendars(ui.workspace.id);
  const waits = {
    postfaecher: false,
    kalender: calendars.isPending,
    signaturen: signatures.isPending,
    automatisch: rules.isPending,
  }[tab];
  // Automatisch on one mailbox or all (`?postfach=`, as Post's head): from two on.
  const oneOrAll = tab === 'automatisch' && (view.accounts?.length ?? 0) > 1;
  // Another tab: what was open in the last one closes.
  const go = (next: Tab) =>
    setParams(next === 'postfaecher' ? {} : { [TAB_PARAM]: next }, { replace: true });
  return (
    <CloudPage
      docTitle="Einstellungen"
      title="Einstellungen"
      cover={PAGE_COVERS.mail}
      crumbs={[
        { label: 'Post', to: routes.cloudMail(ui.workspace.id) },
        { label: 'Einstellungen' },
      ]}
      // The gear where Post has it (the user, 2026-12-20): back to Post.
      actions={
        <ActionMenu
          label="Einstellungen"
          triggerIcon={GearSixIcon}
          actions={[
            {
              label: 'Post',
              icon: <MailboxIcon />,
              onSelect: () => navigate(routes.cloudMail(ui.workspace.id)),
            },
          ]}
        />
      }
      toolbar={
        // The tabs, and at the right end „Neues Postfach“ or „Neue Signatur“ – where Post has „Neue
        // Mail“ (the user, 2026-12-20).
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl label="Einstellungen" value={tab} onChange={go} segments={TABS} />
          {oneOrAll && (
            <PageTools inHead>
              <SegmentedControl
                label="Postfach"
                value={view.all ? ALL_MAILBOXES : (view.account?.id ?? ALL_MAILBOXES)}
                onChange={(id) =>
                  setParams(
                    id === ALL_MAILBOXES
                      ? { [TAB_PARAM]: tab }
                      : { [TAB_PARAM]: tab, postfach: id },
                    { replace: true },
                  )
                }
                segments={[
                  { value: ALL_MAILBOXES, label: 'Alle' },
                  ...(view.accounts ?? []).map((account) => ({
                    value: account.id,
                    label: view.labels.get(account.id) ?? account.address,
                  })),
                ]}
              />
            </PageTools>
          )}
          <PageTools className={oneOrAll ? 'flex-none' : undefined}>
            {tab === 'signaturen' ? (
              <NewSignatureButton />
            ) : tab === 'automatisch' ? (
              <NewAutoRuleButton accountId={view.account?.id} />
            ) : (
              tab === 'postfaecher' && <NewMailboxButton />
            )}
          </PageTools>
        </div>
      }
      nodes={[]}
      tab={{ of: 'post-einstellungen', at: [TABS.findIndex((each) => each.value === tab)], waits }}
      // The list and the open one scroll in themselves, as Post's.
      fill
    >
      {() =>
        tab === 'kalender' ? (
          <CalendarSettings />
        ) : tab === 'signaturen' ? (
          <MailSignatures />
        ) : tab === 'automatisch' ? (
          <MailAutoRules accountId={view.all ? undefined : view.account?.id} />
        ) : (
          <MailAccounts />
        )
      }
    </CloudPage>
  );
}
