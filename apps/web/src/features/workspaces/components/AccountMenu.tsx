import { type ReactNode, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CloudSync } from '@slider/shared';
import { useNavigate } from 'react-router';
import { takeAccountNotice } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { NOTIFY_ABOUT, askToNotify, useNotifyPrefs } from '@/lib/notify-prefs';
import { dismissPasskeyHint, passkeyHintDismissed, passkeysSupported } from '@/lib/passkeys';
import {
  useAuthProviders,
  useMe,
  useSignOutOtherAccount,
  usePasskeys,
  useStartCloudSignIn,
} from '@/lib/api';
import { type ThemePreference, useThemePreference } from '@/lib/theme';
import {
  Avatar,
  cn,
  ErrorText,
  Icon,
  IconButton,
  MenuDivider,
  MenuItem,
  PasskeyMark,
  type Segment,
  SegmentedControl,
  SidePanel,
  SidePanelHeader,
  Spinner,
  Toast,
  usePopover,
  useToast,
} from '@/ui';
import { MAX_OTHER_ACCOUNTS } from '../hooks/useAccountSwitch';
import { useSignOut } from '../hooks/useSignOut';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { atLeast } from '../lib/roles';

const THEMES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: 'lightMode' },
  { value: 'system', label: 'System', icon: 'desktopWindows' },
  { value: 'dark', label: 'Dunkel', icon: 'darkMode' },
];

/**
 * Header avatar with the account menu: who is signed in, "Konto & Anmeldung", "Nutzung" (members,
 * presentations and storage of the workspaces), "Papierkorb" (Cloud's, of the workspace one is in – for who has
 * files of their own), "Einstellungen" (its own page, kept apart from the
 * account) – the other Eigen Offices are the header's workspace menu (`WorkspaceMenu`) –, then
 * under a line the workspace's: its settings and „Verbindungen“
 * of the workspace one is in, for the instance admin its „Dashboard“ (BER-167; eigen-platform
 * sets the instance up – the user, 2026-12-15), at the foot the theme and sign out – and once,
 * until dismissed, a nudge to add a passkey. Signing out waits a moment for edits still on their
 * way; any left unsent would go with it, so it asks first. Logins and connections live on "Konto & Anmeldung".
 * It opens as the side panel at the right (`SidePanel`, a bottom sheet on phones), signing out at
 * its foot.
 */
