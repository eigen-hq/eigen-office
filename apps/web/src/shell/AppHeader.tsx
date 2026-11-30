import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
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
  SIDEBAR_KEY,
  SIDEBAR_STATES,
  useStoredChoice,
} from '@/features/cloud';
import { CompanionButton } from '@/features/companion';
import { HomeChatButton } from '@/features/reviews';
import { NotifyOffer } from '@/features/sender';
import {
  AccountMenu,
  OnlineMembers,
  useActiveWorkspace,
  WorkspaceSwitcher,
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

/**
 * Top bar of the member area (G1, A1, A3): logo, workspace switcher and who else of it is online
 * left, page actions right, account menu behind them.
 */
export function AppHeader({
  leading,
  actions,
  logoLink = { to: routes.reviews(), label: 'Slider – Präsentationen' },
}: AppHeaderProps) {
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
  // Cloud's side bar folded to its icons (one's setting): the logo stands on their axis on every
  // page, not only beside the bar – it never moves going to „Einstellungen“ and back.
  const [sidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');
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
  // At an app's start the logo has nowhere to lead: it opens the app menu instead, one button
  // with the chevron – like the workspace switcher beside it.
  const logoSwitches =
    !!workspace &&
    (app === 'cloud'
      ? atCloudHome
      : app === 'writer'
        ? atWriterHome
        : app === 'reader'
          ? atReaderHome
          : app === 'sender'
            ? inSender
            : atHome);
  function onLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!atHome) return;
    event.preventDefault();
    const others = LOGO_ANIMATIONS.filter((name) => name !== lastLogoAnimation.current);
    const name = others[Math.floor(Math.random() * others.length)];
    lastLogoAnimation.current = name;
    setLogoAnimation(({ run }) => ({ name, run: run + 1 }));
  }

  return (
    <header
      data-app-header
      className={cn(
        // 60px: 12px above and below its 36px controls (`h-9`), as 16px at its sides.
        // Over what stands close under it (Cloud's path) only while one of its menus or the
        // search's hits are open. The search over the whole row (a phone): the sides step back.
        'relative z-(--z-raised) grid h-[60px] has-[[aria-expanded=true],[data-header-search]]:z-(--z-chrome) has-[[data-header-search=over]]:[&>:not(:nth-child(2))]:invisible shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,400px)_minmax(max-content,1fr)] items-center gap-3 px-4 sm:gap-6',
      )}
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {/* Over Cloud's folded side bar the mark (24px) stands on the axis of its icons (38px
          wide from the edge), gliding along as the bar folds. */}
        <div
          className={cn(
            'flex shrink-0 items-center gap-0.5 lg:transition-[margin] lg:duration-200 lg:ease-emphasized motion-reduce:transition-none lg:[body:has([data-cloud-sidebar][data-folded])_&]:ml-[7px]',
            sidebar === 'icons' && 'lg:ml-[7px]',
          )}
        >
          <AppSwitcher
            workspaceId={workspace?.id ?? null}
            link={
              logoSwitches ? undefined : app === 'cloud' && workspace ? (
                <Link
                  to={routes.cloud(workspace.id)}
                  aria-label="Cloud | Dateien"
                  className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
                >
                  <CloudLogo className="max-sm:[&>span]:hidden" />
                </Link>
              ) : app === 'reader' && workspace ? (
                <Link
                  to={routes.pdfs(workspace.id)}
                  aria-label="Reader | PDFs"
                  className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
                >
                  <ReaderLogo className="max-sm:[&>span]:hidden" />
                </Link>
              ) : app === 'writer' && workspace ? (
                <Link
                  to={routes.documents(workspace.id)}
                  aria-label="Writer | Dokumente"
                  className="flex h-9 shrink-0 items-center transition-opacity hover:opacity-80"
                >
                  <WriterLogo className="max-sm:[&>span]:hidden" />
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
                    className="max-sm:[&>span]:hidden"
                    animation={logoAnimation.name}
                    onAnimationEnd={() => setLogoAnimation(({ run }) => ({ run }))}
                  />
                </Link>
              )
            }
            logo={
              !logoSwitches ? undefined : app === 'cloud' ? (
                <CloudLogo className="max-sm:[&>span]:hidden" />
              ) : app === 'reader' ? (
                <ReaderLogo className="max-sm:[&>span]:hidden" />
              ) : app === 'writer' ? (
                <WriterLogo className="max-sm:[&>span]:hidden" />
              ) : app === 'sender' ? (
                <SenderLogo className="max-sm:[&>span]:hidden" />
              ) : (
                <Logo tone="brand" className="max-sm:[&>span]:hidden" />
              )
            }
          />
        </div>
        <ToolbarDivider spacing="none" className="max-sm:hidden" />
        <WorkspaceSwitcher />
        {/* Who of the workspace is here right now: beside it, not beside one's own avatar. */}
        <OnlineMembers />
        {leading && <span className="ml-1 flex shrink-0 items-center">{leading}</span>}
      </div>
      {/* The page's search (Cloud, Sender – `HeaderCenter`), centred whatever the sides take. */}
      <div ref={headerCenterRef} className="flex min-w-0 justify-center" />
      {/* A side panel in Cloud takes the whole height: the people step aside for it. */}
      <div className="flex items-center justify-end gap-3 transition-[margin] duration-300 ease-out md:[body:has([data-cloud-panel])_&]:mr-[400px]">
        {actions}
        {/* Every app: whoever writes reaches one, wherever one is. */}
        <NotifyOffer />
        {/* Today, and from it the calendar – where one's to-dos are (Cloud, Sender). */}
        {/* A meeting coming up, left of the date: joined from here. */}
        {/* The phone beside the computer: offered here, on a phone, every app. */}
        <CompanionButton />
        {(inCloud || inSender) && workspace && <MeetingNotice workspaceId={workspace.id} />}
        {(inCloud || inSender) && workspace && <DateButton workspaceId={workspace.id} />}
        {(inCloud || inSender || atWriterOrReaderList) && workspace && (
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
