import { SETTING_ICONS } from '@/components/setting-rows';
import { canPlaceApps } from '@/features/cloud';

/** The groups of „Einstellungen“ (`PreferenceRows`), in order: the panel's tabs. */
export const PREFERENCE_GROUPS = [
  { id: 'darstellung', title: 'Darstellung', icon: SETTING_ICONS.darstellung },
  {
    id: 'benachrichtigungen',
    title: 'Benachrichtigungen',
    icon: SETTING_ICONS.benachrichtigungen,
  },
  { id: 'mail', title: 'Post', icon: SETTING_ICONS.mail },
  { id: 'dateien', title: 'Dateien', icon: SETTING_ICONS.dateien },
  { id: 'anrufe', title: 'Anrufe', icon: SETTING_ICONS.anrufe },
  // Cloud's app only: where each app's pages open.
  ...(canPlaceApps() ? [{ id: 'apps', title: 'Apps', icon: SETTING_ICONS.apps }] : []),
  { id: 'version', title: 'Version', icon: SETTING_ICONS.version },
];
