import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { SettingSearch } from '@/components/setting-rows';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { GearSixIcon } from '@phosphor-icons/react';
import { PreferenceRows } from './components/PreferenceRows';
import { PreferenceSearch } from './components/PreferenceSearch';
import { PREFERENCE_GROUPS } from './preference-groups';

/**
 * `/einstellungen` – "Einstellungen": one page for all your own, whichever app you came from –
 * your colour first (every app), the voice agents speak with in your calls, then how the files
 * open and how the mail list looks. Each section under its own name, as in the nav – not under the
 * app it came from (the user, 2026-12-17). Kept apart from "Konto & Anmeldung" (`/konto`), which
 * is only about who you are and how you sign in, and from the instance's dashboard (`/instanz`),
 * reached by the account menu. From Cloud's and Sender's side bar the same opens as a side panel
 * (`PreferencesPanel`).
 */
export function Component() {
  const [query, setQuery] = useState('');
  const { hash } = useLocation();
  // `#kalender` and the like: React Router doesn't scroll to anchors by itself.
  useEffect(() => {
    const group = PREFERENCE_GROUPS.find(({ id }) => `#${id}` === hash);
    if (group) document.getElementById(group.id)?.scrollIntoView();
  }, [hash]);
  return (
    // Around the layout: its side nav lists only the groups with a hit.
    <SettingSearch query={query}>
      <SettingsLayout
        docTitle="Einstellungen | Slider"
        title="Einstellungen"
        leading={<GearSixIcon className="text-muted-foreground" />}
        back="app"
        nav={PREFERENCE_GROUPS}
      >
        <div className="flex flex-col gap-1">
          <PreferenceSearch query={query} onQuery={setQuery} />
          <PreferenceRows />
        </div>
      </SettingsLayout>
    </SettingSearch>
  );
}
