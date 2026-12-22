import { useAccount } from '@/features/auth';
import { useAuthProviders } from '@/lib/api';
import { showToast } from '@/lib/toast';
import { SETTING_GROUPS, SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { CloudLoginRows } from './AccountSections';
import { AppConnectionsSection } from './AppConnectionsSection';
import { ContactFields } from './ContactFields';
import { ExportDataSection } from './DataSections';
import { LinkedAccountsSection } from './LinkedAccountsSection';
import { ProfilePicture } from './ProfilePicture';

/**
 * All of „Konto & Anmeldung“, group by group in rows as „Einstellungen“ (the user, 2026-12-22): on
 * its own page (`/konto`) and in the side panel behind one's picture (`AccountPanel`).
 */
export function AccountRows() {
  const { user, viewer } = useAccount();
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;
  return (
    <div className={SETTING_GROUPS}>
      <SettingGroup id="profil" title="Profil">
        <ProfilePicture author={viewer.author} onNotify={showToast} />
        <SettingRow label="Name">
          <SettingValue>{user.name}</SettingValue>
        </SettingRow>
        <SettingRow
          label="E-Mail"
          hint="Name und Adresse kommen von eurer Firmen-Anmeldung und werden dort geändert."
        >
          <SettingValue>{user.email}</SettingValue>
        </SettingRow>
        <ContactFields phone={user.phone} birthday={user.birthday} />
      </SettingGroup>
      <SettingGroup id="anmeldung" title="Anmeldung">
        {desktop ? (
          // This local server has no login: the app's account is the one on its server.
          <CloudLoginRows />
        ) : (
          <SettingRow
            label="Angemeldet über"
            hint="Dort ändert ihr Passwort und Konto, dort endet auch der Zugang."
          >
            <SettingValue>Eure Firmen-Anmeldung</SettingValue>
          </SettingRow>
        )}
      </SettingGroup>
      <LinkedAccountsSection />
      <AppConnectionsSection onNotify={showToast} />
      <ExportDataSection />
    </div>
  );
}
