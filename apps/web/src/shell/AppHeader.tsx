import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { AppLogo } from '@/features/cloud';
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

/** The app's logo in the header: to the workspace's start, without one open to `logoLink`. */
function HeaderLogo({ logoLink }: { logoLink: NonNullable<AppHeaderProps['logoLink']> }) {
  const location = useLocation();
  const workspace = useActiveWorkspace();
  const home = workspace
    ? { to: routes.cloud(workspace.id), label: 'Workspace | Start' }
    : logoLink;
  // On a phone only its mark.
  const word = 'max-sm:[&>span]:hidden';
  function onLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    // Already where the logo leads: don't reload the page (it flickers).
    if (location.pathname === home.to && !location.search) event.preventDefault();
  }
  return (
    <Link
      to={home.to}
      aria-label={home.label}
      onClick={onLogoClick}
      className="flex h-9 shrink-0 items-center"
    >
      {workspace ? <AppLogo className={word} /> : <Logo className={word} />}
    </Link>
  );
}

/**
 * Top bar where a page has no side bar and no bar at the lower edge (a blocked workspace's; Cloud
 * has none, `useHeadInBar`): logo, workspace switcher and who else of it is online left, page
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
        {/* The mark stands on the axis of the side bar's icons (16px in, the header's padding as
          the bar's and its row's), open or folded. */}
        <HeaderLogo logoLink={logoLink} />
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
