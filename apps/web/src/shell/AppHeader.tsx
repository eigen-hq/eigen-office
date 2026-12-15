import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, matchPath, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { rememberApp, showAppIcon, useCurrentApp, usePageApp } from '@/lib/apps';
import {
  AppSwitcher,
  CloudChatButton,
  DateButton,
  MeetingNotice,
  CloudLogo,
  SenderLogo,
  ReaderLogo,
  WriterLogo,
} from '@/features/cloud';
import { CompanionButton } from '@/features/companion';
import { HomeChatButton } from '@/features/reviews';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceMenu,
} from '@/features/workspaces';
import { cn, Logo, LOGO_ANIMATIONS, ToolbarDivider, type LogoAnimation } from '@/ui';
import { headerCenterRef } from './HeaderCenter';

interface AppHeaderProps {
  /** Next to the workspace switcher, e.g. the page's primary action. */
  leading?: ReactNode;
  actions?: ReactNode;
  /** Where the logo leads; the reviews by default. */
  logoLink?: { to: string; label: string };
}

const SLIDER_LINK = { to: routes.reviews(), label: 'Slider – Präsentationen' };

/**
 * The app's logo with its menu of the apps (`AppSwitcher`) – in the header, and where Cloud and
 * Sender have no header (wide), at the top of their side bar (`SideBarHead`). Wherever it stands it
 * remembers the app one is in and shows its icon.
 */
export function AppLogo({
  logoLink = SLIDER_LINK,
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
  // The same header for every app of the account: in Cloud the logo is Cloud's and leads to
  // its start; the chevron beside it switches between the apps.
  const app = useCurrentApp();
  // Settings, usage and the like keep the app one came from: remembered while in one.
  const pageApp = usePageApp();
  useEffect(() => {
    if (pageApp) rememberApp(pageApp);
  }, [pageApp]);
  useEffect(() => showAppIcon(app), [app]);
  const workspace = useActiveWorkspace();
  // `run` remounts the logo, so a click mid-animation starts the next one from scratch.
  const [logoAnimation, setLogoAnimation] = useState<{ name?: LogoAnimation; run: number }>({
    run: 0,
  });
  const lastLogoAnimation = useRef<LogoAnimation>(undefined);

  // Already where the logo leads – home: `/` itself, the workspace overview it redirects to, or its other
  // view, the Bibliothek (whatever its `?filter=`): don't reload the page (it flickers), let the logo do a
  // little trick instead – a different one each time.
  const toReviews = logoLink.to === routes.reviews();
  const atLibrary =
    toReviews && !!matchPath(routes.workspaceMaterial(':workspaceId'), location.pathname);
  const atHome =
    atLibrary ||
    ((location.pathname === logoLink.to ||
      (toReviews && !!matchPath(routes.workspace(':workspaceId'), location.pathname))) &&
      !location.search);
  const atCloudHome =
    app === 'cloud' && !!workspace && location.pathname === routes.cloud(workspace.id);
  const atWriterHome =
    app === 'writer' && !!workspace && location.pathname === routes.documents(workspace.id);
  const atReaderHome =
    app === 'reader' && !!workspace && location.pathname === routes.pdfs(workspace.id);
  // Sender's side bar is always beside its conversations: the logo has nowhere else to lead.
  const inSender = app === 'sender' && !!workspace;
  // At an app's start the logo has nowhere to lead: it opens the app menu instead, one button
  // with the chevron – like the workspace switcher beside it.
  const logoSwitches =
    folded ||
    row ||
    (!!workspace &&
      (app === 'cloud'
        ? atCloudHome
        : app === 'writer'
          ? atWriterHome
          : app === 'reader'
            ? atReaderHome
            : app === 'sender'
              ? inSender
              : atHome));
  // Folded only its mark; on a phone too.
  // In the side bar's row the name stays however narrow the window (it has the bar's width).
  const word = folded ? '[&>span]:hidden' : row ? '' : 'max-sm:[&>span]:hidden';
  function onLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!atHome) return;
    event.preventDefault();
    const others = LOGO_ANIMATIONS.filter((name) => name !== lastLogoAnimation.current);
    const name = others[Math.floor(Math.random() * others.length)];
    lastLogoAnimation.current = name;
    setLogoAnimation(({ run }) => ({ name, run: run + 1 }));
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
            aria-label="Cloud | Dateien"
            className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
          >
            <CloudLogo className={word} />
          </Link>
        ) : app === 'reader' && workspace ? (
          <Link
            to={routes.pdfs(workspace.id)}
            aria-label="Reader | PDFs"
            className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
          >
            <ReaderLogo className={word} />
          </Link>
        ) : app === 'writer' && workspace ? (
          <Link
            to={routes.documents(workspace.id)}
            aria-label="Writer | Dokumente"
            className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
          >
            <WriterLogo className={word} />
          </Link>
        ) : (
          <Link
            to={logoLink.to}
            aria-label={logoLink.label}
            onClick={onLogoClick}
            className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
          >
            <Logo
              key={logoAnimation.run}
              tone="brand"
              className={word}
              animation={logoAnimation.name}
              onAnimationEnd={() => setLogoAnimation(({ run }) => ({ run }))}
            />
          </Link>
        )
      }
      logo={
        !logoSwitches ? undefined : app === 'cloud' ? (
          <CloudLogo className={word} />
        ) : app === 'reader' ? (
          <ReaderLogo className={word} />
        ) : app === 'writer' ? (
          <WriterLogo className={word} />
        ) : app === 'sender' ? (
          <SenderLogo className={word} />
        ) : (
          <Logo tone="brand" className={word} />
        )
      }
    />
  );
}

