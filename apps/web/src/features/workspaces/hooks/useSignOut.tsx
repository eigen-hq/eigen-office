import { useState, type ReactNode } from 'react';
import { routes } from '@/lib/routes';
import { desktopBridge } from '@/lib/desktop-bridge';
import { forgetOffline } from '@/lib/offline';
import {
  useAuthProviders,
  useCloudSignOut,
  useCloudStatus,
  useDesktopState,
  useLogout,
  useMe,
} from '@/lib/api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type MenuAction } from '@/components/action-menu';
import { LogOutIcon } from 'lucide-react';

/**
 * Signing out, as the account menu offers it – in the browser, in the desktop app's server pages
 * (the bridge) and in the desktop app itself (its Slider server). `actions` are the menu's
 * sign-out rows (the command panel shows them), `dialog` its questions – render it.
 */
export function useSignOut() {
  const { data: me } = useMe();
  const logout = useLogout();
  // The desktop app is one person on their own machine, no login of its own: „Anmelden“ and
  // „Abmelden“ there are about its Slider server (BER-201).
  const desktop = useAuthProviders().data?.desktop ?? false;
  // The server's pages inside the desktop app (online, BER-201): „Abmelden“ signs this computer
  // out – its session there ends with it, its copies go as on this computer's own pages.
  const bridge = desktop ? null : desktopBridge();
  const [confirmBridgeSignOut, setConfirmBridgeSignOut] = useState(false);
  const [bridgeSigningOut, setBridgeSigningOut] = useState(false);
  const [bridgeSignOutFailed, setBridgeSignOutFailed] = useState(false);
  const cloud = useCloudStatus(desktop);
  const cloudAccount = cloud.data?.account ?? null;
  const cloudSignOut = useCloudSignOut();
  const [confirmCloudSignOut, setConfirmCloudSignOut] = useState(false);
  const desktopState = useDesktopState();

  const leave = () =>
    logout.mutate(undefined, {
      onSuccess: (redirectTo) => window.location.assign(redirectTo ?? routes.login()),
    });
  const signOutHere = () => {
    if (logout.isPending) return;
    leave();
  };
  /** „Abmelden“ – in the desktop app's server pages after its question. `asking`: just before it opens. */
  const signOutAll = (asking?: () => void) => {
    if (!bridge) return signOutHere();
    asking?.();
    setBridgeSignOutFailed(false);
    setConfirmBridgeSignOut(true);
  };
  const askCloudSignOut = () => setConfirmCloudSignOut(true);

  const actions: MenuAction[] = !me?.user
    ? []
    : desktop
      ? cloudAccount
        ? [{ key: 'sign-out', label: 'Abmelden', icon: <LogOutIcon />, onSelect: askCloudSignOut }]
        : []
      : [
          {
            key: 'sign-out',
            label: 'Abmelden',
            icon: <LogOutIcon />,
            onSelect: () => signOutAll(),
          },
        ];

  const dialog: ReactNode = (
    <>
      {confirmCloudSignOut && cloud.data && (
        <ConfirmDialog
          title="Abmelden?"
          description={`Die Workspaces des Kontos verschwinden von diesem Computer und bleiben auf ${
            new URL(cloud.data.server).host
          }. Was hier erstellt wurde, bleibt hier.`}
          confirmLabel="Abmelden"
          confirmIcon={LogOutIcon}
          pending={cloudSignOut.isPending}
          error={cloudSignOut.error?.message}
          onClose={() => {
            cloudSignOut.reset();
            setConfirmCloudSignOut(false);
          }}
          onConfirm={() =>
            cloudSignOut.mutate(undefined, { onSuccess: () => setConfirmCloudSignOut(false) })
          }
        />
      )}
      {confirmBridgeSignOut && bridge && (
        <ConfirmDialog
          title="Abmelden?"
          description={`Die Workspaces ${
            desktopState?.account?.email ? `von ${desktopState.account.email}` : 'des Kontos'
          } verschwinden von diesem Computer und bleiben auf ${window.location.host}. Was hier erstellt wurde, bleibt hier.`}
          confirmLabel="Abmelden"
          confirmIcon={LogOutIcon}
          pending={bridgeSigningOut}
          error={
            bridgeSignOutFailed ? 'Abmelden hat nicht geklappt. Bitte erneut versuchen.' : undefined
          }
          onClose={() => setConfirmBridgeSignOut(false)}
          onConfirm={() => {
            setBridgeSigningOut(true);
            setBridgeSignOutFailed(false);
            // What this browser session kept for the account (stored answers, the edits not sent)
            // goes first, as on signing out in the browser – the app then moves the tabs to this
            // computer's pages, this one with them.
            // Every account of the app's pages signs out (`desktop:signOut`), their drafts too.
            void forgetOffline('everyone')
              .then(() => bridge.signOut())
              .then(
                (done) => setBridgeSignOutFailed(!done),
                () => setBridgeSignOutFailed(true),
              )
              .finally(() => setBridgeSigningOut(false));
          }}
        />
      )}
    </>
  );

  return {
    actions,
    dialog,
    desktop,
    bridge,
    cloud,
    cloudAccount,
    signOutAll,
    askCloudSignOut,
    /** Signing out. */
    busy: logout.isPending,
    logoutFailed: logout.isError,
    /** Signing out failed where no question stands to say it. */
    failed: logout.isError ? 'Abmelden hat nicht geklappt. Bitte erneut versuchen.' : null,
  };
}
