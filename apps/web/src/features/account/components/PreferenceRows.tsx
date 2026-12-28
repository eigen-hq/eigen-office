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
  ColorChoice,
  AppearanceReset,
  ArchiveChoice,
  MotionChoice,
  SidebarChoice,
  ThemeChoice,
  LanguageChoice,
  TileSizeChoice,
  ViewDefaultChoice,
} from './AppearanceChoices';
import { t } from '@/lib/i18n';

/**
 * All of „Einstellungen“ in the side panel the side bar's settings button opens
 * (`PreferencesPanel`, the user, 2026-12-22), a tab for each kind of thing (the user, 2026-12-27),
 * first who one is; in rows (`SettingRow`), a choice shows what it does by an icon or a sample.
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
    profil: <AccountRows {...account}>{signOut}</AccountRows>,
    workspace,
    darstellung: (
      <SettingGroup
        id="darstellung"
        title={t('Darstellung')}
        named={false}
        spaced
        fill
        foot={<AppearanceReset />}
      >
        <ColorChoice color={user.color} />
        <LanguageChoice />
        <ThemeChoice />
        <SidebarChoice />
        <ViewDefaultChoice />
        <TileSizeChoice />
        <ArchiveChoice />
        <MotionChoice color={user.color} />
      </SettingGroup>
    ),
    mitteilungen: <NotifyPreferences />,
    post: <MailPreferences />,
    dateien: <FilesPreferences />,
    info: <VersionRow />,
  };
  const tabs = PREFERENCE_TABS.filter(({ id }) => id !== 'workspace' || !!workspace);
  return (
    <SettingPanel label={t('Einstellungen durchsuchen')} views={tabs} picked={tab} onPick={setTab}>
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
    <SettingGroup id="info" title={t('Info')} named={false}>
      <SettingRow label={t('Version')}>
        <SettingValue>
          {running ?? t('Entwicklung')}
          {newer && t(' | {{newer}} ist da', { newer })}
        </SettingValue>
        {newer && (
          <Button onPress={() => window.location.reload()}>
            <ArrowClockwiseIcon data-icon="inline-start" />
            {t('Neu laden')}
          </Button>
        )}
      </SettingRow>
    </SettingGroup>
  );
}
