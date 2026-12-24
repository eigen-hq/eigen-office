import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  cloudAccessAtLeast,
  cloudBaseName,
  cloudFreeName,
  cloudNameKey,
  type CloudNode,
} from '@slider/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { cloudListQuery, useCloudList, useProjects } from '@/lib/api';
import { fetchDocument, writerKeys } from '@/lib/api/writer';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { ListSplit, SPLIT_QUERY } from '@/features/chat';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { useColumnSearch } from '@/hooks/use-column-search';
import { useMediaQuery } from '@/hooks/use-media-query';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { Button } from '@/components/ui/button';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowserSkeleton } from './components/FileBrowser';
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
import { PHONE_QUERY } from '@/lib/path-end';
import { cn } from '@/lib/utils';
import { SORT_TURNS, sortNodes } from './lib/kinds';
import { isWorkspaceOwn } from './lib/areas';
import {
  isHomePage,
  isPageName,
  NEW_PAGE_PARAM,
  NOTES_FOLDER,
  pageTitle,
  useCreatePage,
} from './lib/pages';
import {
  ALL_SCOPE,
  OWN_SCOPE,
  SCOPE_PARAM,
  scopeTabs,
  useScope,
  WORKSPACE_SCOPE,
} from './lib/scopes';
import {
  ListBulletsIcon,
  MagnifyingGlassIcon,
  NewspaperClippingIcon,
  NotePencilIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';

/*
 * „Notizen“: one's own pages, quickly written – laid out as Post (the user, 2026-12-22): the
 * place's picture over the head, the place open as the title (a click lists the others), under it
 * the views as tabs and the search; the notes at the left, one of them always open in the right
 * half, a handle between (`ListSplit`) – the one last open here, else the last changed. „Neue
 * Notiz“ on top of the list opens an empty one beside it, the caret in it; so does a place without
 * any. Opening it writes nothing: its first character (or title) makes the file, it goes by its
 * first line until a title is typed, and it lies in the place open – from „Alle“ in one's own
 * „Notizen“. A click on a note opens it. In a narrow window the list and a note take turns
 * (`/notizen/:pageId`). They are pages (`app: 'pages'`). An area's pages stay in the area, under
 * its Startseite – one's own place was „Seiten“, then „Privat“; the user wants notes (2026-12-15).
 */

const NOTE_VIEWS = ['list', 'tiles'] as const;
const NOTE_SORTS = ['changed', 'name'] as const satisfies readonly NoteSort[];
const useNoteView = () => useViewChoice('slider.cloud.view:notes', NOTE_VIEWS, 'tiles');

/**
 * The notes' tab (`?von=`), as „Dateien“'s: all one reaches, one's own, the workspace's, then each
 * area's – an area's notes are its pages. Kept in a note's address opened from it (`search`): the
 * list beside it and the way back show the same tab.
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

/** Where a new note goes: one's own „Notizen“, or an area's top. */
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
type CloudSelection = Parameters<ComponentProps<typeof CloudPage>['children']>[0];

/** What a new note is called until its first line stands. */
const UNNAMED = 'Neue Notiz';
/** How much of a long first line its title takes. */
const MAX_TITLE = 120;

/** A line as a file's name (as `noteName` on the server); „/“ alone begins a block, no title. */
function titleOf(line: string) {
  if (line.startsWith('/')) return '';
  return line
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE)
    .replace(/^[.\s]+|[.\s]+$/g, '');
}

/** The new note being written: none yet, its file being made, or made – it stays the same page. */
interface Draft {
  /** One more for each new one: another page, the caret in it. */
  round: number;
  making: boolean;
  madeId: string | null;
}

