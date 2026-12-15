import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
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
import { cn, IconButton, useMediaQuery } from '@/ui';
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

/** The foot's „Mehr“ open or not – kept while one goes between Cloud and Sender (each its bar). */
let footOpen = false;

/**
 * The bar's foot: folded away by default – only its arrow at the very bottom (the user,
 * 2026-12-16: „per Default da unten immer alles eingeklappt … darüber sieht man den Scheiß
 * dann“). Opened, over the arrow: the storage (Cloud's, `children`), one's profile with today's
 * date (the calendar) and the workspace, each a row of the bar's width; folded the same as icons,
 * with the magnifier. A meeting coming up shows either way.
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
  const [more, setMoreState] = useState(footOpen);
  const setMore = (next: boolean) => {
    footOpen = next;
    setMoreState(next);
  };
  if (!workspace) return null;
  const column = 'flex bar:w-[38px] bar:justify-center';
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-4">
      {!folded && <MeetingNotice workspaceId={workspace.id} />}
      {more &&
        (folded ? (
          <>
            <IconButton
              icon="search"
              label="Suchen"
              variant="ghost"
              className="bar:w-[38px]"
              onClick={onSearch}
            />
            <IconButton
              icon="event"
              label="Kalender öffnen"
              variant="ghost"
              className="bar:w-[38px]"
              onClick={() => void navigate(routes.cloudCalendar(workspace.id))}
            />
            <CompanionButton />
            {children}
            <span className={column}>
              <AccountMenu row="folded" />
            </span>
            <span className={column}>
              <WorkspaceMenu row="folded" />
            </span>
          </>
        ) : (
          <>
            {children && <div className="mb-2 flex flex-col">{children}</div>}
            <div className="flex min-w-0 items-center gap-1">
              <AccountMenu row="open" />
              <CompanionButton />
              <DateButton workspaceId={workspace.id} short />
            </div>
            <WorkspaceMenu row="open" after={<OnlineMembers />} />
          </>
        ))}
      <IconButton
        icon={more ? 'expandMore' : 'expandLess'}
        label={more ? 'Weniger zeigen' : 'Mehr zeigen'}
        variant="ghost"
        aria-expanded={more}
        className="ml-[3px] bar:w-[38px] bar:ml-0"
        onClick={() => setMore(!more)}
      />
    </div>
  );
}
