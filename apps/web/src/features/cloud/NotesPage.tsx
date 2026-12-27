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
import { cloudListQuery, useCloudList, useMoveCloudNodes, useProjects } from '@/lib/api';
import { fetchDocument, writerKeys } from '@/lib/api/writer';
import { CLOUD_LIST_PARAM, routes } from '@/lib/routes';
import { SPLIT_QUERY } from '@/features/chat';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { TitleChoice } from '@/components/title-choice';
import { BarHandle } from '@/shell/BarHandle';
import { CloudPage, LIST_AT_FOOT } from './components/CloudPage';
import {
  COLUMN_MAX,
  COLUMN_MIN,
  ColumnFrame,
  NewRow,
  useColumnWidth,
} from './components/ColumnFrame';
import { ColumnSearch } from './components/ColumnSearch';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowserSkeleton } from './components/FileBrowser';
import { PageScreen } from './components/PageScreen';
import { SortMenu } from './components/ListToolbar';
import { NoteList } from './components/NoteList';
import { PlaceFilter } from './components/PlaceTitle';
import { useAreaChoices } from './hooks/useAreaChoices';
import { OpensHere, useCloud } from './hooks/useCloud';
import { useScopeCover } from './hooks/useScopeCover';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PHONE_QUERY } from '@/lib/path-end';
import { cn } from '@/lib/utils';
import { EMPTY_LIST, FILE_LISTS } from './lib/file-lists';
import { sortNodes } from './lib/kinds';
import { areaOfNote, isWorkspaceOwn, placeIdOf, withOwnArea } from './lib/areas';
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
import { NotepadIcon, NotePencilIcon } from '@phosphor-icons/react';

/*
 * „Notizen“: one's own pages, quickly written. At the left the notes in a column over the page's whole
 * height as „Bereiche“'s (the user, 2026-12-25: `ColumnFrame`, its width too): „Notizen“ and
 * „Papierkorb“ as tabs in its first row, the search, the notes in two rows each, „Neue Notiz“ at its
 * foot. Which place's notes are listed is the list's filter, beside its order (the user,
 * 2026-12-26). Beside it the head – the picture of the place listed, the open note's area as the
 * title, a click moves the note to another (the user, 2026-12-26), its tools – and under that one of them, always
 * open beside it – the one last open here, else the last changed. „Neue Notiz“ opens an empty one
 * there, the caret in it; so does a place without any. Opening it writes nothing: its first
 * character makes the file, it goes by its first heading 1, without one by its first line
 * (typed or written by hand; the user, 2026-12-25), empty „Neue Notiz“ – until it is renamed in the
 * list: then it keeps that name (`namedByHand`) –, and it lies in the place
 * open – from „Alle“ in one's own „Notizen“. A click on a note opens it. In a narrow
 * window the list, the tabs under its head, and a note take turns (`/notizen/:pageId`) – on a phone the search,
 * „Neue Notiz“ and the filter at the lower edge as Post's, the order in the head (the user, 2026-12-27). They are pages (`app: 'pages'`). An
 * area's pages stay in the area, under its Startseite.
 */

const NOTE_SORTS = [
  { value: 'changed', label: 'Zuletzt geändert' },
  { value: 'name', label: 'Name' },
] as const;
const NOTE_SORT_VALUES = NOTE_SORTS.map((each) => each.value);

/** „Papierkorb“ as in „Dateien“: its word, its sign and its address (`?liste=`). */
const TRASH = FILE_LISTS.find((each) => each.value === 'papierkorb')!;
const NOTE_TABS = [
  { value: 'notizen', label: 'Notizen', icon: NotepadIcon },
  { value: TRASH.value, label: TRASH.label, icon: TRASH.icon },
] as const;

/**
 * The notes' tab (`?von=`), as „Dateien“'s: all one reaches, one's own, the workspace's, then each
 * area's – an area's notes are its pages. Kept in a note's address opened from it (`search`): the
 * list beside it and the way back show the same tab.
 */
