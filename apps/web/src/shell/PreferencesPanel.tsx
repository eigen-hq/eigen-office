import { MenuPanel } from '@/components/menu-panel';
import { SettingAction } from '@/components/settings';
import { FieldError } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useSignOut, useWorkspaceTab } from '@/features/workspaces';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { useLinkedMailAccounts, useMailSync, useMe, useMePicture } from '@/lib/api';
import { usePreferenceTab } from '@/lib/settings-panel';
import { SignOutIcon } from '@phosphor-icons/react';
import type { CloudSync } from '@slider/shared';
import { t } from '@/lib/i18n';

const load = () =>
  import('@/features/account/components/PreferenceRows').then((module) => module.PreferenceRows);

/**
 * „Einstellungen“ beside the page one is on – there is no page of them (the user, 2026-12-22) –,
 * one's own account in it as its first tab, „Profil“, whose last rows sign out (the user,
 * 2026-12-27; before: a panel „Konto“), and the workspace as another. Its code and answers are fetched as the side bar comes
 * (`usePanelContent`). In the desktop app signing out asks first: the panel closes for that, so the
 * question stands here, beside it.
 */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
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
  const [tab] = usePreferenceTab();
  const workspace = useWorkspaceTab(open, onClose);
  const sync = useMailSync(open);
  const picture = useMePicture(open);
  const linked = useLinkedMailAccounts(open);
  const { Content, panel } = usePanelContent(
    open,
    load,
    ![sync, picture, linked].some(awaited) &&
      !(desktop && awaited(cloud)) &&
      // On its tab all of it; on another it comes along, its tab there from the start.
      (!workspace.there || (tab === 'workspace' ? workspace.ready : workspace.rows !== null)),
  );
  const user = me?.user;
  if (!user) return null;
  const trouble = desktop && cloudAccount ? syncTrouble(cloud.data?.sync ?? null) : null;

  return (
    <>
      <MenuPanel {...panel} onClose={onClose} title={t('Einstellungen')}>
        {Content && (
          <Content
            name={cloudAccount?.name ?? user.name}
            detail={
              !desktop
                ? user.email
                : cloudAccount
                  ? (cloudAccount.email ?? new URL(cloud.data!.server).host)
                  : t('Nicht angemeldet')
            }
            workspace={workspace.rows}
            signOut={
              // In the app signed out, „Anmelden“ is among the rows.
              (!desktop || cloudAccount) && (
                <>
                  <SettingAction
                    words={t('Abmelden')}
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
                    {t('Abmelden')}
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
  if (sync?.state === 'offline') return t('Offline, Änderungen warten');
  if (sync?.state === 'error') return sync.message ?? t('Synchronisieren hat nicht geklappt');
  return null;
}
