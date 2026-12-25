import { useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { SuiteLogo } from '@/features/cloud';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import {
  AccountButton,
  AccountPanel,
  useActiveWorkspace,
  WorkspaceButton,
  WorkspacePanel,
} from '@/features/workspaces';
import { useSettingsPanel } from '@/lib/settings-panel';
import { ROW_MENU_CLASS, type useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { GlideInBar } from '@/components/motion';
import { PreferencesPanel } from './PreferencesPanel';
import { SideBarFoldButton, sideBarEdge, useSideBarFolded } from './SideBar';
import { useSideBarProfiles } from './useSideBarProfiles';
import { Button } from '@/components/ui/button';
import { GearSixIcon } from '@phosphor-icons/react';

/*
 * Cloud, wide, has no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in its side bar – the app at its top,
 * at its foot the settings, the workspace and one's profile.
 * No AI panel beside their pages (the user: „KI-Seitenmenüs … einfach mal allgemein weg“). The
 * page beside keeps its rows level with the bar's: its title with the app's, its path with the
 * fold button's, its toolbar with „Aktuell“ (`CloudPage`).
 */

/**
 * Whether the page has no header: Cloud – wide its things stand in the side bar, on a
 * phone in the bar at the lower edge (`PlacesBar`; the user, 2026-12-23).
 */
export function useHeadInBar() {
  const location = useLocation();
  const workspace = useActiveWorkspace();
  if (!workspace) return false;
  return location.pathname.startsWith(routes.cloud(workspace.id));
}

/**
 * The bar's first row: the app, its whole width; folded its mark – shadcn's sidebar menu button
 * as every row, its mark on the rows' icons' axis, open and folded. It leads nowhere: pressed, the
 * bar's next profile is on, held or right-clicked its menu opens („Schnellwechsel“, `SideBarMenu`;
 * the user, 2026-12-25) – with a single profile a press opens it too, there is no next.
 */
export function SideBarHead({ menu }: { menu: ReturnType<typeof useRowMenu> }) {
  const folded = useSideBarFolded();
  const { profiles, current, next } = useSideBarProfiles();
  return (
    <div
      {...menu.holdProps}
      className={cn(
        'flex h-8 pointer-coarse:h-9 shrink-0 items-center',
        folded && 'bar-beside:w-8',
        sideBarEdge,
        ROW_MENU_CLASS,
      )}
    >
      <SidebarMenuButton
        aria-label={`Schnellwechsel | ${current.name}`}
        onPress={({ target }) => (profiles.length > 1 ? next() : menu.openUnder(target))}
        // Held it only goes down, no ground under it either.
        data-hold-ground="false"
        // No ground under the pointer, only its cursor (the user, 2026-12-22).
        className={cn('hover:bg-transparent active:bg-transparent', folded && 'w-8')}
      >
        <SuiteLogo folded={folded} />
      </SidebarMenuButton>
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
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8 pointer-coarse:pt-9">
      <div
        className={cn('flex gap-1', folded ? 'flex-col' : 'items-center pointer-coarse:min-h-9')}
      >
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
