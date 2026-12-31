import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cloudKeys, restoreUnsent, useMe } from '@/lib/api';
import { onPageMade, unsentPages } from '@/lib/kept-pages';
import { retryDelay } from '@/lib/outbox';

/**
 * With something waiting and no word from the browser that the server is back: tried again a second
 * later, then ever less often, at most this long apart – as messages are (`unsent.ts`).
 */
const AGAIN_MS = 10_000;

/**
 * What was made without a connection and is kept in this browser goes to the server once someone
 * is signed in and it is in reach – messages and to-dos (`restoreUnsent`), pages: at the start, as
 * the connection or the tab comes back.
 */
export function OfflineSync() {
  const queryClient = useQueryClient();
  const userId = useMe().data?.user?.id;
  useEffect(() => (userId ? restoreUnsent(queryClient, userId) : undefined), [queryClient, userId]);
  // A page made here is the server's now: its lists have it, with what they say of it.
  useEffect(
    () =>
      onPageMade(
        (workspaceId) =>
          void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) }),
      ),
    [queryClient],
  );
  useEffect(() => {
    if (!userId) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const send = async () => {
      // The pages' code only where there is something to send.
      if (unsentPages(userId).length > 0) {
        tries += 1;
        await import('@/features/pages').then((pages) => pages.sendKeptPages()).catch(() => {});
      } else tries = 0;
      clearTimeout(timer);
      if (!over)
        timer = setTimeout(send, tries === 0 ? AGAIN_MS : Math.min(AGAIN_MS, retryDelay(tries)));
    };
    const now = () => {
      tries = 0;
      void send();
    };
    now();
    window.addEventListener('online', now);
    window.addEventListener('focus', now);
    return () => {
      over = true;
      window.removeEventListener('online', now);
      window.removeEventListener('focus', now);
      clearTimeout(timer);
    };
  }, [userId]);
  return null;
}
