import { useQueries } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { cloudAccessAtLeast, searchFold, type CloudArea, type CloudNode } from '@slider/shared';
import { cloudListQuery, useCloudList, type CloudPlace } from '@/lib/api';
import { routes } from '@/lib/routes';
import { useColumnSearch } from '@/hooks/use-column-search';
import { useViewChoice } from '@/lib/view-choice';
import { ViewSearch } from '@/features/workspaces';
import { useAreaHead } from './components/AreaViews';
import { AreaMark } from './components/AreaMark';
import { AreaWideButton } from './components/AreaWideButton';
import { useChatFileFiling } from './components/ChatFileFiling';
import { CloudPage, type Crumb } from './components/CloudPage';
import { ColumnBrowser, type BrowserColumn } from './components/ColumnBrowser';
import { Empty, LoadFailed } from './components/Empty';
import {
  AREA_KEY,
  FileBrowser,
  FileBrowserSkeleton,
  fileColumnText,
  NO_FILE_COLUMNS,
} from './components/FileBrowser';
import { FileIcon } from './components/FileIcon';
import { ListToolbar } from './components/ListToolbar';
import { useCloud, type CloudTarget } from './hooks/useCloud';
import {
  areaInFiles,
  areaTrail,
  areasUnder,
  filesTrail,
  intoArea,
  intoTop,
  withOwnArea,
} from './lib/areas';
import { filesInto } from './hooks/useNewActions';
import { useScopeCover } from './hooks/useScopeCover';
import { useStoredChoice } from './hooks/useStoredChoice';
import { EMPTY_LIST, FILE_LISTS, joined, useFileList } from './lib/file-lists';
import { useOpenedFrom } from './hooks/useOpenedFrom';
import {
  CLOUD_SORTS,
  SORT_TURNS,
  type CloudSort,
  CLOUD_VIEW_KEY,
  CLOUD_VIEWS,
  filterNodes,
  sortAreas,
  sortNodes,
  type TypeFilter,
} from './lib/kinds';
import { ALL_SCOPE, OWN_SCOPE, SCOPE_PARAM, useScope, WORKSPACE_SCOPE } from './lib/scopes';
import { ActionMenu } from '@/components/action-menu';
import { SegmentedControl } from '@/components/segmented-control';
import { HeadButton } from '@/components/head-button';
import { Button } from '@/components/ui/button';
import {
  CloudIcon,
  FolderIcon,
  FolderOpenIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
  UserPlusIcon,
} from '@phosphor-icons/react';

/** The columns' folders last open in each place. */
const lastTrails = new Map<string, readonly string[]>();

/**
 * A place and what lies in it: one's own files, an area, or a folder in either – as rows, as
 * tiles (its folders then as cards) or as columns one steps through. What happened is told on
 * „Aktuell“ alone.
 */
/** A place of its own each: the filter picked in one does not follow into the next. */
export function Component() {
  const { areaId, folderId } = useParams();
  const { home, workspace } = useCloud();
  // The files in no area have no page of an area's.
  if (areaId && areaId === home?.top?.id) {
    return <Navigate to={routes.cloudFiles(workspace.id)} replace />;
  }
  return areaId || folderId ? (
    <Place key={`${areaId ?? ''}:${folderId ?? ''}`} areaId={areaId} folderId={folderId} />
  ) : (
    <Overview />
  );
}

/** The place an address of „Dateien“ opens (`?von=`). */
const placeIn = (address: string) => new URLSearchParams(address.split('?')[1]).get(SCOPE_PARAM);

/**
 * „Dateien“: the workspace's one file system, called as the workspace is (the user, 2026-12-24) –
 * no choice of areas over it, one clicks through the folders. At its top every area under no other
 * as a folder, one's own and the workspace's own too, beside what lies in none; `?von=` opens an
 * area as such a folder, its Unterbereiche in it.
 * Under the title the lists as tabs – its folders, what was last at hand, the favourites, what is
 * shared, the „Papierkorb“ –, at the top of all one reaches, in an area of it alone.
 */
