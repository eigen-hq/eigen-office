import {
  API_PREFIX,
  cloudNameSchema,
  inCloudNotes,
  type CloudArea,
  type CloudAreaColor,
  type CloudAreaCreate,
  type CloudAreaUpdate,
  type CloudBatchResult,
  type CloudHome,
  type CloudListing,
  type CloudNode,
  type CloudNodeDetail,
  type CloudPageCard,
  type CloudOverview,
  type CloudPerson,
  type CloudPublic,
  type CloudApp,
  type CloudScope,
  type CloudShare,
  type CloudShareInput,
  type CloudShareUpdate,
  type CloudUploadResult,
  type CloudVersion,
  type MailboxCover,
  type WriterOpened,
  OWN_AREA_NAME,
} from '@slider/shared';
import {
  keepPreviousData,
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  accountHeader,
  api,
  apiErrorFromText,
  apiRequest,
  currentAccount,
  unreachableError,
} from '../api-client';
import { showToast } from '../toast';
import { dropKeptPage, type PagePlaceAndName } from '../kept-pages';
import { isRestored, leaveUnsent, unsentChange, useUnsent } from './unsent';
import {
  changeWaitingPage,
  isPageWaiting,
  openedPage,
  trashWaitingPage,
  waitingCard,
  waitingDetail,
  withWaitingPages,
} from './waiting-pages';
import { writerKeys } from './writer';
import { said, t } from '@/lib/i18n';

/**
 * Cloud – the workspace's files. Everything of one workspace lives under `['cloud', id]`, so a
 * change (an upload, a move, a share) refreshes every list of it at once; what the change itself
 * tells – a new name, a pin, a row gone – is written into the lists right away, before the
 * server answers.
 */

export const cloudKeys = {
  all: (workspaceId: string) => ['cloud', workspaceId] as const,
  home: (workspaceId: string) => ['cloud', workspaceId, 'home'] as const,
  lists: (workspaceId: string) => ['cloud', workspaceId, 'nodes'] as const,
  list: (workspaceId: string, place: CloudPlace) =>
    place.app
      ? ([
          'cloud',
          workspaceId,
          'nodes',
          place.scope,
          place.folder ?? place.area ?? '',
          place.app,
        ] as const)
      : (['cloud', workspaceId, 'nodes', place.scope, place.folder ?? place.area ?? ''] as const),
  node: (workspaceId: string, nodeId: string) => ['cloud', workspaceId, 'node', nodeId] as const,
  nodes: (workspaceId: string) => ['cloud', workspaceId, 'node'] as const,
  card: (workspaceId: string, nodeId: string) => ['cloud', workspaceId, 'card', nodeId] as const,
  people: (workspaceId: string) => ['cloud', workspaceId, 'people'] as const,
  overview: (workspaceId: string) => ['cloud', workspaceId, 'overview'] as const,
  public: (token: string, nodeId: string | null) => ['cloud-public', token, nodeId ?? ''] as const,
};

