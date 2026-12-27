import { ALL_MAILBOXES, waitsFor } from '@slider/shared';
import { useMailInboxCount, useTodos } from '@/lib/api';

/**
 * What waits for one in „Post“ and „Aufgaben“ – one count for the side bar, a phone's bar
 * (`usePlaces`) and the app's icon (`AppBadge`). `undefined`: not known yet.
 */
export function useWaiting(workspaceId: string, userId: string | undefined, withMail = true) {
  // „Post“: how many mails lie in the Posteingang, read or not – as its tab (the user, 2026-12-21).
  const inbox = useMailInboxCount(workspaceId, withMail ? ALL_MAILBOXES : '').data;
  // „Aufgaben“: how many wait in one's „Eingang“, as its group there (the user, 2026-12-24).
  const todos = useTodos(workspaceId).data;
  return {
    mails: inbox?.count,
    unreadMails: inbox?.unread,
    todos: userId ? todos?.filter((todo) => waitsFor(todo, userId)).length : undefined,
  };
}
