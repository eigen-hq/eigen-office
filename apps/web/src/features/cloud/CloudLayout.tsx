import { useCallback, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { routes } from '@/lib/routes';
import {
  isNewKind,
  NewConversation,
  ChatProvider,
  useChatOrNull,
  ProfilePanel,
  ThreadPanel,
} from '@/features/chat';
import { useWorkspace } from '@/features/workspaces';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { BarActionsProvider, BarBackProvider, BarFieldProvider } from '@/lib/path-end';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useRoomOverKeyboard } from '@/hooks/use-screen-keyboard';
import { COMMUNITY_QUERY } from './lib/areas';
import { FoldForPage, foldedByPage } from './lib/page-fold';
import { CloudSidebar } from './components/CloudSidebar';
import { CommunityFloatPlace, CommunityFloatProvider } from './components/CommunityFloat';
import { PageBackRow } from './components/PageBack';
import { PlacesBar } from './components/PlacesBar';
import { Preview } from './components/Preview';
import { TodoPanel } from './components/todos/TodoList';
import { EventPanel } from './components/calendar/EventPanel';
import { CallPanel } from './components/CallPanel';
import { CloudProvider } from './hooks/useCloud';
import { useCoversAhead } from './hooks/useCoversAhead';
import { useKeptPanel } from './hooks/useKeptPanel';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PageBefore, usePageBefore } from './hooks/useOpenedFrom';
import { SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';
import { PageDots } from '@/components/page-dots';

/**
 * Cloud – the workspace's files: the side bar with the places (a phone's `PlacesBar`), the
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
  // A phone has no room beside the page: its places stand at the lower edge (`PlacesBar`). A
  // computer keeps the bar beside the page however narrow its window (`NARROW_QUERY`).
  const narrow = useMediaQuery(NARROW_QUERY);
  useRoomOverKeyboard();
  // Where the page's search floats over that bar.
  const [barField, setBarField] = useState<HTMLElement | null>(null);
  // Where the page's actions stand: beside that bar folded, not seen while it is open.
  const [barActions, setBarActions] = useState<HTMLElement | null>(null);
  // Where that bar folded leads back to, on a page deeper than a place.
  const [barBack, setBarBack] = useState<string | null>(null);
  // Beside the page it folds in to its icons; how it opens is one's own setting („Einstellungen“).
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
    <ChatProvider workspace={workspace}>
      <CloudProvider
        workspace={workspace}
        // A new area is typed on „Bereiche“'s page (the side bar lists no areas): it opens there.
        onAreaDraft={() => {
          const to = routes.cloudAreas(workspace.id);
          // On an area's page the column beside it takes the name (`CommunityLayout`).
          const besideColumn =
            /\/bereich\//.test(location.pathname) && window.matchMedia(COMMUNITY_QUERY).matches;
          if (location.pathname !== to && !besideColumn) void navigate(to);
        }}
      >
        <PageBefore value={before}>
          {/* The side bar stands on the plain canvas, the dots behind the page only. */}
          <CommunityFloatProvider>
            <div className="relative flex min-h-0 flex-1 items-start bg-background">
              {!narrow && <CommunityFloatPlace folded={folded} />}
              {!narrow && (
                // No header beside it: the bar holds the app and the workspace, its rows
                // level with the page's head (`SideBarHead`). `data-cloud-sidebar`: out of the page's
                // crossfade when a view switches (index.css).
                <div
                  data-cloud-sidebar
                  className="sticky top-0 z-20 flex h-dvh shrink-0 p-2 pt-(--page-top)"
                >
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
              <div
                data-cloud-page=""
                className="relative isolate min-w-0 flex-1 self-stretch px-2 pt-(--page-top)"
              >
                <PageDots className="absolute inset-y-0 right-0 -left-1 -z-10" />
                <BarFieldProvider value={barField}>
                  <BarActionsProvider value={barActions}>
                    <BarBackProvider value={setBarBack}>
                      <FoldForPage value={foldForPage}>{page}</FoldForPage>
                    </BarBackProvider>
                  </BarActionsProvider>
                </BarFieldProvider>
              </div>
            </div>
            {narrow && (
              <PlacesBar fieldRef={setBarField} actionsRef={setBarActions} back={barBack} />
            )}
          </CommunityFloatProvider>
        </PageBefore>
        <Preview />
        <TodoPanel />
        <EventPanel />
        <CallPanel />
        <ProfilePanel />
        <ThreadPanel />
      </CloudProvider>
    </ChatProvider>
  );
}

/** The page – or, while „Neu“ asks for one (`?neu=`), the form for a conversation in its place. */
function Page() {
  const [params] = useSearchParams();
  // The page „Neu“ was opened over.
  const { pathname } = useLocation();
  useCoversAhead();
  const asked = params.get('neu');
  const chatUi = useChatOrNull();
  if (chatUi && isNewKind(asked)) {
    return (
      <div className="flex h-[calc(100dvh-var(--app-foot)-var(--page-top))] flex-col gap-1">
        <PageBackRow to={pathname} />
        <NewConversation kind={asked} />
      </div>
    );
  }
  return <Outlet />;
}
