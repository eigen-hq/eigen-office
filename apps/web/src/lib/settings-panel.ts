import { useSyncExternalStore } from 'react';
import { BellIcon, FoldersIcon, MailboxIcon, PaletteIcon, UserIcon } from '@phosphor-icons/react';

/*
 * The settings are side panels only (the user, 2026-12-22), no pages: one's own („Einstellungen“,
 * one's profile a tab of them, the user, 2026-12-27) and the workspace's. Which is open is known
 * here, and the tab it is on, so that also a place in a page opens one („Telefon … trägst du unter
 * Profil ein“) – the buttons and panels stand in the side bar's foot (`SideBarFoot`), on a phone in
 * the bar at the lower edge.
 */

type SettingsPanel = 'preferences' | 'workspace';

/** The tabs of „Einstellungen“, by what is in them, in their order; Post and Dateien with their places' icons. */
export const PREFERENCE_TABS = [
  { id: 'profil', title: 'Profil', icon: UserIcon },
  { id: 'darstellung', title: 'Darstellung', icon: PaletteIcon },
  { id: 'mitteilungen', title: 'Mitteilungen', icon: BellIcon },
  { id: 'post', title: 'Post', icon: MailboxIcon },
  { id: 'dateien', title: 'Dateien', icon: FoldersIcon },
] as const;

export type PreferenceTab = (typeof PREFERENCE_TABS)[number]['id'];

let current: SettingsPanel | null = null;
/** Closing leaves it: the panel slides out as it was. */
let tab: PreferenceTab = 'profil';
const listeners = new Set<() => void>();

function set(next: SettingsPanel | null, nextTab = tab) {
  current = next;
  tab = nextTab;
  for (const listener of listeners) listener();
}

/** Opens it – „Einstellungen“ on the first tab, or on the one asked for. `account`: on one's profile. */
export const openSettings = (panel: SettingsPanel | 'account', on: PreferenceTab = 'profil') =>
  set(panel === 'account' ? 'preferences' : panel, on);

/** Its own only: closed because another took its place, that one stays. */
const closeSettings = (panel: SettingsPanel) => {
  if (current === panel) set(null);
};

const pickTab = (next: PreferenceTab) => set(current, next);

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

/** The tab „Einstellungen“ is on, and what picks another. */
export const usePreferenceTab = () =>
  [useSyncExternalStore(subscribe, () => tab), pickTab] as const;
