import { useQueries } from '@tanstack/react-query';
import { cloudAccessAtLeast, cloudNameKey, type Attachment, type CloudNode } from '@slider/shared';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { cloudListQuery, useCloudList } from '@/lib/api';
import { SELECT_ID } from '@/lib/collection-selection';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { useAttachments } from '@/features/attachments';
import { Composer } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { InHead } from '@/lib/head-row';
import { cn, SegmentedControl, Spinner } from '@/ui';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowser, FileBrowserSkeleton, type CloudItems } from './components/FileBrowser';
import { PageScreen } from './components/PageScreen';
import { ScopeTabs } from './components/ScopeTabs';
import { OpensHere, useCloud } from './hooks/useCloud';
import { useStoredChoice } from './hooks/useStoredChoice';
import { CLOUD_SORTS, SORT_TURNS, sortNodes } from './lib/kinds';
import { ON_COVER, useFileCover } from './hooks/usePageCover';
import { isWorkspaceOwn } from './lib/areas';
import {
  isHomePage,
  isPageName,
  NEW_PAGE_PARAM,
  NOTES_FOLDER,
  pageTitle,
  useCreateNote,
} from './lib/pages';
import {
  ALL_SCOPE,
  OWN_SCOPE,
  SCOPE_PARAM,
  scopeTabs,
  useScope,
  WORKSPACE_SCOPE,
} from './lib/scopes';

/*
 * „Notizen“: one's own pages, quickly written. Over them a field as the to-dos' (`QuickAdd`):
 * typed, Enter makes the note – the first line its title – and opens it; ⌘↵ or the spark, or a
 * voice message or video sent alone, has the workspace's quick model write its title and text
 * from what was said (`services/notes.ts`); files put on it go into one's own „Notiz-Dateien“,
 * linked from it. The notes as tiles (the top of each, as it reads) or rows, the last changed
 * first; a click opens one, its details by a right click. Open, the notes stay at its left as a
 * column, to go from one to the next (`/notizen/:pageId`): the field and the same tiles or rows
 * where they stood, one tile wide – the page only grows the note beside them, and with motion
 * they slide there (a view transition). They lie in „Meine Dateien“'s „Notizen“ as pages
 * (`app: 'pages'`). An area's pages stay in the area, under its Startseite – one's own place was
 * „Seiten“, then „Privat“; the user wants notes (2026-12-15).
 */

const NOTE_VIEWS = ['tiles', 'list'] as const;
const useNoteView = () => useViewChoice('slider.cloud.view:notes', NOTE_VIEWS, 'tiles');

/** The tiles' grid (`TILE_GRID`): tracks at least 188 px, 16 px apart. */
const TILE_MIN = 188;
const TILE_GAP = 16;
/** How wide a tile of the grid is in `width`: the open note's column is one of them. */
function tileWidth(width: number) {
  const tracks = Math.max(1, Math.floor((width + TILE_GAP) / (TILE_MIN + TILE_GAP)));
  return (width - TILE_GAP * (tracks - 1)) / tracks;
}

/** Rows need room for a name, the line under it and the date; a tile is one tile wide. */
const LIST_COLUMN = 320;
function columnWidth(view: (typeof NOTE_VIEWS)[number], width: number) {
  const tile = tileWidth(width);
  return view === 'list' ? Math.max(LIST_COLUMN, tile) : tile;
}

/*
 * Between the notes and one open: the field and each note keep a name for the view transition
 * (`.cloud-fly`, as into a folder) – they slide from the grid to the column and back, the rest
 * crossfades. Named only while it runs: a named element is a backdrop root (`lib/fly.ts`).
 */