/** Which list: a folder, an area's top, one's own top – or one across folders. */
export interface CloudPlace {
  scope: CloudScope;
  folder?: string;
  area?: string;
  /** `scope: 'folder'`: what of that app lies there (a place's pages) instead of its files. */
  app?: CloudApp;
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/cloud`;
const queryOf = (values: Record<string, string | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  const text = params.toString();
  return text ? `?${text}` : '';
};

// ── Reading ─────────────────────────────────────────────────────────────────

/** Areas, counts and the storage bar – what the shell shows on every page. */
export const useCloudHome = (workspaceId: string) =>
  useQuery({
    queryKey: cloudKeys.home(workspaceId),
    queryFn: async () => {
      const home = await api.get<CloudHome>(base(workspaceId));
      // One's own area as it came, not renamed: in the language chosen.
      if (home.ownArea?.name === OWN_AREA_NAME) home.ownArea.name = t('Mein Bereich');
      return home;
    },
    enabled: workspaceId !== '',
    staleTime: 15_000,
  });

/** One list – for `useQuery`, or several side by side with `useQueries` (the columns). */
export const cloudListQuery = (workspaceId: string, place: CloudPlace) => ({
  queryKey: cloudKeys.list(workspaceId, place),
  queryFn: async () =>
    withWaitingPages(
      await api.get<CloudListing>(
        `${base(workspaceId)}/nodes${queryOf({ scope: place.scope, folder: place.folder, area: place.area, app: place.app })}`,
      ),
      workspaceId,
      place.scope,
      place.folder ?? place.area ?? '',
      place.app,
    ),
  meta: {
    withWaiting: (list: unknown) =>
      withWaitingPages(
        list as CloudListing,
        workspaceId,
        place.scope,
        place.folder ?? place.area ?? '',
        place.app,
      ),
  },
  // Others work here too: what they change shows without a reload.
  refetchInterval: 30_000,
});

export const useCloudList = (workspaceId: string, place: CloudPlace, enabled = true) =>
  useQuery({ ...cloudListQuery(workspaceId, place), enabled });

/** A folder's or an area's files, fetched before it is opened: they stand there at once. */
export const prefetchCloudList = (
  queryClient: QueryClient,
  workspaceId: string,
  place: CloudPlace,
) => void queryClient.prefetchQuery({ ...cloudListQuery(workspaceId, place), staleTime: 30_000 });

const nodeQuery = (workspaceId: string, nodeId: string) => ({
  queryKey: cloudKeys.node(workspaceId, nodeId),
  queryFn: async () =>
    waitingDetail(nodeId) ??
    (await api.get<CloudNodeDetail>(`/cloud/nodes/${encodeURIComponent(nodeId)}`)),
});

export const useCloudNode = (workspaceId: string, nodeId: string | null) =>
  useQuery({ ...nodeQuery(workspaceId, nodeId ?? ''), enabled: Boolean(nodeId) });

/**
 * Fetched ahead (a file under the pointer, as Post's rows): clicked, its details slide in at once,
 * not a beat after the click.
 */
export const prefetchCloudNode = (queryClient: QueryClient, workspaceId: string, nodeId: string) =>
  void queryClient.prefetchQuery({ ...nodeQuery(workspaceId, nodeId), staleTime: 30_000 });

export const useCloudPeople = (workspaceId: string) =>
  useQuery({
    queryKey: cloudKeys.people(workspaceId),
    queryFn: () => api.get<CloudPerson[]>(`${base(workspaceId)}/people`),
    staleTime: 60_000,
  });

export const useCloudOverview = (workspaceId: string, shown = true) =>
  useQuery({
    queryKey: cloudKeys.overview(workspaceId),
    queryFn: () => api.get<CloudOverview>(`${base(workspaceId)}/overview`),
    enabled: shown,
  });

/** What a link shows to someone outside. */
export const useCloudPublic = (token: string, nodeId: string | null) =>
  useQuery({
    queryKey: cloudKeys.public(token, nodeId),
    queryFn: () =>
      api.get<CloudPublic>(
        `/cloud/public/${encodeURIComponent(token)}${queryOf({ node: nodeId ?? undefined })}`,
      ),
    retry: false,
    placeholderData: keepPreviousData,
  });

// ── Changing ────────────────────────────────────────────────────────────────

/** Writes into every loaded list of the workspace what a change means for its rows. */
function useListPatch(workspaceId: string) {
  const queryClient = useQueryClient();
  return {
    queryClient,
    /** `change` returns the row as it is now, or `null` to take it out of the list. */
    patch: (change: (node: CloudNode) => CloudNode | null) =>
      queryClient.setQueriesData<CloudListing>(
        { queryKey: cloudKeys.lists(workspaceId) },
        (list) =>
          list ? { ...list, nodes: list.nodes.flatMap((node) => change(node) ?? []) } : list,
      ),
    refresh: () => queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) }),
  };
}

/** What waits here, laid anew over the kept lists. */
export function layWaitingPages(queryClient: QueryClient, workspaceId: string) {
  for (const [key, list] of queryClient.getQueriesData<CloudListing>({
    queryKey: cloudKeys.lists(workspaceId),
  }))
    if (list)
      queryClient.setQueryData(
        key,
        withWaitingPages(
          list,
          workspaceId,
          String(key[3]),
          String(key[4]),
          key[5] as string | undefined,
        ),
      );
}

/**
 * A change that for pages the server has no file of yet (`isPageWaiting`) is made here, without
 * it; the others go to the server as `change` sends them – `sent`: what of the input goes there.
 */
function useWaitingToo<Data, Input>(
  change: UseMutationResult<Data, Error, Input>,
  waits: (input: Input) => boolean,
  here: (input: Input) => Data,
  workspaceId: string,
  sent: (queryClient: QueryClient, workspaceId: string, input: Input) => Input,
) {
  const queryClient = useQueryClient();
  const local = useMutation({
    // Not `async` work, but asked for as any change – offline too.
    networkMode: 'always',
    mutationFn: (input: Input) => Promise.resolve(here(input)),
    onSuccess: () => layWaitingPages(queryClient, workspaceId),
  });
  const { mutate, mutateAsync } = change;
  const { mutate: mutateHere, mutateAsync: mutateHereAsync } = local;
  // The same functions at every render, as a mutation's own are.
  return {
    ...change,
    mutate: useCallback(
      (input: Input, options?: Parameters<typeof mutate>[1]) =>
        waits(input)
          ? mutateHere(input, options)
          : mutate(sent(queryClient, workspaceId, input), options),
      [waits, mutateHere, mutate, sent, queryClient, workspaceId],
    ),
    mutateAsync: useCallback(
      (input: Input, options?: Parameters<typeof mutateAsync>[1]) =>
        waits(input)
          ? mutateHereAsync(input, options)
          : mutateAsync(sent(queryClient, workspaceId, input), options),
      [waits, mutateHereAsync, mutateAsync, sent, queryClient, workspaceId],
    ),
  };
}
const oneWaits = ({ id }: { id: string }) => isPageWaiting(id);
const allWait = (ids: string[]) => ids.every(isPageWaiting);
const allOfWait = ({ ids }: { ids: string[] }) => allWait(ids);

/** The server neither answers nor is gone (a bad connection): taken for out of reach after this. */
const PAGE_MS = 8000;

/**
 * A new page, its Markdown sent as a file: beside the others of its name (`keepBoth`: „Neue Seite
 * 2.md“), in a folder, at an area's top or in one's own files – `path` makes folders on the way.
 * `id`: its own, so sent again after a lost answer it is there once.
 */
export async function postPage(
  workspaceId: string,
  id: string,
  { title, parentId, areaId, path, onlyNew }: PagePlaceAndName,
  markdown: string,
): Promise<CloudNode> {
  const params = new URLSearchParams({ id, name: `${title.trim() || t('Neue Seite')}.md` });
  // A page, not a file among the files (and „Notizen“ made on the way with it).
  params.set('app', 'pages');
  if (onlyNew) params.set('ifVersion', 'none');
  else params.set('keepBoth', '1');
  if (parentId) params.set('parentId', parentId);
  if (areaId) params.set('areaId', areaId);
  if (path) params.set('path', path);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_PREFIX}${base(workspaceId)}/files?${params}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        ...accountHeader(),
        Accept: 'application/json',
        'Content-Type': 'text/markdown; charset=utf-8',
      },
      body: markdown,
      signal: AbortSignal.timeout(PAGE_MS),
    });
    text = await response.text();
  } catch {
    throw unreachableError();
  }
  if (!response.ok) throw apiErrorFromText(response.status, text);
  return (JSON.parse(text) as CloudUploadResult).node;
}

export function useCreateCloudFolder(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (input: {
      name: string;
      /** A name already there is counted on instead of refused. */
      numbered?: boolean;
      parentId?: string | null;
      areaId?: string | null;
    }) => api.post<CloudNode>(`${base(workspaceId)}/folders`, input),
    onSuccess: refresh,
  });
}

interface InWorkspace {
  workspaceId: string;
}
/** What is done to files goes one after the other: named, moved, deleted. */
const cloudLine = ({ workspaceId }: InWorkspace) => `cloud ${workspaceId}`;
const settleCloud = (queryClient: QueryClient, { workspaceId }: InWorkspace) =>
  void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });

/** Writes into every loaded list, and the details of these, what a change means for them. */
function patchNodes(
  queryClient: QueryClient,
  workspaceId: string,
  ids: readonly string[],
  change: (node: CloudNode) => CloudNode,
) {
  const put = (node: CloudNode) => (ids.includes(node.id) ? change(node) : node);
  queryClient.setQueriesData<CloudListing>(
    { queryKey: cloudKeys.lists(workspaceId) },
    (list) =>
      list && {
        ...list,
        folder: list.folder && put(list.folder),
        nodes: list.nodes.map(put),
      },
  );
  for (const id of ids)
    queryClient.setQueryData<CloudNodeDetail>(
      cloudKeys.node(workspaceId, id),
      (detail) => detail && { ...detail, node: put(detail.node) },
    );
}

/** The file as any list held has it – one that says where it lies first. */
function heldNode(queryClient: QueryClient, workspaceId: string, id: string) {
  const held = queryClient
    .getQueriesData<CloudListing>({ queryKey: cloudKeys.lists(workspaceId) })
    .flatMap(([, list]) => [...(list?.nodes ?? []), ...(list?.folder ? [list.folder] : [])])
    .filter((node) => node.id === id && !node.deleted);
  return held.find((node) => node.location) ?? held[0];
}

/** The page itself says its name too (a note renamed in the list beside it): it is read only once. */
const nameOpened = (queryClient: QueryClient, id: string, fileName: string) =>
  queryClient.setQueryData<WriterOpened>(
    writerKeys.document(id),
    (opened) => opened && { ...opened, document: { ...opened.document, fileName } },
  );

interface NodeNamed {
  id: string;
  name: string;
  /** A note called by its first heading or line, not by hand. */
  fromText?: boolean;
  /** What the page open was called before. */
  was?: string | undefined;
}
const cloudRename = unsentChange<InWorkspace, NodeNamed, CloudNode>({
  name: 'cloud-rename',
  over: ['cloud', 'writer-document'],
  scope: cloudLine,
  send: ({ input: { id, name, fromText } }) =>
    api.patch<CloudNode>(`/cloud/nodes/${id}`, { name, fromText }),
  show: (queryClient, { args: { workspaceId }, input: { id, name, fromText } }) => {
    patchNodes(queryClient, workspaceId, [id], (node) => ({
      ...node,
      name,
      namedByHand: !fromText,
    }));
    nameOpened(queryClient, id, name);
    // A folder pinned in the side bar.
    queryClient.setQueryData<CloudHome>(cloudKeys.home(workspaceId), (home) =>
      home?.pins.some((pin) => pin.id === id)
        ? { ...home, pins: home.pins.map((pin) => (pin.id === id ? { ...pin, name } : pin)) }
        : home,
    );
  },
  placed: (queryClient, _entry, node) => nameOpened(queryClient, node.id, node.name),
  undone: (queryClient, { input: { id, was } }) => {
    if (was !== undefined) nameOpened(queryClient, id, was);
  },
  quiet: ({ fromText }) => !!fromText,
  settle: settleCloud,
});
const namedFrom = (queryClient: QueryClient, _workspaceId: string, input: NodeNamed) => ({
  ...input,
  was: queryClient.getQueryData<WriterOpened>(writerKeys.document(input.id))?.document.fileName,
});

export function useRenameCloudNode(workspaceId: string) {
  const queryClient = useQueryClient();
  const rename = useUnsent(cloudRename, { workspaceId });
  return useWaitingToo(
    rename,
    oneWaits,
    ({ id, name, fromText }) => {
      // Refused here as the server would: later nobody is there to say it to.
      const { error } = cloudNameSchema.safeParse(name);
      if (error) throw new Error(said(error.issues[0]?.message ?? 'Dieser Name geht nicht.'));
      const node = changeWaitingPage(id, {
        title: name.replace(/\.md$/i, ''),
        namedByHand: !fromText,
      })!;
      queryClient.setQueryData(cloudKeys.node(workspaceId, id), waitingDetail(id));
      queryClient.setQueryData(writerKeys.document(id), openedPage(node));
      return node;
    },
    workspaceId,
    namedFrom,
  );
}

/** A page's name by its first line as the tab goes: sent on without it, nobody hears the answer. */
export function nameLeftPage(workspaceId: string, id: string, name: string): void {
  if (changeWaitingPage(id, { title: name.replace(/\.md$/i, ''), namedByHand: false })) return;
  if (!onlineManager.isOnline())
    return leaveUnsent<InWorkspace, NodeNamed>(
      cloudRename,
      { workspaceId },
      { id, name, fromText: true },
    );
  void apiRequest(`/cloud/nodes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { name, fromText: true },
    keepalive: true,
  }).catch(() => {});
}

