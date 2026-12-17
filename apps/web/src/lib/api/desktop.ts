import {
  DESKTOP_SCHEMES,
  type DesktopApp,
  type CloudSignInStart,
  type CloudStatus,
  type DesktopCode,
} from '@slider/shared';
import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiRequest } from '../api-client';
import { desktopBridge } from '../desktop-bridge';

/*
 * The desktop app and its Slider server (BER-201). On the server: `/desktop-anmelden` asks for a
 * one-time code and hands it to the app. In the app: the local server's sign-in to that server.
 */

const cloudKey = ['desktop', 'cloud'] as const;

/** On the server: the code for the app, then back to it through its scheme (`slider://auth`). */
export async function handCodeToDesktop(
  challenge: string,
  state: string,
  app: DesktopApp = 'slider',
): Promise<string> {
  const { code } = await api.post<DesktopCode>('/auth/desktop/code', { challenge });
  return `${DESKTOP_SCHEMES[app]}://auth?${new URLSearchParams({ code, state }).toString()}`;
}

/**
 * In the app: the server it signs in to and the account, if signed in. Asked again when the
 * window comes back to the front – after signing in in the browser – and every few seconds while
 * signed in: the account's decks and workspaces are kept here as copies (BER-201), and when a
 * pass changed some, the lists are loaded again.
 */
export const useCloudStatus = (enabled: boolean) => {
  const client = useQueryClient();
  const seen = useRef<string | null | undefined>(undefined);
  const query = useQuery({
    queryKey: cloudKey,
    queryFn: () => api.get<CloudStatus>('/desktop/cloud'),
    enabled,
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) => (q.state.data?.account ? 5_000 : false),
  });
  const changedAt = query.data?.sync?.changedAt ?? null;
  useEffect(() => {
    if (seen.current !== undefined && seen.current !== changedAt) {
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== cloudKey[0] });
    }
    seen.current = changedAt;
  }, [changedAt, client]);
  return query;
};

/**
 * „Anmelden“: opens the server's sign-in page in the system browser – the one signed in to last,
 * or `server`, a self-hosted one („Server ändern“, like Bitwarden).
 */
export const useStartCloudSignIn = () =>
  useMutation({
    mutationFn: (server?: string) =>
      api.post<CloudSignInStart>('/desktop/cloud/start', server ? { server } : undefined),
    // Another origin: the desktop app opens it in the browser, not in a tab.
    onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
  });

/** „Abmelden“: forgets the account here and ends its session on the server. */
export const useCloudSignOut = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<CloudStatus>('/desktop/cloud', { method: 'DELETE' }),
    onSuccess: (status) => {
      client.setQueryData(cloudKey, status);
      // The account's copies left this machine.
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== cloudKey[0] });
    },
  });
};

const bridgeKey = ['desktop', 'bridge'] as const;

/**
 * In the desktop app, on this computer's pages and the server's alike: what this computer adds
 * (`lib/desktop-bridge`). In the browser: `null`, nothing asked.
 */
export const useDesktopState = () => {
  const bridge = desktopBridge();
  return (
    useQuery({
      queryKey: bridgeKey,
      queryFn: () => bridge!.state(),
      enabled: bridge !== null,
      refetchOnWindowFocus: 'always',
      refetchInterval: 5_000,
    }).data ?? null
  );
};
