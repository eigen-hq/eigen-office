import { useEffect, type ReactNode, type Ref } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { DateButton } from '@/features/cloud';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AppLogo } from './AppHeader';
import { SideBarFoldButton, useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { PopoverScope } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app at its top, the search beside the fold button,
 * at its foot the storage, one's profile with the date and the workspace, each a row of its width.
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
 * Where the side bar is a panel over the page and the header stays (`CloudLayout`): a phone or a
 * tablet below lg – never a computer, however narrow its window. As `no-bar:` (index.css).
 */
export const NARROW_QUERY =
  '(max-width: 63.98rem) and (not (hover: hover)), (max-width: 63.98rem) and (not (pointer: fine))';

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
 * The bar's first row: the app, its whole width (its menu); folded its mark. The mark stands 8px
 * in (7 and the button's 1px border), open and folded – on the rows' icons' axis, never centred:
 * folding and opening, it never moves.
 */
export function SideBarHead() {
  const folded = useSideBarFolded();
  return (
    <div className={cn('flex h-8 shrink-0 items-center', folded && 'bar:w-8')}>
      <AppLogo folded={folded} row />
    </div>
  );
}

/**
 * The row under it, level with the page's path: the fold button and the search. Folded the search
 * is the magnifier at the foot (`SideBarFoot`): it opens the search page as the field does.
 */
export function SideBarSearchRow({
  search,
  onFold,
  after,
}: {
  search: ReactNode;
  onFold?: ((folded: boolean) => void) | undefined;
  /** Beside the search at the row's end, open only: Cloud's „Neu“. */
  after?: ReactNode;
}) {
  const folded = useSideBarFolded();
  // A row of the bar's 36px: the first place under it at 80, as the page's toolbar.
  return (
    <div className="flex h-8 shrink-0 items-center gap-1">
      {onFold && <SideBarFoldButton folded={folded} onFold={onFold} />}
      {!folded && <div className="flex min-w-0 flex-1">{search}</div>}
      {!folded && after}
    </div>
  );
}

/**
 * The bar's foot (the user, 2026-12-16: „per Default da unten alles eingeklappt“): open, the
 * arrow, one's picture (the profile) and the workspace's picture (its menu); folded the arrow alone.
 * The arrow opens the rest over it as rows of the bar – no ground, only a blur: today (its month
 * over it), Cloud's storage (`children`); folded the search, the calendar, the
 * storage's ring, the profile and the workspace. Going to another page closes it. A meeting coming
 * up shows over it while the bar is open.
 */
export function SideBarFoot({
  onSearch,
  children,
}: {
  onSearch: () => void;
  /** Over the profile: Cloud's storage. */
  children?: ReactNode;
}) {
  const folded = useSideBarFolded();
  const workspace = useActiveWorkspace();
  const navigate = useNavigate();
  const { open, close, wrapperRef, panelRef, panelId, triggerProps, popover } = usePopover();
  // A row picked in it (the day, the storage) goes to its page: the rows close behind it.
  const { pathname } = useLocation();
  useEffect(close, [pathname, close]);
  if (!workspace) return null;
  const more = (
    <Button
      aria-label={open ? 'Weniger zeigen' : 'Mehr zeigen'}
      variant="ghost"
      size="icon"
      {...triggerProps}
    >
      <Icon name={open ? 'expandMore' : 'expandLess'} />
    </Button>
  );
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8">
      {/* The arrow first, open and folded – it never moves as the bar folds (the user,
          2026-12-18); open one's own picture beside it (the profile, at once) and the
          workspace's at the end (its menu, at once). Folded only the arrow; its menu holds all. */}
      <div ref={wrapperRef} className="relative flex items-center gap-1">
        {more}
        {!folded && (
          <span className="flex w-9 shrink-0 justify-center">
            <AccountMenu row="folded" />
          </span>
        )}
        {!folded && (
          <span className="ml-auto flex w-9 shrink-0 justify-center">
            <WorkspaceMenu row="foot" />
          </span>
        )}
        {open && (
          // Escape and a press beside it close the rows, the focus goes in (React Aria).
          <PopoverScope popover={popover}>
            {folded ? (
              // Folded: the rest as rows of the bar's icons over the arrow – no wide menu, no panel
              // of its own: no ground, no border, only a blur for what may lie under it, so it
              // reads as the bar itself (the user, 2026-12-16). A menu opened in it takes the blur.
              <div
                id={panelId}
                ref={panelRef as Ref<HTMLDivElement>}
                className="absolute bottom-full left-0 z-(--z-popover) mb-1 flex w-9 origin-bottom flex-col items-center gap-1 rounded-control backdrop-blur-md has-[[data-popover-panel]]:backdrop-blur-none"
              >
                <TooltipTrigger>
                  <Button
                    aria-label="Suchen"
                    {...FOOT_ICON}
                    onPress={() => {
                      close();
                      onSearch();
                    }}
                  >
                    <Icon name="search" />
                  </Button>
                  <Tooltip placement="top start">Suchen</Tooltip>
                </TooltipTrigger>
                <TooltipTrigger>
                  <Button
                    aria-label="Kalender öffnen"
                    {...FOOT_ICON}
                    onPress={() => {
                      close();
                      void navigate(routes.cloudCalendar(workspace.id));
                    }}
                  >
                    <Icon name="event" />
                  </Button>
                  <Tooltip placement="top start">Kalender öffnen</Tooltip>
                </TooltipTrigger>
                {children}
                <AccountMenu row="folded" />
                <WorkspaceMenu row="foot" footAlign="left" />
              </div>
            ) : (
              // Open: the same rows of the bar over the arrow, as wide as the bar – the day first
              // (its month opens beside), the storage under it; no ground, no border, only the
              // blur (the user, 2026-12-16).
              <div
                id={panelId}
                ref={panelRef as Ref<HTMLDivElement>}
                className="absolute right-0 bottom-full left-0 z-(--z-popover) mb-1 flex origin-bottom flex-col gap-1 rounded-control backdrop-blur-md has-[[data-popover-panel]]:backdrop-blur-none"
              >
                <div className="flex h-8 items-center justify-end gap-1 empty:hidden">
                  <OnlineMembers />
                </div>
                <div className="flex">
                  <DateButton workspaceId={workspace.id} row />
                </div>
                {children && <div className="flex flex-col gap-1">{children}</div>}
              </div>
            )}
          </PopoverScope>
        )}
      </div>
    </div>
  );
}
