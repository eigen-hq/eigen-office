import { type ReactNode, useEffect, useState } from 'react';
import { Menu } from 'react-aria-components';
import type { CloudSync } from '@slider/shared';
import { useNavigate } from 'react-router';
import { takeAccountNotice } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { NOTIFY_ABOUT, askToNotify, useNotifyPrefs } from '@/lib/notify-prefs';
import { useMe, useStartCloudSignIn } from '@/lib/api';
import { type ThemePreference, useThemePreference } from '@/lib/theme';
import { type Segment, SegmentedControl } from '@/components/segmented-control';
import { useSignOut } from '../hooks/useSignOut';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { atLeast } from '../lib/roles';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { FieldError } from '@/components/ui/field';
import { showToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import { Spinner } from '@/components/ui/spinner';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { InlineButton } from '@/components/ui/link';
import {
  IconBell,
  IconDeviceDesktop,
  IconLogout,
  IconMoon,
  IconSettings,
  IconSun,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';

const THEMES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: IconSun },
  { value: 'system', label: 'System', icon: IconDeviceDesktop },
  { value: 'dark', label: 'Dunkel', icon: IconMoon },
];

/**
 * Header avatar with the account menu: who is signed in, "Konto & Anmeldung", "Papierkorb" (Cloud's, of the workspace one is in – for who has files of
 * their own), "Einstellungen" (its own page, kept apart from the account) – the other Eigen Offices
 * are the header's workspace menu (`WorkspaceMenu`) –, at the foot the theme and sign out – and
 * once, until dismissed, a nudge to turn on notifications. Nothing more for Cloud's first release: no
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
  const [theme, setTheme] = useThemePreference();
  const notify = useNotifyPrefs();
  const workspace = useActiveWorkspace();
  // As Cloud gives own files (and so something to delete): members and admins.
  const trash =
    workspace && !workspace.blocked && atLeast(workspace.role, 'member') ? workspace : null;
  // On another account than this browser was on before: said once, whoever changed it.
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const email = me?.user?.email;
  useEffect(() => {
    if (email && takeAccountNotice()) showToast(`Angemeldet als ${email}`);
  }, [email]);
  if (!me) return null;
  const user = me.user;
  if (!user) return <UserAvatar author={me.viewer.author} size="default" ring />;
  // Notifications not asked for yet in this browser – until „Später“ (✕) or an answer.
  const notifyHint = notify.state === 'ask' && !notify.later;

  return (
    <div className="flex">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Konto: ${user.name}`}
        aria-expanded={open}
        onPress={() => setOpen(true)}
      >
        <UserAvatar author={me.viewer.author} size={row ? 'sm' : 'default'} ring={!row} />
      </Button>
      {/* shadcn's sheet at the right: Escape, a press beside it and its ✕ close it. */}
      <Sheet isOpen={open} onOpenChange={setOpen}>
        <SheetHeader>
          <div className="flex items-center gap-3">
            <UserAvatar author={me.viewer.author} nativeTitle={false} />
            <div className="flex min-w-0 flex-1 flex-col">
              <SheetTitle className="truncate">{cloudAccount?.name ?? user.name}</SheetTitle>
              <SheetDescription className="truncate">
                {!desktop
                  ? user.email
                  : cloudAccount
                    ? (cloudAccount.email ?? new URL(cloud.data!.server).host)
                    : 'Nicht angemeldet'}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2">
          {notifyHint && (
            // Allowed at a click only – the browser asks; once answered the card goes.
            <AccountHint
              mark={<IconBell />}
              title="Nichts verpassen"
              detail="Benachrichtigungen einschalten"
              about={NOTIFY_ABOUT}
              onPick={() => void askToNotify()}
              onDismiss={() => notify.setLater(true)}
            />
          )}
          {/* A line only between groups – none under the header with nothing above it. */}
          {notifyHint && <DropdownMenuSeparator />}
          {/* Where to go from here: a menu in place (↑ ↓ move, ↵ goes). */}
          <Menu
            className="outline-hidden"
            aria-label="Konto"
            onAction={(key) => {
              close();
              if (key === 'account') void navigate(routes.account());
              else if (key === 'trash' && trash) void navigate(routes.cloudTrash(trash.id));
              else if (key === 'preferences') void navigate(routes.preferences());
            }}
          >
            <DropdownMenuItem id="account" textValue="Konto & Anmeldung">
              <IconUser />
              Konto & Anmeldung
            </DropdownMenuItem>
            {trash && (
              <DropdownMenuItem id="trash" textValue="Papierkorb">
                <IconTrash />
                Papierkorb
              </DropdownMenuItem>
            )}
            <DropdownMenuItem id="preferences" textValue="Einstellungen">
              <IconSettings />
              Einstellungen
            </DropdownMenuItem>
          </Menu>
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
                        <IconLogout />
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
                      <IconUser />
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
                    {signingOut ? <Spinner /> : <IconLogout />}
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
      </Sheet>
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
 * A nudge at the panel's top (notifications): a card of its own, set in from the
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
    <Alert data-account-hint title={about}>
      {mark}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <InlineButton onPress={onPick}>{detail}</InlineButton>
      </AlertDescription>
      <AlertAction>
        <Button
          aria-label="Hinweis ausblenden"
          size="icon"
          onPress={(event) => {
            // The focused button goes away with the hint: the focus moves on to the next item
            // instead of dropping to <body>.
            const hint = event.target.closest('[data-account-hint]');
            const next = [
              ...(hint?.parentElement?.querySelectorAll<HTMLElement>(
                'a[href], button, [role="menuitem"]',
              ) ?? []),
            ].find((element) => !hint?.contains(element));
            next?.focus();
            onDismiss();
          }}
          variant="ghost"
          title="Hinweis ausblenden"
        >
          <IconX />
        </Button>
      </AlertAction>
    </Alert>
  );
}
