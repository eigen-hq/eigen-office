import { useEffect } from 'react';
import type { CloudSync } from '@slider/shared';
import { takeAccountNotice } from '@/lib/api-client';
import { openSettings, useSettingsPanel } from '@/lib/settings-panel';
import { useLinkedMailAccounts, useMe, useMePicture } from '@/lib/api';
import { useSignOut } from '../hooks/useSignOut';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { MenuPanel } from '@/components/menu-panel';
import { SettingAction } from '@/components/settings';
import { FieldError } from '@/components/ui/field';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { showToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import { Spinner } from '@/components/ui/spinner';
import { GearSixIcon, SignOutIcon } from '@phosphor-icons/react';

const load = () =>
  import('@/features/account/components/AccountRows').then((module) => module.AccountRows);

/**
 * The account's panel behind one's picture: who is signed in and all of „Konto“ in it, as
 * „Einstellungen“ in theirs (the user, 2026-12-22), its last row signing out – the theme and the
 * notifications are the settings'. On a phone (`PlacesBar`) and in the header, where no settings button
 * stands beside it, also the ways to „Einstellungen“ and „Workspace“ (the user, 2026-12-23). No page of its own (the user, 2026-12-22). No „Papierkorb“: it stands where the deleted things
 * lay (the user, 2026-12-22), the files' as a tab of „Dateien“. The other Eigen Offices are
 * the workspace menu's (`WorkspaceMenu`). Signing out waits a moment for edits still on their way;
 * any left unsent would go with it, so it asks first.
 */
export function AccountMenu() {
  const { button, panel } = useSettingsPanel('account');
  return (
    <div className="flex">
      <AccountButton {...button} />
      <AccountPanel {...panel} />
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
  const picture = useMePicture(open);
  const linked = useLinkedMailAccounts(open);
  const { Content, panel } = usePanelContent(open, load, !awaited(picture) && !awaited(linked));
  // On another account than this browser was on before: said once, whoever changed it.
  const email = me?.user?.email;
  useEffect(() => {
    if (email && takeAccountNotice()) showToast(`Angemeldet als ${email}`);
  }, [email]);
  const workspace = useActiveWorkspace();
  const user = me?.user;
  if (!user) return null;
  const trouble = desktop && cloudAccount ? syncTrouble(cloud.data?.sync ?? null) : null;

  return (
    <>
      <MenuPanel {...panel} onClose={close} title="Konto">
        {Content && (
          <Content
            name={cloudAccount?.name ?? user.name}
            detail={
              !desktop
                ? user.email
                : cloudAccount
                  ? (cloudAccount.email ?? new URL(cloud.data!.server).host)
                  : 'Nicht angemeldet'
            }
            lead={
              !row && (
                // Each takes this one's place.
                <div className="flex flex-col gap-1 empty:hidden">
                  <SettingAction
                    words="Einstellungen"
                    end={<GearSixIcon />}
                    onPress={() => openSettings('preferences')}
                  >
                    Einstellungen
                  </SettingAction>
                  {workspace && !desktop && (
                    <SettingAction
                      words="Workspace"
                      end={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} />}
                      onPress={() => openSettings('workspace')}
                    >
                      Workspace
                    </SettingAction>
                  )}
                </div>
              )
            }
          >
            {/* In the app signed out, „Anmelden“ is among the rows. */}
            {(!desktop || cloudAccount) && (
              <SettingAction
                words="Abmelden"
                end={
                  <>
                    {trouble}
                    {signingOut ? <Spinner /> : <SignOutIcon />}
                  </>
                }
                onPress={() => {
                  if (desktop) {
                    close();
                    askCloudSignOut();
                  } else signOutAll(close);
                }}
              >
                Abmelden
              </SettingAction>
            )}
            {logoutFailed && (
              <FieldError className="px-2">
                Abmelden hat nicht geklappt. Bitte erneut versuchen.
              </FieldError>
            )}
          </Content>
        )}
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
