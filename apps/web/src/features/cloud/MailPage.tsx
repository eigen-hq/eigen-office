import { Outlet, useNavigate } from 'react-router';
import {
  MailBody,
  MailboxTabs,
  MailToolbar,
  useMailboxCover,
  useMailboxCoverActions,
  useMailListLook,
  useMailView,
} from '@/features/sender';
import { useMailAutoRules } from '@/lib/api';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { ActionMenu } from '@/components/action-menu';
import { CaretUpDownIcon, GearSixIcon, LightningIcon } from '@phosphor-icons/react';

/**
 * Cloud's „Post“, as in Sender: the mailboxes as the title, the open one's folders, its mail
 * conversations without a colleague on them – wide, an opened one beside the list.
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  const cover = useMailboxCover(view);
  const coverActions = useMailboxCoverActions(view);
  const navigate = useNavigate();
  const [look, setLook] = useMailListLook();
  // The open mailbox's rules (Einstellungen › Automatisch): ticked while one of them is on.
  const autoRules = useMailAutoRules(ui.workspace.id).data ?? [];
  const autoOn = autoRules.some((rule) => rule.accountId === view.account?.id && rule.on);
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <CloudPage
      docTitle="Post"
      title={<MailboxTabs view={view} />}
      cover={coverActions.preview ?? cover}
      crumbs={[{ label: 'Post' }]}
      // One menu at the head's end: the mailboxes, the open one's picture (the user, 2026-12-20).
      actions={
        <>
          <ActionMenu
            label="Einstellungen"
            triggerIcon={GearSixIcon}
            actions={[
              // Mailboxes and signatures, one page with their tabs: „Einstellungen“ (the user).
              {
                label: 'Einstellungen',
                icon: <GearSixIcon />,
                onSelect: () => navigate(routes.cloudMailAccounts(ui.workspace.id)),
              },
              // Answer and pass on by itself – the open mailbox's; not over all of them.
              ...(view.account
                ? [
                    {
                      label: 'Automatisch',
                      icon: <LightningIcon />,
                      checked: autoOn,
                      onSelect: () =>
                        navigate(`${routes.cloudMailAccounts(ui.workspace.id)}?tab=automatisch`),
                    },
                  ]
                : []),
              // How a conversation opens – all its mails open, else the one opened alone; kept in
              // this browser (out of „Filter“ into here, the user, 2026-12-21).
              {
                label: 'Verläufe aufgeklappt öffnen',
                icon: <CaretUpDownIcon />,
                checked: look.threads === 'open',
                divider: true,
                onSelect: () => setLook({ threads: look.threads === 'open' ? 'latest' : 'open' }),
              },
              ...coverActions.actions.map((action, index) =>
                index === 0 ? { ...action, divider: true } : action,
              ),
            ]}
          />
          {coverActions.picker}
        </>
      }
      toolbar={view.account || view.all ? <MailToolbar view={view} /> : undefined}
      nodes={[]}
      // The list scrolls in itself, as in Sender – its rows roll away under the folders.
      fill
    >
      {() => <MailBody view={view} />}
    </CloudPage>
  );
}
