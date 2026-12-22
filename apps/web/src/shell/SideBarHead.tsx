import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { SuiteLogo } from '@/features/cloud';
import { Wipe } from '@/components/motion';
import { desktopApp, useCurrentApp } from '@/lib/apps';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { AccountMenu, useActiveWorkspace, WorkspaceMenu } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AppLogo } from './AppHeader';
import { PreferencesPanel } from './PreferencesPanel';
import { SideBarFoldButton, sideBarEdge, useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { CaretDownIcon, CaretUpIcon, GearSixIcon } from '@phosphor-icons/react';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app at its top, the search beside the fold button,
 * at its foot one's profile, the workspace and the settings.
 * No AI panel beside their pages (the user: „KI-Seitenmenüs … einfach mal allgemein weg“). The
 * page beside keeps its rows level with the bar's: its title with the app's, its path with the
 * fold button's, its toolbar with „Aktuell“ (`CloudPage`).
 */

/** A folded foot's row: as the bar's folded rows – 32px, its column's width, no ground. */
const FOOT_ICON = {
  variant: 'ghost',
  size: 'icon',
} as const;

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
          className={folded ? 'w-8' : 'text-foreground'}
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
 * The row under it, level with the page's path: the search, open only.
 */
export function SideBarSearchRow({
  search,
  after,
}: {
  search: ReactNode;
  /** Beside the search at the row's end, open only: Cloud's „Neu“. */
  after?: ReactNode;
}) {
  const folded = useSideBarFolded();
  return (
    <div className={cn('flex h-8 shrink-0 items-center gap-1', sideBarEdge)}>
      {!folded && <div className="flex min-w-0 flex-1">{search}</div>}
      {!folded && after}
    </div>
  );
}

/**
 * The bar's foot: one's picture (the profile), the workspace's picture (its menu) and the settings.
 * Open, they stand in the fold button's row, the settings beside it, the two pictures at the right
 * end – no arrow, no calendar (the user, 2026-12-22). Folded, the arrow over the fold button shows
 * them as the bar's icons and folds them away again (the user, 2026-12-21); going to another page
 * does too. Each opens the side panel at the right (`Sheet`, the user, 2026-12-22).
 */
export function SideBarFoot({
  onFold,
}: {
  /** The fold button, at the very bottom: open and folded in the same place. */
  onFold?: ((folded: boolean) => void) | undefined;
}) {
  const folded = useSideBarFolded();
  const workspace = useActiveWorkspace();
  const [preferences, setPreferences] = useState(false);
  const { pathname } = useLocation();
  // Folded: the buttons over the arrow, shown on the page they were opened on.
  const [shownOn, setShownOn] = useState<string | null>(null);
  const shown = folded && shownOn === pathname;
  if (!workspace) return null;
  const settings = (
    <Button
      aria-label="Einstellungen"
      {...FOOT_ICON}
      // Open, beside the fold button: grey as it.
      className={cn(!folded && 'text-muted-foreground')}
      aria-expanded={preferences}
      onPress={() => setPreferences(true)}
    >
      <GearSixIcon />
    </Button>
  );
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8">
      {folded && (
        <>
          {/* As the bar's icons, over the arrow – wiping in from the side as the arrow says, as the
              bar turns to the apps (`Wipe`). */}
          <Wipe shown={shown} className="flex flex-col gap-1">
            <AccountMenu row="folded" />
            <WorkspaceMenu row="foot" />
            {settings}
          </Wipe>
          <Button
            aria-label={shown ? 'Weniger zeigen' : 'Mehr zeigen'}
            aria-expanded={shown}
            {...FOOT_ICON}
            onPress={() => setShownOn(shown ? null : pathname)}
          >
            {shown ? <CaretDownIcon /> : <CaretUpIcon />}
          </Button>
        </>
      )}
      <div className="flex items-center gap-1">
        {onFold && <SideBarFoldButton folded={folded} onFold={onFold} />}
        {!folded && settings}
        {!folded && (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <AccountMenu row="folded" />
            <WorkspaceMenu row="foot" />
          </span>
        )}
      </div>
      <PreferencesPanel open={preferences} onClose={() => setPreferences(false)} />
    </div>
  );
}
