import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useCloudAsk } from '@/lib/api';
import { routes } from '@/lib/routes';
import {
  HeaderSearch,
  isNewKind,
  NewConversation,
  SenderMenuContext,
  SenderProvider,
  SenderToast,
  useSenderOrNull,
  type ChannelPlace,
} from '@/features/sender';
import { useWorkspace } from '@/features/workspaces';
import { HeaderCenter } from '@/shell/HeaderCenter';
import { IconButton, SidePanel, SidePanelHeader, useMediaQuery } from '@/ui';
import { CloudChat } from './components/CloudChat';
import { FoldForPage, foldedByPage } from './lib/page-fold';
import { CloudSidebar } from './components/CloudSidebar';
import { Preview } from './components/Preview';
import { TodoPanel } from './components/todos/TodoList';
import { EventPanel } from './components/calendar/EventPanel';
import { CallPanel } from './components/CallPanel';
import { CloudCommands } from './components/CloudCommands';
import { forgetTyped, useBarSearch } from './hooks/useBarSearch';
import { SearchResults } from './SearchResults';
import { CloudProvider, useCloud } from './hooks/useCloud';
import type { TodosArrival } from './components/todos/TodoList';
import { useKeptPanel } from './hooks/useKeptPanel';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PageBefore, usePageBefore } from './hooks/useOpenedFrom';
import { SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';

/**
 * Cloud – the workspace's files, below the app's header: the side bar with the places, the
 * page beside it, and over both whatever is open – a file, the search, a dialog, the uploads.
 */
export function Component() {
  const workspace = useWorkspace();
  const location = useLocation();
  // The panel beside the page (a to-do, a file's details, an event, a call) goes along from page
  // to page; only ✕ or Esc closes it.
  useKeptPanel(workspace.id);
  // Where one came from: a page opened from an overview keeps its path (`useOpenedFrom`).
  const before = usePageBefore();
  // On narrow screens the side bar slides in over the page; a place picked closes it.
  const [menu, setMenu] = useState<string | null>(null);
  // Below lg there is no room beside the page: the places come as a panel from the left.
  const narrow = useMediaQuery('(max-width: 1023px)');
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
  // Sender lives in Cloud: an area's channels are its „Chat“, people and groups under the areas.
  const chatPath = (channel: ChannelPlace) =>
    channel.areaId
      ? routes.cloudAreaChat(
          workspace.id,
          channel.areaId,
          channel.kind === 'area' ? undefined : channel.id,
        )
      : routes.cloudChat(workspace.id, channel.id);
  return (
    <SenderProvider
      workspace={workspace}
      pathOf={chatPath}
      agentPath={(agentId) => routes.cloudAgent(workspace.id, agentId)}
      homePath={routes.cloud(workspace.id)}
      draftsPath={routes.cloudDrafts(workspace.id)}
      areasPath={routes.cloudAreas(workspace.id)}
      mailPath={routes.cloudMail(workspace.id)}
      mailThreadPath={(threadId) => routes.cloudMailThread(workspace.id, threadId)}
      mailAccountsPath={routes.cloudMailAccounts(workspace.id)}
      newMailboxPath={routes.cloudNewMailbox(workspace.id)}
      newBase={routes.cloud(workspace.id)}
    >
      <CloudProvider
        workspace={workspace}
        // A new area is typed in the side bar: its panel opens for it, folded it unfolds – as by
        // its button.
        onAreaDraft={() => {
          if (narrow) setMenu(location.pathname);
          else if (folded) {
            foldedByPage.allowed = false;
            setFoldedFor(null);
            setSidebar('open');
          }
        }}
      >
        <PageBefore value={before}>
          {/* The side bar stands on the plain canvas, the dots behind the page only. */}
          <div className="relative flex min-h-0 flex-1 items-start bg-ground">
            {narrow ? (
              open && (
                // The panel of the file's details (`SidePanel`), at the left.
                <SidePanel ref={panelRef} side="left" aria-labelledby={titleId}>
                  <SidePanelHeader gap="sm">
                    <div className="flex items-center gap-2">
                      <h2
                        id={titleId}
                        className="min-w-0 flex-1 truncate text-base font-semibold text-fg"
                      >
                        Orte
                      </h2>
                      <IconButton
                        icon="close"
                        label="Schließen (Esc)"
                        size="sm"
                        onClick={() => setMenu(null)}
                      />
                    </div>
                  </SidePanelHeader>
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
                    <CloudSidebar className="min-h-full w-full" onFold={() => {}} />
                  </div>
                </SidePanel>
              )
            ) : (
              // Its fold button stands in a row of its own under the header, level with the page's
              // path (`pt-8`). `data-cloud-sidebar`: out of the page's crossfade when a view switches
              // (index.css) – and the header's logo moves onto the axis of the bar's icons.
              <div
                data-cloud-sidebar
                className="sticky top-0 z-(--z-overlay) flex h-[calc(100dvh-60px)] shrink-0 pt-8 pb-4 pl-4"
              >
                <CloudSidebar
                  className="h-full"
                  folded={folded}
                  onFold={(fold) => {
                    // Unfolded by hand: open from now on, till folded by hand again.
                    foldedByPage.allowed = fold;
                    if (!fold) setFoldedFor(null);
                    setSidebar(fold ? 'icons' : 'open');
                  }}
                />
              </div>
            )}
            {/* The details' and the chat's panel (`data-cloud-panel`) stand beside the page, not
              over it – as over Slider's presentations and the header's right end. A page's own
              column beside its content (`data-page-aside`: the calendar's, „KI zur Mail“) is lain
              over instead: only the content gives way, as far as the panel reaches past it.
              At once, not eased: a grid of tiles drawn anew each frame flickers. */}
            {/* Its dots fade out towards the side bar; a page's own grid (the Bibliothek's) gives way – its dots and its ground, or it would cover them. */}
            <div className="dot-grid min-w-0 flex-1 self-stretch px-4 pt-8 [--dot-fade-l:120px] [&_.dot-grid]:bg-none [&_.dot-grid]:bg-transparent md:[body:has([data-cloud-panel]):not(:has([data-page-aside]))_&]:mr-[412px] lg:pl-6">
              {/* Below lg the places' button stands at the start of the page's head, as in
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
                <FoldForPage value={foldForPage}>
                  <Page />
                </FoldForPage>
              </SenderMenuContext.Provider>
            </div>
          </div>
        </PageBefore>
        <CloudChat />
        <Preview />
        <TodoPanel />
        <EventPanel />
        <CallPanel />
        {/* In the middle of the header: one field for everything (`useBarSearch`). */}
        <HeaderCenter>
          <Search />
        </HeaderCenter>
        <CloudCommands />
        <SenderToast />
      </CloudProvider>
    </SenderProvider>
  );
}

/**
 * Cloud's field in the header, for anything: while one types, the page shows what it finds, files,
 * folders, areas, chats, people and mails (`SearchResults`) – no panel under the field. ↵ asks the
 * AI where it takes one: „Aufgaben“ (what is up now lit there), or nowhere – the hits stay.
 */
function Search() {
  const ui = useCloud();
  const navigate = useNavigate();
  const { query, setQuery } = useBarSearch();
  const ask = useCloudAsk(ui.workspace.id);
  const send = (text: string) =>
    ask.mutate(text, {
      onSuccess: (answer) => {
        if (answer.reason) ui.notify(answer.reason, 'danger');
        if (answer.place !== 'todos') return;
        // The search ends in the same step: one navigation, no ?suche= left behind.
        forgetTyped();
        void navigate(routes.cloudTodos(ui.workspace.id), {
          state: { light: answer.now ? 'now' : null } satisfies TodosArrival,
        });
      },
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  return (
    <HeaderSearch
      query={query}
      onQuery={setQuery}
      label="Dateien, Bereiche, Chats, Personen und Mails suchen"
      onAsk={send}
      asking={ask.isPending}
    />
  );
}

/**
 * The page – or, while „Neu“ asks for one (`?neu=`), the form for a conversation in its place;
 * while the header searches (`?suche=`), what it finds in detail.
 */
function Page() {
  const [params] = useSearchParams();
  const asked = params.get('neu');
  const sender = useSenderOrNull();
  const { searching } = useBarSearch();
  if (searching) return <SearchResults />;
  if (sender && isNewKind(asked)) {
    return (
      <div className="flex h-[calc(100dvh-92px)] flex-col">
        <NewConversation kind={asked} inCloud />
      </div>
    );
  }
  return <Outlet />;
}
