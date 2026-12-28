import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { providerLoginUrl, safeReturnTo } from '@/lib/return-to';
import { CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { LoginErrorBanner } from './components/LoginBits';
import { LoginHero } from './components/LoginHero';
import { LoginOptions } from './components/LoginOptions';
import { isLoginError } from './lib/return-to';
import { Spinner } from '@/components/ui/spinner';
import { t } from '@/lib/i18n';

/** The title over the login: the app's slogan (the website's line for it). */
const SLOGAN = t('Dateien, die jeder wiederfindet.');

/**
 * `/login?returnTo=…&error=…` – accounts are the platform's: its login (OIDC) is the one way in.
 * The page goes straight there; after a sign-out (`?abgemeldet`) or a refusal – which would only
 * bounce back – it shows its one button. No card: the hero picture, the title and the button sit
 * straight on the page, in a column a little narrower than the other standalone pages.
 */
export function Component() {
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get('returnTo'));
  const errorCode = searchParams.get('error');
  const me = useMe();
  const providers = useAuthProviders();

  const platformLogin =
    !isLoginError(errorCode) && !searchParams.has('abgemeldet')
      ? providers.data?.providers.find((provider) => provider.id === 'oidc')
      : undefined;
  const signedIn = Boolean(me.data?.user);
  useEffect(() => {
    if (!platformLogin || signedIn || me.isPending) return;
    window.location.replace(providerLoginUrl(platformLogin.loginUrl, returnTo));
  }, [platformLogin, signedIn, me.isPending, returnTo]);
  // Already signed in (or the dev login is on): straight on.
  if (signedIn) return <Navigate to={returnTo} replace />;

  return (
    <CenteredLayout docTitle={t('Anmelden | Slider')}>
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-6">
        {isLoginError(errorCode) && <LoginErrorBanner code={errorCode} />}
        <section
          aria-labelledby="login-title"
          className="flex flex-col items-center gap-8 text-center"
        >
          <LoginHero className="w-full max-w-[320px]" />
          <div className="flex flex-col gap-2">
            <h1
              id="login-title"
              className="text-2xl font-semibold tracking-tight text-balance text-foreground"
            >
              {SLOGAN}
            </h1>
            <p className="text-sm text-muted-foreground">{t('Melde dich bei deinem Konto an.')}</p>
          </div>
          {providers.isPending || platformLogin ? (
            <Spinner />
          ) : providers.isError ? (
            <p className="text-sm text-destructive">{providers.error.message}</p>
          ) : (
            <LoginOptions config={providers.data} returnTo={returnTo} />
          )}
        </section>
      </div>
    </CenteredLayout>
  );
}
