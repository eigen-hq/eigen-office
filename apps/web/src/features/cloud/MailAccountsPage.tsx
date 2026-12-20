import { MailAccounts, NewMailboxButton, useMailboxCover, useMailView } from '@/features/sender';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's „Postfächer“: one's mailboxes in this workspace, as Post looks – its picture over the
 * head, the mailboxes as rows, one opened in the right half (the user, 2026-12-20).
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  const cover = useMailboxCover(view);
  return (
    <CloudPage
      docTitle="Postfächer"
      title="Postfächer"
      cover={cover}
      crumbs={[
        { label: 'Post', to: routes.cloudMail(ui.workspace.id) },
        { label: 'Postfächer' },
      ]}
      actions={<NewMailboxButton />}
      nodes={[]}
      // The list and the open mailbox scroll in themselves, as Post's.
      fill
    >
      {() => <MailAccounts />}
    </CloudPage>
  );
}
