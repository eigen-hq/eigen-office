import { useEffect, useEffectEvent } from 'react';
import { isSearchKey } from '@/lib/keyboard';
import { overlayOpen } from '@/lib/overlays';

/**
 * The search's key, everywhere in the apps: ⌘F the page's own field. `first`: a side panel's search, open beside the page's – the key is its alone.
 */
export function useSearchShortcut(onTrigger: () => void, enabled = true, first = false) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event)) return;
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
