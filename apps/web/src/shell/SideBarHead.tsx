import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isSearchKey } from '@/lib/keyboard';
import { routes } from '@/lib/routes';
import { CloudChatButton, DateButton, MeetingNotice } from '@/features/cloud';
import { CompanionButton } from '@/features/companion';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { cn, IconButton, ToolbarDivider, useMediaQuery } from '@/ui';
import { AppLogo } from './AppHeader';
import { SideBarFoldButton, useSideBarFolded } from './SideBar';

/*
 * Cloud and Sender, wide, have no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in their side bar – the app and the workspace at its top, the search beside
 * the fold button, one's profile, the date and ✨ at its foot. The page beside keeps its rows level
 * with the bar's: its title with the app's, its path with the fold button's, its toolbar with
 * „Aktuell“ (`CloudPage`).
 */

/** Below this the side bar is a panel over the page and the header stays (`CloudLayout`). */
export const NARROW_QUERY = '(max-width: 1023px)';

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

/** The bar's first row: the app (its menu) and the workspace, ✨ at its end; folded the mark. */
export function SideBarHead() {
  const folded = useSideBarFolded();
  const workspace = useActiveWorkspace();
  return (
    <div className="flex h-9 shrink-0 items-center gap-2">
      {/* The mark on the axis of the rows' icons (19px in), open or folded. */}
      <div
        className={cn(
          'flex shrink-0 items-center',
          folded ? 'lg:w-[38px] lg:justify-center' : 'ml-[7px]',
        )}
      >
        <AppLogo folded={folded} />
      </div>
      {!folded && (
        <>
          <ToolbarDivider spacing="none" />
          <WorkspaceMenu />
          <OnlineMembers />
          {workspace && (
            <span className="ml-auto flex shrink-0">
              <CloudChatButton workspaceId={workspace.id} name={workspace.aiName} />
            </span>
          )}
        </>
      )}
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
    <div className="mt-1.5 mb-0.5 flex h-8 shrink-0 items-center gap-1">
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
 * The bar's foot: a meeting coming up, then one's profile with today's date (the calendar) and, on
 * a phone or tablet, the companion. Folded: the magnifier, ✨ and the avatar in the icons' column.
 */
export function SideBarFoot({
  onSearch,
  children,
}: {
  onSearch: () => void;
  /** Under it: Cloud's storage. */
  children?: ReactNode;
}) {
  const folded = useSideBarFolded();
  const workspace = useActiveWorkspace();
  const navigate = useNavigate();
  if (!workspace) return null;
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-4">
      {folded ? (
        <>
          <IconButton
            icon="search"
            label="Suchen"
            variant="ghost"
            className="lg:w-[38px]"
            onClick={onSearch}
          />
          <span className="flex lg:w-[38px] lg:justify-center">
            <CloudChatButton workspaceId={workspace.id} name={workspace.aiName} />
          </span>
          <IconButton
            icon="event"
            label="Kalender öffnen"
            variant="ghost"
            className="lg:w-[38px]"
            onClick={() => void navigate(routes.cloudCalendar(workspace.id))}
          />
          <span className="flex lg:w-[38px] lg:justify-center">
            <AccountMenu row="folded" />
          </span>
        </>
      ) : (
        <>
          <MeetingNotice workspaceId={workspace.id} />
          <div className="flex min-w-0 items-center gap-1">
            <AccountMenu row="open" />
            <CompanionButton />
            <DateButton workspaceId={workspace.id} short />
          </div>
        </>
      )}
      {children}
    </div>
  );
}
