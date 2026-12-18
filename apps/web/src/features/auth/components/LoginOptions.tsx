import { useState } from 'react';
import type { AuthProviders, LoginProvider } from '@slider/shared';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { GoogleMark } from '@/components/brand/google-mark';
import { Icon } from '@/components/icon';
import { MicrosoftMark } from '@/components/brand/microsoft-mark';
import { PasskeyMark } from '@/components/brand/passkey-mark';
import {
  isPasskeyCancel,
  passkeyErrorMessage,
  passkeysSupported,
  signInWithPasskey,
} from '@/lib/passkeys';
import { useOnPageRestore } from '@/lib/page-restore';
import { BESIDE } from '../lib/beside';
import { loadPage } from '../lib/load-page';
import { providerLoginUrl } from '../lib/return-to';
import { EmailSignIn } from './EmailSignIn';
import { PRODUCT_COMPOUND } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

const PROVIDER_ORDER: LoginProvider['id'][] = ['microsoft', 'google', 'oidc'];

const rank = (id: LoginProvider['id']) => PROVIDER_ORDER.indexOf(id);

/** "Weiter mit Microsoft" → "Microsoft", for buttons next to each other. */
const providerName = (label: string) => label.replace(/^Weiter mit\s+/, '');

/** Provider buttons and passkey – or why there is nothing to sign in with. */
export function LoginOptions({ config, returnTo }: { config: AuthProviders; returnTo: string }) {
  const providers = config.providers.toSorted((a, b) => rank(a.id) - rank(b.id));
  // Passkeys only sign into existing accounts, which need one of the other logins first.
  // Where the login provider runs the accounts its login is the only way in.
  const [supported] = useState(passkeysSupported);
  const passkeys = supported && !config.managed;
  // The glowing button only when there is one way in – next to each other, all look alike.
  const single = providers.length === 1;
  const hasButtons = providers.length > 0;

  // One address field for login links and company logins: always there with links, else it
  // opens from "Mit Firmen-Login anmelden" right under the buttons.
  const email = (config.sso || config.emailLogin) && (
    <EmailSignIn returnTo={returnTo} sso={config.sso} links={config.emailLogin} />
  );

  if (!hasButtons && !email) {
    // Passkeys keep working without any provider.
    return (
      <div className="flex w-full flex-col gap-3">
        <Alert variant="warning">
          <Icon name="warning" />
          <AlertTitle>Anmeldung nicht eingerichtet</AlertTitle>
          <AlertDescription>
            Für diese {PRODUCT_COMPOUND}-Instanz ist keine Anmeldung über Microsoft, Google oder SSO
            eingerichtet. Das richtet die Plattform ein, auf der sie läuft.
          </AlertDescription>
        </Alert>
        {passkeys && <PasskeyButton returnTo={returnTo} />}
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3">
      {hasButtons && (
        // Side by side, wrapping when a third one gets too narrow.
        <div className="flex flex-wrap gap-3">
          {providers.map((provider) => (
            <ProviderButton
              key={provider.id}
              provider={provider}
              returnTo={returnTo}
              primary={single}
            />
          ))}
        </div>
      )}
      {!config.emailLogin && email}
      {hasButtons && (config.emailLogin || passkeys) && (
        <p className="flex items-center gap-3 text-xs text-muted-foreground my-1">
          <span aria-hidden className="contents">
            <Separator elementType="span" className="h-px w-auto flex-1" />
          </span>
          oder
          <span aria-hidden className="contents">
            <Separator elementType="span" className="h-px w-auto flex-1" />
          </span>
        </p>
      )}
      {config.emailLogin && email}
      {passkeys && <PasskeyButton returnTo={returnTo} />}
    </div>
  );
}

function ProviderButton({
  provider,
  returnTo,
  primary,
}: {
  provider: LoginProvider;
  returnTo: string;
  primary: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  // Back from the identity provider (the browser's Back button, a common way to cancel): clickable
  // again.
  useOnPageRestore(() => setLeaving(false));
  return (
    <Button
      size="lg"
      variant={primary ? 'default' : 'outline'}
      isPending={leaving}
      // Next to others it names just the provider; the full label stays for screen readers.
      aria-label={primary ? undefined : provider.label}
      onPress={() => {
        setLeaving(true);
        // A login, also while signed in (one more account): never linking it to the one in use.
        const login = `${provider.loginUrl}${provider.loginUrl.includes('?') ? '&' : '?'}intent=login`;
        window.location.assign(providerLoginUrl(login, returnTo));
      }}
      // The only way in glows softly, like the button in Slider's mails.
      className={cn('gap-2.5', primary ? 'w-full shadow-glow' : BESIDE)}
    >
      {leaving && <Spinner data-icon="inline-start" />}
      {!leaving &&
        (provider.id === 'microsoft' ? (
          <MicrosoftMark size={16} />
        ) : provider.id === 'google' ? (
          <GoogleMark size={16} />
        ) : (
          <Icon name="key" size={18} />
        ))}
      {primary ? provider.label : providerName(provider.label)}
    </Button>
  );
}

function PasskeyButton({ returnTo }: { returnTo: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <Button
        size="lg"
        variant="outline"
        isPending={busy}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            loadPage((await signInWithPasskey(returnTo)).redirectTo);
          } catch (caught) {
            if (!isPasskeyCancel(caught)) setError(passkeyErrorMessage(caught));
            setBusy(false);
          }
        }}
        className="w-full gap-2.5"
      >
        {busy && <Spinner data-icon="inline-start" />}
        {!busy && <PasskeyMark size={18} />}
        Mit Passkey anmelden
      </Button>
      {error && <FieldError className="text-xs text-left">{error}</FieldError>}
    </div>
  );
}