const MORPH_MS = 650;
let morphing = false;
function nameForMorph(on: boolean) {
  for (const element of document.querySelectorAll<HTMLElement>(
    `[data-note-field], [data-note-morph] [${SELECT_ID}]`,
  )) {
    if (!on) {
      element.style.removeProperty('view-transition-name');
      element.style.removeProperty('view-transition-class');
      continue;
    }
    const id = element.getAttribute(SELECT_ID);
    element.style.setProperty('view-transition-name', id ? `note-${id}` : 'note-field');
    element.style.setProperty('view-transition-class', 'cloud-fly note-morph');
  }
}
/** The page drawn anew while a morph runs: what it shows is named too. */
function useMorphNames() {
  useLayoutEffect(() => {
    if (morphing) nameForMorph(true);
  });
}
function morph(go: (animate: boolean) => void) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !('startViewTransition' in document)) return go(false);
  morphing = true;
  nameForMorph(true);
  go(true);
  setTimeout(() => {
    morphing = false;
    nameForMorph(false);
  }, MORPH_MS);
}

/**
 * The notes' tab (`?von=`), as „Dateien“'s: all one reaches, one's own, the workspace's, then each
 * area's – an area's notes are its pages. Kept in a note's address opened from it (`search`): the
 * column beside it and the way back show the same tab.
 */
function useNotesScope() {
  const ui = useCloud();
  const areas = ui.home?.areas ?? [];
  const { tabs, current } = scopeTabs(
    areas,
    useScope(),
    { own: 'Nur du siehst sie', workspace: 'Alle im Workspace sehen sie' },
    ui.workspace.name,
  );
  const root = areas.find((each) => isWorkspaceOwn(each));
  // The workspace's own not known (yet): all of it, never one's own under its name.
  const scope = current === WORKSPACE_SCOPE && !root ? ALL_SCOPE : current;
  const area =
    scope === WORKSPACE_SCOPE
      ? (root ?? null)
      : scope === ALL_SCOPE || scope === OWN_SCOPE
        ? null
        : (areas.find((each) => each.id === scope) ?? null);
  const search = current === ALL_SCOPE ? '' : `?${SCOPE_PARAM}=${encodeURIComponent(current)}`;
  return { tabs, current, scope, area, search };
}

/** Where a note from the field goes: one's own „Notizen“, or an area's top. */
type NotePlace = { parentId: string | null } | { areaId: string };

/**
 * The notes of the open tab, the last changed first: one's own – „Notizen“ (made with the first),
 * its pages – and the areas' pages (not their Startseite: it is the area's, reached there).
 */
function useNotes() {
  const ui = useCloud();
  const { workspace } = ui;
  const at = useNotesScope();
  const areas = ui.home?.areas ?? [];
  const ownFiles = ui.home?.ownFiles !== false;
  const mine = ownFiles && (at.scope === ALL_SCOPE || at.scope === OWN_SCOPE);
  // „Notizen“ is the pages' – or, with files of one's own in it from before, still a folder of them.
  const top = useCloudList(workspace.id, { scope: 'folder', app: 'pages' }, mine);
  const topFiles = useCloudList(workspace.id, { scope: 'folder' }, mine);
  const isNotes = (node: { kind: string; name: string }) =>
    node.kind === 'folder' && node.name === NOTES_FOLDER;
  const folder = top.data?.nodes.find(isNotes) ?? topFiles.data?.nodes.find(isNotes) ?? null;
  const inside = useCloudList(
    workspace.id,
    { scope: 'folder', folder: folder?.id ?? '', app: 'pages' },
    mine && Boolean(folder),
  );
  const places = at.scope === ALL_SCOPE ? areas : at.area ? [at.area] : [];
  const theirs = useQueries({
    queries: places.map((area) =>
      cloudListQuery(workspace.id, { scope: 'folder', area: area.id, app: 'pages' }),
    ),
  });
  const notes = [
    ...(mine && folder ? (inside.data?.nodes ?? []) : []),
    ...theirs.flatMap((each) => (each.data?.nodes ?? []).filter((node) => !isHomePage(node.name))),
  ]
    // Pages only: a diagram drawn on one lies beside it too.
    .filter((node) => node.kind === 'file' && isPageName(node.name))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const own = folder ? inside : top;
  const failed =
    (mine && own.isLoadingError ? own : null) ?? theirs.find((each) => each.isLoadingError);
  const listing = {
    isPending: (mine && own.isPending) || theirs.some((each) => each.isPending),
    failed: failed?.error?.message ?? null,
    refetch: () => {
      if (mine) void own.refetch();
      for (const each of theirs) void each.refetch();
    },
  };
  // New notes: into the area of its tab where one may add there, else one's own.
  const place: NotePlace | null = at.area
    ? cloudAccessAtLeast(at.area.access, 'edit')
      ? { areaId: at.area.id }
      : null
    : ownFiles
      ? { parentId: folder?.id ?? null }
      : null;
  return { ownFiles, folder, listing, notes, place, at };
}