/** „Anpinnen“ / „Lösen“: a folder in the side bar – shown at once, the side bar follows. */
export function usePinCloudNode(workspaceId: string) {
  const { patch, refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      api.put<CloudNode>(`/cloud/nodes/${id}/pin`, { pinned }),
    onMutate: ({ id, pinned }) => patch((node) => (node.id === id ? { ...node, pinned } : node)),
    onSettled: refresh,
  });
}

/**
 * „Zu Favoriten“ / „Aus Favoriten entfernen“ – shown at once, in its details too; taken out, it
 * leaves the „Favoriten“.
 */
export function useStarCloudNode(workspaceId: string) {
  const { patch, refresh, queryClient } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, starred }: { id: string; starred: boolean }) =>
      api.put<CloudNode>(`/cloud/nodes/${id}/star`, { starred }),
    onMutate: ({ id, starred }) => {
      patch((node) => (node.id === id ? { ...node, starred } : node));
      if (!starred)
        queryClient.setQueryData<CloudListing>(
          cloudKeys.list(workspaceId, { scope: 'starred' }),
          (list) => list && { ...list, nodes: list.nodes.filter((node) => node.id !== id) },
        );
      queryClient.setQueryData<CloudNodeDetail>(cloudKeys.node(workspaceId, id), (detail) =>
        detail ? { ...detail, node: { ...detail.node, starred } } : detail,
      );
    },
    onSettled: refresh,
  });
}

