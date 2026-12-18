import type { AuthProviders, LoginIdentity, SignOutResult } from '@slider/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, onAccountChanged } from '../api-client';
import { forgetOffline } from '../offline';
import { workspaceKeys } from './keys';

// ── Login ───────────────────────────────────────────────────────────────────

export const useAuthProviders = () =>
  useQuery({
    queryKey: workspaceKeys.providers,
    queryFn: () => api.get<AuthProviders>('/auth/providers'),
    staleTime: Infinity,
  });

// ── Account: connected logins ───────────────────────────────────────────────

export const useIdentities = () =>
  useQuery({
    queryKey: workspaceKeys.identities,
    queryFn: () => api.get<LoginIdentity[]>('/me/identities'),
  });

// ── Account changes in other tabs ───────────────────────────────────────────

/**
 * Tabs of this browser hear here that another tab changed the account. One object per tab: what
 * it posts reaches the other tabs, never itself.
 */
let accountChannel: BroadcastChannel | null | undefined;
const channel = () =>
  (accountChannel ??=
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('slider-account'));

/** Tells the other tabs that this browser's account changed. */
function announceAccountChange(): void {
  channel()?.postMessage('changed');
}

/** Another tab changed the account: this one starts over on the start page, in the new one. */
export function followAccountSwitches(): void {
  const listening = channel();
  if (listening) listening.onmessage = () => window.location.assign('/');
  // Signed in as another account on a fresh page (no switch announced it): the tabs still open
  // for the first one start over too.
  onAccountChanged(announceAccountChange);
}

/**
 * Signs out; what the browser kept of the account for offline goes with it. The caller then loads
 * the login page fresh, which also drops every cached response.
 */
export const useLogout = () =>
  useMutation({
    mutationFn: async () => {
      const result = await api.post<SignOutResult>('/auth/logout');
      // Every account signed in here is signed out.
      await forgetOffline('everyone');
      announceAccountChange();
      // Accounts run by the login provider: sign out there too (else its login signs back in).
      return result?.redirectTo ?? null;
    },
  });
