import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { appOfTarget, useCurrentApp, type AppId } from '@/lib/apps';
import { LoginErrorBanner } from './components/LoginBits';
import { LoginHero } from './components/LoginHero';
import { LoginOptions } from './components/LoginOptions';
import { isLoginError, providerLoginUrl, safeReturnTo } from './lib/return-to';
import { Spinner } from '@/components/ui/spinner';

/**
 * The title over the login: the slogan of the app it leads to (the website's line for it);
 * Sender's is its own, in English.
 */
const SLOGANS: Record<AppId, string> = {
  cloud: 'Dateien, die jeder wiederfindet.',
  sender: 'Conversations that matter.',
};

/**
 * `/login?returnTo=…&error=…` – accounts are the platform's: its login (OIDC) is the one way in.
 * The page goes straight there; after a sign-out (`?abgemeldet`) or a refusal – which would only
 * bounce back – it shows its one button. No card: the hero picture, the title and the button sit
 * straight on the dot grid, in a column a little narrower than the other standalone pages.
 */
export function Component() {
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get('returnTo'));
  const errorCode = searchParams.get('error');
  const me = useMe();
  const providers = useAuthProviders();
  // One account for every app: the page wears the one it leads to, else the one last open.
  const current = useCurrentApp();
  const app = appOfTarget(returnTo) ?? current;

  const platformLogin =
    !isLoginError(errorCode) && !searchParams.has('abgemeldet')
      ? providers.data?.providers.find((provider) => provider.id === 'oidc')
      : undefined;
  const signedIn = Boolean(me.data?.user);
  useEffect(() => {
    if (!platformLogin || signedIn || me.isPending) return;
    window.location.replace(providerLoginUrl(`${platformLogin.loginUrl}?intent=login`, returnTo));
  }, [platformLogin, signedIn, me.isPending, returnTo]);
  // Already signed in (or the dev login is on): straight on.
  if (signedIn) return <Navigate to={returnTo} replace />;

  return (
    <CenteredLayout app={app} docTitle="Anmelden | Slider">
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
              className="text-2xl leading-8 font-semibold tracking-tight text-balance text-foreground"
            >
              {SLOGANS[app]}
            </h1>
            <p className="text-sm leading-5 text-muted-foreground">
              Melde dich bei deinem Konto an.
            </p>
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