/** A folder's colour – shown at once. */
export function useColorCloudNode(workspaceId: string) {
  const { patch, refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, color }: { id: string; color: CloudAreaColor | null }) =>
      api.put<CloudNode>(`/cloud/nodes/${id}/color`, { color }),
    onMutate: ({ id, color }) => patch((node) => (node.id === id ? { ...node, color } : node)),
    onSettled: refresh,
  });
}

/**
 * „Als Vorlage verwenden“ / „Aus Vorlagen entfernen“ – shown at once; taken out, it leaves
 * „Bibliothek“ › „Folien“.
 */
export function useTemplateCloudNode(workspaceId: string) {
  const { patch, refresh, queryClient } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, template }: { id: string; template: boolean }) =>
      api.put<CloudNode>(`/cloud/nodes/${id}/template`, { template }),
    onMutate: ({ id, template }) => {
      patch((node) => (node.id === id ? { ...node, template } : node));
      if (!template)
        queryClient.setQueryData<CloudListing>(
          cloudKeys.list(workspaceId, { scope: 'slideTemplates' }),
          (list) => list && { ...list, nodes: list.nodes.filter((node) => node.id !== id) },
        );
      queryClient.setQueryData<CloudNodeDetail>(cloudKeys.node(workspaceId, id), (detail) =>
        detail ? { ...detail, node: { ...detail.node, template } } : detail,
      );
    },
    onSettled: refresh,
  });
}

