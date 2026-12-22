import { useAccount } from '@/features/auth';
import { FilesPreferences } from '@/features/cloud';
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
import { MotionChoice, SidebarChoice, ThemeChoice, ViewDefaultChoice } from './AppearanceChoices';
import { CallVoiceSection } from './CallVoiceSection';
import { AppsSection, ColorPicker } from './PreferenceSections';

/**
 * All of „Einstellungen“, group by group in rows (`SettingRow`), in the side panel the side bar's
 * settings button opens (`PreferencesPanel`, the user, 2026-12-22) – what one is likeliest to look
 * for first; a choice shows what it does (pictures, a sample) rather than naming it.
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
        <ThemeChoice color={user.color} />
        <SidebarChoice color={user.color} />
        <ViewDefaultChoice color={user.color} />
        <MotionChoice color={user.color} />
      </SettingGroup>
      <NotifyPreferences />
      <MailPreferences />
      <FilesPreferences onNotify={showToast} />
      <CallVoiceSection onNotify={showToast} />
      <AppsSection />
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
