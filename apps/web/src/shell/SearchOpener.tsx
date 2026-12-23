import { useEffect, useEffectEvent } from 'react';
import { isSearchKey } from '@/lib/keyboard';
import { overlayOpen } from '@/lib/overlays';

/**
 * In the history entry the search's page was opened into (from Sender, or in Cloud): closing it
 * steps back there, not to Cloud's start (`useBarSearch`).
 */
export const SEARCH_OPENED = { searchOpened: true } as const;

/** ⇧⌘F anywhere in the app opens the search's page – folded bar or not. */
export function useSearchKey(onOpen: () => void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event, 'main') || overlayOpen({ kinds: ['dialog'] })) return;
    event.preventDefault();
    onOpen();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
