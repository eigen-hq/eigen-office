import type { LoginError } from '@slider/shared';

/** Where the login page sends people after signing in, unless they came from somewhere. */
export const DEFAULT_LOGIN_RETURN_TO = '/';

/** `/login?error=…` (with `returnTo` unless it is the default). */
export function loginErrorPath(error: LoginError, returnTo?: string): string {
  const query = new URLSearchParams({ error });
  if (returnTo && returnTo !== DEFAULT_LOGIN_RETURN_TO) query.set('returnTo', returnTo);
  return `/login?${query.toString()}`;
}
