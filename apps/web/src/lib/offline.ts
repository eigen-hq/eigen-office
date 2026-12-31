import { forgetFiles } from './kept-files';
import { forgetPages } from './kept-pages';
import { forgetReads } from './kept-reads';
import { forgetUnsent } from './kept-unsent';
import { dropPush } from './push';

/** Registers the service worker once the page is loaded (it is not needed for the first view). */
export function installOffline(): void {
  if (import.meta.hot || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Without it the app works as before, online only.
    });
  });
}

/**
 * Who signed out: their drafts go with what the browser kept. `null` – nobody did (a switch, a
 * session that ended, another account signed in): each account's drafts are its own and wait.
 */
type SignedOut = null | 'everyone' | { userId: string };

/** Drafts kept in `localStorage` per account (`accountKey`, `<key>:<userId>`); a bare key is older. */
const isDraftKey = (key: string) =>
  key === 'slider.sender.drafts' || key.startsWith('slider.sender.drafts:');

/**
 * Drops the unsent text kept in this browser (the chats' drafts) of whoever
 * {@link SignedOut} says, and always the older ones kept for nobody in particular.
 */
function forgetDrafts(signedOut: SignedOut): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) {
      if (key === null || !isDraftKey(key)) continue;
      const colon = key.lastIndexOf(':');
      const owner = colon < 0 ? null : key.slice(colon + 1);
      if (
        owner === null ||
        signedOut === 'everyone' ||
        (signedOut !== null && owner === signedOut.userId)
      )
        localStorage.removeItem(key);
    }
  } catch {
    // No storage: nothing was kept.
  }
}

/**
 * Drops what the browser kept of the account (logout, a switch, account deleted): the service
 * worker's stored answers and files, what was last seen (`forgetReads`); the drafts of who
 * {@link SignedOut} (`forgetDrafts`), their pages (`forgetPages`) and what they had not sent yet
 * (`forgetUnsent`, `forgetFiles`). `stays`: the page is not loaded anew after it.
 */
export async function forgetOffline(signedOut: SignedOut = null, stays = false): Promise<void> {
  forgetDrafts(signedOut);
  forgetPages(signedOut);
  forgetUnsent(signedOut);
  // Where one last was in each place (`useLastPages`): the next account's are its own.
  try {
    localStorage.removeItem('slider.cloud.lastPages');
  } catch {
    // No storage: nothing was kept.
  }
  await forgetFiles(signedOut);
  await forgetReads(stays);
  // Pushes were the account's that left (Web Push, `push.ts`).
  await dropPush();
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith('slider-api-') || name.startsWith('slider-files-'))
        .map((name) => caches.delete(name)),
    );
  } catch {
    // No CacheStorage (an insecure origin, a private window): nothing was kept.
  }
}
