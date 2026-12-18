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
import { type Segment, SegmentedControl } from '@/components/segmented-control';
import { SidePanel, SidePanelHeader } from '@/components/side-panel';
import { Icon } from '@/components/icon';
import { PasskeyMark } from '@/components/brand/passkey-mark';
import { MAX_OTHER_ACCOUNTS } from '../hooks/useAccountSwitch';
import { useSignOut } from '../hooks/useSignOut';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { atLeast } from '../lib/roles';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { showToast } from '@/components/ui/sonner';
import { PopoverScope } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { UserAvatar } from '@/components/user-avatar';
import { Spinner } from '@/components/ui/spinner';
import { Separator } from '@/components/ui/separator';

const THEMES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: 'lightMode' },
  { value: 'system', label: 'System', icon: 'desktopWindows' },
  { value: 'dark', label: 'Dunkel', icon: 'darkMode' },
];

/**
 * Header avatar with the account menu: who is signed in, the other accounts of this browser,
 * "Konto & Anmeldung", "Papierkorb" (Cloud's, of the workspace one is in – for who has files of
 * their own), "Einstellungen" (its own page, kept apart from the account) – the other Eigen Offices
 * are the header's workspace menu (`WorkspaceMenu`) –, at the foot the theme and sign out – and
 * once, until dismissed, a nudge to add a passkey. Nothing more for Cloud's first release: no
 * „Nutzung“, „Verbindungen“, „Dashboard“ or workspace settings here (the user, 2026-12-16). Signing out waits a moment for edits still on their
 * way; any left unsent would go with it, so it asks first. Logins and connections live on "Konto & Anmeldung".
 * It opens as the side panel at the right (`SidePanel`, a bottom sheet on phones), signing out at
 * its foot.
 */
