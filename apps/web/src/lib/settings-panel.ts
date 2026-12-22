import { useSyncExternalStore } from 'react';

/*
 * The settings are side panels only (the user, 2026-12-22), no pages: the general ones, one's
 * account, the workspace's. Which is open is known here, so that also a place in a page opens one
 * („Telefon … trägst du unter Konto ein“, „Eigenes Emoji hinzufügen“) – the buttons and panels
 * stand in the side bar's foot (`SideBarFoot`) or the header (`AppHeader`), whichever there is.
 */

export type SettingsPanel = 'preferences' | 'account' | 'workspace';

interface Open {
  panel: SettingsPanel;
  /** The group it opens at (`SettingGroup`'s `id`); else its top. */
  section?: string | undefined;
}

let current: Open | null = null;
const listeners = new Set<() => void>();

function set(next: Open | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const openSettings = (panel: SettingsPanel, section?: string) => set({ panel, section });

/** Its own only: closed because another took its place, that one stays. */
export const closeSettings = (panel: SettingsPanel) => {
  if (current?.panel === panel) set(null);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The panel open – a new object each time one is asked for, also for the one already open. */
export const useOpenSettings = (): Open | null =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  );

/** A panel's button and the panel itself, each what it takes. */
export function useSettingsPanel(panel: SettingsPanel) {
  const open = useOpenSettings()?.panel === panel;
  return {
    button: { open, onPress: () => (open ? closeSettings(panel) : openSettings(panel)) },
    panel: { open, onClose: () => closeSettings(panel) },
  };
}
