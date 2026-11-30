import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/**
 * Whether the keys' hints show – „⇧⌘F“ in the header's search, ↵ on a palette's row, ⌘↵ on a send
 * button (`Kbd`) – kept in this browser (`/einstellungen` → Darstellung). On unless turned off;
 * a tooltip's „(⌘F)“ stays either way.
 */
const store = createStoredStore<boolean>({
  key: 'slider.keyHints',
  parse: (value) => value !== false,
  fallback: true,
  crossTab: true,
});

export function useKeyHints(): boolean {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function storeKeyHints(on: boolean): void {
  store.set(on);
}
