import type { AuthProviders, LoginError } from '@slider/shared';
import { routes } from '@/lib/routes';
import { Icon } from '@/components/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Link } from '@/components/ui/link';
import { loginErrorCopy, loginPath, signupHintCopy } from '../lib/return-to';

export function LoginErrorBanner({ code }: { code: LoginError }) {
  const copy = loginErrorCopy(code);
  return (
    <Alert role="alert" variant="destructive">
      <Icon name="error" />
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.message}</AlertDescription>
    </Alert>
  );
}

/** Below the login card: how accounts come about in this instance's `SIGNUP` mode (BER-130). */
export function SignupHint({
  signup,
  mode,
  returnTo,
}: {
  signup: AuthProviders['signup'];
  mode: 'login' | 'register';
  returnTo: string;
}) {
  return (
    <div className="flex animate-fade-in flex-col items-center gap-1 px-2 text-center text-xs leading-4.5 text-balance text-fg-subtle">
      <p>{signupHintCopy(signup)}</p>
      {mode === 'register' && (
        <p>
          Schon ein Konto?{' '}
          <Link href={loginPath(returnTo)} className="font-medium text-fg-muted">
            Anmelden
          </Link>
        </p>
      )}
      <p className="mt-3">
        <Link href={routes.dataRequestForm()}>Kein Zugang mehr? Daten anfragen oder löschen</Link>
      </p>
    </div>
  );
}

