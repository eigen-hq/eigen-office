import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cloudKeys, restoreUnsent, useMe } from '@/lib/api';
import { onPageMade, unsentPages } from '@/lib/kept-pages';

/** With something waiting and no word from the browser that the server is back: tried this often. */
const AGAIN_MS = 30_000;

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
    const send = () => {
      // The pages' code only where there is something to send.
      if (unsentPages(userId).length > 0)
        import('@/features/pages').then((pages) => pages.sendKeptPages()).catch(() => {});
    };
    send();
    window.addEventListener('online', send);
    window.addEventListener('focus', send);
    const timer = setInterval(send, AGAIN_MS);
    return () => {
      window.removeEventListener('online', send);
      window.removeEventListener('focus', send);
      clearInterval(timer);
    };
  }, [userId]);
  return null;
}
