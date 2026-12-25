import { useAccount } from '@/features/auth';
import { FilesPreferences } from '@/features/cloud';
import { MailPreferences, NotifyPreferences } from '@/features/chat';
import { useActiveWorkspace } from '@/features/workspaces';
import { loadedVersion, useNewerVersion } from '@/lib/app-version';
import { showToast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { SettingPanel } from '@/shell/layouts/SettingPanel';
import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { MotionChoice, SidebarChoice, ThemeChoice, ViewDefaultChoice } from './AppearanceChoices';
import { CallVoiceSection } from './CallVoiceSection';
import { ColorPicker } from './PreferenceSections';

/**
 * All of „Einstellungen“, group by group in rows (`SettingRow`), in the side panel the side bar's
 * settings button opens (`PreferencesPanel`, the user, 2026-12-22) – what one is likeliest to look
 * for first; a choice shows what it does (pictures, a sample) rather than naming it.
 */
export function PreferenceRows() {
  const { user, version } = useAccount();
  const workspace = useActiveWorkspace();
  // The release this page runs – `/me` already names the server's, newer once one came out.
  const running = loadedVersion() ?? version;
  const newer = useNewerVersion();
  return (
    <SettingPanel label="Einstellungen durchsuchen">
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
      {workspace?.ai.includes('agents') && <CallVoiceSection onNotify={showToast} />}
      <SettingRow label="Version">
        <SettingValue>
          {running ?? 'Entwicklung'}
          {newer && ` | ${newer} ist da`}
        </SettingValue>
        {newer && (
          <Button onPress={() => window.location.reload()}>
            <ArrowClockwiseIcon data-icon="inline-start" />
            Neu laden
          </Button>
        )}
      </SettingRow>
    </SettingPanel>
  );
}