export function AccountMenu({
  row = null,
}: {
  /** At a side bar's foot (Cloud, Sender – no header): the avatar alone, a row's size. */
  row?: 'folded' | null;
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
  const {
    open,
    close: shut,
    wrapperRef,
    triggerRef,
    panelRef,
    panelId,
    triggerProps,
    popover,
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
  if (!user) return <UserAvatar author={me.viewer.author} size={32} ring />;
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
  const accountsList = accountsShown && (others.length > 0 || addable || Boolean(accountError));

  return (
    <div ref={wrapperRef} className="flex">
      <Button
        variant="ghost"
        aria-label={`Konto: ${user.name}`}
        {...triggerProps}
        className={row ? 'size-9 rounded-chip px-0' : 'h-auto rounded-[8px] p-0'}
      >
        <UserAvatar author={me.viewer.author} size={row ? 24 : 32} ring={!row} />
      </Button>
      {/* On <body>: the header's glass would hold a `fixed` panel inside it. */}
      {open &&
        createPortal(
          // Escape and a press beside it close it, the focus goes round in it and back (React
          // Aria). `data-floating-menu`: opened from inside another popover (the folded side
          // bar's foot), a press in it must not close that one.
          <PopoverScope popover={popover}>
            <SidePanel
              ref={panelRef}
              id={panelId}
              aria-labelledby={titleId}
              data-account-panel
              data-floating-menu
            >
              <SidePanelHeader gap="sm">
                <div className="flex items-center gap-3">
                  <UserAvatar author={me.viewer.author} size={32} nativeTitle={false} />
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
                  <Button
                    aria-label="Schließen (Esc)"
                    size="icon"
                    onPress={close}
                    variant="ghost"
                    title="Schließen (Esc)"
                  >
                    <Icon name="close" />
                  </Button>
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
                    {hints && <Separator className="-mx-1 my-1" />}
                    {others.map((other) => (
                      // As a workspace's row: its own button over the right edge – here „Abmelden“.
                      <div key={other.user.id} className="group relative">
                        <Button
                          variant="ghost"
                          size="default"
                          title={`Zu ${other.user.name} wechseln`}
                          isDisabled={accounts.busy}
                          onPress={() => accounts.switchTo(other.user.id)}
                          className="w-full justify-start font-normal h-auto py-1.5 disabled:opacity-100 pr-10"
                        >
                          <UserAvatar
                            author={{ ...other.user, type: 'owner' }}
                            size={20}
                            nativeTitle={false}
                          />
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate">{other.user.name}</span>
                              <span className="truncate text-xs text-fg-subtle">
                                {other.user.email}
                              </span>
                            </span>
                          </span>
                        </Button>
                        {/* Not the desktop app's own account: that goes with its copies („Von allen
                        Konten abmelden“). */}
                        {other.user.email !== desktopState?.account?.email && (
                          <Button
                            aria-label={`${other.user.email} abmelden`}
                            variant="ghost"
                            size="icon-sm"
                            isDisabled={signOutOther.isPending}
                            onPress={() => signOutOther.mutate(other.user.id)}
                            title={`${other.user.email} abmelden`}
                            className="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2"
                          >
                            <Icon name="logout" />
                          </Button>
                        )}
                      </div>
                    ))}
                    {!addable ? null : others.length < MAX_OTHER_ACCOUNTS ? (
                      <Button
                        variant="ghost"
                        size="default"
                        isDisabled={accounts.busy}
                        onPress={() => {
                          // In the desktop app the browser comes to the front for it.
                          if (bridge) close();
                          accounts.addAccount();
                        }}
                        className="w-full justify-start font-normal"
                      >
                        <Icon name="personAdd" />
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          Weiteres Konto hinzufügen
                        </span>
                      </Button>
                    ) : (
                      // One more would push the oldest out unseen.
                      <p className="px-3 py-1.5 text-xs text-fg-subtle">
                        Mehr als fünf Konten gehen hier nicht. Melde zuerst eins ab.
                      </p>
                    )}
                    {accountError && (
                      <FieldError className="text-xs px-3 pt-0.5 pb-1.5">{accountError}</FieldError>
                    )}
                  </>
                )}
                {/* A line only between groups – none under the header with nothing above it. */}
                {(hints || accountsList) && <Separator className="-mx-1 my-1" />}
                <Button
                  variant="ghost"
                  size="default"
                  onPress={() => {
                    close();
                    void navigate(routes.account());
                  }}
                  className="w-full justify-start font-normal"
                >
                  <Icon name="person" />
                  <span className="flex min-w-0 flex-1 items-center gap-2">Konto & Anmeldung</span>
                </Button>
                {trash && (
                  <Button
                    variant="ghost"
                    size="default"
                    onPress={() => {
                      close();
                      void navigate(routes.cloudTrash(trash.id));
                    }}
                    className="w-full justify-start font-normal"
                  >
                    <Icon name="delete" />
                    <span className="flex min-w-0 flex-1 items-center gap-2">Papierkorb</span>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="default"
                  onPress={() => {
                    close();
                    void navigate(routes.preferences());
                  }}
                  className="w-full justify-start font-normal"
                >
                  <Icon name="settings" />
                  <span className="flex min-w-0 flex-1 items-center gap-2">Einstellungen</span>
                </Button>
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
                      <Separator className="-mx-1 my-1" />
                      {cloudAccount ? (
                        <>
                          {syncTrouble(cloud.data?.sync ?? null) && (
                            <p className="px-3 pt-0.5 pb-1.5 text-xs text-fg-subtle">
                              {syncTrouble(cloud.data?.sync ?? null)}
                            </p>
                          )}
                          <Button
                            variant="ghost"
                            size="default"
                            onPress={() => {
                              close();
                              askCloudSignOut();
                            }}
                            className="w-full justify-start font-normal"
                          >
                            <Icon name="logout" />
                            <span className="flex min-w-0 flex-1 items-center gap-2">Abmelden</span>
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="default"
                          onPress={() => startCloud.mutate(undefined, { onSuccess: close })}
                          className="w-full justify-start font-normal h-auto py-1.5"
                        >
                          <Icon name="person" />
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            {/* Where it goes: another server is picked on „Konto & Anmeldung“. */}
                            <span className="flex min-w-0 flex-col">
                              <span>Anmelden</span>
                              {cloud.data && (
                                <span className="truncate text-xs text-fg-subtle">
                                  {new URL(cloud.data.server).host}
                                </span>
                              )}
                            </span>
                          </span>
                        </Button>
                      )}
                      {startCloud.isError && (
                        <FieldError className="text-xs px-3 pt-0.5 pb-1.5">
                          {startCloud.error.message}
                        </FieldError>
                      )}
                    </>
                  )}
                  {!desktop && (
                    <>
                      <Separator className="-mx-1 my-1" />
                      {/* Only this account; the next one signed in here takes over. In the desktop app
                    its own account goes with its copies – „Von allen Konten abmelden“ there. */}
                      {signsOutOne && (
                        <Button
                          variant="ghost"
                          size="default"
                          isDisabled={accounts.busy}
                          onPress={accounts.signOut}
                          className="w-full justify-start font-normal"
                        >
                          <Icon name="logout" />
                          <span className="flex min-w-0 flex-1 items-center gap-2">Abmelden</span>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="default"
                        onPress={() => signOutAll(close)}
                        className="w-full justify-start font-normal"
                      >
                        {signingOut ? (
                          <Spinner className="size-[18px]" />
                        ) : (
                          <Icon name="logout" size={18} className="text-fg-subtle" />
                        )}
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          {/* Every account on this browser goes: a shared computer is left clean. */}
                          {allLabel}
                        </span>
                      </Button>
                      {logoutFailed && (
                        <FieldError className="text-xs px-3 pt-0.5 pb-1.5">
                          Abmelden hat nicht geklappt. Bitte erneut versuchen.
                        </FieldError>
                      )}
                    </>
                  )}
                </div>
              </div>
            </SidePanel>
          </PopoverScope>,
          document.body,
        )}
      {signOutDialog}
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
      <Button
        variant="ghost"
        onPress={onPick}
        className="h-auto min-w-0 flex-1 flex-col items-start gap-0 px-0 text-left font-normal whitespace-normal"
      >
        <span className="text-body font-medium text-fg">{title}</span>
        <span className="text-xs text-fg-subtle">{detail}</span>
      </Button>
      <Button
        aria-label="Hinweis ausblenden"
        size="icon"
        onPress={(event) => {
          // The focused button goes away with the hint: the focus moves on to the next item
          // instead of dropping to <body>.
          const hint = event.target.closest('[data-account-hint]');
          const next = [
            ...(hint?.parentElement?.querySelectorAll<HTMLElement>('a[href], button') ?? []),
          ].find((element) => !hint?.contains(element));
          next?.focus();
          onDismiss();
        }}
        variant="ghost"
        title="Hinweis ausblenden"
      >
        <Icon name="close" />
      </Button>
    </div>
  );
}
