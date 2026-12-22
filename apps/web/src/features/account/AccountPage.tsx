import { useSearchParams } from 'react-router';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { isLoginError, LoginErrorBanner, useAccount } from '@/features/auth';
import { UserAvatar } from '@/components/user-avatar';
import { ACCOUNT_GROUPS } from './account-groups';
import { AccountRows } from './components/AccountRows';

/**
 * `/konto` – "Konto & Anmeldung": who you are, how you sign in (the platform's login – name,
 * address and the account itself are its business, shown here, not changed), what each account at a
 * mail provider is linked for („Verknüpfte Konten“), and a copy of your data (BER-145). AI apps are
 * the platform's (its MCP gateway), not Office's. `?linkError=` after a failed "Verbinden". Your
 * colour, how files open and the rest of your own settings live on `/einstellungen`. The same opens
 * as a side panel behind one's picture (`AccountPanel`).
 */
export function Component() {
  const { viewer } = useAccount();
  const [searchParams] = useSearchParams();
  const linkError = searchParams.get('linkError');

  return (
    <SettingsLayout
      docTitle="Konto & Anmeldung | Slider"
      title="Konto & Anmeldung"
      leading={<UserAvatar author={viewer.author} size="default" />}
      back="app"
      nav={ACCOUNT_GROUPS}
    >
      {isLoginError(linkError) && <LoginErrorBanner code={linkError} />}
      <AccountRows />
    </SettingsLayout>
  );
}