type Target = { parentId?: string | null; areaId?: string | null };

/** Moved, these are gone from the page: not where a list across the places („Zuletzt“) shows them. */
export function leavingLists(
  queryClient: QueryClient,
  workspaceId: string,
  ids: readonly string[],
) {
  const kept = new Set(
    queryClient
      .getQueryCache()
      .findAll({ queryKey: cloudKeys.lists(workspaceId), type: 'active' })
      // A folder's, an area's notes: left. What a page may link (`pages`) is no list one sees.
      .filter(
        ({ queryKey }) =>
          queryKey[3] !== 'folder' &&
          queryKey[3] !== 'pages' &&
          !(queryKey[3] === 'notes' && queryKey[4] !== ''),
      )
      .flatMap((query) => (query.state.data as CloudListing | undefined)?.nodes ?? [])
      .map((node) => node.id),
  );
  return ids.filter((id) => !kept.has(id));
}

interface NodesMoved extends Target {
  ids: string[];
  /** As they were: shown where they go, too. */
  nodes?: CloudNode[];
}

/** Whether a list is of one place, and of this one. */
function listsPlace(key: readonly unknown[], { parentId, areaId }: Target, node: CloudNode) {
  if (key[3] === 'folder')
    return {
      place: true,
      here:
        key[4] === (parentId ?? areaId ?? '') &&
        key[5] === (node.app ?? undefined) &&
        // By an area a note goes into its „Notizen“.
        (!!parentId || !isNote(node)),
    };
  // „Alle“ (`''`) has each, wherever it lies.
  if (key[3] === 'notes' && key[4] !== '')
    return { place: true, here: !parentId && isNote(node) && key[4] === (areaId ?? 'own') };
  return { place: false, here: false };
}
const isNote = ({ app, location }: CloudNode) =>
  app === 'pages' && inCloudNotes(location?.folders ?? []);

/** Moved: they leave the list of the folder they were in at once and stand in the new one. */
const cloudMove = unsentChange<InWorkspace, NodesMoved, CloudBatchResult>({
  name: 'cloud-move',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { ids, parentId, areaId } }) =>
    api.post<CloudBatchResult>('/cloud/nodes/move', { ids, parentId, areaId }),
  show: (queryClient, { args: { workspaceId }, input: { ids, parentId, areaId, nodes = [] } }) => {
    const folder = parentId ? heldNode(queryClient, workspaceId, parentId) : undefined;
    const home = queryClient.getQueryData<CloudHome>(cloudKeys.home(workspaceId));
    const space = folder ? folder.areaId : (areaId ?? null);
    const area = home?.areas.find((each) => each.id === space);
    const lies = (node: CloudNode): CloudNode => ({
      ...node,
      areaId: space,
      // A note's folder there is known to the server alone.
      parentId: parentId ?? (isNote(node) ? node.parentId : null),
      ...(node.location && {
        location: {
          areaId: space,
          areaName: area?.name ?? null,
          areaColor: area?.color ?? null,
          folders: folder
            ? [...(folder.location?.folders ?? []), { id: folder.id, name: folder.name }]
            : isNote(node)
              ? node.location.folders
              : [],
        },
      }),
    });
    patchNodes(queryClient, workspaceId, ids, lies);
    const moved = nodes.map(lies);
    for (const [key, list] of queryClient.getQueriesData<CloudListing>({
      queryKey: cloudKeys.lists(workspaceId),
    })) {
      if (!list) continue;
      const kept = list.nodes.filter((node) => {
        if (!ids.includes(node.id)) return true;
        const { place, here } = listsPlace(key, { parentId, areaId }, node);
        return !place || here;
      });
      const added = moved.filter(
        (node) =>
          listsPlace(key, { parentId, areaId }, node).here &&
          !kept.some((each) => each.id === node.id),
      );
      if (added.length > 0 || kept.length < list.nodes.length)
        queryClient.setQueryData<CloudListing>(key, { ...list, nodes: [...added, ...kept] });
    }
  },
  placed: (_queryClient, entry, result) => saySkippedLater(entry.id, result),
  settle: settleCloud,
});