type Notes = ReturnType<typeof useNotes>;

export function Component() {
  const { pageId } = useParams();
  const ui = useCloud();
  const navigate = useNavigate();
  const notes = useNotes();
  const shown = notes.notes;
  // From the notes to one: it slides into the column; from one to the next: the column stays.
  const goTo = useCallback(
    (to: string) => {
      if (pageId) void navigate(to);
      else morph((animate) => void navigate(to, { viewTransition: animate }));
    },
    [pageId, navigate],
  );
  // A note opens here, not at its page's own address and back (`PagePage`).
  const open = useCallback(
    (node: CloudNode) => {
      if (node.kind !== 'file' || !isPageName(node.name)) return false;
      if (!shown.some((each) => each.id === node.id)) return false;
      goTo(`${routes.cloudNote(ui.workspace.id, node.id)}${notes.at.search}`);
      return true;
    },
    [shown, goTo, ui.workspace.id, notes.at.search],
  );
  useMorphNames();
  return (
    <OpensHere open={open}>
      {pageId ? (
        <OpenNote pageId={pageId} notes={notes} goTo={goTo} />
      ) : (
        <Overview notes={notes} goTo={goTo} />
      )}
    </OpensHere>
  );
}

function Overview({ notes: all, goTo }: { notes: Notes; goTo: (to: string) => void }) {
  const ui = useCloud();
  const { workspace } = ui;
  const { ownFiles, listing, notes, place, at } = all;
  // The page's own field (⌘F): those with every word in their title or words.
  const [query, setQuery] = useState('');
  // As rows the header sorts (newest first unless changed); the tiles keep that order.
  const [sort, setSort] = useStoredChoice('slider.cloud.sort:notes', CLOUD_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice('slider.cloud.sort-turn:notes', SORT_TURNS, 'as-is');
  const found = useMemo(
    () => sortNodes(notesSaying(notes, query), sort, turn),
    [notes, query, sort, turn],
  );
  const excerpts = useMemo(
    () => Object.fromEntries(found.map((note) => [note.id, note.excerpt ?? ''])),
    [found],
  );
  const [view, setView] = useNoteView();

  return (
    <CloudPage
      docTitle="Notizen"
      head="notes"
      title={<ScopeTabs tabs={at.tabs} current={at.current} />}
      crumbs={[{ label: 'Notizen' }]}
      barRow={routes.cloudNotes(workspace.id)}
      nodes={found}
      headRow
    >
      {(selection) =>
        !ownFiles && at.scope === OWN_SCOPE ? (
          <Empty
            icon="noteStack"
            title="Keine Notizen"
            message="Eigene Dateien sind in diesem Workspace aus."
          />
        ) : (
          <>
            {/* The new note's field, the search and how they are shown: one line – as Agenten's, in
                the page's head (on its picture). */}
            <InHead>
              {selection.bar}
              <div className={cn('flex items-center gap-2', selection.bar && 'hidden')}>
                {place ? (
                  <div className="min-w-48 flex-1">
                    <NoteField place={place} goTo={goTo} />
                  </div>
                ) : (
                  <span className="flex-1" />
                )}
                {notes.length > 0 && (
                  <ViewSearch label="Notizen durchsuchen" value={query} onChange={setQuery} />
                )}
                {notes.length > 0 && (
                  <SegmentedControl
                    label="Ansicht"
                    iconOnly
                    value={view}
                    onChange={setView}
                    segments={[
                      { value: 'tiles', label: 'Kachelansicht', icon: 'gridView' },
                      { value: 'list', label: 'Listenansicht', icon: 'viewList' },
                    ]}
                    className="shrink-0"
                  />
                )}
              </div>
            </InHead>
            {listing.isPending ? (
              <FileBrowserSkeleton view={view} />
            ) : listing.failed ? (
              <LoadFailed message={listing.failed} onRetry={listing.refetch} />
            ) : notes.length === 0 ? (
              <Empty
                icon="noteStack"
                title="Noch keine Notiz"
                message="Schreib oder sprich oben, was du festhalten willst."
              />
            ) : found.length === 0 ? (
              <Empty icon="search" title="Keine Treffer" message={`Keine Notiz sagt „${query}“.`} />
            ) : (
              <div data-note-morph="">
                <FileBrowser
                  nodes={found}
                  mode="folder"
                  view={view}
                  selection={selection}
                  notes={excerpts}
                  plain
                  sorting={{
                    sort,
                    turn,
                    onSort: (next) => {
                      setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
                      setSort(next);
                    },
                  }}
                />
              </div>
            )}
          </>
        )
      }
    </CloudPage>
  );
}

/**
 * The field over the notes, as the to-dos' (`QuickAdd`): Enter makes the note as typed, ⌘↵ or
 * the spark – or a recording sent alone – has the AI write it; files, a video or a voice message
 * go with it. Made, it opens – where one still is on the notes; else a toast leads to it.
 */
function NoteField({
  place,
  goTo,
  beside = false,
}: {
  place: NotePlace;
  goTo: (to: string) => void;
  /** Beside an open note: what is typed is the note's, not the field's (`useTypeInto`). */
  beside?: boolean;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const create = useCreateNote(workspace.id);
  const { search } = useNotesScope();
  const attach = useAttachments({
    workspaceId: workspace.id,
    keep: `notes:${workspace.id}`,
    onError: (text) => ui.notify(text, 'danger'),
  });
  // How many the AI is writing right now: shown under the field till they open.
  const [writing, setWriting] = useState(0);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const make = async (text: string, files: Attachment[], write: boolean) => {
    const byAi = write || !text.trim();
    if (byAi) setWriting((now) => now + 1);
    try {
      const note = await create({
        text,
        attachments: files.map((file) => file.id),
        write,
        ...('areaId' in place
          ? { areaId: place.areaId }
          : place.parentId
            ? { parentId: place.parentId }
            : {}),
      });
      const to = `${routes.cloudNote(workspace.id, note.id)}${search ? `${search}&` : '?'}${NEW_PAGE_PARAM}`;
      if (here.current) goTo(to);
      else {
        ui.notify(`„${pageTitle(note.name)}“ ist fertig`, 'neutral', {
          label: 'Öffnen',
          run: () => void navigate(to),
        });
      }
      return true;
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Fehler', 'danger');
      return false;
    } finally {
      if (byAi) setWriting((now) => now - 1);
    }
  };
  return (
    <div data-note-field="" className="flex w-full min-w-0 flex-col gap-1.5">
      <Composer
        conversationId={`notes:${workspace.id}`}
        keepDraft={false}
        rich={false}
        variant="top"
        label="Neue Notiz"
        placeholder="Neue Notiz …"
        people={[]}
        attach={attach}
        maxHeight={200}
        focusOnOpen={false}
        typeInto={!beside}
        memoWithWords
        onSend={(text, files) => make(text, files, false)}
        onAsk={(text, files) => make(text, files, true)}
        askLabel="Von der KI als Notiz schreiben lassen"
      />
      {writing > 0 && (
        <p role="status" className="flex items-center gap-2 px-3 text-caption text-fg-subtle">
          <Spinner size={14} />
          Die KI schreibt die Notiz …
        </p>
      )}
    </div>
  );
}

/**
 * A note open, the notes at its left as they were (Apple Notes' column): the overview's field and
 * its tiles or rows where they stood, one tile wide – the open one picked. A click goes to the next.
 */
function OpenNote({
  pageId,
  notes: all,
  goTo,
}: {
  pageId: string;
  notes: Notes;
  goTo: (to: string) => void;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { folder, notes, place, at } = all;
  const [view] = useNoteView();
  // Where it lies: its area's top or one's own „Notizen“ (its pages beside it, its files).
  const open = notes.find((each) => each.id === pageId);
  // Its picture lies behind the column's top too: the field on it light, as the note's tools.
  const onCover = Boolean(useFileCover(pageId).data);
  const excerpts = useMemo(
    () => Object.fromEntries(notes.map((note) => [note.id, note.excerpt ?? ''])),
    [notes],
  );
  // The open one is the one in hand; nothing else is picked here.
  const picked = useMemo<CloudItems>(
    () => ({
      selected: new Set([pageId]),
      onModifiedClick: () => false,
      onSelectionMenu: () => {},
    }),
    [pageId],
  );
  // One tile of the overview's grid wide, measured before it is drawn.
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    setWidth(element.getBoundingClientRect().width);
    const watch = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const notesBase = routes.cloudNotes(workspace.id);
  const notesHome = `${notesBase}${at.search}`;
  return (
    <div
      ref={frame}
      className="group/note flex gap-4"
      style={{ '--note-column': `${columnWidth(view, width || TILE_MIN)}px` } as CSSProperties}
      // Back to the notes by the path: they slide back into the grid.
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a');
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (new URL(link.href).pathname !== notesBase) return;
        event.preventDefault();
        event.stopPropagation();
        morph((animate) => void navigate(notesHome, { viewTransition: animate }));
      }}
    >
      {/* The overview's rhythm: its title's and its path's rows (CloudPage: 36 + 4 + 36 + 2 px)
          above the field, level with the note's tools – the column starts there, not over the
          path, whose links take clicks (2px over it for the field's ring); the list 8 px under it, level with the side bar's rows;
          8 px aside for a picked tile's ring. Over the note's picture where it has one
          (it lies behind the column's top too). */}
      <aside
        aria-label="Notizen"
        data-note-morph=""
        className="-ml-2 mt-[76px] flex h-[calc(100dvh-var(--app-header)-88px)] w-[calc(var(--note-column)+1rem)] shrink-0 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-6 group-has-data-page-cover/note:relative group-has-data-page-cover/note:z-1 max-lg:hidden"
      >
        <div className="contents" style={onCover ? ON_COVER : undefined}>
          {place && <NoteField place={place} goTo={goTo} beside />}
        </div>
        <FileBrowser
          nodes={notes}
          mode="folder"
          view={view}
          selection={picked}
          notes={excerpts}
          plain
          headRoom={false}
        />
      </aside>
      {/* The path and the title over the column, where the notes had theirs. */}
      <div className="min-w-0 flex-1 lg:[--head-shift:calc(var(--note-column)+1.5rem)]">
        <PageScreen
          key={pageId}
          pageId={pageId}
          place={{
            workspaceId: workspace.id,
            areaId: open ? open.areaId : null,
            parentId: open ? open.parentId : (folder?.id ?? null),
          }}
          crumbs={(title) => [{ label: 'Notizen', to: notesHome }, { label: title }]}
          barRow={notesHome}
          fresh={params.has(NEW_PAGE_PARAM)}
        />
      </div>
    </div>
  );
}

/** Notes with every word of `query` in their title or the start of their words. */
function notesSaying(notes: readonly CloudNode[], query: string) {
  const words = cloudNameKey(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes;
  return notes.filter((note) => {
    const said = cloudNameKey(`${note.name} ${note.excerpt ?? ''}`);
    return words.every((word) => said.includes(word));
  });
}

/**
 * `/dateien/seiten` (before „Notizen“): one's own lead here, a place's („?von=“ the workspace or
 * an area) to its Startseite.
 */
export function Redirect() {
  const ui = useCloud();
  const { workspace } = ui;
  const scope = useScope();
  if (scope === OWN_SCOPE || scope === ALL_SCOPE)
    return <Navigate to={routes.cloudNotes(workspace.id)} replace />;
  const areas = ui.home?.areas;
  if (!areas) return null;
  const areaId = scope === WORKSPACE_SCOPE ? areas.find((each) => isWorkspaceOwn(each))?.id : scope;
  return (
    <Navigate
      to={areaId ? routes.cloudArea(workspace.id, areaId) : routes.cloudNotes(workspace.id)}
      replace
    />
  );
}
