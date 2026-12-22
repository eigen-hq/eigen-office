import { SectionTabs } from '@/shell/layouts/SectionTabs';
import { ACCOUNT_GROUPS } from '../account-groups';
import { AccountRows } from './AccountRows';

/** „Konto & Anmeldung“ in the side panel: its rows under tabs to their groups. */
export function AccountTabs() {
  return (
    <SectionTabs sections={ACCOUNT_GROUPS}>
      <AccountRows />
    </SectionTabs>
  );
}