export function AccountMenu({
  row = null,
}: {
  /**
   * At a side bar's foot (Cloud, Sender – no header): as one of its rows, `open` with one's name
   * beside the avatar, `folded` the avatar alone in the icons' column.
   */
  row?: 'open' | 'folded' | null;
} = {}) {
  const { data: me } = useMe();
  const managed = useAuthProviders().data?.managed ?? false;
  const {
    dialog: signOutDialog,
    desktop,
    bridge,
    cloud,
    cloudAccount,
    others,
    accounts,
    desktopState,
    offlineAccount,
    signsOutOne,
    allLabel,
    signOutAll,
    askCloudSignOut,
    busy: signingOut,
    logoutFailed,
  } = useSignOut();
  const startCloud = useStartCloudSignIn();
  const navigate = useNavigate();
  const [hintWanted, setHintWanted] = useState(
    () => passkeysSupported() && !passkeyHintDismissed(),
  );
  // No passkeys where the login provider runs the accounts: its login is the only way in.
  const passkeys = usePasskeys(Boolean(me?.user) && hintWanted && !managed);
  const [theme, setTheme] = useThemePreference();
  const notify = useNotifyPrefs();
  const workspace = useActiveWorkspace();
  // As Cloud gives own files (and so something to delete): members and admins.
  const trash =
    workspace && !workspace.blocked && atLeast(workspace.role, 'member') ? workspace : null;
  // More accounts on this browser – and in the desktop app's server pages (`useSignOut`).
  const accountsShown = Boolean(me?.user) && !desktop;
  const signOutOther = useSignOutOtherAccount();
  // On another account than this browser was on before: said once, whoever changed it.
  const [toast, showToast] = useToast();
  const {
    open,
    close: shut,
    wrapperRef,
    triggerRef,
    panelRef,
    panelId,
    triggerProps,
  } = usePopover();
  const titleId = useId();
  // Focus back on the avatar before the panel (and its focused row) goes: a dialog a row opens
  // hands the focus back there when it closes.
  const close = () => {
    triggerRef.current?.focus();
    shut();
  };
  // The panel takes the keys (`SidePanel` is focusable): Tab goes on into its rows.
  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true });
  }, [open, panelRef]);
  const email = me?.user?.email;
  useEffect(() => {
    if (email && takeAccountNotice()) showToast(`Angemeldet als ${email}`);
  }, [email, showToast]);
  if (!me) return null;
  const user = me.user;
  if (!user) return <Avatar author={me.viewer.author} size={32} ring />;
  const passkeyHint = !desktop && !managed && hintWanted && passkeys.data?.length === 0;
  // Notifications not asked for yet in this browser – until „Später“ (✕) or an answer.
  const notifyHint = notify.state === 'ask' && !notify.later;
  const hints = passkeyHint || notifyHint;
  // Cloud's app (`window.cloudDesktop`) is one account's, as its place in the Finder: no second one
  // there. Nor where the login provider runs the accounts: its login would only bring back the one
  // signed in there.
  const addable = !((bridge && !bridge.addAccount) || window.cloudDesktop || managed);
  const accountError = accounts.error ?? signOutOther.error?.message;
  // The other accounts' group – only with something in it (a managed login has none to add).
  const accountsList =
    accountsShown &&
    (others.length > 0 || addable || Boolean(accountError) || Boolean(offlineAccount));

  return (
    <div ref={wrapperRef} className={cn('flex', row === 'open' && 'min-w-0 flex-1')}>
      <button
        type="button"
        aria-label={`Konto: ${user.name}`}
        {...triggerProps}
        className={
          row === 'open'
            ? 'flex h-9 w-full min-w-0 items-center gap-2.5 rounded-chip px-[7px] text-sm text-fg transition-colors hover:bg-hover aria-expanded:bg-hover'
            : row === 'folded'
              ? 'flex h-9 w-[38px] items-center justify-center rounded-chip transition-colors hover:bg-hover aria-expanded:bg-hover'
              : 'flex rounded-full transition-opacity hover:opacity-85'
        }
      >
        <Avatar author={me.viewer.author} size={row ? 24 : 32} ring={!row} />
        {row === 'open' && <span className="min-w-0 truncate">{user.name}</span>}
      </button>
      {/* On <body>: the header's glass would hold a `fixed` panel inside it. */}
      {open &&
        createPortal(
          // `data-floating-menu`: opened from inside another popover (the folded side bar's foot),
          // a press in it must not close that one – which would take this menu, and the press,
          // with it (`useDismiss`).
          <SidePanel
            ref={panelRef}
            id={panelId}
            aria-labelledby={titleId}
            data-account-panel
            data-floating-menu
          >
            <SidePanelHeader gap="sm">
              <div className="flex items-center gap-3">
                <Avatar author={me.viewer.author} size={32} nativeTitle={false} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <h2 id={titleId} className="truncate text-base font-semibold text-fg">
                    {cloudAccount?.name ?? user.name}
                  </h2>
                  <span className="truncate text-xs text-fg-subtle">
                    {!desktop
                      ? user.email
                      : cloudAccount
                        ? (cloudAccount.email ?? new URL(cloud.data!.server).host)
                        : 'Nicht angemeldet'}
                  </span>
                </div>
                <IconButton icon="close" label="Schließen (Esc)" size="sm" onClick={close} />
              </div>
            </SidePanelHeader>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2">
              {passkeyHint && (
                <AccountHint
                  mark={<PasskeyMark size={18} className="mt-0.5 text-fg-muted" />}
                  title="Schneller anmelden"
                  detail="Passkey hinzufügen"
                  onPick={() => {
                    close();
                    void navigate(routes.account());
                  }}
                  onDismiss={() => {
                    dismissPasskeyHint();
                    setHintWanted(false);
                  }}
                />
              )}
              {notifyHint && (
                // Allowed at a click only – the browser asks; once answered the card goes.
                <AccountHint
                  mark={<Icon name="notifications" size={18} className="mt-0.5 text-fg-muted" />}
                  title="Nichts verpassen"
                  detail="Benachrichtigungen einschalten"
                  about={NOTIFY_ABOUT}
                  onPick={() => void askToNotify()}
                  onDismiss={() => notify.setLater(true)}
                />
              )}
              {accountsList && (
                <>
                  {hints && <MenuDivider />}
                  {others.map((other) => (
                    // As a workspace's row: its own button over the right edge – here „Abmelden“.
                    <div key={other.user.id} className="group relative">
                      <MenuItem
                        size="md"
                        icon={
                          <Avatar
                            author={{ ...other.user, type: 'owner' }}
                            size={20}
                            nativeTitle={false}
                          />
                        }
                        title={`Zu ${other.user.name} wechseln`}
                        disabled={accounts.busy}
                        dimDisabled={false}
                        className="pr-10 group-hover:bg-hover"
                        onClick={() => accounts.switchTo(other.user.id)}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{other.user.name}</span>
                          <span className="truncate text-xs text-fg-subtle">
                            {other.user.email}
                          </span>
                        </span>
                      </MenuItem>
                      {/* Not the desktop app's own account: that goes with its copies („Von allen
                        Konten abmelden“). */}
                      {other.user.email !== desktopState?.account?.email && (
                        <IconButton
                          icon="logout"
                          label={`${other.user.email} abmelden`}
                          variant="subtle"
                          size="compact"
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                          disabled={signOutOther.isPending}
                          onClick={() => signOutOther.mutate(other.user.id)}
                        />
                      )}
                    </div>
                  ))}
                  {!addable ? null : others.length < MAX_OTHER_ACCOUNTS ? (
                    <MenuItem
                      size="md"
                      icon="personAdd"
                      disabled={accounts.busy}
                      onClick={() => {
                        // In the desktop app the browser comes to the front for it.
                        if (bridge) close();
                        accounts.addAccount();
                      }}
                    >
                      Weiteres Konto hinzufügen
                    </MenuItem>
                  ) : (
                    // One more would push the oldest out unseen.
                    <p className="px-3 py-1.5 text-xs text-fg-subtle">
                      Mehr als fünf Konten gehen hier nicht. Melde zuerst eins ab.
                    </p>
                  )}
                  {accountError && (
                    <ErrorText role="alert" size="xs" className="px-3 pt-0.5 pb-1.5">
                      {accountError}
                    </ErrorText>
                  )}
                  {offlineAccount && (
                    <p className="px-3 pt-0.5 pb-1.5 text-xs text-fg-subtle">
                      Offline verfügbar: nur Präsentationen von{' '}
                      {offlineAccount.email ?? offlineAccount.name}
                    </p>
                  )}
                </>
              )}
              {/* A line only between groups – none under the header with nothing above it. */}
              {(hints || accountsList) && <MenuDivider />}
              <MenuItem
                size="md"
                icon="person"
                onClick={() => {
                  close();
                  void navigate(routes.account());
                }}
              >
                Konto & Anmeldung
              </MenuItem>
              <MenuItem
                size="md"
                icon="cloud"
                onClick={() => {
                  close();
                  void navigate(routes.usage());
                }}
              >
                Nutzung
              </MenuItem>
              {trash && (
                <MenuItem
                  size="md"
                  icon="delete"
                  onClick={() => {
                    close();
                    void navigate(routes.cloudTrash(trash.id));
                  }}
                >
                  Papierkorb
                </MenuItem>
              )}
              <MenuItem
                size="md"
                icon="settings"
                onClick={() => {
                  close();
                  void navigate(routes.preferences());
                }}
              >
                Einstellungen
              </MenuItem>
              {(workspace || user.isInstanceAdmin) && (
                <>
                  <MenuDivider />
                  {workspace && (
                    <>
                      {/* In a side bar its foot has the gear beside the workspace's picture. */}
                      {!row && (
                        <MenuItem
                          size="md"
                          icon="manageAccounts"
                          onClick={() => {
                            close();
                            void navigate(routes.workspaceSettings(workspace.id));
                          }}
                        >
                          Workspace-Einstellungen
                        </MenuItem>
                      )}
                      <MenuItem
                        size="md"
                        icon="link"
                        onClick={() => {
                          close();
                          void navigate(routes.cloudConnections(workspace.id));
                        }}
                      >
                        Verbindungen
                      </MenuItem>
                    </>
                  )}
                  {user.isInstanceAdmin && (
                    <MenuItem
                      size="md"
                      icon="dashboard"
                      onClick={() => {
                        close();
                        void navigate(routes.instance());
                      }}
                    >
                      Dashboard
                    </MenuItem>
                  )}
                </>
              )}
              {/* The theme and signing out stand at the panel's foot (the user, 2026-12-16). */}
              <div className="mt-auto pt-2">
                <div className="px-2 pt-2 pb-1">
                  <SegmentedControl
                    label="Darstellung"
                    segments={THEMES}
                    value={theme}
                    onChange={setTheme}
                    fill
                  />
                </div>
                {desktop && (
                  <>
                    <MenuDivider />
                    {cloudAccount ? (
                      <>
                        {syncTrouble(cloud.data?.sync ?? null) && (
                          <p className="px-3 pt-0.5 pb-1.5 text-xs text-fg-subtle">
                            {syncTrouble(cloud.data?.sync ?? null)}
                          </p>
                        )}
                        <MenuItem
                          size="md"
                          icon="logout"
                          onClick={() => {
                            close();
                            askCloudSignOut();
                          }}
                        >
                          Abmelden
                        </MenuItem>
                      </>
                    ) : (
                      <MenuItem
                        size="md"
                        icon="person"
                        onClick={() => startCloud.mutate(undefined, { onSuccess: close })}
                      >
                        {/* Where it goes: another server is picked on „Konto & Anmeldung“. */}
                        <span className="flex min-w-0 flex-col">
                          <span>Anmelden</span>
                          {cloud.data && (
                            <span className="truncate text-xs text-fg-subtle">
                              {new URL(cloud.data.server).host}
                            </span>
                          )}
                        </span>
                      </MenuItem>
                    )}
                    {startCloud.isError && (
                      <ErrorText role="alert" size="xs" className="px-3 pt-0.5 pb-1.5">
                        {startCloud.error.message}
                      </ErrorText>
                    )}
                  </>
                )}
                {!desktop && (
                  <>
                    <MenuDivider />
                    {/* Only this account; the next one signed in here takes over. In the desktop app
                    its own account goes with its copies – „Von allen Konten abmelden“ there. */}
                    {signsOutOne && (
                      <MenuItem
                        size="md"
                        icon="logout"
                        disabled={accounts.busy}
                        onClick={accounts.signOut}
                      >
                        Abmelden
                      </MenuItem>
                    )}
                    <MenuItem
                      size="md"
                      icon={
                        signingOut ? (
                          <Spinner size={18} />
                        ) : (
                          <Icon name="logout" size={18} className="text-fg-subtle" />
                        )
                      }
                      onClick={() => signOutAll(close)}
                    >
                      {/* Every account on this browser goes: a shared computer is left clean. */}
                      {allLabel}
                    </MenuItem>
                    {logoutFailed && (
                      <ErrorText role="alert" size="xs" className="px-3 pt-0.5 pb-1.5">
                        Abmelden hat nicht geklappt. Bitte erneut versuchen.
                      </ErrorText>
                    )}
                  </>
                )}
              </div>
            </div>
          </SidePanel>,
          document.body,
        )}
      {signOutDialog}
      <Toast toast={toast} />
    </div>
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

/**
 * A nudge at the panel's top (a passkey, notifications): a card of its own, set in from the
 * panel's edge, its mark on the rows' icons; picked it does the thing, ✕ hides it.
 */
function AccountHint({
  mark,
  title,
  detail,
  about,
  onPick,
  onDismiss,
}: {
  mark: ReactNode;
  title: string;
  detail: string;
  about?: string;
  onPick: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      data-account-hint
      title={about}
      className="mb-1 flex items-start gap-2.5 rounded-control bg-surface-1 py-3 pr-2 pl-3"
    >
      {mark}
      <button
        type="button"
        className="group/hint flex min-w-0 flex-1 flex-col text-left"
        onClick={onPick}
      >
        <span className="text-body font-medium text-fg group-hover/hint:underline">{title}</span>
        <span className="text-xs text-fg-subtle">{detail}</span>
      </button>
      <IconButton
        icon="close"
        label="Hinweis ausblenden"
        size="sm"
        onClick={(event) => {
          // The focused button goes away with the hint: the focus moves on to the next item
          // instead of dropping to <body>.
          const hint = event.currentTarget.closest('[data-account-hint]');
          const next = [
            ...(hint?.parentElement?.querySelectorAll<HTMLElement>('a[href], button') ?? []),
          ].find((element) => !hint?.contains(element));
          next?.focus();
          onDismiss();
        }}
      />
    </div>
  );
}
