import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import {
  isNewKind,
  NewConversation,
  SenderMenuContext,
  SenderChrome,
  SenderProvider,
  useSenderOrNull,
  ProfilePanel,
  ThreadPanel,
} from '@/features/sender';
import { useWorkspace } from '@/features/workspaces';
import { HeaderCenter } from '@/shell/HeaderCenter';
import { NARROW_QUERY } from '@/shell/SideBarHead';
import { SearchOpener, useSearchKey } from '@/shell/SearchOpener';
import { PanelPresence } from '@/components/motion';
import { SidePanel, SidePanelHeader } from '@/components/side-panel';
import { useMediaQuery } from '@/hooks/use-media-query';
import { COMMUNITY_QUERY } from './lib/areas';
import { FoldForPage, foldedByPage } from './lib/page-fold';
import { CloudSidebar } from './components/CloudSidebar';
import { CommunityFloatPlace, CommunityFloatProvider } from './components/CommunityFloat';
import { Preview } from './components/Preview';
import { TodoPanel } from './components/todos/TodoList';
import { EventPanel } from './components/calendar/EventPanel';
import { CallPanel } from './components/CallPanel';
import { useBarSearch } from './hooks/useBarSearch';
import { SearchResults } from './SearchResults';
import { CloudProvider } from './hooks/useCloud';
import { useKeptPanel } from './hooks/useKeptPanel';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PageBefore, usePageBefore } from './hooks/useOpenedFrom';
import { SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';
import { Button } from '@/components/ui/button';
import { PageDots } from '@/components/page-dots';
import { XIcon } from '@phosphor-icons/react';

/**
 * Cloud – the workspace's files, below the app's header: the side bar with the places, the
 * page beside it, and over both whatever is open – a file, the search, a dialog, the uploads.
 */
export function Component() {
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  // The panel beside the page (a to-do, a file's details, an event, a call) goes along from page
  // to page; only ✕ or Esc closes it.
  useKeptPanel(workspace.id);
  // Where one came from: a page opened from an overview keeps its path (`useOpenedFrom`).
  const before = usePageBefore();
  // On a phone or tablet the side bar slides in over the page; a place picked closes it.
  const [menu, setMenu] = useState<string | null>(null);
  // A phone or tablet below lg has no room beside the page: the places come as a panel from the
  // left. A computer keeps the bar beside the page however narrow its window (`NARROW_QUERY`).
  const narrow = useMediaQuery(NARROW_QUERY);
  const open = narrow && menu === location.pathname;
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Taken: the page's own Esc (ending Bearbeiten) waits for the next.
      event.preventDefault();
      setMenu(null);
    };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [open]);
  // Beside the page it folds in to its icons; how it opens is one's own setting (`/einstellungen`).
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');
  // A tablet held across folds it while a page is open (`FoldForPage`), not as one's setting.
  const touch = useMediaQuery('(any-pointer: coarse)');
  const across = useMediaQuery('(orientation: landscape)');
  const [foldedFor, setFoldedFor] = useState<string | null>(null);
  const folded = sidebar === 'icons' || foldedFor === location.pathname;
  const foldForPage = useCallback(
    (path: string) => {
      if (touch && !narrow && across && foldedByPage.allowed) setFoldedFor(path);
    },
    [touch, narrow, across],
  );
  // The page, kept while the bar folds or opens: only the bar draws anew – the whole page drawn
  // again held the window up to 300ms and the glide stuttered (the user, 2026-12-18).
  const page = useMemo(() => <Page />, []);
  return (
    <SenderProvider workspace={workspace}>
      {/* Sender is these pages under `/nachrichten`: its tab title and desktop menu on top. */}
      {isSenderPath(location.pathname) && <SenderChrome />}
      <CloudProvider
        workspace={workspace}
        // A new area is typed on „Bereiche“'s page (the side bar lists no areas): it opens there.
        onAreaDraft={() => {
          const to = routes.cloudAreas(workspace.id);
          // On an area's page the column beside it takes the name (`CommunityLayout`).
          const besideColumn =
            !isSenderPath(location.pathname) &&
            /\/bereich\//.test(location.pathname) &&
            window.matchMedia(COMMUNITY_QUERY).matches;
          if (location.pathname !== to && !besideColumn) void navigate(to);
        }}
      >
        <PageBefore value={before}>
          {/* The side bar stands on the plain canvas, the dots behind the page only. */}
          <CommunityFloatProvider>
            <div className="relative flex min-h-0 flex-1 items-start bg-background">
              {!narrow && <CommunityFloatPlace folded={folded} />}
              {narrow ? (
                <PanelPresence>
                  {open && (
                    // The panel of the file's details (`SidePanel`), at the left.
                    <SidePanel
                      ref={panelRef}
                      side="left"
                      aria-labelledby={titleId}
                      onClose={() => setMenu(null)}
                    >
                      <SidePanelHeader>
                        <div className="flex items-center gap-2">
                          <h2
                            id={titleId}
                            className="min-w-0 flex-1 truncate text-base font-semibold text-foreground"
                          >
                            Orte
                          </h2>
                          <Button
                            aria-label="Schließen (Esc)"
                            size="icon"
                            onPress={() => setMenu(null)}
                            variant="ghost"
                            title="Schließen (Esc)"
                          >
                            <XIcon />
                          </Button>
                        </div>
                      </SidePanelHeader>
                      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
                        <CloudSidebar className="min-h-full w-full" onFold={() => {}} />
                      </div>
                    </SidePanel>
                  )}
                </PanelPresence>
              ) : (
                // No header beside it: the bar holds the app and the workspace, its rows
                // level with the page's head (`SideBarHead`). `data-cloud-sidebar`: out of the page's
                // crossfade when a view switches (index.css).
                <div data-cloud-sidebar className="sticky top-0 z-20 flex h-dvh shrink-0 p-2">
                  <CloudSidebar
                    className="h-full"
                    folded={folded}
                    head
                    onFold={(fold) => {
                      // Unfolded by hand: open from now on, till folded by hand again.
                      foldedByPage.allowed = fold;
                      if (!fold) setFoldedFor(null);
                      setSidebar(fold ? 'icons' : 'open');
                    }}
                  />
                </div>
              )}
              {/* A side panel (`data-cloud-panel`) lies over the page; only the buttons of its head
              give way to it (`useGiveWayToPanel`). */}
              <div className="relative isolate min-w-0 flex-1 self-stretch px-4 pt-2 bar-beside:px-2">
                <PageDots className="absolute inset-y-0 right-0 -left-1 -z-10" />
                {/* On a phone or tablet the places' button stands at the start of the page's head, as in
                  Sender (`MenuButton`): nothing floats over the page or its composer. */}
                <SenderMenuContext.Provider
                  value={
                    narrow
                      ? {
                          open,
                          toggle: () => setMenu(open ? null : location.pathname),
                          label: 'Orte zeigen',
                        }
                      : null
                  }
                >
                  <FoldForPage value={foldForPage}>{page}</FoldForPage>
                </SenderMenuContext.Provider>
              </div>
            </div>
          </CommunityFloatProvider>
        </PageBefore>
        <Preview />
        <TodoPanel />
        <EventPanel />
        <CallPanel />
        <ProfilePanel />
        <ThreadPanel />
        {/* One search for everything (`useBarSearch`): narrow in the header, wide ⇧⌘F alone. */}
        {narrow && (
          <HeaderCenter>
            <Search />
          </HeaderCenter>
        )}
      </CloudProvider>
    </SenderProvider>
  );
}

/** Cloud's search in the narrow header: opens the search's page (`SearchOpener`). */
function Search() {
  const { openSearch } = useBarSearch();
  return <SearchOpener onOpen={openSearch} />;
}

/**
 * The page – or, while „Neu“ asks for one (`?neu=`), the form for a conversation in its place;
 * while the header searches (`?suche=`), what it finds in detail.
 */
function Page() {
  const [params] = useSearchParams();
  const asked = params.get('neu');
  const sender = useSenderOrNull();
  const { searching, openSearch } = useBarSearch();
  // ⇧⌘F anywhere opens the search's page; there it goes to its field (`SearchResults`).
  useSearchKey(openSearch);
  if (searching) return <SearchResults />;
  if (sender && isNewKind(asked)) {
    return (
      <div className="flex h-[calc(100dvh-var(--app-header)-8px)] flex-col">
        <NewConversation kind={asked} />
      </div>
    );
  }
  return <Outlet />;
}
