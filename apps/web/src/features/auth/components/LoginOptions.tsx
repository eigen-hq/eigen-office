import { useState } from 'react';
import type { AuthProviders, LoginProvider } from '@slider/shared';
import {
  Button,
  cn,
  Divider,
  ErrorText,
  GoogleMark,
  Icon,
  MicrosoftMark,
  Notice,
  PasskeyMark,
  TextLink,
} from '@/ui';
import {
  isPasskeyCancel,
  passkeyErrorMessage,
  passkeysSupported,
  signInWithPasskey,
} from '@/lib/passkeys';
import { useOnPageRestore } from '@/lib/page-restore';
import { routes } from '@/lib/routes';
import { BESIDE } from '../lib/beside';
import { loadPage } from '../lib/load-page';
import { providerLoginUrl } from '../lib/return-to';
import { EmailSignIn } from './EmailSignIn';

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

  if (config.setupPending) {
    // No admin yet: only the browser that typed in the setup token signs in, to claim it.
    return (
      <Notice tone="warning" variant="plain" title="Noch nicht eingerichtet">
        Diese Eigen-Office-Instanz hat noch keinen Admin. Wer sie betreibt, gibt zuerst unter{' '}
        <TextLink to={routes.setup()} variant="inline">
          /einrichtung
        </TextLink>{' '}
        den Setup-Token aus dem Server-Log ein – danach geht die Anmeldung hier.
      </Notice>
    );
  }

  // One address field for login links and company logins: always there with links, else it
  // opens from "Mit Firmen-Login anmelden" right under the buttons.
  const email = (config.sso || config.emailLogin) && (
    <EmailSignIn returnTo={returnTo} sso={config.sso} links={config.emailLogin} />
  );

  if (!hasButtons && !email) {
    // Passkeys keep working without any provider: an admin who switched every login off on the
    // setup page signs in with one and turns a provider back on.
    return (
      <div className="flex w-full flex-col gap-3">
        <Notice tone="warning" variant="plain" title="Anmeldung nicht eingerichtet">
          Für diese Eigen-Office-Instanz ist keine Anmeldung über Microsoft, Google oder SSO
          eingerichtet. Wer Eigen Office betreibt, richtet sie unter{' '}
          <code className="rounded-badge bg-surface-2 px-1 py-0.5 text-xs text-fg-muted">
            /einrichtung
          </code>{' '}
          ein – solange es keinen Admin gibt, mit dem Setup-Token aus dem Server-Log.
        </Notice>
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
      {hasButtons && (config.emailLogin || passkeys) && <Divider label="oder" className="my-1" />}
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
      variant={primary ? 'primary' : 'secondary'}
      glow={primary}
      loading={leaving}
      // The only way in glows softly, like the button in Slider's mails. Next to others it
      // names just the provider; the full label stays for screen readers.
      aria-label={primary ? undefined : provider.label}
      className={cn('gap-2.5', primary ? 'w-full' : BESIDE)}
      onClick={() => {
        setLeaving(true);
        // A login, also while signed in (one more account): never linking it to the one in use.
        const login = `${provider.loginUrl}${provider.loginUrl.includes('?') ? '&' : '?'}intent=login`;
        window.location.assign(providerLoginUrl(login, returnTo));
      }}
    >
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
        variant="secondary"
        loading={busy}
        className="w-full gap-2.5"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            loadPage((await signInWithPasskey(returnTo)).redirectTo);
          } catch (caught) {
            if (!isPasskeyCancel(caught)) setError(passkeyErrorMessage(caught));
            setBusy(false);
          }
        }}
      >
        {!busy && <PasskeyMark size={18} />}
        Mit Passkey anmelden
      </Button>
      {error && (
        <ErrorText role="alert" size="xs" className="text-left">
          {error}
        </ErrorText>
      )}
    </div>
  );
}
