import { useState } from 'react';
import { useSignOutAccount, useSwitchAccount } from '@/lib/api';
import { desktopBridge } from '@/lib/desktop-bridge';
import { routes } from '@/lib/routes';

/** Accounts kept beside the one in use, as the server does (`auth/session.ts`). */
export const MAX_OTHER_ACCOUNTS = 4;

/** Switching to another account signed in on this browser, or signing in to one more. */
export function useAccountSwitch(): {
  switchTo: (userId: string, path?: string) => void;
  /** `returnTo`: where the browser goes once signed in (not in the desktop app). */
  addAccount: (returnTo?: string) => void;
  /** Signs the account in use out; another one signed in here takes over. */
  signOut: () => void;
  busy: boolean;
  error: string | null;
} {
  const switchAccount = useSwitchAccount();
  const signOutAccount = useSignOutAccount();
  const [leaving, setLeaving] = useState(false);
  const pending = switchAccount.isPending || signOutAccount.isPending;
  const failed = switchAccount.error ?? signOutAccount.error;

  const guarded = (go: () => void) => {
    if (leaving || pending) return;
    go();
  };

  const switchTo = (userId: string, path = '/') =>
    guarded(() => switchAccount.mutate(userId, { onSuccess: () => window.location.assign(path) }));
  const addAccount = (returnTo?: string) =>
    guarded(() => {
      // In the desktop app the browser signs in (it knows the person's accounts, and logins
      // like Google's refuse an app's window); the app then loads its pages as the new account.
      const bridge = desktopBridge();
      if (bridge?.addAccount) return void bridge.addAccount();
      // What the browser keeps of this account stays until another one is signed in
      // (`pageIsFor`): „Abbrechen“ there loses nothing.
      setLeaving(true);
      window.location.assign(routes.addAccount(returnTo));
    });
  const signOut = () =>
    guarded(() =>
      signOutAccount.mutate(undefined, {
        onSuccess: (redirectTo) => window.location.assign(redirectTo ?? '/'),
      }),
    );

  return {
    switchTo,
    addAccount,
    signOut,
    busy: leaving || pending,
    error: failed?.message ?? null,
  };
}