function useNotesScope() {
  const ui = useCloud();
  const areas = ui.home?.areas ?? [];
  const { tabs, current } = scopeTabs(areas, useScope(), ui.workspace.name, ui.ownFiles.name);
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

/** The deleted notes of the open place, the last deleted first (`on`: the „Papierkorb“ is open). */
function useDeletedNotes({ scope, area }: Notes['at'], on: boolean) {
  const ui = useCloud();
  const listing = useCloudList(ui.workspace.id, { scope: 'trash' }, on);
  // What is refused there is said beside its name, as in „Dateien“.
  const { showRefused } = ui;
  useEffect(() => (on ? showRefused() : undefined), [on, showRefused]);
  const notes = (listing.data?.nodes ?? []).filter(
    (node) =>
      node.app === 'pages' &&
      node.kind === 'file' &&
      isPageName(node.name) &&
      (scope === ALL_SCOPE || node.areaId === (area?.id ?? null)),
  );
  return {
    notes,
    listing: {
      isPending: listing.isPending,
      failed: listing.isLoadingError ? listing.error.message : null,
      refetch: () => void listing.refetch(),
    },
  };
}
type CloudSelection = Parameters<ComponentProps<typeof CloudPage>['children']>[0];

/** What a note is called while nothing stands on it. */
const UNNAMED = 'Neue Notiz';
const SEARCH = 'Notizen durchsuchen';
/** How much of a long line its title takes. */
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
  /** The area picked for it over the page (its id), while „Alle“ is listed; else the place listed. */
  into?: string;
}

