import { SETTING_ICONS } from '@/components/setting-rows';
import { canPlaceApps } from '@/features/cloud';

/** The groups of „Einstellungen“ (`PreferenceRows`), in order: the page's side nav, the panel's tabs. */
export const PREFERENCE_GROUPS = [
  { id: 'darstellung', title: 'Darstellung', icon: SETTING_ICONS.darstellung },
  { id: 'anrufe', title: 'Anrufe', icon: SETTING_ICONS.anrufe },
  {
    id: 'benachrichtigungen',
    title: 'Benachrichtigungen',
    icon: SETTING_ICONS.benachrichtigungen,
  },
  // Cloud's app only: where each app's pages open.
  ...(canPlaceApps() ? [{ id: 'apps', title: 'Apps', icon: SETTING_ICONS.apps }] : []),
  { id: 'dateien', title: 'Dateien', icon: SETTING_ICONS.dateien },
  { id: 'kalender', title: 'Kalender', icon: SETTING_ICONS.kalender },
  { id: 'mail', title: 'Post', icon: SETTING_ICONS.mail },
  { id: 'version', title: 'Version', icon: SETTING_ICONS.version },
];