export function Component() {
  const { pageId: asked = null } = useParams();
  const [params] = useSearchParams();
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const all = useNotes();
  const { listing, notes, place, folder, at } = all;
  const cover = useScopeCover(at.current);
  // Wide enough for a note beside the list, as for Post's mails.
  const wide = useMediaQuery(SPLIT_QUERY);
  const home = `${routes.cloudNotes(workspace.id)}${at.search}`;
  const hrefOf = (id: string) => `${routes.cloudNote(workspace.id, id)}${at.search}`;
  const fresh = params.has(NEW_PAGE_PARAM);
  // Deleted here: the next one opens in its place.
  const pageId = asked && !ui.gone.has(asked) ? asked : null;

  const [draft, setDraft] = useState<Draft>({ round: 0, making: false, madeId: null });
  // Another note opened, or the one made deleted: the next new one starts empty.
  const left = pageId
    ? pageId !== draft.madeId && (draft.making || draft.madeId !== null)
    : draft.madeId !== null && ui.gone.has(draft.madeId);
  if (left) setDraft({ round: draft.round + 1, making: false, madeId: null });
  const none = !listing.isPending && !listing.failed && notes.length === 0;
  const drafting = pageId
    ? pageId === draft.madeId
    : draft.making ||
      draft.madeId !== null ||
      // Narrow, only „Alle“ without any: the page would hide the way to the other places.
      (!!place && (fresh || (none && (wide || at.scope === ALL_SCOPE))));

  // None named in the address: the one last open here, else the last changed – kept, whatever is
  // changed meanwhile.
  const [last, setLast] = useState<string | null>(null);
  const standing =
    notes.find((each) => each.id === last && !ui.gone.has(each.id)) ??
    notes.find((each) => !ui.gone.has(each.id));
  const openId = drafting
    ? draft.madeId
    : (pageId ?? (wide && !listing.isPending ? (standing?.id ?? null) : null));
  if (openId && openId !== last) setLast(openId);

  // A note opens here, not at its page's own address and back (`PagePage`).
  const open = (node: CloudNode) => {
    if (node.kind !== 'file' || !isPageName(node.name)) return false;
    if (!notes.some((each) => each.id === node.id)) return false;
    // From the one that opened by itself: no step back to it, it has no address of its own.
    if (node.id !== asked) void navigate(hrefOf(node.id), { replace: wide && !asked });
    return true;
  };
  const latestOpen = useRef(open);
  useEffect(() => {
    latestOpen.current = open;
  });
  const openHere = useCallback((node: CloudNode) => latestOpen.current(node), []);

  const screen = {
    beside: wide,
    cover,
    crumbs: (title: string) => [{ label: 'Notizen', to: home }, { label: title || UNNAMED }],
    barRow: home,
  };
  const opened = notes.find((each) => each.id === openId);
  const note =
    drafting && place ? (
      <NewNote
        key={`new-${draft.round}`}
        place={place}
        notes={notes}
        screen={screen}
        onMaking={(making) => setDraft((now) => ({ ...now, making }))}
        onMade={(id) => {
          setDraft((now) => ({ ...now, making: false, madeId: id }));
          void navigate(hrefOf(id), { replace: true });
        }}
      />
    ) : openId ? (
      <PageScreen
        key={openId}
        pageId={openId}
        place={{
          workspaceId: workspace.id,
          areaId: opened ? opened.areaId : null,
          parentId: opened ? opened.parentId : (folder?.id ?? null),
        }}
        fresh={fresh}
        {...screen}
      />
    ) : null;

  return (
    <OpensHere open={openHere}>
      {wide || !note ? (
        <Overview
          all={all}
          home={routes.cloudNotes(workspace.id)}
          cover={cover}
          openId={openId}
          title={openId ? pageTitle(opened?.name ?? 'Notizen') : drafting ? UNNAMED : 'Notizen'}
          // Its place kept while the notes are read: the list does not narrow as they come.
          note={wide ? (note ?? (listing.isPending ? <div /> : null)) : null}
          onNew={() => {
            setDraft((now) => ({ round: now.round + 1, making: false, madeId: null }));
            void navigate(`${home}${at.search ? '&' : '?'}${NEW_PAGE_PARAM}`, { replace: fresh });
          }}
        />
      ) : (
        note
      )}
    </OpensHere>
  );
}