export function Component() {
  const { pageId: asked = null } = useParams();
  const [params] = useSearchParams();
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const all = useNotes();
  const { listing, folder, at } = all;
  // Just moved: it stands in its new place at once, until the lists have read it there.
  const [moved, setMoved] = useState<CloudNode | null>(null);
  const moveNotes = useMoveCloudNodes(workspace.id);
  const notes = moved
    ? [moved, ...all.notes.filter((each) => each.id !== moved.id)].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      )
    : all.notes;
  const cover = useScopeCover(at.current);
  // Wide enough for a note beside the list, as for Post's mails.
  const wide = useMediaQuery(SPLIT_QUERY);
  const home = `${routes.cloudNotes(workspace.id)}${at.search}`;
  const hrefOf = (id: string) => `${routes.cloudNote(workspace.id, id)}${at.search}`;
  const fresh = params.has(NEW_PAGE_PARAM);
  // „Papierkorb“: nothing opens there – brought back first.
  const inTrash = !asked && params.get(CLOUD_LIST_PARAM) === TRASH.value;
  // Deleted here: the next one opens in its place. Alone in a narrow window it stays till the way back
  // to the list: that moves the note away, and not a list over the list.
  const pageId = asked && !(wide && ui.gone.has(asked)) ? asked : null;

  const [draft, setDraft] = useState<Draft>({ round: 0, making: false, madeId: null });
  const placeables = withOwnArea(ui.home) ?? [];
  const into =
    at.scope === ALL_SCOPE ? placeables.find((each) => each.id === draft.into) : undefined;
  const place: NotePlace | null = !into
    ? all.place
    : into.personal
      ? { parentId: folder?.id ?? null }
      : { areaId: into.id };
  // Another note opened, the „Papierkorb“, or the one made deleted: the next new one starts empty.
  const left =
    pageId || inTrash
      ? pageId !== draft.madeId && (draft.making || draft.madeId !== null)
      : draft.madeId !== null && ui.gone.has(draft.madeId);
  if (left) setDraft({ round: draft.round + 1, making: false, madeId: null });
  const none = !listing.isPending && !listing.failed && notes.length === 0;
  const drafting = pageId
    ? pageId === draft.madeId
    : !inTrash &&
      (draft.making ||
        draft.madeId !== null ||
        // Narrow, only „Alle“ without any: the page would hide the way to the other places.
        (!!place && (fresh || (none && (wide || at.scope === ALL_SCOPE)))));

  // None named in the address: the one last open here, else the last changed – kept, whatever is
  // changed meanwhile.
  const [last, setLast] = useState<string | null>(null);
  const standing =
    notes.find((each) => each.id === last && !ui.gone.has(each.id)) ??
    notes.find((each) => !ui.gone.has(each.id));
  const openId = drafting
    ? draft.madeId
    : (pageId ?? (wide && !inTrash && !listing.isPending ? (standing?.id ?? null) : null));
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

  /** Its line as its title, beside others of that name „… 2“ (`self`: the note itself). */
  const titleFrom = (line: string, self: CloudNode | null) => {
    const title = line ? titleOf(line) : UNNAMED;
    const areaId = self ? self.areaId : place && 'areaId' in place ? place.areaId : null;
    const parentId = self ? self.parentId : (folder?.id ?? null);
    // „Startseite“ at an area's top is the area's.
    if (!title || (areaId && isHomePage(`${title}.md`))) return null;
    const taken = new Set(
      notes
        .filter((each) => each.id !== self?.id && each.parentId === parentId)
        .filter((each) => each.areaId === areaId)
        .map((each) => cloudNameKey(each.name)),
    );
    return cloudBaseName(cloudFreeName(`${title}.md`, taken));
  };
  // Where the open note's tools go: the last row of the head over it.
  const [headEnd] = useState(() => {
    const element = document.createElement('div');
    element.className = 'flex min-w-0 flex-1 items-center gap-2';
    return element;
  });

  const screen = {
    beside: wide ? headEnd : null,
    cover,
    crumbs: (title: string) => [{ label: 'Notizen', to: home }, { label: title || UNNAMED }],
    barRow: home,
  };
  const opened = notes.find((each) => each.id === openId);
  // The area the open note lies in, or a new one goes to.
  const lies = opened ?? (drafting ? place && { areaId: null, ...place } : null);
  const words = lies
    ? (areaOfNote(ui.home, lies.areaId)?.name ?? ui.ownFiles.name)
    : inTrash
      ? TRASH.label
      : // Nothing said before the notes are read: it would change at once.
        wide && listing.isPending
        ? '\u00a0'
        : 'Notizen';

  // Over the note its area is the choice of where it lies, as a to-do's „Ort“ – words alone where
  // one may not take it away. Alone in a narrow window the note's name stands there: „Verschieben …“
  // in its row's menu.
  const areaChoices = useAreaChoices();
  const current = lies && (lies.areaId ?? ui.home?.ownArea?.id);
  const options = areaChoices(
    (area) => (area.personal ? all.ownFiles : cloudAccessAtLeast(area.access, 'edit')),
    current,
  );
  const movable =
    options.some((each) => each.key === current && each.pickable) &&
    (!opened || cloudAccessAtLeast(opened.access, 'edit'));
  const openNow = useRef(openId);
  useEffect(() => {
    openNow.current = openId;
  });
  const putInto = (key: string) => {
    const area = placeables.find((each) => each.id === key);
    if (!area || key === current) return;
    // The list goes along to the note's new place, unless it shows them all.
    const scope = area.personal ? OWN_SCOPE : isWorkspaceOwn(area) ? WORKSPACE_SCOPE : area.id;
    const search =
      at.scope === ALL_SCOPE ? at.search : `?${SCOPE_PARAM}=${encodeURIComponent(scope)}`;
    if (!opened) {
      // Nothing written yet: only where its file will be made (being made, it is listed in a beat).
      if (draft.making || draft.madeId) return;
      if (at.scope === ALL_SCOPE) setDraft((now) => ({ ...now, into: area.id }));
      else
        void navigate(`${routes.cloudNotes(workspace.id)}${search}&${NEW_PAGE_PARAM}`, {
          replace: true,
        });
      return;
    }
    const areaId = placeIdOf(area);
    if (areaId && isHomePage(opened.name)) {
      return ui.notify(
        `„${pageTitle(opened.name)}“ heißt in einem Bereich dessen eigene Seite. Benenne die Notiz erst um.`,
        'danger',
      );
    }
    const next = { ...opened, areaId, parentId: areaId ? null : (folder?.id ?? null) };
    const back = hrefOf(opened.id);
    setMoved(next);
    void navigate(`${routes.cloudNote(workspace.id, opened.id)}${search}`, { replace: true });
    const refused = (reason: string) => {
      ui.notify(reason, 'danger');
      if (openNow.current === next.id) void navigate(back, { replace: true });
    };
    // One's own by no area: the server puts it into „Notizen“.
    void moveNotes
      .mutateAsync({ ids: [next.id], areaId })
      .then(
        ({ skipped }) => skipped[0] && refused(skipped[0].reason),
        (error: Error) => refused(error.message),
      )
      .finally(() => setMoved((now) => (now === next ? null : now)));
  };
  const heading =
    movable && current ? (
      <TitleChoice
        label="Bereich"
        groupLabel="Bereiche"
        options={options}
        current={current}
        onPick={putInto}
      />
    ) : (
      words
    );
  const note =
    drafting && place ? (
      <NewNote
        key={`new-${draft.round}`}
        place={place}
        listed={opened}
        titleFrom={titleFrom}
        namedByHand={opened?.namedByHand}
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
        titleFrom={(line) => (opened ? titleFrom(line, opened) : null)}
        namedByHand={opened?.namedByHand}
        {...screen}
      />
    ) : null;

  return (
    <OpensHere open={openHere}>
      {wide || !note ? (
        <Overview
          all={{ ...all, notes, place }}
          home={routes.cloudNotes(workspace.id)}
          cover={cover}
          openId={openId}
          inTrash={inTrash}
          heading={heading}
          title={openId ? pageTitle(opened?.name ?? 'Notizen') : drafting ? UNNAMED : 'Notizen'}
          // Its place kept while the notes are read: the list does not narrow as they come.
          note={wide ? (note ?? (listing.isPending ? <div /> : null)) : null}
          wide={wide}
          headEnd={headEnd}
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

/** The list beside a note, as wide as one pulls it: by itself, so what is in it is not drawn anew. */
function PulledColumn(props: ComponentProps<typeof ColumnFrame>) {
  const [width, setWidth] = useColumnWidth();
  const ref = useRef<HTMLElement>(null);
  return (
    <div className="flex">
      <ColumnFrame {...props} ref={ref} width={width} />
      <BarHandle
        before
        even
        label="Breite der Liste"
        target={ref}
        min={COLUMN_MIN}
        max={() => COLUMN_MAX}
        onSize={setWidth}
        onReset={() => setWidth(null)}
      />
    </div>
  );
}

/** The notes at the left, under the place's head – `note`, the open one, beside them. */
function Overview({
  all,
  home,
  cover,
  openId,
  inTrash,
  heading,
  title,
  note,
  wide,
  headEnd,
  onNew,
}: {
  all: Notes;
  home: string;
  cover: ReturnType<typeof useScopeCover>;
  openId: string | null;
  inTrash: boolean;
  /** Over the open note: the area it lies in, the choice of another. */
  heading: ReactNode;
  title: string;
  note: ReactNode;
  wide: boolean;
  /** The open note's tools, in the last row of the head over it. */
  headEnd: HTMLElement;
  onNew: () => void;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  // The column's search, filter, order and last row stand at the lower edge and in the head there.
  const phone = useMediaQuery(PHONE_QUERY);
  const { ownFiles, place, at } = all;
  const deleted = useDeletedNotes(at, inTrash);
  const { listing, notes } = inTrash ? deleted : all;
  // Those with every word in their title or words.
  const [query, setQuery] = useState('');
  const [sort, setSort] = useStoredChoice('slider.cloud.sort:notes', NOTE_SORT_VALUES, 'changed');
  const shown = useMemo(() => {
    const found = notesSaying(notes, query);
    // The „Papierkorb“ as it comes: the last deleted first.
    return inTrash ? [...found] : sortNodes(found, sort, 'as-is');
  }, [notes, query, sort, inTrash]);
  const off = !ownFiles && at.scope === OWN_SCOPE;
  // Beside the list: the open note, or what the „Papierkorb“ is – nothing opens from it.
  const beside =
    note ??
    (wide && inTrash ? (
      <Empty
        icon={TRASH.icon}
        title={notes.length > 0 || listing.isPending ? TRASH.label : EMPTY_LIST.papierkorb.title}
        message={EMPTY_LIST.papierkorb.message}
      />
    ) : null);

  const list = (selection: CloudSelection) => {
    // The open one is lit while nothing else is picked.
    const items =
      openId && selection.selected.size === 0
        ? { ...selection, selected: new Set([openId]) }
        : selection;
    return off ? (
      <Empty
        icon={NotepadIcon}
        title="Keine Notizen"
        message="Eigene Dateien sind in diesem Workspace aus."
      />
    ) : listing.isPending ? (
      <FileBrowserSkeleton view="list" />
    ) : listing.failed ? (
      <LoadFailed message={listing.failed} onRetry={listing.refetch} />
    ) : notes.length === 0 ? (
      inTrash ? (
        !beside && <Empty icon={TRASH.icon} {...EMPTY_LIST.papierkorb} />
      ) : (
        <Empty
          icon={NotepadIcon}
          title="Noch keine Notiz"
          message={
            place ? 'Schreib auf, was du festhalten willst.' : 'Hier steht noch keine Notiz.'
          }
        />
      )
    ) : (
      <NoteList
        notes={shown}
        selection={items}
        openId={openId}
        // Beside the list a click opens, as Post's mails; alone it picks, a double click opens.
        onPicked={note ? ui.open : undefined}
      />
    );
  };

  const tabs = (
    <SegmentedControl
      label="Notizen zeigen"
      value={inTrash ? TRASH.value : 'notizen'}
      onChange={(next) => {
        const search = new URLSearchParams(at.search);
        if (next === TRASH.value) search.set(CLOUD_LIST_PARAM, next);
        void navigate({ pathname: home, search: search.toString() });
      }}
      segments={NOTE_TABS}
    />
  );
  // In the „Papierkorb“ another place's shows its own.
  const filter = <PlaceFilter tabs={at.tabs} current={at.current} {...(!inTrash && { home })} />;
  const order = !inTrash && <SortMenu sorts={NOTE_SORTS} sort={sort} onSort={setSort} />;
  const canMake = place && !inTrash;
  const Frame = beside ? PulledColumn : ColumnFrame;
  const column = (selection: CloudSelection) => (
    <Frame
      title="Notizen"
      inPage
      head={beside && <div className="flex shrink-0">{tabs}</div>}
      action={
        <>
          {filter}
          {order}
        </>
      }
      search={
        !phone && (
          <ColumnSearch
            value={query}
            onChange={setQuery}
            label={SEARCH}
            placeholder={`${SEARCH} …`}
          />
        )
      }
      foot={!phone && canMake && <NewRow label={UNNAMED} icon={NotePencilIcon} onAction={onNew} />}
    >
      <TabSlide tab={{ of: 'notizen', at: [inTrash ? 1 : 0], waits: listing.isPending }}>
        {list(selection)}
      </TabSlide>
    </Frame>
  );

  return (
    <CloudPage
      docTitle={inTrash ? TRASH.label : title}
      title={heading}
      cover={cover}
      searchRow
      crumbs={[{ label: 'Notizen' }]}
      barRow={home}
      nodes={shown}
      fill
      toolbar={
        beside ? (
          // Its height kept without tools (the „Papierkorb“, a note one may only read).
          <div
            ref={(row) => {
              // Put there once: moved again, what is focused in it would lose the keys.
              if (row && headEnd.parentElement !== row) row.append(headEnd);
            }}
            className="flex min-h-(--row-height) min-w-0"
          />
        ) : (
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            {tabs}
            {phone && (
              <PageTools>
                <ViewSearch label={SEARCH} value={query} onChange={setQuery} fill />
                {order}
                <BarMake>
                  {canMake && <HeadButton label={UNNAMED} icon={NotePencilIcon} onPress={onNew} />}
                  {filter}
                </BarMake>
              </PageTools>
            )}
          </div>
        )
      }
      column={beside ? column : undefined}
    >
      {(selection) =>
        beside ? (
          <div
            className={cn('flex min-h-0 min-w-0 flex-1 flex-col', LIST_AT_FOOT)}
            // Its own: the page would start a selection box where text is being selected. What
            // was picked in the list is let go: ⌫ here never deletes the note.
            onPointerDownCapture={() => selection.clear?.()}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {beside}
          </div>
        ) : (
          <div className="head-wide relative flex min-h-0 flex-1 overflow-x-clip">
            {column(selection)}
          </div>
        )
      }
    </CloudPage>
  );
}

/**
 * A new note: an empty page without a file, the caret in it. What is first typed (or its title)
 * makes the file with what stands, and the same page goes on with it (as a Startseite, `PlaceHome`).
 */
function NewNote({
  place,
  listed,
  titleFrom,
  namedByHand,
  screen,
  onMaking,
  onMade,
}: {
  place: NotePlace;
  /** Once made: as the list has it, moved meanwhile or not. */
  listed: CloudNode | undefined;
  titleFrom: (line: string, self: CloudNode | null) => string | null;
  namedByHand: boolean | undefined;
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

  const lies = made && (listed ?? made);
  return (
    <PageScreen
      pageId={made?.id ?? null}
      place={{
        workspaceId: workspace.id,
        areaId: lies ? lies.areaId : areaId,
        parentId: lies ? lies.parentId : parentId,
      }}
      fresh
      onTyped={made ? undefined : (markdown) => void start(UNNAMED, markdown())}
      titleFrom={(line) => titleFrom(line, lies)}
      namedByHand={namedByHand}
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
