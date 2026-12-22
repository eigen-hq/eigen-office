import { SettingTabs } from '@/shell/layouts/SettingTabs';
import { ACCOUNT_GROUPS } from '../account-groups';
import { AccountRows } from './AccountRows';

/** „Konto & Anmeldung“ in the side panel: its rows under tabs to their groups, searched in its head. */
export function AccountTabs() {
  return (
    <SettingTabs label="Konto durchsuchen" sections={ACCOUNT_GROUPS}>
      <AccountRows />
    </SettingTabs>
  );
}
