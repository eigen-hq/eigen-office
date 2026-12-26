import { useSyncExternalStore } from 'react';

/*
 * The settings are side panels only (the user, 2026-12-22), no pages: the general ones, one's
 * account, the workspace's. Which is open is known here, so that also a place in a page opens one
 * („Telefon … trägst du unter Konto ein“) – the buttons and panels
 * stand in the side bar's foot (`SideBarFoot`) or the header (`AppHeader`), whichever there is.
 */

type SettingsPanel = 'preferences' | 'account' | 'workspace';

let current: SettingsPanel | null = null;
const listeners = new Set<() => void>();

function set(next: SettingsPanel | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const openSettings = (panel: SettingsPanel) => set(panel);

/** Its own only: closed because another took its place, that one stays. */
const closeSettings = (panel: SettingsPanel) => {
  if (current === panel) set(null);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A panel's button and the panel itself, each what it takes. */
export function useSettingsPanel(panel: SettingsPanel) {
  const open = useSyncExternalStore(subscribe, () => current) === panel;
  return {
    button: { open, onPress: () => (open ? closeSettings(panel) : openSettings(panel)) },
    panel: { open, onClose: () => closeSettings(panel) },
  };
}
