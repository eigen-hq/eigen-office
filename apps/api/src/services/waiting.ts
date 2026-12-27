import { badgeCount, waitingTodos } from '@slider/shared';
import type { AppDeps } from '../deps';
import { chatHome } from './chat';
import { countMailInbox } from './mail';
import { listTodos } from './todos';

/**
 * The count on the app's icon, as the open app sets it (`AppBadge`): a push brings it along
 * (`pushTo`), so it is right while the app is closed too (the user, 2026-12-27).
 */
export async function waitingCount(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<number> {
  const [home, mails, todos] = await Promise.all([
    chatHome(deps, userId, workspaceId),
    countMailInbox(deps, userId, workspaceId),
    listTodos(deps, userId, workspaceId),
  ]);
  return badgeCount(home, mails.count, waitingTodos(todos, userId));
}
