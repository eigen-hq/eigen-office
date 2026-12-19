import { Outlet } from 'react-router';
import {
  FetchMailButton,
  MailBody,
  MailboxTabs,
  MailToolbar,
  UnreadFilter,
  useMailView,
} from '@/features/sender';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { LinkButton } from '@/components/ui/button';
import { IconSettings } from '@tabler/icons-react';

/**
 * Cloud's „Post“, as in Sender: the mailboxes as the title, the open one's folders, its mail
 * conversations without a colleague on them – wide, an opened one beside the list.
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <CloudPage
      docTitle="Post"
      title={<MailboxTabs view={view} />}
      crumbs={[{ label: 'Post' }]}
      // „Ungelesen“, „Aktualisieren“ and „Postfächer“: each for every mailbox at once.
      actions={
        <div className="flex items-center gap-2">
          <UnreadFilter view={view} />
          <FetchMailButton view={view} />
          <LinkButton href={routes.cloudMailAccounts(ui.workspace.id)} variant="secondary">
            <IconSettings data-icon="inline-start" />
            Postfächer
          </LinkButton>
        </div>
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
