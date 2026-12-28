import { t } from '@/lib/i18n';
import { useSyncExternalStore } from 'react';
import {
  BellIcon,
  BuildingsIcon,
  FoldersIcon,
  InfoIcon,
  MailboxIcon,
  PaletteIcon,
  UserIcon,
} from '@phosphor-icons/react';

/*
 * The settings are one side panel, „Einstellungen“ (the user, 2026-12-22, 2026-12-27), no pages: one's
 * profile and the workspace are tabs of it. Whether it is open is known here, and the tab it is on, so
 * that also a place in a page opens one („Telefon … trägst du unter Profil ein“) – the buttons and the
 * panel stand in the side bar's foot (`SideBarFoot`), on a phone in the bar at the lower edge.
 */

/** The tabs of „Einstellungen“, by what is in them, in their order; Post and Dateien with their places' icons. */
export const PREFERENCE_TABS = [
  { id: 'profil', title: t('Profil'), icon: UserIcon },
  { id: 'workspace', title: t('Workspace'), icon: BuildingsIcon },
  { id: 'darstellung', title: t('Darstellung'), icon: PaletteIcon },
  { id: 'mitteilungen', title: t('Benachrichtigungen'), icon: BellIcon },
  { id: 'post', title: t('Post'), icon: MailboxIcon },
  { id: 'dateien', title: t('Dateien'), icon: FoldersIcon },
  { id: 'info', title: t('Info'), icon: InfoIcon },
] as const;

export type PreferenceTab = (typeof PREFERENCE_TABS)[number]['id'];

let open = false;
/** Closing leaves it: the panel slides out as it was. */
let tab: PreferenceTab = 'profil';
const listeners = new Set<() => void>();

function set(nextOpen: boolean, nextTab = tab) {
  open = nextOpen;
  tab = nextTab;
  for (const listener of listeners) listener();
}

/** Opens „Einstellungen“, on the first tab or on the one asked for. */
export const openSettings = (on: PreferenceTab = 'profil') => set(true, on);

const closeSettings = () => set(false);

const pickTab = (next: PreferenceTab) => set(open, next);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The panel, and its two buttons: the workspace's is for its tab, the settings' for all others. */
export function useSettingsPanel() {
  const isOpen = useSyncExternalStore(subscribe, () => open);
  const atWorkspace = useSyncExternalStore(subscribe, () => tab === 'workspace');
  const button = (mine: boolean, on: PreferenceTab) => {
    const pressed = isOpen && mine;
    return { open: pressed, onPress: () => (pressed ? closeSettings() : openSettings(on)) };
  };
  return {
    button: button(!atWorkspace, 'profil'),
    workspaceButton: button(atWorkspace, 'workspace'),
    panel: { open: isOpen, onClose: closeSettings },
  };
}

/** The tab „Einstellungen“ is on, and what picks another. */
export const usePreferenceTab = () =>
  [useSyncExternalStore(subscribe, () => tab), pickTab] as const;
