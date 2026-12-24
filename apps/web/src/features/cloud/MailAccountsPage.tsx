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
  useMailboxCoverActions,
  useOwnMailboxCover,
  useMailView,
} from '@/features/chat';
import { SegmentedControl } from '@/components/segmented-control';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { CalendarSettings } from './components/calendar/CalendarSettings';
import { useCloud } from './hooks/useCloud';
import { PageTools } from '@/features/workspaces';

/** The tab in its address (`?tab=signaturen`): „Postfächer“ without. */
const TAB_PARAM = 'tab';
type Tab = 'postfaecher' | 'kalender' | 'signaturen' | 'automatisch';
const TABS: readonly Tab[] = ['postfaecher', 'kalender', 'signaturen', 'automatisch'];

/**
 * Post's „Einstellungen“ (the user, 2026-12-20), as Post looks – its picture over the head, its
 * tabs under it, each its rows, one opened in the right half. „Kalender“ among them: the calendars'
 * settings stand only here (the user, 2026-12-22).
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  // No picture of its own by default – only the one picked (the user, 2026-12-20).
  const cover = useOwnMailboxCover(view);
  const coverActions = useMailboxCoverActions(view);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get(TAB_PARAM);
  const tab: Tab = TABS.find((each) => each === asked) ?? 'postfaecher';
  // Another tab: what was open in the last one closes.
  const go = (next: Tab) =>
    setParams(next === 'postfaecher' ? {} : { [TAB_PARAM]: next }, { replace: true });
  return (
    <CloudPage
      docTitle="Einstellungen"
      title="Einstellungen"
      cover={coverActions.preview ?? cover}
      crumbs={[
        { label: 'Post', to: routes.cloudMail(ui.workspace.id) },
        { label: 'Einstellungen' },
      ]}
      // The gear where Post has it (the user, 2026-12-20): back to Post, the picture over the head.
      actions={
        <>
          <ActionMenu
            label="Einstellungen"
            triggerIcon={GearSixIcon}
            actions={[
              {
                label: 'Post',
                icon: <MailboxIcon />,
                onSelect: () => navigate(routes.cloudMail(ui.workspace.id)),
              },
              ...coverActions.actions.map((action, index) =>
                index === 0 ? { ...action, divider: true } : action,
              ),
            ]}
          />
          {coverActions.picker}
        </>
      }
      toolbar={
        // The tabs, and at the right end „Neues Postfach“ or „Neue Signatur“ – where Post has „Neue
        // Mail“ (the user, 2026-12-20).
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl
            label="Einstellungen"
            value={tab}
            onChange={go}
            segments={[
              { value: 'postfaecher', label: 'Postfächer', icon: EnvelopeSimpleIcon },
              { value: 'kalender', label: 'Kalender', icon: CalendarBlankIcon },
              { value: 'signaturen', label: 'Signaturen', icon: SignatureIcon },
              { value: 'automatisch', label: 'Automatisch', icon: LightningIcon },
            ]}
          />
          {tab === 'automatisch' && (view.accounts?.length ?? 0) > 1 && (
            <PageTools inHead>
              {/* Automatisch on one mailbox or all (`?postfach=`, as Post's head): from two on. */}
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
          <PageTools
            className={
              tab === 'automatisch' && (view.accounts?.length ?? 0) > 1 ? 'flex-none' : undefined
            }
          >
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
      tab={{ of: 'post-einstellungen', at: [TABS.indexOf(tab)] }}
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
