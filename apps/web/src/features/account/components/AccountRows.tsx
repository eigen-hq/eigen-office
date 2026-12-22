import { useAccount } from '@/features/auth';
import { useAuthProviders } from '@/lib/api';
import { showToast } from '@/lib/toast';
import { SETTING_GROUPS, SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { CloudLoginRows } from './AccountSections';
import { ContactFields } from './ContactFields';
import { ExportDataRow } from './DataSections';
import { LinkedAccountsSection } from './LinkedAccountsSection';
import { ProfilePicture } from './ProfilePicture';

/**
 * All of „Konto & Anmeldung“, group by group in rows as „Einstellungen“ (the user, 2026-12-22), in
 * the side panel behind one's picture (`AccountPanel`).
 */
export function AccountRows() {
  const { user, viewer } = useAccount();
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;
  return (
    <div className={SETTING_GROUPS}>
      <SettingGroup id="profil" title="Profil">
        <ProfilePicture author={viewer.author} onNotify={showToast} />
        <ContactFields phone={user.phone} birthday={user.birthday} />
      </SettingGroup>
      <LinkedAccountsSection />
      <SettingGroup id="anmeldung" title="Anmeldung und Daten">
        {/* Name and address themselves stand in the panel's head. */}
        {desktop ? (
          // This local server has no login: the app's account is the one on its server.
          <CloudLoginRows />
        ) : (
          <SettingRow label="Name, E-Mail und Passwort ändern" hint="Dort endet auch der Zugang.">
            <SettingValue>In eurer Firmen-Anmeldung</SettingValue>
          </SettingRow>
        )}
        <ExportDataRow />
      </SettingGroup>
    </div>
  );
}
