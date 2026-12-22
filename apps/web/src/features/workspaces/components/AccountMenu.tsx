import { useEffect, useState } from 'react';
import { Menu } from 'react-aria-components';
import type { CloudSync } from '@slider/shared';
import { useNavigate } from 'react-router';
import { takeAccountNotice } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { useMe, useStartCloudSignIn } from '@/lib/api';
import { useSignOut } from '../hooks/useSignOut';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { MenuPanel } from '@/components/menu-panel';
import { FieldError } from '@/components/ui/field';
import { showToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import { Spinner } from '@/components/ui/spinner';
import { GearSixIcon, SignOutIcon, UserIcon } from '@phosphor-icons/react';

/**
 * The account's panel behind one's picture: who is signed in, „Konto & Anmeldung“, at the foot
 * signing out – no more (the user, 2026-12-22): the theme and the notifications are the settings'.
 * In the header (phones, the settings' own pages), where no settings button stands beside it, also
 * „Einstellungen“. No „Papierkorb“: it stands where the deleted things lay (the user,
 * 2026-12-22), the files' as a tab of „Dateien“. The other Eigen Offices are
 * the workspace menu's (`WorkspaceMenu`). Signing out waits a moment for edits still on their way;
 * any left unsent would go with it, so it asks first.
 */
export function AccountMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex">
      <AccountButton open={open} onPress={() => setOpen(!open)} />
      <AccountPanel open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/** Its button; apart from its panel where the bar moves it and the panel stays (`SideBarFoot`). */
export function AccountButton({
  row = null,
  open,
  onPress,
}: {
  /** At a side bar's foot (Cloud, Sender – no header): the avatar alone, a row's size. */
  row?: 'folded' | null;
  open: boolean;
  onPress: () => void;
}) {
  const { data: me } = useMe();
  if (!me) return null;
  if (!me.user) return <UserAvatar author={me.viewer.author} size="default" ring />;
  return (
    <Button
      variant={row && open ? 'default' : 'ghost'}
      size="icon"
      aria-label={`Konto: ${me.user.name}`}
      aria-expanded={open}
      onPress={onPress}
    >
      <UserAvatar author={me.viewer.author} size={row ? 'sm' : 'default'} ring={!row} />
    </Button>
  );
}

export function AccountPanel({
  row = null,
  open,
  onClose: close,
}: {
  row?: 'folded' | null;
  open: boolean;
  onClose: () => void;
}) {
  const { data: me } = useMe();
  const {
    dialog: signOutDialog,
    desktop,
    cloud,
    cloudAccount,
    signOutAll,
    askCloudSignOut,
    busy: signingOut,
    logoutFailed,
  } = useSignOut();
  const startCloud = useStartCloudSignIn();
  const navigate = useNavigate();
  // On another account than this browser was on before: said once, whoever changed it.
  const email = me?.user?.email;
  useEffect(() => {
    if (email && takeAccountNotice()) showToast(`Angemeldet als ${email}`);
  }, [email]);
  const user = me?.user;
  if (!user) return null;

  return (
    <>
      <MenuPanel
        open={open}
        onClose={close}
        mark={<UserAvatar author={me.viewer.author} nativeTitle={false} />}
        title={cloudAccount?.name ?? user.name}
        description={
          !desktop
            ? user.email
            : cloudAccount
              ? (cloudAccount.email ?? new URL(cloud.data!.server).host)
              : 'Nicht angemeldet'
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2">
          {/* Where to go from here: a menu in place (↑ ↓ move, ↵ goes). */}
          <Menu
            className="outline-hidden"
            aria-label="Konto"
            onAction={(key) => {
              close();
              if (key === 'account') void navigate(routes.account());
              else if (key === 'preferences') void navigate(routes.preferences());
            }}
          >
            <DropdownMenuItem id="account" textValue="Konto & Anmeldung">
              <UserIcon />
              Konto & Anmeldung
            </DropdownMenuItem>
            {!row && (
              <DropdownMenuItem id="preferences" textValue="Einstellungen">
                <GearSixIcon />
                Einstellungen
              </DropdownMenuItem>
            )}
          </Menu>
          {/* Signing out stands at the panel's foot (the user, 2026-12-16). */}
          <div className="mt-auto pt-2">
            {desktop && (
              <>
                <DropdownMenuSeparator />
                {cloudAccount ? (
                  <>
                    {syncTrouble(cloud.data?.sync ?? null) && (
                      <p className="px-3 pt-0.5 pb-1.5 text-xs text-muted-foreground">
                        {syncTrouble(cloud.data?.sync ?? null)}
                      </p>
                    )}
                    <Menu
                      className="outline-hidden"
                      aria-label="Abmelden"
                      onAction={() => {
                        close();
                        askCloudSignOut();
                      }}
                    >
                      <DropdownMenuItem id="out" textValue="Abmelden">
                        <SignOutIcon />
                        Abmelden
                      </DropdownMenuItem>
                    </Menu>
                  </>
                ) : (
                  <Menu
                    className="outline-hidden"
                    aria-label="Anmelden"
                    onAction={() => startCloud.mutate(undefined, { onSuccess: close })}
                  >
                    <DropdownMenuItem id="in" textValue="Anmelden">
                      <UserIcon />
                      {/* Where it goes: another server is picked on „Konto & Anmeldung“. */}
                      <span className="flex min-w-0 flex-col">
                        <span>Anmelden</span>
                        {cloud.data && (
                          <span className="truncate text-xs text-muted-foreground">
                            {new URL(cloud.data.server).host}
                          </span>
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Menu>
                )}
                {startCloud.isError && <FieldError>{startCloud.error.message}</FieldError>}
              </>
            )}
            {!desktop && (
              <>
                <DropdownMenuSeparator />
                <Menu
                  className="outline-hidden"
                  aria-label="Abmelden"
                  onAction={() => signOutAll(close)}
                >
                  <DropdownMenuItem id="out" textValue="Abmelden">
                    {signingOut ? <Spinner /> : <SignOutIcon />}
                    Abmelden
                  </DropdownMenuItem>
                </Menu>
                {logoutFailed && (
                  <FieldError>Abmelden hat nicht geklappt. Bitte erneut versuchen.</FieldError>
                )}
              </>
            )}
          </div>
        </div>
      </MenuPanel>
      {signOutDialog}
    </>
  );
}

/**
 * When bringing this machine and the account together is held up – offline, or refused. Else
 * nothing: it runs by itself every few seconds, online the pages are the server's anyway.
 */
function syncTrouble(sync: CloudSync | null): string | null {
  if (sync?.state === 'offline') return 'Offline, Änderungen warten';
  if (sync?.state === 'error') return sync.message ?? 'Synchronisieren hat nicht geklappt';
  return null;
}
