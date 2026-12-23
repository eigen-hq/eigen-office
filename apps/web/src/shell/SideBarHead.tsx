import { useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { SuiteLogo } from '@/features/cloud';
import { desktopApp, useCurrentApp } from '@/lib/apps';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import {
  AccountButton,
  AccountPanel,
  useActiveWorkspace,
  WorkspaceButton,
  WorkspacePanel,
} from '@/features/workspaces';
import { useSettingsPanel } from '@/lib/settings-panel';
import { cn } from '@/lib/utils';
import { GlideInBar } from '@/components/motion';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AppLogo } from './AppHeader';
import { PreferencesPanel } from './PreferencesPanel';
import { SideBarFoldButton, sideBarEdge, useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { GearSixIcon } from '@phosphor-icons/react';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app at its top,
 * at its foot the settings, the workspace and one's profile.
 * No AI panel beside their pages (the user: „KI-Seitenmenüs … einfach mal allgemein weg“). The
 * page beside keeps its rows level with the bar's: its title with the app's, its path with the
 * fold button's, its toolbar with „Aktuell“ (`CloudPage`).
 */

/**
 * Where the side bar is a panel over the page and the header stays (`CloudLayout`): below md, as
 * shadcn's sidebar (`useIsMobile`, 768px), on a touch screen – a computer keeps the bar beside
 * however narrow its window. The classes' `bar-over:` / `bar-beside:` (index.css).
 */
export const NARROW_QUERY = '(max-width: 767px) and (pointer: coarse)';

/** Whether the header's things stand in the side bar: Cloud or Sender, wide. */
export function useHeadInBar() {
  const location = useLocation();
  const workspace = useActiveWorkspace();
  const narrow = useMediaQuery(NARROW_QUERY);
  if (narrow || !workspace) return false;
  return (
    location.pathname.startsWith(routes.cloudApp(workspace.id)) ||
    location.pathname.startsWith(routes.messages(workspace.id))
  );
}

/**
 * The bar's first row: the app, its whole width; folded its mark – shadcn's sidebar menu button
 * as every row, its mark on the rows' icons' axis, open and folded. A press turns the bar to the
 * apps (`SideBarApps`) and on again.
 */
export function SideBarHead({
  apps,
  onApps,
}: {
  /** The apps shown in the bar's place (`SideBarApps`). */
  apps?: boolean;
  /** The logo turns the bar to the apps and back – no menu (the user, 2026-12-21). */
  onApps?: () => void;
}) {
  const folded = useSideBarFolded();
  const app = useCurrentApp();
  return (
    <div className={cn('flex h-8 shrink-0 items-center', folded && 'bar-beside:w-8', sideBarEdge)}>
      {onApps && !desktopApp ? (
        <SidebarMenuButton
          aria-label="Apps"
          aria-expanded={!!apps}
          onPress={onApps}
          // No ground under the pointer, only its cursor (the user, 2026-12-22).
          className={cn(
            'hover:bg-transparent active:bg-transparent aria-expanded:hover:bg-transparent',
            folded ? 'w-8' : 'text-foreground',
          )}
        >
          <SuiteLogo app={app} folded={folded} />
        </SidebarMenuButton>
      ) : (
        <AppLogo folded={folded} row />
      )}
    </div>
  );
}

/**
 * The bar's foot: the settings, the workspace's picture (its menu) and one's own (the profile), in
 * this order open and folded – the settings first, the profile last (the user, 2026-12-22).
 * Open, they stand in the fold button's row, the settings beside it, the two pictures at the right
 * end – no arrow, no calendar. Folded, they always stand over the fold button as the bar's other
 * icons, no arrow either (the user, 2026-12-22). Each opens the side panel at the right
 * (`MenuPanel`), pressed again it closes; while it is open its button has the primary ground, as the
 * row of the page one is on (the user, 2026-12-22). Folding, they glide from the row to the column
 * and back with the bar (`GlideInBar`, the user, 2026-12-23) – the same buttons in both.
 */
export function SideBarFoot({
  folded,
  onFold,
}: {
  /** As set, not as it looks (`useSideBarFolded`): its icons go as the bar starts to glide. */
  folded: boolean;
  /** The fold button, at the very bottom: open and folded in the same place. */
  onFold?: ((folded: boolean) => void) | undefined;
}) {
  const workspace = useActiveWorkspace();
  const preferences = useSettingsPanel('preferences');
  const workspaces = useSettingsPanel('workspace');
  const account = useSettingsPanel('account');
  if (!workspace) return null;
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8">
      <div className={cn('flex gap-1', folded && 'flex-col')}>
        {onFold && (
          // `transition-none`: „Bewegung reduzieren“ (index.css) eases every property for a moment –
          // `order` too, the button stood at the row's end for a frame.
          <span className={cn('flex transition-none', folded && 'order-last')}>
            <SideBarFoldButton folded={folded} onFold={onFold} />
          </span>
        )}
        <GlideInBar folded={folded}>
          <Button
            aria-label="Einstellungen"
            size="icon"
            variant={preferences.button.open ? 'default' : 'ghost'}
            // The bar open, beside the fold button: grey as it.
            className={cn(!folded && !preferences.button.open && 'text-muted-foreground')}
            aria-expanded={preferences.button.open}
            onPress={preferences.button.onPress}
          >
            <GearSixIcon />
          </Button>
        </GlideInBar>
        <span className={cn('flex shrink-0 gap-1', folded ? 'flex-col' : 'ml-auto')}>
          <GlideInBar folded={folded}>
            <WorkspaceButton row="foot" {...workspaces.button} />
          </GlideInBar>
          <GlideInBar folded={folded}>
            <AccountButton row="folded" {...account.button} />
          </GlideInBar>
        </span>
      </div>
      <AccountPanel row="folded" {...account.panel} />
      <WorkspacePanel row="foot" {...workspaces.panel} />
      <PreferencesPanel {...preferences.panel} />
    </div>
  );
}
