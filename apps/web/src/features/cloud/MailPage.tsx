import { Outlet, useNavigate } from 'react-router';
import {
  MailBody,
  MailboxTitle,
  MailToolbar,
  useMailboxCover,
  useMailboxCoverActions,
  useMailView,
} from '@/features/chat';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { ActionMenu, asGroup } from '@/components/action-menu';
import { GearSixIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * Cloud's „Post“: the mailboxes as the title, the open one's folders, its mail
 * conversations without a colleague on them – wide, an opened one beside the list.
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  const cover = useMailboxCover(view);
  const coverActions = useMailboxCoverActions(view);
  const navigate = useNavigate();
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <CloudPage
      docTitle={t('Post')}
      title={<MailboxTitle view={view} />}
      cover={coverActions.preview ?? cover}
      searchRow
      crumbs={[{ label: t('Post') }]}
      // One menu at the head's end: the mailboxes, the open one's picture (the user, 2026-12-20).
      actions={
        <>
          <ActionMenu
            label={t('Einstellungen')}
            triggerIcon={GearSixIcon}
            actions={[
              // Mailboxes and signatures, one page with their tabs: „Einstellungen“ (the user).
              {
                label: t('Einstellungen'),
                icon: <GearSixIcon />,
                onSelect: () => navigate(routes.cloudMailAccounts(ui.workspace.id)),
              },
              // „Automatisch“ is a tab of „Einstellungen“: not here as well (the user, 2026-12-21).
              // How a conversation opens is set in „Einstellungen“ › Post (the user, 2026-12-28).
              ...asGroup(coverActions.actions),
            ]}
          />
          {coverActions.picker}
        </>
      }
      toolbar={view.account || view.all ? <MailToolbar view={view} /> : undefined}
      nodes={[]}
      // The list scrolls in itself – its rows roll away under the folders.
      fill
    >
      {() => <MailBody view={view} />}
    </CloudPage>
  );
}
