import { useState } from 'react';
import { SettingSearch } from '@/components/setting-rows';
import { SectionTabs } from '@/shell/layouts/SectionTabs';
import { PREFERENCE_GROUPS } from '../preference-groups';
import { PreferenceRows } from './PreferenceRows';
import { PreferenceSearch } from './PreferenceSearch';

/**
 * „Einstellungen“ in the side panel: the search in its first row, under it the rows of
 * `/einstellungen` under tabs to their groups.
 */
export function PreferenceTabs() {
  const [query, setQuery] = useState('');
  return (
    <SettingSearch query={query}>
      <div className="px-2">
        <PreferenceSearch query={query} onQuery={setQuery} />
      </div>
      <SectionTabs sections={PREFERENCE_GROUPS}>
        <PreferenceRows />
      </SectionTabs>
    </SettingSearch>
  );
}