function Overview() {
  const ui = useCloud();
  const asked = useScope();
  const areas = withOwnArea(ui.home) ?? [];
  const area = areas.find((each) => (each.personal ? asked === OWN_SCOPE : each.id === asked));
  // An area gone: the top. Not known yet, the address says it.
  const top = ui.home ? !area : asked === ALL_SCOPE || asked === WORKSPACE_SCOPE;
  const scope = top ? ALL_SCOPE : asked;
  const cover = useScopeCover(scope);
  return (
    <Place
      key={scope}
      areaId={top ? ui.home?.top?.id : (area?.id ?? (asked === OWN_SCOPE ? undefined : asked))}
      all={top}
      overview={{
        place: scope,
        title: top
          ? ui.workspace.name
          : (area?.name ?? (asked === OWN_SCOPE ? ui.ownFiles.name : ' ')),
        cover,
      }}
    />
  );
}

function Place({
  areaId,
  folderId,
  all: across = false,
  overview,
}: {
  areaId?: string;
  folderId?: string;
  /** The top of „Dateien“: its lists across folders are of everything one reaches. */
  all?: boolean;
  /**
   * On „Dateien“: the place open there (`?von=`), its name and picture – an area's own things
   * (people, menu) stay on its page.
   */
  overview?: {
    place: string;
    title: string;
    cover: ReturnType<typeof useScopeCover>;
  };
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  // The lists as tabs, each of the place open: on „Dateien“ and, the same, on an area's own page
  // (the user, 2026-12-22) – a folder is only what lies in it.
  const lists = useFileList(!!ui.home?.sharing || !!ui.home?.shared);
  const list = folderId ? 'ordner' : lists.list;
  // A list across folders instead of what lies here.
  const listed = FILE_LISTS.find((each) => each.value === list)?.scope ?? null;
  const areas = withOwnArea(ui.home) ?? [];
  // An area's top is known before its files are: its tabs stand at once, and the switch from its
  // chat morphs them already the first time. One's own: its files are one's own (no area).
  const known =
    areaId && !folderId ? [...areas, ui.home?.top].find((each) => each?.id === areaId) : undefined;
  // Where the lists across folders look: an area, or what is one's own.
  const listArea = known?.personal ? undefined : areaId;
  const place: CloudPlace = listed
    ? // „Zuletzt“ is cut to the newest: the server picks them from the place.
      listed === 'recent' && !across
      ? { scope: listed, area: listArea ?? 'own' }
      : { scope: listed }
    : { scope: 'folder', folder: folderId, area: areaId };
  // Whether the area is one's own is known with the areas: a list across folders waits for them –
  // as the files of a place whose id they say (asked for by none, the server gives one's own).
  const listing = useCloudList(
    workspace.id,
    place,
    listed ? !(areaId && !ui.home) : !(overview && !areaId),
  );
  // „Geteilt“: with one and by one, in one list.
  const byMe = useCloudList(workspace.id, { scope: 'sharedByMe' }, listed === 'shared');
  const pending = listing.isPending || (listed === 'shared' && byMe.isPending);
  const failed = [listing, byMe].find((each) => each.isLoadingError);
  // What is refused in „Papierkorb“ is said beside its name, only while one stays.
  const { showRefused } = ui;
  const inTrash = listed === 'trash';
  useEffect(() => (inTrash ? showRefused() : undefined), [inTrash, showRefused]);
  const [filter, setFilter] = useState<TypeFilter>('all');
  // The page's own field: only what lies here with it in its name.
  const [query, setQuery] = useState('');
  const needle = searchFold(query.trim());
  // The lists across folders keep an order of their own each, newest first unless changed.
  const kept = listed ? `:${listed}` : '';
  const [sort, setSort] = useStoredChoice(
    `slider.cloud.sort${kept}`,
    CLOUD_SORTS,
    listed ? 'changed' : 'name',
  );
  const [turn, setTurn] = useStoredChoice(`slider.cloud.sort-turn${kept}`, SORT_TURNS, 'as-is');
  // The list's header: a column's button sorts by it, pressed again the other way round.
  const sortBy = (next: CloudSort) => {
    setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
    setSort(next);
  };
  // The row of choices' order: as it reads, from the start.
  const pickSort = (next: CloudSort) => {
    setTurn('as-is');
    setSort(next);
  };
  // One view for every place: stepping through folders keeps the one picked, no flip to what a
  // folder had last (the user, 2026-12-16).
  const [view, setView] = useViewChoice(CLOUD_VIEW_KEY, CLOUD_VIEWS, 'list');
  const asColumns = view === 'columns' && !listed;
  // The header's names searched in (the user, 2026-12-22), as Post's and the to-dos' – only as
  // rows: elsewhere no header says why something is missing.
  const columnSearch = useColumnSearch(NO_FILE_COLUMNS, `${areaId}:${across}:${list}`);
  const asRows = view !== 'tiles' && !asColumns;

  const data = listing.data;
  // A list across folders says no area: the page's own.
  const area = (known?.personal || listed ? known : data?.area) ?? (!data ? known : null) ?? null;
  const folder = data?.folder ?? null;
  // In an area's „Chat-Dateien“: where the AI would rather put each file, one click away.
  const filing = useChatFileFiling(folder);
  // While its files load, an area's top says it from the area: its actions stand at once and the
  // head does not shift when they come.
  const editable = cloudAccessAtLeast(data?.access ?? (area && !data ? area.access : null), 'edit');
  // On „Dateien“ an area's tab is its files alone: its views, people and menu stand on its page.
  const atAreaTop = Boolean(area) && !folder && !overview;
  // An area's top: its picture, its name, its views as tabs under it (`useAreaHead`).
  const head = useAreaHead(atAreaTop ? area : null, 'files');
  // Not loaded (yet, or the server is away): an area's page is still called by its name, a
  // folder's by none – never „Mein Bereich“, which it is not.
  const name =
    folder?.name ??
    area?.name ??
    (areaId
      ? (areas.find((each) => each.id === areaId)?.name ?? '')
      : folderId && !data
        ? ''
        : data?.sharedBy
          ? 'Geteilt'
          : ui.ownFiles.name);
  const target: CloudTarget | null = listed
    ? // What comes in lies in a folder, not in a list of what is there already.
      null
    : (data || area) && editable
      ? folder
        ? { parentId: folder.id, name: folder.name }
        : area?.top
          ? intoTop(workspace, ui.home)
          : area
            ? intoArea(area)
            : ui.ownFiles
      : null;

  const under = area && !folder && !listed ? areasUnder(areas, area) : [];
  // An area among the files opens where one is: in „Dateien“ as its folder, else on its own page.
  const areaHref = (each: CloudArea) =>
    overview ? areaInFiles(each) : routes.cloudArea(workspace.id, each.id);
  // A folder opened from „Dateien“ (any of its tabs) stays there: „<Workspace> › … › <Ordner>“,
  // that row lit – from its area it goes through the area.
  const folders = routes.cloudFolder(workspace.id, '');
  const from = useOpenedFrom(folderId ? [routes.cloudFiles(workspace.id)] : [], (path) =>
    path.startsWith(folders),
  );
  const crumbs: Crumb[] = [];
  if (overview) {
    // The workspace, then the areas down to the one open.
    crumbs.push(...filesTrail(workspace, ui.home, area).slice(0, -1), { label: overview.title });
  } else if (data) {
    if (from) {
      // Back to the place it was opened from, on the tab open there.
      crumbs.push(
        ...filesTrail(
          workspace,
          ui.home,
          data.sharedBy ? null : (area ?? ui.home?.ownArea ?? null),
        ).map((each) => (placeIn(each.to) === placeIn(from) ? { ...each, to: from } : each)),
      );
    } else if (data.sharedBy) {
      // Shared by someone: nothing above it is one's own to see – the path starts at it.
    } else if (area?.top) {
      crumbs.push(...filesTrail(workspace, ui.home, area));
    } else if (area) {
      // The workspace first, never „Bereiche“ (one of its tabs); the area itself where a folder
      // of it is open. The workspace's own at its top: its name alone, as on every page.
      const trail = areaTrail(workspace.id, areas, area, routes.cloudArea);
      crumbs.push(...(folder ? trail : trail.slice(0, -1)));
    } else if (folder) {
      // One's own files lie in „Dateien“.
      crumbs.push(...filesTrail(workspace, ui.home, ui.home?.ownArea ?? null));
    }
    for (const each of data.path.slice(0, -1)) {
      crumbs.push({
        label: each.name,
        to: routes.cloudFolder(workspace.id, each.id),
        // Dragged onto it, files go into that folder – as onto a folder in the list.
        into: editable ? { parentId: each.id, name: each.name } : undefined,
      });
    }
    crumbs.push({ label: name });
  } else if (atAreaTop && area) {
    // Its files still on their way: the path stands already, as it will.
    crumbs.push(...areaTrail(workspace.id, areas, area, routes.cloudArea).slice(0, -1), {
      label: name,
    });
  }

  // The side bar lights where it lies, as the path starts: an area's folder its area, one's own
  // „Dateien“, a shared one nothing – on „Dateien“ itself its address says it.
  const barRow = overview
    ? undefined
    : from
      ? routes.cloudFiles(workspace.id)
      : data?.sharedBy
        ? undefined
        : area && !area.top
          ? routes.cloudArea(workspace.id, area.id)
          : folder
            ? routes.cloudFiles(workspace.id)
            : undefined;

  // Of the lists across folders what lies in the place open: an area's things, or one's own.
  const here = (node: CloudNode) =>
    !listed ||
    across ||
    (listArea ? node.areaId === listArea : node.areaId === null && node.owner.id === ui.userId);
  const all = joined(data?.nodes ?? [], (listed === 'shared' && byMe.data?.nodes) || []).filter(
    here,
  );
  const named = needle ? all.filter((node) => searchFold(node.name).includes(needle)) : all;
  const shown = sortNodes(filterNodes(named, filter), sort, turn);
  // Filtered by kind, folders step aside: the chips ask for files.
  const ofKind = filter === 'all' ? shown : shown.filter((node) => node.kind === 'file');
  const visible = asRows
    ? columnSearch.within(ofKind, (node, name) => fileColumnText(node, name, ui.userId))
    : ofKind;

  // As columns: the folders opened one after the other, each one's content beside it. Folders
  // stay whatever the filter – they are the way on.
  const trailKey = `${workspace.id}:${overview ? `dateien:${overview.place}` : (folderId ?? areaId)}`;
  const [trail, setTrail] = useState<readonly string[]>(() => lastTrails.get(trailKey) ?? []);
  // Back here they stand open as they were (the user, 2026-12-22) – until the app is loaded anew.
  useEffect(() => void lastTrails.set(trailKey, trail), [trailKey, trail]);
  const inColumns = (nodes: readonly CloudNode[]) =>
    sortNodes(
      filter === 'all'
        ? nodes
        : [...nodes.filter((node) => node.kind === 'folder'), ...filterNodes(nodes, filter)],
      sort,
      turn,
    );
  // The areas under it stand first among its files as folders – the way on, as in the side bar;
  // filtered by kind they step aside as folders do, a search finds them by name.
  // As columns they stay, as folders there.
  const areasFound =
    filter === 'all' || asColumns
      ? sortAreas(
          under.filter((each) => !needle || searchFold(each.name).includes(needle)),
          sort,
          turn,
        )
      : [];
  const areasShown = asRows
    ? columnSearch.within(areasFound, (each, name) => (name === 'name' ? each.name : ''))
    : areasFound;
  const opened = useQueries({
    queries: (asColumns ? trail : []).map((id) =>
      cloudListQuery(
        workspace.id,
        id.startsWith(AREA_KEY)
          ? { scope: 'folder', area: id.slice(AREA_KEY.length) }
          : { scope: 'folder', folder: id, area: areaId },
      ),
    ),
  });
  const columns: BrowserColumn[] = [
    { id: 'top', nodes: inColumns(named), areas: areasFound, into: target },
  ];
  for (const [depth, id] of (asColumns ? trail : []).entries()) {
    // Gone from the column before (moved, deleted, filtered away): the columns end there.
    const before = columns[depth];
    const inArea = before?.areas.find((each) => `${AREA_KEY}${each.id}` === id);
    const inFolder = before?.nodes?.find((node) => node.id === id);
    if (!inArea && !inFolder) break;
    const list = opened[depth];
    columns.push({
      id,
      nodes: list?.data ? inColumns(list.data.nodes) : null,
      areas: inArea ? sortAreas(areasUnder(areas, inArea), sort, turn) : [],
      into: inArea ? intoArea(inArea) : inFolder ? { parentId: id, name: inFolder.name } : null,
      error: list?.isLoadingError ? list.error.message : undefined,
    });
  }
  const pickable = asColumns ? columns.flatMap((column) => column.nodes ?? []) : visible;
  // As columns an area opens beside at a click, as a folder there.
  const areaKeys = asColumns ? undefined : areasShown.map((each) => `${AREA_KEY}${each.id}`);

  // Only what nothing else on the page says: who sees an area by its people beside the title (and the lock in the side bar).
  const subtitle = !data
    ? null
    : atAreaTop && area
      ? area.description || null
      : data.sharedBy
        ? `Geteilt von ${data.sharedBy.name}`
        : null;

  // Without any files to show: they load, could not, or nothing lies here.
  const instead = pending ? (
    <FileBrowserSkeleton view={view} />
  ) : failed?.error ? (
    <LoadFailed message={failed.error.message} onRetry={() => void failed.refetch()} />
  ) : list !== 'ordner' && all.length === 0 ? (
    <Empty
      icon={FILE_LISTS.find((each) => each.value === list)?.icon ?? FolderIcon}
      {...EMPTY_LIST[list]}
    />
  ) : all.length === 0 && under.length === 0 ? (
    <Empty
      icon={folder ? FolderOpenIcon : CloudIcon}
      title="Noch nichts hier"
      message={
        target ? 'Zieh Dateien oder ganze Ordner hierher.' : 'Hier wurde noch nichts abgelegt.'
      }
      action={
        target && (
          <div className="flex gap-2">
            <Button onPress={() => ui.pickAndUpload(target)} size="lg">
              <UploadSimpleIcon data-icon="inline-start" />
              Dateien hochladen
            </Button>
            <Button variant="secondary" onPress={() => ui.newFolder(target)} size="lg">
              Neuer Ordner
              <FolderIcon data-icon="inline-end" />
            </Button>
          </div>
        )
      }
    />
  ) : null;
  const noHits =
    needle && named.length === 0 && areasFound.length === 0 ? (
      <Empty
        icon={MagnifyingGlassIcon}
        title={`Keine Treffer für „${query.trim()}“`}
        message="Gesucht wird in den Namen von dem, was hier liegt."
      />
    ) : null;
  // Its lists are tabs – on an area's page within the area's own –, the views the last of them.
  const viewTab = CLOUD_VIEWS.indexOf(view);
  const listTab = lists.lists.findIndex((each) => each.value === list);
  const tab = {
    ...(overview
      ? { of: 'dateien', at: [listTab, viewTab] }
      : head.tab
        ? { ...head.tab, at: [...head.tab.at, listTab, viewTab] }
        : { of: `ordner/${folderId}`, at: [viewTab] }),
    waits: pending,
  };

  return (
    <CloudPage
      // Columns take the room the window leaves and scroll in themselves, as Finder's.
      fill={asColumns}
      docTitle={
        overview && across
          ? 'Dateien'
          : overview || (atAreaTop && area)
            ? `${overview?.title ?? area?.name} | Dateien`
            : name
      }
      title={
        overview
          ? overview.title
          : atAreaTop && area
            ? head.title
            : listing.isPending && !name
              ? ' '
              : name
      }
      lead={
        atAreaTop && area ? (
          <AreaMark area={area} size="head" />
        ) : folder ? (
          <FileIcon kind="folder" type={null} />
        ) : null
      }
      crumbs={crumbs}
      barRow={barRow}
      subtitle={atAreaTop && head.subtitle ? head.subtitle : subtitle}
      {...(overview && { cover: overview.cover })}
      {...(atAreaTop && head.cover && { cover: head.cover })}
      nodes={pickable}
      areaKeys={areaKeys}
      tab={tab}
      target={target}
      actions={
        <>
          {/* In an area's folder too, as at its top. */}
          {folder && <AreaWideButton />}
          {folder && editable && ui.home?.sharing && (
            <Button variant="outline" onPress={() => ui.share(folder)}>
              <UserPlusIcon data-icon="inline-start" />
              Teilen
            </Button>
          )}
          {/* An area's top: its „Einstellungen“, as on its other tabs. */}
          {atAreaTop && head.actions}
        </>
      }
      toolbar={
        <ListToolbar
          lead={overview || atAreaTop ? <FileListTabs lists={lists} /> : undefined}
          search={
            <ViewSearch
              label={`${across ? 'Dateien' : name || 'Ordner'} durchsuchen`}
              value={query}
              onChange={setQuery}
              fill
            />
          }
          filter={filter}
          onFilterChange={setFilter}
          // As rows, the header over them sorts instead (`FileBrowser`'s `heads`).
          {...(view === 'tiles' || asColumns ? { sort, onSortChange: pickSort } : {})}
          view={view}
          onViewChange={setView}
          columns={!listed}
          action={(tight) =>
            target ? (
              <ActionMenu
                label="Hinzufügen"
                actions={filesInto(ui, target)}
                className="shrink-0"
                triggerVariant="default"
                triggerText={tight ? undefined : 'Hinzufügen'}
                triggerIcon={PlusIcon}
              />
            ) : (
              inTrash &&
              all.length > 0 && (
                <HeadButton
                  label="Alles endgültig löschen"
                  word="Leeren"
                  icon={TrashIcon}
                  tight={tight}
                  variant="ghost"
                  // Of one place only what lay there goes.
                  onPress={() => (across ? ui.emptyTrash() : ui.purge(all))}
                />
              )
            )
          }
        />
      }
    >
      {(selection) => (
        <>
          {asColumns ? (
            (instead ??
            noHits ?? (
              <ColumnBrowser
                columns={columns}
                trail={trail}
                selection={selection}
                onPick={(depth, next) =>
                  setTrail((now) => [...now.slice(0, depth), ...(next ? [next] : [])])
                }
                onOpenArea={(each) => void navigate(areaHref(each))}
              />
            ))
          ) : (
            <FileBrowser
              nodes={visible}
              // A list across folders: where each lies beside it.
              mode={
                listed === 'trash' || listed === 'recent' ? listed : listed ? 'across' : 'folder'
              }
              view={view}
              selection={selection}
              aside={filing}
              heads={{ sort, turn, onSort: sortBy, search: columnSearch }}
              areas={areasShown}
              areaHref={areaHref}
              into={target}
              turn={{
                at: instead ? null : `${list}:${across ? 'all' : (folderId ?? areaId ?? 'own')}`,
                loading: pending,
                instead,
                none: noHits ?? (
                  <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
                    <FunnelIcon className="size-4 shrink-0" />
                    Hier liegt nichts von dieser Art.
                  </p>
                ),
              }}
            />
          )}
        </>
      )}
    </CloudPage>
  );
}

/** The lists of „Dateien“ as tabs, as Post's folders. */
function FileListTabs({
  lists: { lists, list, setList },
}: {
  lists: ReturnType<typeof useFileList>;
}) {
  return (
    <SegmentedControl
      label="Dateien zeigen"
      value={list}
      onChange={setList}
      // „Papierkorb“ with its name too, as in Post (the user, 2026-12-24).
      segments={lists.map(({ value, label, icon }) => ({ value, label, icon }))}
    />
  );
}
