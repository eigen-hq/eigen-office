import { useParams } from 'react-router';
import { MailCompose, MailThreadView, NEW_MAIL, useMailSplit } from '@/features/sender';

/**
 * A mail conversation in Cloud – or a new mail being written –, beside the list, or as high as
 * the window leaves under the app's header.
 */
export function Component() {
  const { threadId = '' } = useParams();
  const split = useMailSplit();
  const view =
    threadId === NEW_MAIL ? <MailCompose /> : <MailThreadView key={threadId} threadId={threadId} />;
  if (split) return view;
  // Its reply field 8px over the window's foot, as beside the list (`FIELD_AT_FOOT`).
  return (
    <div className="flex h-[calc(100dvh-var(--app-header)-var(--app-foot)-8px)] flex-col pb-2">
      {view}
    </div>
  );
}
