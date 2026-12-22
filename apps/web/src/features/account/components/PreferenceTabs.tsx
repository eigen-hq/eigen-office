import { useState } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { SettingSearch } from '@/components/setting-rows';
import { SectionTabs } from '@/shell/layouts/SectionTabs';
import { PREFERENCE_GROUPS } from '../preference-groups';
import { PreferenceRows } from './PreferenceRows';

/**
 * „Einstellungen“ in the side panel: its rows under tabs to their groups. The search over them is a
 * page's, in the panel's head (the user, 2026-12-22); on a phone, as there, a row of its own.
 */
export function PreferenceTabs() {
  const [query, setQuery] = useState('');
  return (
    <SettingSearch query={query}>
      <ViewSearch
        label="Einstellungen durchsuchen"
        value={query}
        onChange={setQuery}
        first
        className="max-sm:px-2"
      />
      <SectionTabs sections={PREFERENCE_GROUPS}>
        <PreferenceRows />
      </SectionTabs>
    </SettingSearch>
  );
}
