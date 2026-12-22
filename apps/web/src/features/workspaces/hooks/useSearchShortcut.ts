import { useEffect, useEffectEvent } from 'react';
import { isSearchKey } from '@/lib/keyboard';
import { overlayOpen } from '@/lib/overlays';

/**
 * A search's key, everywhere in the apps: ⌘F the page's own field, ⇧⌘F the side bar's. `first`: a
 * side panel's search, open beside the page's – the key is its alone.
 */
export function useSearchShortcut(
  onTrigger: () => void,
  enabled = true,
  search: 'page' | 'main' = 'page',
  first = false,
) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event, search)) return;
    // Over an open dialog nothing behind it is searched: its question comes first.
    if (overlayOpen({ kinds: ['dialog'] })) return;
    event.preventDefault();
    if (first) event.stopImmediatePropagation();
    onTrigger();
  });

  useEffect(() => {
    if (!enabled) return;
    // Capturing, it comes before the page's.
    window.addEventListener('keydown', handleKeyDown, first);
    return () => window.removeEventListener('keydown', handleKeyDown, first);
  }, [enabled, first]);
}
