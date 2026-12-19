import { useSearchParams } from 'react-router';
import { useAuthProviders } from '@/lib/api';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { isLoginError, LoginErrorBanner, useAccount } from '@/features/auth';
import { CloudLoginSection } from './components/AccountSections';
import { ExportDataSection } from './components/DataSections';
import { AppConnectionsSection } from './components/AppConnectionsSection';
import { LinkedAccountsSection } from './components/LinkedAccountsSection';
import { ProfilePicture } from './components/ProfilePicture';
import { ContactFields } from './components/ContactFields';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { showToast } from '@/components/ui/sonner';
import { UserAvatar } from '@/components/user-avatar';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/**
 * `/konto` – "Konto & Anmeldung": who you are, how you sign in (the platform's login – name,
 * address and the account itself are its business, shown here, not changed), what each account at
 * a mail provider is linked for („Verknüpfte Konten“), AI apps let in over MCP („KI-Apps“), and a
 * copy of your data (BER-145). `?linkError=` after a failed "Verbinden". Your colour, how files
 * open and the rest of your own settings live on `/einstellungen`.
 */
export function Component() {
  const { user, viewer } = useAccount();
  const [searchParams] = useSearchParams();
  const linkError = searchParams.get('linkError');
  // The desktop app signs in to its Slider server, not to this local one (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;

  return (
    <SettingsLayout
      docTitle="Konto & Anmeldung | Slider"
      title="Konto & Anmeldung"
      leading={<UserAvatar author={viewer.author} size="default" />}
      back="app"
    >
      {isLoginError(linkError) && <LoginErrorBanner code={linkError} />}

      <Card role="region" aria-label="Profil" className="scroll-mt-4">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Profil
          </CardTitle>
          <CardDescription>
            Bild und Namen sehen die anderen an deinen Kommentaren und Nachrichten. Name und Adresse
            kommen von eurer Firmen-Anmeldung und werden dort geändert. Mit Telefon und Geburtstag
            stehst du im „Profil“ eines Chats mit dir – nur, wenn du sie einträgst.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-(--card-spacing)">
          <ProfilePicture author={viewer.author} onNotify={showToast} />
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <TextField value={user.name} isReadOnly>
              <Label>Name</Label>
              <Input />
            </TextField>
            <TextField value={user.email} isReadOnly>
              <Label>E-Mail</Label>
              <Input />
            </TextField>
            <ContactFields phone={user.phone} birthday={user.birthday} />
          </div>
        </CardContent>
      </Card>

      <Card role="region" aria-label="Anmeldung" className="scroll-mt-4">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Anmeldung
          </CardTitle>
          <CardDescription>
            {desktop
              ? 'Die App meldet sich bei ihrem Server an, im Browser über eure Firmen-Anmeldung.'
              : 'Du meldest dich über eure Firmen-Anmeldung an. Dort ändert ihr Passwort und Konto, dort endet auch der Zugang.'}
          </CardDescription>
        </CardHeader>
        {desktop && (
          // This local server has no login: the app's account is the one on its server.
          <CardContent className="flex flex-col gap-(--card-spacing)">
            <CloudLoginSection />
          </CardContent>
        )}
      </Card>

      <LinkedAccountsSection />

      <AppConnectionsSection onNotify={showToast} />
      <ExportDataSection />
    </SettingsLayout>
  );
}
