import { useEffect, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { rememberApp, useCurrentApp, usePageApp } from '@/lib/apps';
import { AppLogo as AppWordMark, AppSwitcher, SuiteLogo } from '@/features/cloud';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { Logo } from '@/components/logo';
import { ToolbarSeparator } from '@/components/ui/toolbar';
import { PreferencesPanel } from './PreferencesPanel';
import { useSettingsPanel } from '@/lib/settings-panel';

interface AppHeaderProps {
  /** Next to the workspace switcher, e.g. the page's primary action. */
  leading?: ReactNode;
  actions?: ReactNode;
  /** Where the logo leads without a workspace open; the start page by default. */
  logoLink?: { to: string; label: string };
}

const HOME_LINK = { to: routes.home(), label: 'Startseite' };

/**
 * The app's logo with its menu of the apps (`AppSwitcher`) – in the header, and where Cloud and
 * Sender have no header (wide), at the top of their side bar (`SideBarHead`). Wherever it stands it
 * remembers the app one is in.
 */
export function AppLogo({
  logoLink = HOME_LINK,
  folded = false,
  row = false,
}: {
  logoLink?: AppHeaderProps['logoLink'];
  /** A folded side bar's: the mark alone, opening the menu. */
  folded?: boolean;
  /** An open side bar's first row: the whole width, opening the menu (`SideBarHead`). */
  row?: boolean;
}) {
  const location = useLocation();
  // The same header for every app of the account: in Cloud the logo is Eigen's mark and „Cloud“
  // and leads to its start; the chevron beside it switches between the apps.
  const app = useCurrentApp();
  // Pages between the apps keep the app one came from: remembered while in one.
  const pageApp = usePageApp();
  useEffect(() => {
    if (pageApp) rememberApp(pageApp);
  }, [pageApp]);
  const workspace = useActiveWorkspace();
  // Already where the logo leads: don't reload the page (it flickers).
  const atHome = location.pathname === logoLink.to && !location.search;
  const atCloudHome =
    app === 'cloud' && !!workspace && location.pathname === routes.cloud(workspace.id);
  // Sender's side bar is always beside its conversations: the logo has nowhere else to lead.
  const inSender = app === 'sender' && !!workspace;
  // At an app's start the logo has nowhere to lead: it opens the app menu instead, one button
  // with the chevron – like the workspace switcher beside it.
  const logoSwitches = folded || row || (!!workspace && (app === 'cloud' ? atCloudHome : inSender));
  // Folded only its mark; on a phone too.
  // In the side bar's row the name stays however narrow the window (it has the bar's width).
  const word = folded ? '[&>span]:hidden' : row ? '' : 'max-sm:[&>span]:hidden';
  function onLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    if (atHome) event.preventDefault();
  }

  return (
    <AppSwitcher
      workspaceId={workspace?.id ?? null}
      compact={folded}
      row={row && !folded}
      link={
        logoSwitches ? undefined : app === 'cloud' && workspace ? (
          <Link
            to={routes.cloud(workspace.id)}
            aria-label="Workspace | Dateien"
            className="flex h-9 shrink-0 items-center"
          >
            <AppWordMark app="cloud" className={word} />
          </Link>
        ) : (
          <Link
            to={logoLink.to}
            aria-label={logoLink.label}
            onClick={onLogoClick}
            className="flex h-9 shrink-0 items-center"
          >
            <Logo className={word} />
          </Link>
        )
      }
      logo={
        !logoSwitches ? undefined : row || folded ? (
          <SuiteLogo app={app} folded={folded} />
        ) : (
          <AppWordMark app={app} className={word} />
        )
      }
    />
  );
}

/**
 * Top bar where a page has no side bar and no bar at the lower edge (a blocked workspace's; Cloud and
 * Sender have none, `useHeadInBar`): logo, workspace switcher and who else of it is online left, page
 * actions right, account menu behind them.
 */
export function AppHeader({ leading, actions, logoLink = HOME_LINK }: AppHeaderProps) {
  const preferences = useSettingsPanel('preferences');
  return (
    <header
      data-app-header
      // 60px: 12px above and below its 36px controls (`h-9`), as 16px at its sides. It steps aside for a
      // side panel (`w-panel`), which takes the whole height: 16 stay as at the window's edge.
      className="relative z-10 flex h-[60px] shrink-0 items-center justify-between gap-3 px-4 has-[[aria-expanded=true]]:z-30 sm:gap-6 beside-panel:pr-[calc(var(--spacing-panel)*(1-var(--panel-away,0))+1rem)]"
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {/* The mark stands on the axis of Cloud's and Sender's side bar icons (16px in, the
          header's padding as the bar's and its row's), open or folded: the logo never moves
          between the apps. */}
        <div className="flex shrink-0 items-center gap-0.5">
          <AppLogo logoLink={logoLink} />
        </div>
        <ToolbarSeparator className="max-sm:hidden" />
        {/* The workspace one is in, the others a click away (`WorkspaceMenu`). */}
        <WorkspaceMenu />
        {/* Who of the workspace is here right now: beside it, not beside one's own avatar. */}
        <OnlineMembers />
        {leading && <span className="ml-1 flex shrink-0 items-center">{leading}</span>}
      </div>
      <div className="flex items-center justify-end gap-3">
        {actions}
        <AccountMenu />
        {/* Its button is in the account's panel: no room for one here. */}
        <PreferencesPanel {...preferences.panel} />
      </div>
    </header>
  );
}
