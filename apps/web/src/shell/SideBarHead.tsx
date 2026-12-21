import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { DateButton, SuiteLogo } from '@/features/cloud';
import { useWipe } from '@/components/motion';
import { desktopApp, useCurrentApp } from '@/lib/apps';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AppLogo } from './AppHeader';
import { SideBarFoldButton, sideBarEdge, useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { CaretDownIcon, CaretUpIcon, GearSixIcon } from '@phosphor-icons/react';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app at its top, the search beside the fold button,
 * at its foot one's profile with the date and the workspace, each a row of its width.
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
 * The bar's foot (the user, 2026-12-16: „per Default da unten alles eingeklappt“): open, the
 * arrow, one's picture (the profile) and the workspace's picture (its menu); folded the arrow alone.
 * Open, the arrow opens the rest over it as rows of the bar – no ground, only a blur: who is
 * online, today (its month over it). Folded, it is no menu (the user, 2026-12-21): the profile,
 * the workspace and the settings stand over the fold button, the arrow folds them away again. No
 * search and no storage here. Going to another page closes it. A meeting coming up shows over it
 * while the bar is open.
 */
export function SideBarFoot({
  onFold,
}: {
  /** The fold button, under the arrow (the user, 2026-12-21): open and folded in the same place. */
  onFold?: ((folded: boolean) => void) | undefined;
}) {
  const folded = useSideBarFolded();
  const workspace = useActiveWorkspace();
  const navigate = useNavigate();
  const { open, close, wrapperRef, triggerProps, popoverProps } = usePopover();
  // A row picked in it (the day, the settings) goes to its page: the rows close behind it.
  const { pathname } = useLocation();
  useEffect(close, [pathname, close]);
  // Folded: the buttons over the arrow, shown on the page they were opened on.
  const [shownOn, setShownOn] = useState<string | null>(null);
  const shown = folded && shownOn === pathname;
  // Wiped only once the arrow was pressed: at first they just are not there.
  const [turned, setTurned] = useState(false);
  const { className: turn, style: turnStyle } = useWipe()(!turned ? 'rest' : shown ? 'in' : 'out');
  // Their room: there at once as they wipe in, gone once they have wiped out – no growing from
  // below, only from the side (the user, 2026-12-21: „kein richtiges Aufklappen“).
  const [gone, setGone] = useState(true);
  if (shown && gone) setGone(false);
  if (!workspace) return null;
  const expanded = folded ? shown : open;
  const caret = expanded ? <CaretDownIcon /> : <CaretUpIcon />;
  const label = expanded ? 'Weniger zeigen' : 'Mehr zeigen';
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8">
      {/* As the bar's icons, over the arrow: the profile, the workspace, the settings – as the
          arrow says. */}
      <div inert={!shown} className={cn('flex flex-col gap-1', gone && 'hidden')}>
        {/* Wiping in from the side and out to the other, as the bar turns to the apps
              (`CloudSidebar`, the user, 2026-12-21). */}
        <div
          style={turnStyle}
          className={cn('flex flex-col gap-1', turn)}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && !shown) setGone(true);
          }}
        >
          <AccountMenu row="folded" />
          <WorkspaceMenu row="foot" footAlign="left" />
          <Button
            aria-label="Einstellungen"
            {...FOOT_ICON}
            onPress={() => void navigate(routes.preferences())}
          >
            <GearSixIcon />
          </Button>
        </div>
      </div>
      {/* The arrow first, open and folded – it never moves as the bar folds; open one's own
          picture (the profile) and the workspace's (its menu) together at the right end. */}
      <div ref={wrapperRef} className="relative flex items-center gap-1">
        {folded ? (
          <Button
            aria-label={label}
            aria-expanded={shown}
            variant="ghost"
            size="icon"
            onPress={() => {
              setTurned(true);
              setShownOn(shown ? null : pathname);
            }}
          >
            {caret}
          </Button>
        ) : (
          <Button aria-label={label} variant="ghost" size="icon" {...triggerProps}>
            {caret}
          </Button>
        )}
        {!folded && (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <AccountMenu row="folded" />
            <WorkspaceMenu row="foot" />
          </span>
        )}
        {/* Open: Escape and a press beside it close the rows, the focus goes in (shadcn's popover). */}
        {!folded && (
          <Popover {...popoverProps} placement="top start">
            <div className="flex h-8 items-center justify-end gap-1 empty:hidden">
              <OnlineMembers />
            </div>
            <div className="flex">
              <DateButton workspaceId={workspace.id} row />
            </div>
          </Popover>
        )}
      </div>
      {/* The fold button at the very bottom, the arrow over it (the user, 2026-12-21). */}
      {onFold && (
        <div className="flex">
          <SideBarFoldButton folded={folded} onFold={onFold} />
        </div>
      )}
    </div>
  );
}