/** What stayed is said where it was asked for – after a reload nobody is there to: here. */
function saySkippedLater(id: string, { skipped: [first] }: CloudBatchResult) {
  if (first && isRestored(id)) showToast(said(first.reason), 'danger');
}

const placeOnServer = ({ parentId, areaId }: Target) => ({
  areaId: areaId ?? null,
  parentId: parentId ?? null,
  // A note stays one: into the area's „Notizen“, as the server puts it.
  ...(parentId && { path: undefined }),
});
const movedFrom = (queryClient: QueryClient, workspaceId: string, input: NodesMoved) => {
  const waits = input.ids.filter((id) => changeWaitingPage(id, placeOnServer(input)));
  if (waits.length > 0) layWaitingPages(queryClient, workspaceId);
  const ids = input.ids.filter((id) => !waits.includes(id));
  return {
    ...input,
    ids,
    nodes: ids.flatMap((id) => heldNode(queryClient, workspaceId, id) ?? []),
  };
};

export function useMoveCloudNodes(workspaceId: string) {
  const move = useUnsent(cloudMove, { workspaceId });
  return useWaitingToo(
    move,
    allOfWait,
    (input) => ({
      nodes: input.ids.flatMap((id) => changeWaitingPage(id, placeOnServer(input)) ?? []),
      skipped: [],
    }),
    workspaceId,
    movedFrom,
  );
}

export function useCopyCloudNodes(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (input: { ids: string[] } & Target) =>
      api.post<CloudBatchResult>('/cloud/nodes/copy', input),
    onSettled: refresh,
  });
}

/** Into „Gelöscht“ – the rows leave their lists at once. */
const cloudTrash = unsentChange<InWorkspace, string[], CloudBatchResult>({
  name: 'cloud-trash',
  over: ['cloud'],
  scope: cloudLine,
  send: async ({ input: ids }) => {
    const result = await api.post<CloudBatchResult>('/cloud/nodes/trash', { ids });
    // Deleted by oneself: what was still to be sent of it is not wanted as a note either.
    const account = currentAccount();
    const stayed = new Set(result.skipped.map(({ id }) => id));
    if (account) for (const id of ids) if (!stayed.has(id)) dropKeptPage(account, id);
    return result;
  },
  show: (queryClient, { args: { workspaceId }, input: ids }) => {
    queryClient.setQueriesData<CloudListing>(
      { queryKey: cloudKeys.lists(workspaceId) },
      (list) =>
        list && {
          ...list,
          // „Papierkorb“ has it once it is there.
          nodes: list.nodes.filter((node) => node.deleted || !ids.includes(node.id)),
        },
    );
    queryClient.setQueryData<CloudHome>(cloudKeys.home(workspaceId), (home) =>
      home?.pins.some((pin) => ids.includes(pin.id))
        ? { ...home, pins: home.pins.filter((pin) => !ids.includes(pin.id)) }
        : home,
    );
  },
  placed: (_queryClient, entry, result) => saySkippedLater(entry.id, result),
  settle: settleCloud,
});
const trashedFrom = (queryClient: QueryClient, workspaceId: string, ids: string[]) => {
  const waits = ids.filter(isPageWaiting);
  waits.forEach(trashWaitingPage);
  if (waits.length > 0) layWaitingPages(queryClient, workspaceId);
  return ids.filter((id) => !waits.includes(id));
};

export function useTrashCloudNodes(workspaceId: string) {
  const trash = useUnsent(cloudTrash, { workspaceId });
  return useWaitingToo(
    trash,
    allWait,
    (ids) => {
      ids.forEach(trashWaitingPage);
      return { nodes: [], skipped: [] };
    },
    workspaceId,
    trashedFrom,
  );
}

export function useRestoreCloudNodes(workspaceId: string) {
  const { patch, refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (ids: string[]) => api.post<CloudBatchResult>('/cloud/nodes/restore', { ids }),
    onMutate: (ids) => patch((node) => (ids.includes(node.id) && node.deleted ? null : node)),
    onSettled: refresh,
  });
}

export function usePurgeCloudNodes(workspaceId: string) {
  const { patch, refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (ids: string[]) =>
      api.post<CloudBatchResult & { purged: string[] }>('/cloud/nodes/purge', { ids }),
    onMutate: (ids) => patch((node) => (ids.includes(node.id) && node.deleted ? null : node)),
    onSettled: refresh,
  });
}

export function useEmptyCloudTrash(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: () =>
      api.post<{ purged: number; skipped: CloudBatchResult['skipped'] }>(
        `${base(workspaceId)}/trash/empty`,
        {},
      ),
    onSettled: refresh,
  });
}

// ── Areas ───────────────────────────────────────────────────────────────────

export function useCreateCloudArea(workspaceId: string) {
  const { refresh, queryClient } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (input: CloudAreaCreate) =>
      api.post<CloudArea>(`${base(workspaceId)}/areas`, input),
    // Its chat with it: without one its page leads away.
    onSuccess: () =>
      Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: ['chat', workspaceId, 'home'] }),
      ]),
  });
}