/** The notes at the left, under the place's head – `note`, the open one, in the right half. */
function Overview({
  all,
  home,
  cover,
  openId,
  title,
  note,
  onNew,
}: {
  all: Notes;
  home: string;
  cover: ReturnType<typeof useScopeCover>;
  openId: string | null;
  title: string;
  note: ReactNode;
  onNew: () => void;
}) {
  const ui = useCloud();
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
      ? columnSearch.within(found, (each, name) => noteColumnText(each, name, ui))
      : found;
  const phone = useMediaQuery(PHONE_QUERY);
  const views = (
    <SegmentedControl
      label="Ansicht"
      iconOnly={!phone}
      value={view}
      onChange={setView}
      segments={[
        { value: 'list', label: 'Liste', icon: ListBulletsIcon },
        { value: 'tiles', label: 'Kacheln', icon: SquaresFourIcon },
      ]}
    />
  );
  const off = !ownFiles && at.scope === OWN_SCOPE;
  // Beside the list a click opens, as Post's mails; alone it picks, a double click opens.
  const onPicked = note ? ui.open : undefined;

  const list = (selection: CloudSelection) => {
    // The open one is lit while nothing else is picked.
    const items =
      openId && selection.selected.size === 0
        ? { ...selection, selected: new Set([openId]) }
        : selection;
    return off ? (
      <Empty
        icon={NewspaperClippingIcon}
        title="Keine Notizen"
        message="Eigene Dateien sind in diesem Workspace aus."
      />
    ) : listing.isPending ? (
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
        message={place ? 'Schreib auf, was du festhalten willst.' : 'Hier steht noch keine Notiz.'}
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
        selection={items}
        sort={sort}
        turn={turn}
        search={columnSearch}
        onSort={(next) => {
          setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
          setSort(next);
        }}
        onPicked={onPicked}
      />
    ) : (
      <NoteCards notes={shown} selection={items} onPicked={onPicked} />
    );
  };

  return (
    <CloudPage
      docTitle={title}
      title={<PlaceTitle tabs={at.tabs} current={at.current} home={home} />}
      cover={cover}
      crumbs={[{ label: 'Notizen' }]}
      barRow={home}
      nodes={shown}
      fill
      toolbar={
        // The row under the title, as „Dateien“'s (`ListToolbar`): how it is drawn at its right end.
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          {phone && <div className="flex max-w-full min-w-0">{views}</div>}
          <PageTools className="pl-8">
            <ViewSearch
              label="Notizen durchsuchen"
              value={query}
              onChange={setQuery}
              // ⌘F is the open note's.
              yields={!!note}
              fill
            />
            {!phone && <div className="flex shrink-0">{views}</div>}
          </PageTools>
        </div>
      }
    >
      {(selection) => (
        <ListSplit
          widthKey="slider.notes.listWidth"
          listClassName={cn(LIST_AT_FOOT, LIST_FOOT_ROOM)}
          detailClassName={LIST_AT_FOOT}
          list={
            // An `aside`: its keys are the list's, not the open page's tools (`PageEditor`).
            <aside aria-label="Notizen" className="flex min-h-full flex-col gap-1">
              {place && (
                <Button className="w-full shrink-0" onPress={onNew}>
                  Neue Notiz
                  <NotePencilIcon data-icon="inline-end" />
                </Button>
              )}
              <TabSlide tab={{ of: 'notizen', at: [view === 'tiles' ? 1 : 0] }}>
                {list(selection)}
              </TabSlide>
            </aside>
          }
          detail={
            note && (
              <div
                className="flex min-h-0 flex-1 flex-col"
                // Its own: the page would start a selection box where text is being selected. What
                // was picked in the list is let go: ⌫ here never deletes the note.
                onPointerDownCapture={() => selection.clear?.()}
                onMouseDown={(event) => event.stopPropagation()}
              >
                {note}
              </div>
            )
          }
        />
      )}
    </CloudPage>
  );
}

/**
 * A new note: an empty page without a file, the caret in it. What is first typed (or its title)
 * makes the file with what stands, and the same page goes on with it (as a Startseite, `PlaceHome`).
 */
function NewNote({
  place,
  notes,
  screen,
  onMaking,
  onMade,
}: {
  place: NotePlace;
  notes: readonly CloudNode[];
  screen: Pick<ComponentProps<typeof PageScreen>, 'beside' | 'cover' | 'crumbs' | 'barRow'>;
  onMaking: (making: boolean) => void;
  onMade: (id: string) => void;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const createPage = useCreatePage(workspace.id);
  const queryClient = useQueryClient();
  const [made, setMade] = useState<CloudNode | null>(null);
  // The one being made: typing meanwhile waits for the same file.
  const making = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const areaId = 'areaId' in place ? place.areaId : null;
  const parentId = 'parentId' in place ? place.parentId : null;

  const start = async (title: string, markdown: string) => {
    if (making.current) return;
    making.current = true;
    onMaking(true);
    try {
      const node = await createPage({
        title,
        markdown,
        ...(areaId ? { areaId } : parentId ? { parentId } : { path: NOTES_FOLDER }),
      });
      queryClient.setQueryData(writerKeys.document(node.id), await fetchDocument(node.id));
      if (!here.current) return;
      setMade(node);
      onMade(node.id);
    } catch (error) {
      // The next change tries again.
      making.current = false;
      if (here.current) onMaking(false);
      ui.notify(error instanceof Error ? error.message : 'Notiz nicht angelegt', 'danger');
    }
  };

  /** Its first line as its title, beside others of that name „… 2“. */
  const titleFrom = (line: string) => {
    const title = titleOf(line);
    // „Startseite“ at an area's top is the area's.
    if (!title || (areaId && isHomePage(`${title}.md`))) return null;
    const taken = new Set(
      notes
        .filter((each) => each.id !== made?.id && each.parentId === (made?.parentId ?? null))
        .filter((each) => each.areaId === (made?.areaId ?? null))
        .map((each) => cloudNameKey(each.name)),
    );
    return cloudBaseName(cloudFreeName(`${title}.md`, taken));
  };

  return (
    <PageScreen
      pageId={made?.id ?? null}
      place={{
        workspaceId: workspace.id,
        areaId,
        parentId: made?.parentId ?? parentId,
      }}
      fresh
      onTyped={made ? undefined : (markdown) => void start(UNNAMED, markdown())}
      onNamed={(title) => void start(titleOf(title) || UNNAMED, '')}
      titleFrom={titleFrom}
      {...screen}
    />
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
      to={areaId ? routes.cloudAreaPage(workspace.id, areaId) : routes.cloudNotes(workspace.id)}
      replace
    />
  );
}
