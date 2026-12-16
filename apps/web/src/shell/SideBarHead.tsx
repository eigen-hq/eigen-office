import { useEffect, useEffectEvent, useState, type ReactNode, type Ref } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isSearchKey } from '@/lib/keyboard';
import { routes } from '@/lib/routes';
import { DateButton, MeetingNotice } from '@/features/cloud';
import { CompanionButton } from '@/features/companion';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { cn, Icon, Tooltip, useMediaQuery, usePopover } from '@/ui';
import { AppLogo } from './AppHeader';
import { SideBarFoldButton, useSideBarFolded } from './SideBar';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app at its top, the search beside the fold button,
 * at its foot the storage, one's profile with the date and the workspace, each a row of its width.
 * No AI panel beside their pages (the user: „KI-Seitenmenüs … einfach mal allgemein weg“). The
 * page beside keeps its rows level with the bar's: its title with the app's, its path with the
 * fold button's, its toolbar with „Aktuell“ (`CloudPage`).
 */

/** A folded foot's row: as the bar's folded rows – 36px, its column's width, no ground. */
const FOOT_ICON =
  'flex h-9 w-[38px] items-center justify-center rounded-chip text-fg-muted transition-colors hover:bg-hover hover:text-fg';

/**
 * Where the side bar is a panel over the page and the header stays (`CloudLayout`): a phone or a
 * tablet below lg – never a computer, however narrow its window. As `no-bar:` (index.css).
 */
export const NARROW_QUERY =
  '(max-width: 1023.98px) and (not (hover: hover)), (max-width: 1023.98px) and (not (pointer: fine))';

/** Whether the header's things stand in the side bar: Cloud or Sender, wide. */
export function useHeadInBar() {
  const location = useLocation();
  const workspace = useActiveWorkspace();
  const narrow = useMediaQuery(NARROW_QUERY);
  if (narrow || !workspace) return false;
  return (
    location.pathname.startsWith(routes.cloud(workspace.id)) ||
    location.pathname.startsWith(routes.messages(workspace.id))
  );
}

/** The bar's first row: the app, its whole width (its menu); folded its mark. */
export function SideBarHead() {
  const folded = useSideBarFolded();
  return (
    <div
      className={cn('flex h-9 shrink-0 items-center', folded && 'bar:w-[38px] bar:justify-center')}
    >
      <AppLogo folded={folded} row />
    </div>
  );
}

/**
 * The row under it, level with the page's path: the fold button and the search. Folded the search
 * is the magnifier at the foot (`SideBarFoot`), which unfolds the bar into it.
 */
export function SideBarSearchRow({
  search,
  onFold,
  typing,
}: {
  search: (typing: boolean) => ReactNode;
  onFold?: ((folded: boolean) => void) | undefined;
  /** Unfolded by the magnifier: the field takes the typing. */
  typing: boolean;
}) {
  const folded = useSideBarFolded();
  // 6px over it and 2 under, with the bar's 2px gaps: 56–88 from the window's top, as the page's
  // path – „Aktuell“ then at 92, as its toolbar.
  return (
    <div className="mt-1 flex h-9 shrink-0 items-center gap-1">
      {onFold && <SideBarFoldButton folded={folded} onFold={onFold} />}
      {!folded && <div className="flex min-w-0 flex-1">{search(typing)}</div>}
    </div>
  );
}

/**
 * Unfolds the bar for the search – its magnifier at the folded foot or ⇧⌘F, which folded has no
 * field to go to: the field then takes the typing (once; a later unfold leaves the focus be).
 */
export function useSearchUnfold(folded: boolean, onFold: ((folded: boolean) => void) | undefined) {
  const [typing, setTyping] = useState(false);
  const unfold = () => {
    setTyping(true);
    onFold?.(false);
  };
  useEffect(() => {
    if (!typing) return;
    const frame = requestAnimationFrame(() => setTyping(false));
    return () => cancelAnimationFrame(frame);
  }, [typing]);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event, 'main') || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    unfold();
  });
  useEffect(() => {
    if (!folded || !onFold) return;
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [folded, onFold]);
  return { typing, unfold };
}