export function useUpdateCloudArea(workspaceId: string) {
  const { refresh, queryClient } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, ...input }: CloudAreaUpdate & { id: string }) =>
      api.patch<CloudArea>(`/cloud/areas/${id}`, input),
    onSuccess: () => {
      // An area's calendars are called and coloured as it is (`calendarKeys.all`).
      void queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId] });
      return refresh();
    },
  });
}

/** Into „Archiv“ or out of it – listed so at once, with the areas under it. */
export function useArchiveCloudArea(workspaceId: string) {
  const { refresh, queryClient } = useListPatch(workspaceId);
  const key = cloudKeys.home(workspaceId);
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      api.patch<CloudArea>(`/cloud/areas/${id}`, { archived }),
    onMutate: async ({ id, archived }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<CloudHome>(key);
      const put = (area: CloudArea) =>
        area.id === id
          ? { ...area, archived, archivedItself: archived }
          : area.parentId === id
            ? { ...area, archived: archived || area.archivedItself }
            : area;
      queryClient.setQueryData<CloudHome>(
        key,
        (home) =>
          home && {
            ...home,
            areas: home.areas.map(put),
            closedAreas: home.closedAreas.map(put),
          },
      );
      return { before };
    },
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.before),
    onSettled: refresh,
  });
}

export function useDeleteCloudArea(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (id: string) => api.delete(`/cloud/areas/${id}`),
    onSuccess: refresh,
  });
}

interface CoverInput {
  id: string;
  file: File | null;
  preset?: string | undefined;
}

/** A picture kept at `path`: one of the app's banners, an upload, or none. */
export function sendCover(path: string, { file, preset }: Omit<CoverInput, 'id'>) {
  if (!preset && !file) return api.delete(path).then(() => null);
  const form = new FormData();
  if (preset) form.append('preset', preset);
  else if (file) form.append('file', file);
  return apiRequest<MailboxCover>(path, { method: 'PUT', body: form });
}

/** A banner of ours or none, as shown before the server answers. */
const shownAtOnce = (preset: string | undefined): CloudArea['cover'] =>
  preset ? { url: `/covers/${preset}-hell.webp`, dark: null, preset } : null;

/**
 * An area's picture (`CloudArea.cover`): one of the app's banners, an upload, or none (`file`
 * null) – shown at once in the area's head, as a mailbox's (`useSetMailboxCover`).
 */
export function useSetCloudAreaCover(workspaceId: string) {
  const queryClient = useQueryClient();
  const key = cloudKeys.home(workspaceId);
  const put = (home: CloudHome, id: string, cover: CloudArea['cover']): CloudHome => ({
    ...home,
    areas: home.areas.map((area) => (area.id === id ? { ...area, cover } : area)),
    ownArea: home.ownArea?.id === id ? { ...home.ownArea, cover } : home.ownArea,
  });
  return useMutation({
    mutationFn: ({ id, file, preset }: CoverInput) =>
      sendCover(`/cloud/areas/${id}/cover`, { file, preset }),
    onMutate: async ({ id, file, preset }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<CloudHome>(key);
      // A banner of ours or none: shown at once; an upload once it is drawn.
      if (preset || !file)
        queryClient.setQueryData<CloudHome>(key, (home) =>
          home ? put(home, id, shownAtOnce(preset)) : home,
        );
      return { before };
    },
    onSuccess: (cover, { id }) =>
      queryClient.setQueryData<CloudHome>(key, (home) => (home ? put(home, id, cover) : home)),
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.before),
  });
}

/** A page as its widget shows it: its name now and its own picture. Not looked up while unasked. */
export const usePageCard = (workspaceId: string, nodeId: string | null) =>
  useQuery({
    queryKey: cloudKeys.card(workspaceId, nodeId ?? ''),
    queryFn: async () =>
      waitingCard(nodeId ?? '') ??
      (await api.get<CloudPageCard>(`/cloud/nodes/${encodeURIComponent(nodeId ?? '')}/card`)),
    enabled: Boolean(nodeId),
    // Deleted or not one's to see: it stays so.
    retry: false,
  });

