import type { ReactNode } from 'react';
import { useAccount } from '@/features/auth';
import { useAuthProviders } from '@/lib/api';
import { showToast } from '@/lib/toast';
import { SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { SettingPanel } from '@/shell/layouts/SettingPanel';
import { CloudLoginRows } from './AccountSections';
import { ContactFields } from './ContactFields';
import { ExportDataRow } from './DataSections';
import { LinkedAccountsSection } from './LinkedAccountsSection';
import { ProfilePicture } from './ProfilePicture';

/**
 * All of „Konto“ in the side panel behind one's picture (`AccountPanel`): who one is, how the others
 * reach one, what is linked, how one signs in – and out (`children`).
 */
export function AccountRows({
  name,
  detail,
  lead,
  children,
}: {
  name: string;
  detail: string;
  /** Under the picture: the ways to the other settings, where no button of theirs stands beside. */
  lead?: ReactNode;
  /** Its last rows, the panel's own: signing out. */
  children?: ReactNode;
}) {
  const { user, viewer } = useAccount();
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;
  return (
    <SettingPanel label="Konto durchsuchen">
      <ProfilePicture author={viewer.author} name={name} detail={detail} onNotify={showToast} />
      {lead}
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
    </SettingPanel>
  );
}
