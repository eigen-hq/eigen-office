import { Outlet, useNavigate } from 'react-router';
import {
  MailBody,
  MailboxTabs,
  MailToolbar,
  useMailboxCover,
  useMailboxCoverActions,
  useMailView,
  MAIL_LABELS,
} from '@/features/sender';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { ActionMenu } from '@/components/action-menu';
import { EnvelopeSimpleIcon, GearSixIcon, TagIcon } from '@phosphor-icons/react';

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
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <CloudPage
      docTitle="Post"
      title={<MailboxTabs view={view} />}
      cover={cover}
      crumbs={[{ label: 'Post' }]}
      // One menu at the head's end: the mailboxes, the open one's picture (the user, 2026-12-20).
      actions={
        <>
          <ActionMenu
            label="Einstellungen"
            triggerIcon={GearSixIcon}
            actions={[
              {
                label: 'Postfächer',
                icon: <EnvelopeSimpleIcon />,
                onSelect: () => navigate(routes.cloudMailAccounts(ui.workspace.id)),
              },
              // Every label, opening leftwards as „Bild“ (the user, 2026-12-20); a pick shows
              // them all with what each means.
              {
                label: 'Labels',
                icon: <TagIcon />,
                onSelect: () => undefined,
                submenu: Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, about }]) => ({
                  label: name,
                  key,
                  icon: <Icon />,
                  title: about,
                  onSelect: () => navigate(routes.cloudMailLabels(ui.workspace.id)),
                })),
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
