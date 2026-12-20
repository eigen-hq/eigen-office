import { Outlet } from 'react-router';
import {
  FetchMailButton,
  MailBody,
  MailboxCoverButton,
  MailboxTabs,
  MailToolbar,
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
      title={<MailboxTabs view={view} />}
      cover={cover}
      crumbs={[{ label: 'Post' }]}
      // „Aktualisieren“ and „Postfächer“: each for every mailbox at once. On a picture small and
      // with a ground of their own (shadcn's `secondary`), readable on any (the user, 2026-12-20).
      actions={
        <div className="flex items-center gap-2">
          <FetchMailButton view={view} onCover={!!cover} />
          <LinkButton
            href={routes.cloudMailAccounts(ui.workspace.id)}
            variant={cover ? 'secondary' : 'ghost'}
            size={cover ? 'sm' : 'default'}
          >
            <IconSettings data-icon="inline-start" />
            Postfächer
          </LinkButton>
          {/* At the very right: the open mailbox's picture over the head's rows (`cover`). */}
          <MailboxCoverButton view={view} onCover={!!cover} />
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
