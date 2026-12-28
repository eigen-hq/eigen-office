import { useState } from 'react';
import type { AuthProviders, LoginProvider } from '@slider/shared';
import { useOnPageRestore } from '@/lib/page-restore';
import { providerLoginUrl } from '@/lib/return-to';
import { PRODUCT_COMPOUND } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { KeyIcon, WarningIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The platform's login button – or why there is nothing to sign in with. */
export function LoginOptions({ config, returnTo }: { config: AuthProviders; returnTo: string }) {
  const login = config.providers.find((provider) => provider.id === 'oidc');
  if (!login) {
    return (
      <Alert>
        <WarningIcon />
        <AlertTitle>{t('Anmeldung nicht eingerichtet')}</AlertTitle>
        <AlertDescription>
          {t(
            'Für diese {{product}}-Instanz ist keine Anmeldung eingerichtet. Das richtet die Plattform ein, auf der sie läuft.',
            { product: PRODUCT_COMPOUND },
          )}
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
        window.location.assign(providerLoginUrl(provider.loginUrl, returnTo));
      }}
      className="w-full"
    >
      {leaving ? <Spinner data-icon="inline-start" /> : <KeyIcon data-icon="inline-start" />}
      {provider.label}
    </Button>
  );
}
