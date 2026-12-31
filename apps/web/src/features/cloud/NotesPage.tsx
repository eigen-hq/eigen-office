import { useQueryClient } from '@tanstack/react-query';
import {
  cloudAccessAtLeast,
  cloudBaseName,
  cloudFreeName,
  cloudNameKey,
  type CloudArea,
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
import { useCloudList, useCloudNode, useMoveCloudNodes } from '@/lib/api';
import { openedPage } from '@/lib/api/waiting-pages';
import { writerKeys } from '@/lib/api/writer';
import { CLOUD_LIST_PARAM, routes } from '@/lib/routes';
import { SPLIT_QUERY } from '@/features/chat';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { TitleChoice } from '@/components/title-choice';
import type { useAreaHead } from './components/AreaViews';
import { CloudPage, LIST_AT_FOOT, type HeadCover } from './components/CloudPage';
import { COLUMN_WIDTH, ColumnFrame, NewRow } from './components/ColumnFrame';
import { ColumnSearch } from './components/ColumnSearch';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowserSkeleton } from './components/FileBrowser';
import { PageScreen } from './components/PageScreen';
import { SortMenu } from './components/ListToolbar';
import { NoteList } from './components/NoteList';
import { PlaceFilter } from './components/PlaceTitle';
import { useAreaChoices } from './hooks/useAreaChoices';
import { OpensHere, useCloud } from './hooks/useCloud';
import { placeCover, useScopeCover } from './hooks/useScopeCover';
import { useStoredChoice } from './hooks/useStoredChoice';
import { PHONE_QUERY } from '@/lib/path-end';
import { cn } from '@/lib/utils';
import { EMPTY_LIST, FILE_LISTS } from './lib/file-lists';
import { sortNodes } from './lib/kinds';
import {
  areaOfNote,
  areaTrail,
  isWorkspaceOwn,
  noteInAreas,
  placeIdOf,
  withOwnArea,
} from './lib/areas';
import {
  isNoteIn,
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
import { said, t } from '@/lib/i18n';

/*
 * „Notizen“: the notes, quickly written – one's own and every area's one reaches; an area's tab
 * „Notizen“ (`AreaNotesPage`) lists its own alone, the same page with the place fixed. At the left the notes in a column over the page's whole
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
 * open – from „Alle“ among one's own. A click on a note opens it. In a narrow
 * window the list, the tabs under its head, and a note take turns (`/notizen/:pageId`) – on a phone the search,
 * „Neue Notiz“ and the filter at the lower edge as Post's, the order in the head (the user, 2026-12-27). They are pages
 * (`app: 'pages'`) in a place's folder „Notizen“. An area's own pages, its Startseite and those under it,
 * are no notes and not listed (the user, 2026-12-28): they are linked from one another.
 */

const NOTE_SORTS = [
  { value: 'changed', label: t('Zuletzt geändert') },
  { value: 'name', label: t('Name') },
] as const;
const NOTE_SORT_VALUES = NOTE_SORTS.map((each) => each.value);

/** „Papierkorb“ as in „Dateien“: its word, its sign and its address (`?liste=`). */
const TRASH = FILE_LISTS.find((each) => each.value === 'papierkorb')!;
const NOTE_TABS = [
  { value: 'notizen', label: t('Notizen'), icon: NotepadIcon },
  { value: TRASH.value, label: TRASH.label, icon: TRASH.icon },
] as const;

/**
 * The notes' tab (`?von=`), as „Dateien“'s: all one reaches, one's own, the workspace's, then each
 * area's. Kept in a note's address opened from it (`search`): the list beside it and the way back
 * show the same tab. `fixed`: in an area, its notes alone.
 */
function useNotesScope(fixed: CloudArea | undefined) {
  const ui = useCloud();
  const areas = ui.home?.areas ?? [];
  const asked = useScope();
  const { tabs, current } = scopeTabs(
    areas,
    fixed ? scopeOf(fixed) : asked,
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
  const search =
    fixed || current === ALL_SCOPE ? '' : `?${SCOPE_PARAM}=${encodeURIComponent(current)}`;
  return { tabs, current, scope, area, search };
}

/**
 * In an area the list is a third column beside „Bereiche“: under this width a note beside it would be
 * drawn too small to read (the sheet is fitted to its room) – list and note take turns there.
 */
const AREA_SPLIT_QUERY = '(min-width: 1360px)';

/** An area's tab on „Notizen“ (`?von=`). */
const scopeOf = (area: CloudArea) =>
  area.personal ? OWN_SCOPE : isWorkspaceOwn(area) ? WORKSPACE_SCOPE : area.id;

/** Where a new note goes: an area's „Notizen“, or one's own (`null`) – made with the first. */
interface NotePlace {
  areaId: string | null;
}

/** The notes of the open place – or, on „Alle“, every one reached –, the last changed first. */
function useNotes(fixed: CloudArea | undefined) {
  const ui = useCloud();
  const at = useNotesScope(fixed);
  const ownFiles = ui.home?.ownFiles !== false;
  const list = useCloudList(ui.workspace.id, {
    scope: 'notes',
    ...(at.scope !== ALL_SCOPE && { area: at.area?.id ?? 'own' }),
  });
  const notes = list.data?.nodes ?? [];
  const listing = {
    isPending: list.isPending,
    failed: list.isLoadingError ? list.error.message : null,
    refetch: () => void list.refetch(),
  };
  // New notes: into the area of its tab where one may add there, else one's own.
  const place: NotePlace | null = at.area
    ? cloudAccessAtLeast(at.area.access, 'edit')
      ? { areaId: at.area.id }
      : null
    : ownFiles
      ? { areaId: null }
      : null;
  return { ownFiles, listing, notes, place, at };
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
      // Not an area's page: „Dateien“'s „Papierkorb“ has those.
      isNoteIn(node, node.location?.folders ?? []) &&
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
const UNNAMED = t('Neue Notiz');
const SEARCH = t('Notizen durchsuchen');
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
  return <NotesView />;
}

/** The notes – with `within`, an area's alone, under its head („Notizen“ in its tabs). */
export function NotesView({
  within,
}: {
  within?: { area: CloudArea; head: ReturnType<typeof useAreaHead> };
}) {
  const { pageId: asked = null } = useParams();
  const [params] = useSearchParams();
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const all = useNotes(within?.area);
  const { listing, at } = all;
  // Just moved: it stands in its new place at once, until the lists have it there.
  const [moved, setMoved] = useState<CloudNode | null>(null);
  if (moved && all.notes.find((each) => each.id === moved.id)?.areaId === moved.areaId)
    setMoved(null);
  const moveNotes = useMoveCloudNodes(workspace.id);
  const notes = moved
    ? [moved, ...all.notes.filter((each) => each.id !== moved.id)].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      )
    : all.notes;
  const listCover = useScopeCover(at.current);
  // Wide enough for a note beside the list, as for Post's mails.
  const wide = useMediaQuery(within ? AREA_SPLIT_QUERY : SPLIT_QUERY);
  const base = within
    ? routes.cloudAreaNotes(workspace.id, within.area.id)
    : routes.cloudNotes(workspace.id);
  const home = `${base}${at.search}`;
  const hrefOf = (id: string) => `${base}/${id}${at.search}`;
  // Where a note linked on the open one, or made from it, opens: on the way one came – the same
  // list, all of them where it is not among those filtered, or its area's tab.
  const { home: cloudHome } = ui;
  const inAreas = !!within;
  const listedArea = at.scope === ALL_SCOPE ? undefined : (at.area?.id ?? null);
  const noteHref = useCallback(
    (note: { id: string; areaId: string | null }) =>
      inAreas
        ? noteInAreas(workspace.id, cloudHome, note)
        : `${routes.cloudNote(workspace.id, note.id)}${
            listedArea === undefined || listedArea === note.areaId ? at.search : ''
          }`,
    [inAreas, workspace.id, cloudHome, listedArea, at.search],
  );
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
  const place: NotePlace | null = into ? { areaId: placeIdOf(into) } : all.place;
  /** The folder a place's notes lie in, as one of them says – `null`: not known, or not made yet. */
  const folderOf = (areaId: string | null) =>
    all.notes.find((each) => each.areaId === areaId)?.parentId ?? null;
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
    const areaId = self ? self.areaId : (place?.areaId ?? null);
    if (!title) return null;
    const taken = new Set(
      notes
        .filter((each) => each.id !== self?.id && each.areaId === areaId)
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

  const listed = notes.find((each) => each.id === openId);
  // Just made from another, or in an area not listed: known by itself until the list has it.
  const lookedUp = openId && !listed && !listing.isPending ? openId : null;
  const detail = useCloudNode(workspace.id, lookedUp);
  const found = detail.data;
  const unlisted =
    found &&
    !found.node.deleted &&
    isNoteIn(
      found.node,
      found.path.filter((each) => each.id !== found.node.id),
    )
      ? found.node
      : undefined;
  const opened = listed ?? unlisted;
  // The area the open note lies in, or a new one goes to.
  const lies = opened ?? (drafting ? place : null);
  // The open note's picture, else its area's (the user, 2026-12-28) – the one its menu goes through
  // meanwhile.
  const [preview, setPreview] = useState<HeadCover | null>(null);
  const settled =
    opened?.cover ??
    (within ? (within.head.cover ?? null) : lies ? placeCover(ui.home, lies.areaId) : listCover);
  // Which note it is not read yet: the picture before it stays (none at first), or it would change twice.
  const reading =
    !opened &&
    !drafting &&
    !inTrash &&
    (openId ? listing.isPending || detail.isLoading : wide && listing.isPending);
  const [held, setHeld] = useState<HeadCover | null>(null);
  if (!reading && held?.url !== settled?.url) setHeld(settled);
  const cover = preview ?? (reading ? held : settled);

  const screen = {
    beside: wide ? headEnd : null,
    cover,
    crumbs: (title: string) => [
      ...(within
        ? areaTrail(workspace.id, placeables, within.area, 'notes')
        : [{ label: t('Notizen'), to: home }]),
      { label: title || UNNAMED },
    ],
    barRow: within ? routes.cloudArea(workspace.id, within.area.id) : home,
  };
  const words = lies
    ? (areaOfNote(ui.home, lies.areaId)?.name ?? ui.ownFiles.name)
    : inTrash
      ? TRASH.label
      : // Nothing said before the notes are read: it would change at once.
        wide && listing.isPending
        ? '\u00a0'
        : t('Notizen');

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
    const search =
      at.scope === ALL_SCOPE ? at.search : `?${SCOPE_PARAM}=${encodeURIComponent(scopeOf(area))}`;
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
    const next = { ...opened, areaId, parentId: folderOf(areaId) };
    const back = hrefOf(opened.id);
    setMoved(next);
    void navigate(`${routes.cloudNote(workspace.id, opened.id)}${search}`, { replace: true });
    const refused = (reason: string) => {
      ui.notify(reason, 'danger');
      if (openNow.current === next.id) void navigate(back, { replace: true });
    };
    // The server puts it into the area's „Notizen“, by no area into one's own.
    void moveNotes
      .mutateAsync({ ids: [next.id], areaId })
      .then(
        ({ skipped }) => skipped[0] && refused(said(skipped[0].reason)),
        (error: Error) => refused(error.message),
      )
      .finally(() => setMoved((now) => (now === next ? null : now)));
  };
  const heading =
    movable && current ? (
      <TitleChoice
        label={t('Bereich')}
        groupLabel={t('Bereiche')}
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
        parentId={folderOf(place.areaId)}
        listed={opened}
        titleFrom={titleFrom}
        namedByHand={opened?.namedByHand}
        screen={screen}
        noteHref={noteHref}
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
          parentId: opened ? opened.parentId : null,
          noteHref,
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
          within={within}
          home={base}
          cover={cover}
          openId={openId}
          inTrash={inTrash}
          heading={heading}
          title={
            openId ? pageTitle(opened?.name ?? t('Notizen')) : drafting ? UNNAMED : t('Notizen')
          }
          // Its place kept while the notes are read: the list does not narrow as they come.
          note={wide ? (note ?? (listing.isPending ? <div /> : null)) : null}
          wide={wide}
          headEnd={headEnd}
          onCover={setPreview}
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

/** The list beside a note, the gap to it as beside „Bereiche“'s and „Team“'s. */
function ColumnBeside(props: ComponentProps<typeof ColumnFrame>) {
  return (
    <div className="flex pr-4">
      <ColumnFrame {...props} width={COLUMN_WIDTH} />
    </div>
  );
}

/** The notes at the left, under the place's head – `note`, the open one, beside them. */
function Overview({
  all,
  within,
  home,
  cover,
  openId,
  inTrash,
  heading,
  title,
  note,
  wide,
  headEnd,
  onCover,
  onNew,
}: {
  all: Notes;
  within: ComponentProps<typeof NotesView>['within'];
  home: string;
  cover: HeadCover | null;
  openId: string | null;
  inTrash: boolean;
  /** Over the open note: the area it lies in, the choice of another. */
  heading: ReactNode;
  title: string;
  note: ReactNode;
  wide: boolean;
  /** The open note's tools, in the last row of the head over it. */
  headEnd: HTMLElement;
  /** `NoteList`'s. */
  onCover: (cover: HeadCover | null) => void;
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
        title={t('Keine Notizen')}
        message={t('Eigene Dateien sind in diesem Workspace aus.')}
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
          title={t('Noch keine Notiz')}
          message={
            place ? t('Schreib auf, was du festhalten willst.') : t('Hier steht noch keine Notiz.')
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
        onCover={onCover}
      />
    );
  };

  const tabs = (
    <SegmentedControl
      label={t('Notizen zeigen')}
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
  // An area's own list has no other place's.
  const filter = !within && (
    <PlaceFilter tabs={at.tabs} current={at.current} {...(!inTrash && { home })} />
  );
  const order = !inTrash && <SortMenu sorts={NOTE_SORTS} sort={sort} onSort={setSort} />;
  const canMake = place && !inTrash;
  const Frame = beside ? ColumnBeside : ColumnFrame;
  const column = (selection: CloudSelection) => (
    <Frame
      title={t('Notizen')}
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

  // Its height kept without tools (the „Papierkorb“, a note one may only read).
  const noteTools = (
    <div
      ref={(row) => {
        // Put there once: moved again, what is focused in it would lose the keys.
        if (row && headEnd.parentElement !== row) row.append(headEnd);
      }}
      className="flex min-h-(--row-height) min-w-0"
    />
  );
  const opened = (selection: CloudSelection) => (
    <div
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col', !within && LIST_AT_FOOT)}
      // Its own: the page would start a selection box where text is being selected. What
      // was picked in the list is let go: ⌫ here never deletes the note.
      onPointerDownCapture={() => selection.clear?.()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {within && noteTools}
      {beside}
    </div>
  );

  return (
    <CloudPage
      docTitle={inTrash ? TRASH.label : title}
      title={heading}
      cover={cover}
      crumbs={[{ label: t('Notizen') }]}
      barRow={home}
      {...(within && {
        ...within.head,
        // It slides in with its list.
        tab: within.head.tab && { ...within.head.tab, waits: listing.isPending },
        // The open note's own over the area's.
        cover: cover ?? undefined,
        // The area's name first: the Cloud app names the tab by it, and this is the area's tab still.
        docTitle: `${within.area.name} | ${inTrash ? TRASH.label : title}`,
        barRow: routes.cloudArea(within.area.workspaceId, within.area.id),
      })}
      searchRow
      nodes={shown}
      fill
      toolbar={
        beside ? (
          // Under an area's head the list stands beside the note alone, its tools over it there: from
          // tab to tab the head stays where it is.
          !within && noteTools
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
      column={beside && !within ? column : undefined}
    >
      {(selection) =>
        beside && within ? (
          <div className={cn('flex min-h-0 flex-1', LIST_AT_FOOT)}>
            {column(selection)}
            {opened(selection)}
          </div>
        ) : beside ? (
          opened(selection)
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
  parentId,
  listed,
  titleFrom,
  namedByHand,
  screen,
  noteHref,
  onMaking,
  onMade,
}: {
  place: NotePlace;
  /** The folder it will lie in, where that is known. */
  parentId: string | null;
  /** Once made: as the list has it, moved meanwhile or not. */
  listed: CloudNode | undefined;
  titleFrom: (line: string, self: CloudNode | null) => string | null;
  namedByHand: boolean | undefined;
  screen: Pick<ComponentProps<typeof PageScreen>, 'beside' | 'cover' | 'crumbs' | 'barRow'>;
  noteHref: ComponentProps<typeof PageScreen>['place']['noteHref'];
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
  const { areaId } = place;

  const start = async (title: string, markdown: string) => {
    if (making.current) return;
    making.current = true;
    onMaking(true);
    try {
      const node = await createPage({
        title,
        markdown,
        areaId,
        path: NOTES_FOLDER,
      });
      queryClient.setQueryData(writerKeys.document(node.id), openedPage(node));
      if (!here.current) return;
      setMade(node);
      onMade(node.id);
    } catch (error) {
      // The next change tries again.
      making.current = false;
      if (here.current) onMaking(false);
      ui.notify(error instanceof Error ? error.message : t('Notiz nicht angelegt'), 'danger');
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
        noteHref,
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
