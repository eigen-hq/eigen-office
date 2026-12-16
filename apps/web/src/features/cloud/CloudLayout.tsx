import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router';
import { routes } from '@/lib/routes';
import {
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
import { NARROW_QUERY } from '@/shell/SideBarHead';
import { isSearchKey } from '@/lib/keyboard';
import { searchKeyLabel } from '@/lib/platform';
import { cn, Icon, IconButton, Kbd, SidePanel, SidePanelHeader, useMediaQuery } from '@/ui';
import { FoldForPage, foldedByPage } from './lib/page-fold';
import { CloudSidebar } from './components/CloudSidebar';
import { Preview } from './components/Preview';
import { TodoPanel } from './components/todos/TodoList';
import { EventPanel } from './components/calendar/EventPanel';
import { CallPanel } from './components/CallPanel';
import { CloudCommands } from './components/CloudCommands';
import { useBarSearch } from './hooks/useBarSearch';
import { SearchResults } from './SearchResults';
import { CloudProvider } from './hooks/useCloud';
import { useKeptPanel } from './hooks/useKeptPanel';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PageBefore, usePageBefore } from './hooks/useOpenedFrom';
import { SIDEBAR_KEY, SIDEBAR_STATES } from './lib/kinds';
import { cloudChatPath } from './lib/chat-path';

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
  // Sender lives in Cloud.
  const chatPath = (channel: ChannelPlace) => cloudChatPath(workspace.id, channel);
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
              // No header beside it: the bar holds the app, the workspace and the search, its rows
              // level with the page's head (`SideBarHead`). `data-cloud-sidebar`: out of the page's
              // crossfade when a view switches (index.css).
              <div
                data-cloud-sidebar
                className="sticky top-0 z-(--z-overlay) flex h-dvh shrink-0 pt-3 pb-4 pl-4"
              >
                <CloudSidebar
                  className="h-full"
                  folded={folded}
                  search={(typing) => <Search inBar autoFocus={typing} />}
                  onFold={(fold) => {
                    // Unfolded by hand: open from now on, till folded by hand again.
                    foldedByPage.allowed = fold;
                    if (!fold) setFoldedFor(null);
                    setSidebar(fold ? 'icons' : 'open');
                  }}
                />
              </div>
            )}
            {/* The details' panel (`data-cloud-panel`) stands beside the page, not
              over it – as over Slider's presentations and the header's right end. A page's own
              column beside its content (`data-page-aside`: the calendar's, „KI zur Mail“) is lain
              over instead: only the content gives way, as far as the panel reaches past it.
              At once, not eased: a grid of tiles drawn anew each frame flickers. */}
            {/* Its dots fade out towards the side bar; a page's own grid (the Bibliothek's) gives way – its dots and its ground, or it would cover them. */}
            <div className="dot-grid min-w-0 flex-1 self-stretch px-4 pt-3 [--dot-fade-l:120px] [&_.dot-grid]:bg-none [&_.dot-grid]:bg-transparent md:[body:has([data-cloud-panel]):not(:has([data-page-aside]))_&]:mr-[412px] bar:pl-6">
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
                <FoldForPage value={foldForPage}>
                  <Page />
                </FoldForPage>
              </SenderMenuContext.Provider>
            </div>
          </div>
        </PageBefore>
        <Preview />
        <TodoPanel />
        <EventPanel />
        <CallPanel />
        {/* One field for everything (`useBarSearch`): in the side bar, narrow in the header. */}
        {narrow && (
          <HeaderCenter>
            <Search />
          </HeaderCenter>
        )}
        <CloudCommands />
        <SenderToast />
      </CloudProvider>
    </SenderProvider>
  );
}

/**
 * Cloud's search, in the side bar (narrow: the header): no field of its own – it opens the search's
 * page, typed into in its head (`SearchResults`), as ⇧⌘F does (`Page`). The user, 2026-12-16: „In
 * dem Moment, wo ich ⌘⇧F drücke oder auf dieses Suchen, soll sich direkt diese Suchseite öffnen.“
 */
function Search({ inBar, autoFocus }: { inBar?: boolean; autoFocus?: boolean }) {
  const { searching, openSearch } = useBarSearch();
  const label = 'Dateien, Bereiche, Chats, Personen und Mails suchen';
  // The folded bar's magnifier unfolded it for this.
  useEffect(() => {
    if (autoFocus) openSearch();
    // Once, as it unfolds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);
  if (!inBar)
    return (
      <IconButton
        icon="search"
        label={label}
        title={`Suchen (${searchKeyLabel('main')})`}
        variant="glass"
        size="lg"
        onClick={openSearch}
      />
    );
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={searching}
      onClick={openSearch}
      className={cn(
        'flex h-9 min-w-0 flex-1 items-center gap-3 rounded-control px-3 text-sm text-fg-subtle outline-none',
        'transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-focus',
        searching && 'text-fg',
      )}
    >
      <Icon name="search" size={20} className="shrink-0" />
      <span className="truncate">Suchen</span>
      <Kbd>{searchKeyLabel('main')}</Kbd>
    </button>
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
  const { searching, openSearch } = useBarSearch();
  // ⇧⌘F anywhere opens the search's page; there it goes to its field (`SearchResults`).
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event, 'main') || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    openSearch();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (searching) return <SearchResults />;
  if (sender && isNewKind(asked)) {
    return (
      <div className="flex h-[calc(100dvh-var(--app-header)-12px)] flex-col">
        <NewConversation kind={asked} inCloud />
      </div>
    );
  }
  return <Outlet />;
}
