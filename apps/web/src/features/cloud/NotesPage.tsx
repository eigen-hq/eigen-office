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
import { cloudListQuery, useCloudList, useProjects } from '@/lib/api';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { useAttachments } from '@/features/attachments';
import { Composer } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { useColumnSearch } from '@/hooks/use-column-search';
import { Fold } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { Button } from '@/components/ui/button';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowserSkeleton, type CloudItems } from './components/FileBrowser';
import { PageScreen } from './components/PageScreen';
import {
  NO_NOTE_COLUMNS,
  NoteCards,
  NoteCardsSkeleton,
  noteColumnText,
  NoteList,
  type NoteSort,
} from './components/NoteList';
import { PlaceTitle } from './components/PlaceTitle';
import { OpensHere, useCloud } from './hooks/useCloud';
import { useScopeCover } from './hooks/useScopeCover';
import { useStoredChoice } from './hooks/useStoredChoice';
import { CARD_GAP, CARD_MIN } from './lib/cards';
import { SORT_TURNS, sortNodes } from './lib/kinds';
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
import { Spinner } from '@/components/ui/spinner';
import {
  ListBulletsIcon,
  MagnifyingGlassIcon,
  NewspaperClippingIcon,
  NotePencilIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';

/*
 * „Notizen“: one's own pages, quickly written – laid out as „Aufgaben“ and Post (the user,
 * 2026-12-21): the place's picture over the head, the place open as the title (a click lists the
 * others), under it the views as tabs, on their right the search and „Neue Notiz“. That opens the
 * field over the notes: typed, Enter makes the note – the first line its title – and opens it;
 * ⌘↵ or the spark, or a voice message or video sent alone, has the workspace's quick model write
 * its title and text from what was said (`services/notes.ts`); files put on it go into one's own
 * „Notiz-Dateien“, linked from it. The notes as rows (`NoteList`) or cards
 * (`NoteCards`), the last changed first; a double click opens one, its details by a right click.
 * Open, the notes stay at its left as a column, to go from one to the next (`/notizen/:pageId`):
 * „Neue Notiz“ and the notes as cards, one wide. They lie in „Mein Bereich“'s „Notizen“ as pages
 * (`app: 'pages'`). An area's pages stay in the area, under its Startseite – one's own place was
 * „Seiten“, then „Privat“; the user wants notes (2026-12-15).
 */

const NOTE_VIEWS = ['list', 'tiles'] as const;
const NOTE_SORTS = ['changed', 'name'] as const satisfies readonly NoteSort[];
const useNoteView = () => useViewChoice('slider.cloud.view:notes', NOTE_VIEWS, 'tiles');

/** How wide a card of the overview is in `width`: the column beside an open note is one of them. */
function cardWidth(width: number) {
  const tracks = Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN + CARD_GAP)));
  return (width - CARD_GAP * (tracks - 1)) / tracks;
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
    ui.ownFiles.name,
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
  // A project's „Übersicht“ is reached there, as a Startseite in its area.
  const projects = useProjects(workspace.id);
  const overviews = new Set(projects.data?.map((project) => project.pageId));
  const notes = [
    ...(mine && folder ? (inside.data?.nodes ?? []) : []),
    ...theirs.flatMap((each) => (each.data?.nodes ?? []).filter((node) => !isHomePage(node.name))),
  ]
    // Pages only: a diagram drawn on one lies beside it too.
    .filter((node) => node.kind === 'file' && isPageName(node.name) && !overviews.has(node.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const own = folder ? inside : top;
  const failed =
    (mine && own.isLoadingError ? own : null) ?? theirs.find((each) => each.isLoadingError);
  const listing = {
    isPending:
      (mine && own.isPending) || projects.isPending || theirs.some((each) => each.isPending),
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
  const goTo = useCallback((to: string) => void navigate(to), [navigate]);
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
  const [sort, setSort] = useStoredChoice('slider.cloud.sort:notes', NOTE_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice('slider.cloud.sort-turn:notes', SORT_TURNS, 'as-is');
  const found = useMemo(
    () => sortNodes(notesSaying(notes, query), sort, turn),
    [notes, query, sort, turn],
  );
  const [view, setView] = useNoteView();
  // As rows also searched in by the header's names, as Post's and the to-dos'.
  const columnSearch = useColumnSearch(NO_NOTE_COLUMNS, at.current);
  const shown =
    view === 'list'
      ? columnSearch.within(found, (note, name) => noteColumnText(note, name, ui))
      : found;
  const [adding, setAdding] = useState(false);
  const cover = useScopeCover(at.current);
  const off = !ownFiles && at.scope === OWN_SCOPE;

  return (
    <CloudPage
      docTitle="Notizen"
      title={<PlaceTitle tabs={at.tabs} current={at.current} />}
      cover={cover}
      crumbs={[{ label: 'Notizen' }]}
      barRow={routes.cloudNotes(workspace.id)}
      nodes={shown}
      toolbar={
        // The row under the title, as „Aufgaben“'s (`TodoToolbar`).
        <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
          <div className="flex max-w-full min-w-0">
            <SegmentedControl
              label="Ansicht"
              value={view}
              onChange={setView}
              segments={[
                { value: 'list', label: 'Liste', icon: ListBulletsIcon },
                { value: 'tiles', label: 'Kacheln', icon: SquaresFourIcon },
              ]}
            />
          </div>
          <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
            <ViewSearch
              label="Notizen durchsuchen"
              value={query}
              onChange={setQuery}
              fill
              className="max-sm:order-last"
            />
            {place && <NewNoteButton onPress={() => setAdding(true)} />}
          </div>
        </div>
      }
    >
      {(selection) =>
        off ? (
          <Empty
            icon={NewspaperClippingIcon}
            title="Keine Notizen"
            message="Eigene Dateien sind in diesem Workspace aus."
          />
        ) : (
          <div className="flex flex-col gap-1">
            {place && (
              <Fold open={adding}>
                <NoteField place={place} goTo={goTo} onClose={() => setAdding(false)} />
              </Fold>
            )}
            {listing.isPending ? (
              view === 'list' ? (
                <FileBrowserSkeleton view="list" />
              ) : (
                <NoteCardsSkeleton />
              )
            ) : listing.failed ? (
              <LoadFailed message={listing.failed} onRetry={listing.refetch} />
            ) : notes.length === 0 ? (
              <Empty
                icon={NewspaperClippingIcon}
                title="Noch keine Notiz"
                message={
                  place
                    ? 'Schreib oder sprich mit „Neue Notiz“, was du festhalten willst.'
                    : 'Hier steht noch keine Notiz.'
                }
              />
            ) : found.length === 0 ? (
              <Empty
                icon={MagnifyingGlassIcon}
                title={`Keine Treffer für „${query.trim()}“`}
                message="Gesucht wird im Titel und im Anfang des Textes."
              />
            ) : view === 'list' ? (
              <NoteList
                notes={shown}
                selection={selection}
                sort={sort}
                turn={turn}
                search={columnSearch}
                onSort={(next) => {
                  setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
                  setSort(next);
                }}
              />
            ) : (
              <NoteCards notes={shown} selection={selection} />
            )}
          </div>
        )
      }
    </CloudPage>
  );
}

/** „Neue Notiz“, as „Neue Aufgabe“ and „Neue Mail“: opens the field over the notes. */
function NewNoteButton({ onPress, className }: { onPress: () => void; className?: string }) {
  return (
    <Button className={className ?? 'shrink-0'} onPress={onPress}>
      <span className={className ? undefined : 'max-sm:sr-only'}>Neue Notiz</span>
      <NotePencilIcon data-icon="inline-end" />
    </Button>
  );
}

/**
 * The field over the notes: Enter makes the note as typed, ⌘↵ or the spark – or a recording sent
 * alone – has the AI write it; files, a video or a voice message go with it. Made, it opens – where one still is on the notes; else a toast leads to it. Esc
 * closes it while nothing is written.
 */
function NoteField({
  place,
  goTo,
  onClose,
  beside = false,
}: {
  place: NotePlace;
  goTo: (to: string) => void;
  onClose: () => void;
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
  const box = useRef<HTMLDivElement>(null);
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
    <div ref={box} data-note-field="" className="flex w-full min-w-0 flex-col gap-1.5">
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
        onEscape={() => {
          if (!box.current?.querySelector('textarea')?.value.trim()) onClose();
        }}
        typeInto={!beside}
        memoWithWords
        onSend={(text, files) => make(text, files, false)}
        onAsk={(text, files) => make(text, files, true)}
        askLabel="Von der KI als Notiz schreiben lassen"
      />
      {writing > 0 && (
        <p role="status" className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
          <Spinner />
          Die KI schreibt die Notiz …
        </p>
      )}
    </div>
  );
}

/**
 * A note open, the notes at its left (Apple Notes' column): „Neue Notiz“ level with the note's
 * tools, the notes as the overview's cards, one wide – the open one picked. A click goes to the next.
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
  const [adding, setAdding] = useState(false);
  const cover = useScopeCover(at.current);
  // Where it lies: its area's top or one's own „Notizen“ (its pages beside it, its files).
  const open = notes.find((each) => each.id === pageId);
  // The open one is the one in hand; nothing else is picked here – a click on another goes to it.
  const picked = useMemo<CloudItems>(
    () => ({
      selected: new Set([pageId]),
      select: (keys) => {
        const next = keys === 'all' ? undefined : [...keys].find((key) => key !== pageId);
        const note = notes.find((each) => each.id === next);
        if (note) ui.open(note);
      },
      onSelectionMenu: () => {},
    }),
    [pageId, notes, ui],
  );
  // One card of the overview's grid wide, measured before it is drawn.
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
      className="flex gap-4"
      style={{ '--note-column': `${cardWidth(width || CARD_MIN)}px` } as CSSProperties}
      // Back to the notes by the path: to the notes as they were (`notesHome`).
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a');
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (new URL(link.href).pathname !== notesBase) return;
        event.preventDefault();
        event.stopPropagation();
        void navigate(notesHome);
      }}
    >
      {/* The overview's rhythm: its path's, its picture's and its title's rows (CloudPage: three
          of 36px) above „Neue Notiz“, level with the note's tools – the column starts there, not
          over the path, whose links take clicks (4px over it for a field's border); the list 4px
          under it, level with the side bar's rows; 8px aside for a picked card's ring. Over the
          picture's foot, which runs behind it. */}
      <aside
        aria-label="Notizen"
        className="relative z-10 -ml-2 mt-[104px] flex h-[calc(100dvh-var(--app-header)-112px)] w-[calc(var(--note-column)+1rem)] shrink-0 flex-col gap-1 overflow-y-auto px-2 pt-1 pb-6 max-lg:hidden"
      >
        {place && (
          <>
            <NewNoteButton className="w-full shrink-0" onPress={() => setAdding(true)} />
            <Fold open={adding} className="shrink-0">
              <NoteField place={place} goTo={goTo} onClose={() => setAdding(false)} beside />
            </Fold>
          </>
        )}
        <NoteCards notes={notes} selection={picked} column />
      </aside>
      {/* The path and the title over the column, where the notes had theirs. */}
      <div className="min-w-0 flex-1 lg:[--head-shift:calc(var(--note-column)+1.5rem)]">
        <PageScreen
          key={pageId}
          pageId={pageId}
          cover={cover}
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
