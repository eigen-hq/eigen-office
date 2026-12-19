import { Outlet } from 'react-router';
import {
  FetchMailButton,
  MailBody,
  MailboxCoverButton,
  MailboxTabs,
  MailToolbar,
  UnreadFilter,
  useMailboxCover,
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
  const cover = useMailboxCover(view);
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <CloudPage
      docTitle="Post"
      // Right of the mailbox's name: its picture over the head's rows (`cover`).
      title={
        <span className="flex min-w-0 items-center gap-2">
          <MailboxTabs view={view} />
          <MailboxCoverButton view={view} />
        </span>
      }
      cover={cover}
      crumbs={[{ label: 'Post' }]}
      // „Ungelesen“, „Aktualisieren“ and „Postfächer“: each for every mailbox at once.
      actions={
        <div className="flex items-center gap-2">
          <UnreadFilter view={view} />
          <FetchMailButton view={view} />
          <LinkButton href={routes.cloudMailAccounts(ui.workspace.id)} variant="ghost">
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
