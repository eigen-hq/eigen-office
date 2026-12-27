import type { ComponentProps, ReactNode } from 'react';
import { useAccount } from '@/features/auth';
import { FilesPreferences } from '@/features/cloud';
import { MailPreferences, NotifyPreferences } from '@/features/chat';
import { loadedVersion, useNewerVersion } from '@/lib/app-version';
import { PREFERENCE_TABS, usePreferenceTab, type PreferenceTab } from '@/lib/settings-panel';
import { Button } from '@/components/ui/button';
import { SettingGroup, SettingRow, SettingValue, SettingView } from '@/components/settings';
import { SettingPanel } from '@/shell/layouts/SettingPanel';
import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { AccountRows } from './AccountRows';
import {
  MotionChoice,
  SidebarChoice,
  ThemeChoice,
  TileSizeChoice,
  ViewDefaultChoice,
} from './AppearanceChoices';
import { ColorPicker } from './PreferenceSections';

/**
 * All of „Einstellungen“ in the side panel the side bar's settings button opens
 * (`PreferencesPanel`, the user, 2026-12-22), a tab for each kind of thing (the user, 2026-12-27),
 * first who one is; in rows (`SettingRow`), a choice shows what it does (pictures, a sample) rather
 * than naming it.
 */
export function PreferenceRows({
  signOut,
  workspace,
  ...account
}: Omit<ComponentProps<typeof AccountRows>, 'children'> & {
  /** The last rows of „Anmeldung“, the panel's own. */
  signOut?: ReactNode;
  /** The workspace's settings (`useWorkspaceTab`), where there is one. */
  workspace?: ReactNode;
}) {
  const { user } = useAccount();
  const [tab, setTab] = usePreferenceTab();
  const shown: Record<PreferenceTab, ReactNode> = {
    profil: (
      <>
        <AccountRows {...account}>{signOut}</AccountRows>
        <VersionRow />
      </>
    ),
    workspace,
    darstellung: (
      <SettingGroup id="darstellung" title="Darstellung" named={false}>
        <ColorPicker color={user.color} />
        <ThemeChoice color={user.color} />
        <SidebarChoice color={user.color} />
        <ViewDefaultChoice color={user.color} />
        <TileSizeChoice color={user.color} />
        <MotionChoice color={user.color} />
      </SettingGroup>
    ),
    mitteilungen: <NotifyPreferences />,
    post: <MailPreferences />,
    dateien: <FilesPreferences />,
  };
  const tabs = PREFERENCE_TABS.filter(({ id }) => id !== 'workspace' || !!workspace);
  return (
    <SettingPanel label="Einstellungen durchsuchen" views={tabs} picked={tab} onPick={setTab}>
      {tabs.map(({ id, title }) => (
        <SettingView key={id} id={id} title={title}>
          {shown[id]}
        </SettingView>
      ))}
    </SettingPanel>
  );
}

/** The release this page runs – `/me` already names the server's, newer once one came out. */
function VersionRow() {
  const { version } = useAccount();
  const running = loadedVersion() ?? version;
  const newer = useNewerVersion();
  return (
    <SettingGroup id="app" title="App">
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
    </SettingGroup>
  );
}
