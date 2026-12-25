import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { MailCompose, MailThreadView, NEW_MAIL, useMailSplit } from '@/features/chat';
import { PathEndProvider } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { PageBackRow } from './components/PageBack';
import { useCloud } from './hooks/useCloud';

/**
 * A mail conversation in Cloud – or a new mail being written –, beside the list, or as high as
 * the window leaves under the app's header.
 */
export function Component() {
  const { threadId = '' } = useParams();
  const { workspace } = useCloud();
  const { search } = useLocation();
  const split = useMailSplit();
  const [pathEnd, setPathEnd] = useState<HTMLElement | null>(null);
  const view =
    threadId === NEW_MAIL ? <MailCompose /> : <MailThreadView key={threadId} threadId={threadId} />;
  if (split) return view;
  // Its reply field 8px over the window's foot, as beside the list (`FIELD_AT_FOOT`).
  return (
    <div className="flex h-[calc(100dvh-var(--app-header)-var(--app-foot)-var(--page-top))] flex-col gap-1 pb-2">
      {/* To the folder it was opened from, as its „Schließen“ elsewhere. */}
      <PageBackRow to={`${routes.cloudMail(workspace.id)}${search}`} endRef={setPathEnd} />
      <PathEndProvider value={pathEnd}>{view}</PathEndProvider>
    </div>
  );
}