/**
 * Top bar of the member area (G1, A1, A3): logo, workspace switcher and who else of it is online
 * left, page actions right, account menu behind them.
 */
export function AppHeader({ leading, actions, logoLink = SLIDER_LINK }: AppHeaderProps) {
  const location = useLocation();
  const app = useCurrentApp();
  const workspace = useActiveWorkspace();
  // Sender's side bar is always beside its conversations: the logo has nowhere else to lead.
  const inSender = app === 'sender' && !!workspace;
  // ✨ where the files are (`CloudLayout` holds the chat) – and in Sender (`SenderLayout`).
  const inCloud =
    app === 'cloud' && !!workspace && location.pathname.startsWith(routes.cloud(workspace.id));
  // ✨ beside Writer's documents and Reader's PDFs, and their „Gelöscht“ (`DocumentsPage`,
  // `PdfsPage` hold the chat). An open one has no header: ✨ stands in its pill.
  const atWriterOrReaderList =
    !!workspace &&
    ((app === 'writer' &&
      (location.pathname === routes.documents(workspace.id) ||
        location.pathname === routes.documentsTrash(workspace.id))) ||
      (app === 'reader' &&
        (location.pathname === routes.pdfs(workspace.id) ||
          location.pathname === routes.pdfsTrash(workspace.id))));
  // ✨ on Slider's start, beside the presentations (`ReviewsPage` holds the chat).
  const atSliderStart =
    app === 'slider' && !!workspace && location.pathname === routes.workspace(workspace.id);
  // The search stands in the window's middle: both sides as wide as the wider one's content.
  const headerRef = useRef<HTMLElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const header = headerRef.current;
    const start = startRef.current;
    const end = endRef.current;
    if (!header || !start || !end) return;
    const measure = () => {
      const side = Math.max(start.getBoundingClientRect().width, end.getBoundingClientRect().width);
      header.style.setProperty('--header-side', `${Math.ceil(side)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(start);
    observer.observe(end);
    return () => observer.disconnect();
  }, []);
  return (
    <header
      ref={headerRef}
      data-app-header
      className={cn(
        // 60px: 12px above and below its 36px controls (`h-9`), as 16px at its sides.
        // Over what stands close under it (Cloud's path) only while one of its menus or the
        // search's hits are open. The search over the whole row (a phone): the sides step back.
        // The sides are as wide as the wider one (`--header-side`): the search stays in the middle. A side panel
        // in Cloud takes the whole height: the header steps aside for it – 400 px and its 12 from
        // the edge, so 16 stay as at the window's edge.
        'relative z-(--z-raised) grid h-[60px] has-[[aria-expanded=true],[data-header-search]]:z-(--z-chrome) has-[[data-header-search=over]]:[&>:not(:nth-child(2))]:invisible shrink-0 grid-cols-[minmax(var(--header-side,max-content),1fr)_minmax(0,400px)_minmax(var(--header-side,max-content),1fr)] items-center gap-3 px-4 transition-[padding] duration-300 ease-out sm:gap-6 md:[body:has([data-cloud-panel])_&]:pr-[428px]',
      )}
    >
      <div ref={startRef} className="flex min-w-0 items-center gap-2 justify-self-start sm:gap-3">
        {/* The mark (24px) stands on the axis of Cloud's and Sender's side bar icons (19px in
          from its edge), open or folded – on every page with room for that bar, with it or not:
          the logo never moves between the apps and their settings. */}
        <div className="flex shrink-0 items-center gap-0.5 lg:ml-[7px]">
          <AppLogo logoLink={logoLink} />
        </div>
        <ToolbarDivider spacing="none" className="max-sm:hidden" />
        {/* The workspace one is in, the others a click away (`WorkspaceMenu`). */}
        <WorkspaceMenu />
        {/* Who of the workspace is here right now: beside it, not beside one's own avatar. */}
        <OnlineMembers />
        {leading && <span className="ml-1 flex shrink-0 items-center">{leading}</span>}
      </div>
      {/* The page's search (Cloud, Sender – `HeaderCenter`), centred whatever the sides take. */}
      <div ref={headerCenterRef} className="flex min-w-0 justify-center" />
      <div ref={endRef} className="flex items-center justify-end gap-3 justify-self-end">
        {actions}
        {/* Today, and from it the calendar – where one's to-dos are (Cloud, Sender). */}
        {/* A meeting coming up, left of the date: joined from here. */}
        {/* The phone beside the computer: offered here, on a phone, every app. */}
        <CompanionButton />
        {(inCloud || inSender) && workspace && <MeetingNotice workspaceId={workspace.id} />}
        {(inCloud || inSender) && workspace && <DateButton workspaceId={workspace.id} />}
        {/* Not in Cloud and Sender: no AI panel beside their pages (the user, 2026-12-15). */}
        {atWriterOrReaderList && workspace && (
          <CloudChatButton workspaceId={workspace.id} name={workspace.aiName} />
        )}
        {atSliderStart && workspace && (
          <HomeChatButton workspaceId={workspace.id} name={workspace.aiName} />
        )}
        <AccountMenu />
      </div>
    </header>
  );
}