/**
 * The bar's foot: one button its width (folded the icons' column), its arrow up – the rest in a
 * menu over the bar and the page, glass as every popover (the user, 2026-12-16: „per Default da
 * unten alles eingeklappt … als Menü, das drüber liegt, mit Transparency und Blur“): the storage
 * (Cloud's, `children`), one's profile with today's date (the calendar) and the workspace; folded
 * the search first. A meeting coming up shows over the button while the bar is open.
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
  const { open, close, wrapperRef, panelRef, panelId, triggerProps } = usePopover();
  if (!workspace) return null;
  const more = (
    <button
      type="button"
      aria-label={open ? 'Weniger zeigen' : 'Mehr zeigen'}
      {...triggerProps}
      className={cn(
        'flex h-9 items-center justify-center rounded-chip text-fg-muted transition-colors hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg',
        folded ? 'w-9 bar:w-[38px]' : 'min-w-0 flex-1',
      )}
    >
      <Icon name={open ? 'expandMore' : 'expandLess'} size={20} />
    </button>
  );
  // The workspace's settings beside its picture – no longer in the account's panel (the user,
  // 2026-12-16).
  const settings = (
    <Tooltip label="Workspace-Einstellungen" align="start">
      <button
        type="button"
        aria-label="Workspace-Einstellungen"
        className={FOOT_ICON}
        onClick={() => {
          close();
          void navigate(routes.workspaceSettings(workspace.id));
        }}
      >
        <Icon name="settings" size={18} />
      </button>
    </Tooltip>
  );
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-4">
      {!folded && <MeetingNotice workspaceId={workspace.id} />}
      {/* Open there is room: one's own picture at the start (the profile, at once), the
          workspace's at the end (its menu, at once), the arrow between them for the rest (the
          user, 2026-12-16). Folded only the arrow; its menu holds all. */}
      <div ref={wrapperRef} className="relative flex items-center gap-1">
        {!folded && (
          <span className="flex w-[38px] shrink-0 justify-center">
            <AccountMenu row="folded" />
          </span>
        )}
        {more}
        {!folded && settings}
        {!folded && (
          <span className="flex w-[38px] shrink-0 justify-center">
            <WorkspaceMenu row="foot" />
          </span>
        )}
        {open &&
          (folded ? (
            // Folded: the rest as rows of the bar's icons over the arrow – no wide menu, no panel
            // of its own: no ground, no border, only a blur for what may lie under it, so it
            // reads as the bar itself (the user, 2026-12-16). A menu opened in it takes the blur.
            <div
              id={panelId}
              ref={panelRef as Ref<HTMLDivElement>}
              className="absolute bottom-full left-0 z-(--z-popover) mb-0.5 flex w-[38px] origin-bottom animate-pop-in flex-col items-center gap-0.5 rounded-chip backdrop-blur-md has-[[data-popover-panel]]:backdrop-blur-none"
            >
              <Tooltip label="Suchen" align="start">
                <button
                  type="button"
                  aria-label="Suchen"
                  className={FOOT_ICON}
                  onClick={() => {
                    close();
                    onSearch();
                  }}
                >
                  <Icon name="search" size={18} />
                </button>
              </Tooltip>
              <Tooltip label="Kalender öffnen" align="start">
                <button
                  type="button"
                  aria-label="Kalender öffnen"
                  className={FOOT_ICON}
                  onClick={() => {
                    close();
                    void navigate(routes.cloudCalendar(workspace.id));
                  }}
                >
                  <Icon name="event" size={18} />
                </button>
              </Tooltip>
              <CompanionButton />
              {children}
              <AccountMenu row="folded" />
              {settings}
              <WorkspaceMenu row="foot" footAlign="left" />
            </div>
          ) : (
            // Open: the same rows of the bar over the arrow, as wide as the bar – the day first
            // (its month opens beside), the storage under it; no ground, no border, only the
            // blur (the user, 2026-12-16).
            <div
              id={panelId}
              ref={panelRef as Ref<HTMLDivElement>}
              className="absolute right-0 bottom-full left-0 z-(--z-popover) mb-0.5 flex origin-bottom animate-pop-in flex-col gap-0.5 rounded-chip backdrop-blur-md has-[[data-popover-panel]]:backdrop-blur-none"
            >
              <div className="flex items-center justify-end gap-1 empty:hidden">
                <OnlineMembers />
                <CompanionButton />
              </div>
              <div className="flex">
                <DateButton workspaceId={workspace.id} row />
              </div>
              {children && <div className="flex flex-col">{children}</div>}
            </div>
          ))}
      </div>
    </div>
  );
}
