import { useLocation, useParams } from 'react-router';
import { mailThreadKind } from '@slider/shared';
import { UsersIcon } from '@phosphor-icons/react';
import {
  MailCompose,
  mailThreadTitle,
  MailThreadView,
  NEW_MAIL,
  useMailSplit,
} from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useMailThread } from '@/lib/api';
import { PHONE_QUERY } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { PageBackRow } from './components/PageBack';
import { useCloud } from './hooks/useCloud';
import { t } from '@/lib/i18n';

/**
 * A mail conversation in Cloud – or a new mail being written –, beside the list, or as high as
 * the window leaves under the app's header.
 */
export function Component() {
  const { threadId = '' } = useParams();
  const { workspace } = useCloud();
  const { search } = useLocation();
  const split = useMailSplit();
  const phone = useMediaQuery(PHONE_QUERY);
  // To the folder it was opened from, as its „Schließen“ elsewhere.
  const back = `${routes.cloudMail(workspace.id)}${search}`;
  const isNew = threadId === NEW_MAIL;
  if (phone && !split && !isNew) return <PhoneThread threadId={threadId} back={back} />;
  const view = isNew ? <MailCompose /> : <MailThreadView key={threadId} threadId={threadId} />;
  if (split) return view;
  // Its reply field 8px over the window's foot, as beside the list (`FIELD_AT_FOOT`).
  return (
    <div className="flex h-[calc(100dvh-var(--app-foot)-var(--page-top))] flex-col gap-1 pb-2 bar-over:pt-1">
      <PageBackRow to={back} />
      {view}
    </div>
  );
}

/**
 * On a phone a page as a chat's: its subject is the title and goes up beside „…“ as the mails are
 * scrolled (`useHeadRide`).
 */
function PhoneThread({ threadId, back }: { threadId: string; back: string }) {
  const { workspace } = useCloud();
  const thread = useMailThread(workspace.id, threadId).data;
  const title = thread ? mailThreadTitle(thread) : '';
  return (
    <CloudPage
      docTitle={title || t('Post')}
      // Smaller than a page's name, as beside the list (`MAIL_SUBJECT`).
      title={<span className="text-lg">{title || ' '}</span>}
      lead={
        thread && mailThreadKind(thread.people) === 'group' ? (
          <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
        ) : null
      }
      crumbs={[{ label: t('Post'), to: back }, { label: title }]}
      nodes={[]}
      neverCover
      fill
    >
      {() => (
        // Its own clicks and drags: text is picked here, no selection box is drawn.
        <div
          className={`flex min-h-0 flex-1 flex-col ${FIELD_AT_FOOT}`}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <MailThreadView key={threadId} threadId={threadId} />
        </div>
      )}
    </CloudPage>
  );
}
