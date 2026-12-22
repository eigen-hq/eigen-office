import { useAccount } from '@/features/auth';
import { CalendarPreferences, FilesPreferences } from '@/features/cloud';
import { MailPreferences, NotifyPreferences } from '@/features/sender';
import { loadedVersion, useNewerVersion } from '@/lib/app-version';
import { showToast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import {
  SETTING_GROUPS,
  SettingGroup,
  SettingRow,
  useSettingSearch,
} from '@/components/setting-rows';
import { useShownSections } from '@/shell/layouts/useShownSections';
import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { PREFERENCE_GROUPS } from '../preference-groups';
import { ThemeChoice } from './AppearanceChoices';
import { CallVoiceSection } from './CallVoiceSection';
import {
  AppsSection,
  ColorPicker,
  MotionChoice,
  SidebarChoice,
  ViewDefaultChoice,
} from './PreferenceSections';

/**
 * All of „Einstellungen“, group by group in rows (`SettingRow`): on its own page (`/einstellungen`)
 * and in the side panel the side bar's settings button opens (`PreferencesPanel`, the user, 2026-12-22).
 */
export function PreferenceRows() {
  const { user, version } = useAccount();
  // The release this page runs – `/me` already names the server's, newer once one came out.
  const running = loadedVersion() ?? version;
  const newer = useNewerVersion();
  const search = useSettingSearch();
  const shown = useShownSections(PREFERENCE_GROUPS);
  return (
    <div className={SETTING_GROUPS}>
      {search !== '' && shown.length === 0 && (
        <p className="flex h-8 items-center px-2 text-sm text-muted-foreground">Keine Treffer</p>
      )}
      <SettingGroup id="darstellung" title="Darstellung">
        <ColorPicker color={user.color} onNotify={showToast} />
        <ThemeChoice />
        <SidebarChoice />
        <ViewDefaultChoice />
        <MotionChoice />
      </SettingGroup>
      <CallVoiceSection onNotify={showToast} />
      <NotifyPreferences />
      <AppsSection />
      <FilesPreferences onNotify={showToast} />
      <CalendarPreferences />
      <MailPreferences />
      <SettingGroup id="version" title="Version">
        <SettingRow
          words="Version"
          label={
            <span>
              {running ? `Version ${running}` : 'Entwicklungsversion'}
              {newer && <span className="text-muted-foreground"> | Version {newer} ist da</span>}
            </span>
          }
        >
          {newer && (
            <Button onPress={() => window.location.reload()}>
              <ArrowClockwiseIcon data-icon="inline-start" />
              Neu laden
            </Button>
          )}
        </SettingRow>
      </SettingGroup>
    </div>
  );
}
