import { MenuPanel } from '@/components/menu-panel';
import { SettingAction } from '@/components/settings';
import { FieldError } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useActiveWorkspace, useSignOut, WorkspaceMark } from '@/features/workspaces';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { useLinkedMailAccounts, useMailSync, useMe, useMePicture } from '@/lib/api';
import { openSettings } from '@/lib/settings-panel';
import { SignOutIcon } from '@phosphor-icons/react';
import type { CloudSync } from '@slider/shared';

const load = () =>
  import('@/features/account/components/PreferenceRows').then((module) => module.PreferenceRows);

/**
 * „Einstellungen“ beside the page one is on – there is no page of them (the user, 2026-12-22) –,
 * one's own account in it as its first tab, „Profil“, whose last rows sign out (the user,
 * 2026-12-27; before: a panel „Konto“). Its code and answers are fetched as the side bar comes
 * (`usePanelContent`). In the desktop app signing out asks first: the panel closes for that, so the
 * question stands here, beside it.
 */
export function PreferencesPanel({
  open,
  onClose,
  workspaceWay = false,
}: {
  open: boolean;
  onClose: () => void;
  /** On a phone (`PlacesBar`), where the workspace has no button of its own: the way to it. */
  workspaceWay?: boolean;
}) {
  const { data: me } = useMe();
  const {
    dialog,
    desktop,
    cloud,
    cloudAccount,
    signOutAll,
    askCloudSignOut,
    busy: signingOut,
    failed,
  } = useSignOut();
  const workspace = useActiveWorkspace();
  const sync = useMailSync(open);
  const picture = useMePicture(open);
  const linked = useLinkedMailAccounts(open);
  const { Content, panel } = usePanelContent(
    open,
    load,
    ![sync, picture, linked].some(awaited) && !(desktop && awaited(cloud)),
  );
  const user = me?.user;
  if (!user) return null;
  const trouble = desktop && cloudAccount ? syncTrouble(cloud.data?.sync ?? null) : null;

  return (
    <>
      <MenuPanel {...panel} onClose={onClose} title="Einstellungen">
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
              workspaceWay &&
              workspace &&
              !desktop && (
                // It takes this one's place.
                <SettingAction
                  words="Workspace"
                  end={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} />}
                  onPress={() => openSettings('workspace')}
                >
                  Workspace
                </SettingAction>
              )
            }
            signOut={
              // In the app signed out, „Anmelden“ is among the rows.
              (!desktop || cloudAccount) && (
                <>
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
                        onClose();
                        askCloudSignOut();
                      } else signOutAll(onClose);
                    }}
                  >
                    Abmelden
                  </SettingAction>
                  {failed && <FieldError className="px-1">{failed}</FieldError>}
                </>
              )
            }
          />
        )}
      </MenuPanel>
      {dialog}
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
