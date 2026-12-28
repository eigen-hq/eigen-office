import { useEffect } from 'react';
import { useMe } from '@/lib/api';
import { unsentPages } from '@/lib/kept-pages';

/** With something waiting and no word from the browser that the server is back: tried this often. */
const AGAIN_MS = 30_000;

/**
 * What was made without a connection and is kept in this browser goes to the server once someone
 * is signed in and it is in reach: at the start, as the connection or the tab comes back.
 */
export function OfflineSync() {
  const userId = useMe().data?.user?.id;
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
