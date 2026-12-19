import { useState } from 'react';
import type { AuthProviders, LoginProvider } from '@slider/shared';
import { useOnPageRestore } from '@/lib/page-restore';
import { providerLoginUrl } from '../lib/return-to';
import { PRODUCT_COMPOUND } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { KeyRoundIcon, TriangleExclamationPointIcon } from 'lucide-react';

/** The platform's login button – or why there is nothing to sign in with. */
export function LoginOptions({ config, returnTo }: { config: AuthProviders; returnTo: string }) {
  const login = config.providers.find((provider) => provider.id === 'oidc');
  if (!login) {
    return (
      <Alert>
        <TriangleExclamationPointIcon />
        <AlertTitle>Anmeldung nicht eingerichtet</AlertTitle>
        <AlertDescription>
          Für diese {PRODUCT_COMPOUND}-Instanz ist keine Anmeldung eingerichtet. Das richtet die
          Plattform ein, auf der sie läuft.
        </AlertDescription>
      </Alert>
    );
  }
  return <ProviderButton provider={login} returnTo={returnTo} />;
}

function ProviderButton({ provider, returnTo }: { provider: LoginProvider; returnTo: string }) {
  const [leaving, setLeaving] = useState(false);
  // Back from the identity provider (the browser's Back button, a common way to cancel): clickable
  // again.
  useOnPageRestore(() => setLeaving(false));
  return (
    <Button
      size="lg"
      isPending={leaving}
      onPress={() => {
        setLeaving(true);
        const login = `${provider.loginUrl}${provider.loginUrl.includes('?') ? '&' : '?'}intent=login`;
        window.location.assign(providerLoginUrl(login, returnTo));
      }}
      className="w-full"
    >
      {leaving ? <Spinner data-icon="inline-start" /> : <KeyRoundIcon data-icon="inline-start" />}
      {provider.label}
    </Button>
  );
}
