import { useSearchParams } from 'react-router';
import { useAuthProviders } from '@/lib/api';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { isLoginError, LoginErrorBanner, useAccount } from '@/features/auth';
import { Avatar, Section, useToast } from '@/ui';
import {
  CloudLoginSection,
  LoginsSection,
  NameField,
  PasskeysSection,
} from './components/AccountSections';
import { DeleteAccountSection, ExportDataSection } from './components/DataSections';
import { AppConnectionsSection } from './components/AppConnectionsSection';
import { LinkedAccountsSection } from './components/LinkedAccountsSection';
import { ProfilePicture } from './components/ProfilePicture';
import { ContactFields } from './components/ContactFields';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** The groups inside a card, split by hairlines. */
const GROUPS =
  'flex flex-col divide-y divide-hairline [&>*]:py-5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0';

/**
 * `/konto` – "Konto & Anmeldung": who you are, how you sign in ("Anmeldung": Microsoft, Google,
 * SSO, passkeys), what each account at a mail provider is linked for („Verknüpfte Konten“), AI
 * apps let in over MCP („KI-Apps“), and your data: download it, delete the account (BER-145).
 * `?linkError=` after a failed "Verbinden". Your colour, how decks open and the instance settings
 * live on `/einstellungen`.
 */
export function Component() {
  const { user, viewer } = useAccount();
  const [toast, showToast] = useToast();
  const [searchParams] = useSearchParams();
  const linkError = searchParams.get('linkError');
  const providers = useAuthProviders().data;
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = providers?.desktop ?? false;
  // The login provider runs the accounts (a platform hosting Eigen Office): name, address, how
  // one signs in and whether the account exists are its business – shown, not changed here.
  const managed = providers?.managed ?? false;

  return (
    <SettingsLayout
      docTitle="Konto & Anmeldung | Slider"
      title="Konto & Anmeldung"
      leading={<Avatar author={viewer.author} size={32} />}
      back="app"
      toast={toast}
    >
      {isLoginError(linkError) && <LoginErrorBanner code={linkError} />}

      <Section
        title="Profil"
        description={
          managed
            ? 'Bild und Namen sehen die anderen an deinen Kommentaren und Nachrichten. Name und Adresse kommen von eurer Firmen-Anmeldung und werden dort geändert. Mit Telefon und Geburtstag stehst du im „Profil“ eines Chats mit dir – nur, wenn du sie einträgst.'
            : 'Bild und Namen sehen die anderen an deinen Kommentaren und Nachrichten. Die Adresse kommt von deiner Anmeldung. Mit Telefon und Geburtstag stehst du im „Profil“ eines Chats mit dir – nur, wenn du sie einträgst.'
        }
      >
        <ProfilePicture author={viewer.author} onNotify={showToast} />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {managed ? (
            <TextField value={user.name} isReadOnly>
              <Label>Name</Label>
              <Input />
            </TextField>
          ) : (
            <NameField name={user.name} />
          )}
          <TextField value={user.email} isReadOnly>
            <Label>E-Mail</Label>
            <Input />
          </TextField>
          <ContactFields phone={user.phone} birthday={user.birthday} />
        </div>
      </Section>

      {managed ? (
        <Section
          title="Anmeldung"
          description="Du meldest dich über eure Firmen-Anmeldung an. Dort ändert ihr Passwort und Konto, dort endet auch der Zugang."
        />
      ) : (
        <Section title="Anmeldung" description="Mit jedem dieser Wege kommst du in dieses Konto.">
          {desktop ? (
            // A passkey here would guard nothing: this local server has no login.
            <CloudLoginSection />
          ) : (
            <div className={GROUPS}>
              <LoginsSection />
              <PasskeysSection onNotify={showToast} />
            </div>
          )}
        </Section>
      )}

      <LinkedAccountsSection />

      <AppConnectionsSection onNotify={showToast} />
      <ExportDataSection />
      {!managed && <DeleteAccountSection email={user.email} />}
    </SettingsLayout>
  );
}
