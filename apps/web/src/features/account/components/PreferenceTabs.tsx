import { SettingTabs } from '@/shell/layouts/SettingTabs';
import { PREFERENCE_GROUPS } from '../preference-groups';
import { PreferenceRows } from './PreferenceRows';

/** „Einstellungen“ in the side panel: its rows under tabs to their groups, searched in its head. */
export function PreferenceTabs() {
  return (
    <SettingTabs label="Einstellungen durchsuchen" sections={PREFERENCE_GROUPS}>
      <PreferenceRows />
    </SettingTabs>
  );
}
