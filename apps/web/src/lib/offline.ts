import { useSyncExternalStore } from 'react';
import { dropPush } from './push';

/*
 * Offline (`public/sw.js`): the service worker keeps what was open once – the app and the files it
 * loaded – so it opens again without a connection. Only in
 * builds: under Vite's dev server (`import.meta.hot`) it would stand in the way of its reloads.
 * Not `import.meta.env.PROD`: a build made with `NODE_ENV=development` (the e2e bundle) has it off.
 */

const watchOnline = (change: () => void) => {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
};

/** Whether the browser has a connection (it may still not reach the server). */
export const useOnline = (): boolean =>
  useSyncExternalStore(
    watchOnline,
    () => navigator.onLine,
    () => true,
  );

/** Without a connection: what needs the server at once (the AI, photos, uploads) waits. */
export const OFFLINE_HINT = 'Geht erst wieder mit Verbindung.';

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
export type SignedOut = null | 'everyone' | { userId: string };

/** Drafts kept in `localStorage` per account (`accountKey`, `<key>:<userId>`); a bare key is older. */
const isDraftKey = (key: string) =>
  key === 'slider.sender.drafts' ||
  key.startsWith('slider.sender.drafts:') ||
  key.startsWith('slider.creationDraft.');

/**
 * Drops the unsent text kept in this browser (Sender's drafts, Folie 1's prompt) of whoever
 * {@link SignedOut} says, and always the older ones kept for nobody in particular.
 */
export function forgetDrafts(signedOut: SignedOut): void {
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
 * worker's stored answers and files; the drafts of who {@link SignedOut} (`forgetDrafts`).
 */
export async function forgetOffline(signedOut: SignedOut = null): Promise<void> {
  forgetDrafts(signedOut);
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
