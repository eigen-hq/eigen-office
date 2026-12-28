import type { ReactNode } from 'react';
import { useAccount } from '@/features/auth';
import { useActiveWorkspace } from '@/features/workspaces';
import { useAuthProviders } from '@/lib/api';
import { SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { CloudLoginRows } from './AccountSections';
import { ContactFields } from './ContactFields';
import { ExportDataRow } from './DataSections';
import { LinkedAccountsSection } from './LinkedAccountsSection';
import { ProfileCover } from './ProfileCover';
import { ProfilePicture } from './ProfilePicture';

/**
 * „Profil“ in „Einstellungen“ (`PreferenceRows`): who one is, how the others reach one, what is
 * linked, how one signs in – and out (`children`).
 */
export function AccountRows({
  name,
  detail,
  children,
}: {
  name: string;
  detail: string;
  /** Its last rows, the panel's own: signing out. */
  children?: ReactNode;
}) {
  const { user, viewer } = useAccount();
  const workspace = useActiveWorkspace();
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;
  return (
    <>
      <SettingGroup id="profil" title="Profil" named={false}>
        {workspace && <ProfileCover workspaceId={workspace.id} userId={viewer.author.id} />}
        <ProfilePicture author={viewer.author} name={name} detail={detail} />
      </SettingGroup>
      <ContactFields phone={user.phone} birthday={user.birthday} />
      <LinkedAccountsSection />
      <SettingGroup id="anmeldung" title="Anmeldung">
        {desktop ? (
          // This local server has no login: the app's account is the one on its server.
          <CloudLoginRows />
        ) : (
          <SettingRow label="Name, E-Mail und Passwort">
            <SettingValue>Firmen-Anmeldung</SettingValue>
          </SettingRow>
        )}
        <ExportDataRow />
        {children}
      </SettingGroup>
    </>
  );
}