/** A page's own picture, set as an area's (`useSetCloudAreaCover`). */
export function useSetPageCover(workspaceId: string) {
  const { queryClient, patch } = useListPatch(workspaceId);
  const keyOf = (id: string) => cloudKeys.card(workspaceId, id);
  // The notes' lists have it too (`CloudNode.cover`).
  const inLists = (id: string, cover: CloudPageCard['cover']) =>
    patch((node) => (node.id === id ? { ...node, cover } : node));
  const put = (id: string, cover: CloudPageCard['cover']) => {
    queryClient.setQueryData<CloudPageCard>(keyOf(id), (card) => card && { ...card, cover });
    inLists(id, cover);
  };
  return useMutation({
    mutationFn: ({ id, file, preset }: CoverInput) =>
      sendCover(`/cloud/nodes/${id}/cover`, { file, preset }),
    onMutate: async ({ id, file, preset }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: keyOf(id) }),
        queryClient.cancelQueries({ queryKey: cloudKeys.lists(workspaceId) }),
      ]);
      const before = queryClient.getQueryData<CloudPageCard>(keyOf(id));
      if (preset || !file) put(id, shownAtOnce(preset));
      return { before };
    },
    onSuccess: (cover, { id }) => put(id, cover),
    onError: (_error, { id }, context) => queryClient.setQueryData(keyOf(id), context?.before),
    // A list asked for meanwhile was cancelled, a refused picture still stands in them.
    onSettled: () => queryClient.invalidateQueries({ queryKey: cloudKeys.lists(workspaceId) }),
  });
}

export function useSetCloudAreaMembers(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({
      id,
      members,
    }: {
      id: string;
      members: { userId: string; title: string | null }[];
    }) => api.put<CloudArea>(`/cloud/areas/${id}/members`, { members }),
    onSuccess: refresh,
  });
}

// ── Sharing, versions ───────────────────────────────────────────────────────

/**
 * Who something is shared with shows at once, in every open view of it: `change` makes the
 * shares of a file or folder as they are after the step. Answers how to take it back, should
 * the server refuse.
 */
function useSharesPatch(workspaceId: string) {
  const { refresh, queryClient } = useListPatch(workspaceId);
  const patch = (change: (shares: CloudShare[], nodeId: string) => CloudShare[]) => {
    const before = queryClient.getQueriesData<CloudNodeDetail>({
      queryKey: cloudKeys.nodes(workspaceId),
    });
    queryClient.setQueriesData<CloudNodeDetail>(
      { queryKey: cloudKeys.nodes(workspaceId) },
      (detail) => (detail ? { ...detail, shares: change(detail.shares, detail.node.id) } : detail),
    );
    return () => {
      for (const [key, detail] of before) queryClient.setQueryData(key, detail);
    };
  };
  return { patch, refresh, queryClient };
}

/** `shown`: the share as it will look (a person's) – listed at once, the server's follows. */
export function useCreateCloudShare(workspaceId: string) {
  const { patch, refresh, queryClient } = useSharesPatch(workspaceId);
  return useMutation({
    mutationFn: ({
      nodeId,
      shown: _shown,
      ...input
    }: CloudShareInput & { nodeId: string; shown?: CloudShare }) =>
      api.post<CloudShare>(`/cloud/nodes/${nodeId}/shares`, input),
    onMutate: async ({ nodeId, shown }) => {
      if (!shown) return undefined;
      await queryClient.cancelQueries({ queryKey: cloudKeys.nodes(workspaceId) });
      return patch((shares, id) => (id === nodeId ? [...shares, shown] : shares));
    },
    onError: (_error, _input, undo) => undo?.(),
    onSettled: refresh,
  });
}

export function useUpdateCloudShare(workspaceId: string) {
  const { patch, refresh, queryClient } = useSharesPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, ...input }: CloudShareUpdate & { id: string }) =>
      api.patch<CloudShare>(`/cloud/shares/${id}`, input),
    onMutate: async ({ id, ...input }) => {
      await queryClient.cancelQueries({ queryKey: cloudKeys.nodes(workspaceId) });
      return patch((shares) =>
        shares.map((share) => (share.id === id ? { ...share, ...input } : share)),
      );
    },
    onError: (_error, _input, undo) => undo?.(),
    onSettled: refresh,
  });
}

export function useRemoveCloudShare(workspaceId: string) {
  const { patch, refresh, queryClient } = useSharesPatch(workspaceId);
  return useMutation({
    mutationFn: (id: string) => api.delete(`/cloud/shares/${id}`),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: cloudKeys.nodes(workspaceId) });
      return patch((shares) => shares.filter((share) => share.id !== id));
    },
    onError: (_error, _input, undo) => undo?.(),
    onSettled: refresh,
  });
}

export function useRestoreCloudVersion(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (versionId: string) =>
      api.post<CloudNode>(`/cloud/versions/${versionId}/restore`, {}),
    onSuccess: refresh,
  });
}

export function useLabelCloudVersion(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: ({ id, label }: { id: string; label: string | null }) =>
      api.patch<CloudVersion>(`/cloud/versions/${id}`, { label }),
    onSuccess: refresh,
  });
}

export function useDeleteCloudVersion(workspaceId: string) {
  const { refresh } = useListPatch(workspaceId);
  return useMutation({
    mutationFn: (versionId: string) => api.delete(`/cloud/versions/${versionId}`),
    onSuccess: refresh,
  });
}
