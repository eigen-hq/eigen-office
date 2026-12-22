import { SectionTabs } from '@/shell/layouts/SectionTabs';
import { PREFERENCE_GROUPS } from '../preference-groups';
import { PreferenceRows } from './PreferenceRows';

/** „Einstellungen“ in the side panel: the rows of `/einstellungen` under tabs to their groups. */
export function PreferenceTabs() {
  return (
    <SectionTabs sections={PREFERENCE_GROUPS}>
      <PreferenceRows />
    </SectionTabs>
  );
}
