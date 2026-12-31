import {
  API_PREFIX,
  CLOUD_UPLOAD_IN_PARTS_FROM,
  cloudFileType,
  cloudFreeName,
  cloudNameKey,
  cloudNameSchema,
  inCloudNotes,
  type AccountAuthor,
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
  type CloudPin,
  type CloudPublic,
  type CloudApp,
  type CloudScope,
  type CloudShare,
  type CloudShareInput,
  type CloudShareUpdate,
  type CloudUploadResult,
  type CloudVersion,
  type MailboxCover,
  type MeResponse,
  type WriterOpened,
  OWN_AREA_NAME,
} from '@slider/shared';
import {
  keepPreviousData,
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
  ApiError,
  apiErrorFromText,
  apiRequest,
  currentAccount,
  unreachableError,
} from '../api-client';
import { formatFileSize } from '../format';
import { showToast } from '../toast';
import { dropKeptPage, type PagePlaceAndName } from '../kept-pages';
import { heldFile, heldFileUrl } from '../kept-files';
import { queryKeys } from './keys';
import {
  goneIsDone,
  isRestored,
  keepUnsentFile,
  leaveUnsent,
  unsentChange,
  unsentFile,
  useUnsent,
} from './unsent';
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
  { title, parentId, areaId, path, onlyNew, projectId }: PagePlaceAndName,
  markdown: string,
): Promise<CloudNode> {
  if (projectId) return api.post<CloudNode>(`/todo-projects/${projectId}/page`, { id, markdown });
  const params = new URLSearchParams({ id, name: `${title.trim() || t('Neue Seite')}.md` });
  // A page, not a file among the files (and „Notizen“ made on the way with it).
  params.set('app', 'pages');
  if (onlyNew) params.set('ifVersion', 'none');
  else params.set('keepBoth', '1');
  if (parentId) params.set('parentId', parentId);
  if (areaId) params.set('areaId', areaId);
  if (path) params.set('path', path);
  const type = 'text/markdown; charset=utf-8';
  return (await postFile(workspaceId, params, markdown, type, AbortSignal.timeout(PAGE_MS))).node;
}

/** One file whole, its bytes the body – without telling how far it is (`sendFile` does). */
async function postFile(
  workspaceId: string,
  params: URLSearchParams,
  body: BodyInit,
  type: string,
  signal?: AbortSignal,
): Promise<CloudUploadResult> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_PREFIX}${base(workspaceId)}/files?${params}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { ...accountHeader(), Accept: 'application/json', 'Content-Type': type },
      body,
      ...(signal && { signal }),
    });
    text = await response.text();
  } catch {
    throw unreachableError();
  }
  if (!response.ok) throw apiErrorFromText(response.status, text);
  return JSON.parse(text) as CloudUploadResult;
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

/** Who is signed in, as what they make says it. */
const myself = (queryClient: QueryClient) =>
  queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author;

/** Where something new goes: a folder, an area's top, or (neither) one's own files. */
type Target = { parentId?: string | null | undefined; areaId?: string | null | undefined };

/** What lies in a place, as far as it was read: the names taken there. */
const namesIn = (queryClient: QueryClient, workspaceId: string, target: Target) =>
  new Set(listAt(queryClient, workspaceId, target)?.nodes.map((node) => cloudNameKey(node.name)));

/** Something new, as it stands in its place until the server says it. */
function newNode(
  queryClient: QueryClient,
  workspaceId: string,
  { parentId, areaId }: Target,
  node: Pick<CloudNode, 'id' | 'name' | 'kind'> & Partial<CloudNode>,
): CloudNode {
  const by = myself(queryClient) ?? { id: '', name: '', type: 'owner', color: 'blue' };
  const at = new Date().toISOString();
  const folder = parentId ? heldNode(queryClient, workspaceId, parentId) : undefined;
  return {
    workspaceId,
    areaId: folder ? folder.areaId : (areaId ?? null),
    parentId: parentId ?? null,
    fileType: node.kind === 'file' ? cloudFileType(node.name) : null,
    mimeType: null,
    sizeBytes: 0,
    fileCount: node.kind === 'folder' ? 0 : null,
    versionId: null,
    versionCount: node.kind === 'file' ? 1 : 0,
    thumbnail: false,
    createdAt: at,
    updatedAt: at,
    updatedBy: by,
    owner: by,
    pinned: false,
    shared: { people: 0, link: false },
    deleted: null,
    access: folder?.access ?? 'manage',
    ...node,
  };
}

/**
 * The files of a place by what its lists are kept under: a folder's id, an area's – of one's own
 * files' top, which a change names by neither, „Mein Bereich“'s id too, as „Dateien“ asks for it.
 */
function keptUnder(
  queryClient: QueryClient,
  workspaceId: string,
  { parentId, areaId }: Target,
): string[] {
  const at = parentId ?? areaId;
  if (at) return [at];
  const own = queryClient.getQueryData<CloudHome>(cloudKeys.home(workspaceId))?.ownArea?.id;
  return own ? [own, ''] : [''];
}

/** What is known to lie there. */
function listAt(
  queryClient: QueryClient,
  workspaceId: string,
  target: Target,
): CloudListing | undefined {
  for (const at of keptUnder(queryClient, workspaceId, target)) {
    const list = queryClient.getQueryData<CloudListing>([
      ...cloudKeys.lists(workspaceId),
      'folder',
      at,
    ]);
    if (list) return list;
  }
  return undefined;
}

/** Puts these into the lists of the place they lie in now, on top. */
function addNodes(
  queryClient: QueryClient,
  workspaceId: string,
  target: Target,
  nodes: readonly CloudNode[],
) {
  const under = keptUnder(queryClient, workspaceId, target);
  for (const [key, list] of queryClient.getQueriesData<CloudListing>({
    queryKey: cloudKeys.lists(workspaceId),
  })) {
    const added = nodes.filter(
      (node) =>
        listsPlace(key, target, node, under).here &&
        !list?.nodes.some((each) => each.id === node.id),
    );
    if (list && added.length > 0)
      queryClient.setQueryData<CloudListing>(key, { ...list, nodes: [...added, ...list.nodes] });
  }
}

/** Its details, opened before the server has it. */
function beginDetail(queryClient: QueryClient, workspaceId: string, node: CloudNode) {
  const key = cloudKeys.node(workspaceId, node.id);
  if (queryClient.getQueryData(key)) return;
  const place = listAt(queryClient, workspaceId, node);
  queryClient.setQueryData<CloudNodeDetail>(key, {
    node,
    area: place?.area ?? null,
    path: place?.path ?? [],
    versions: [],
    shares: [],
    audience: { kind: node.areaId ? 'area' : 'owner', count: place?.area?.members.length ?? 1 },
    events: [],
  });
}

/** A place just made holds nothing: opened before the server has it, it says so. */
function beginList(queryClient: QueryClient, workspaceId: string, list: CloudListing) {
  const key = [...cloudKeys.lists(workspaceId), 'folder', (list.folder ?? list.area)?.id ?? ''];
  if (!queryClient.getQueryData(key)) queryClient.setQueryData<CloudListing>(key, list);
}

interface FolderMade extends Target {
  id: string;
  name: string;
  /** A name already there is counted on instead of refused. */
  numbered?: boolean;
  node: CloudNode;
}
const cloudFolder = unsentChange<InWorkspace, FolderMade, CloudNode>({
  name: 'cloud-folder',
  over: ['cloud'],
  scope: cloudLine,
  idOf: ({ id }) => id,
  send: ({ args: { workspaceId }, input: { node: _, ...input } }) =>
    api.post<CloudNode>(`${base(workspaceId)}/folders`, input),
  show: (queryClient, { args: { workspaceId }, input: { node, ...target } }) => {
    addNodes(queryClient, workspaceId, target, [node]);
    beginDetail(queryClient, workspaceId, node);
    const above = listAt(queryClient, workspaceId, target);
    beginList(queryClient, workspaceId, {
      scope: 'folder',
      area: above?.area ?? null,
      folder: node,
      path: [...(above?.path ?? []), { id: node.id, name: node.name }],
      sharedBy: above?.sharedBy ?? null,
      nodes: [],
      access: node.access,
    });
  },
  settle: settleCloud,
});

/** „Neuer Ordner“: there at once, under an id of its own – named, moved, filled before the server has it. */
export function useCreateCloudFolder(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(cloudFolder, { workspaceId });
  return useCallback(
    (input: { name: string; numbered?: boolean } & Target): string => {
      const id = crypto.randomUUID();
      const name = cloudFreeName(input.name, namesIn(queryClient, workspaceId, input));
      const node = newNode(queryClient, workspaceId, input, { id, name, kind: 'folder' });
      mutate({ ...input, id, node });
      return id;
    },
    [mutate, queryClient, workspaceId],
  );
}

interface FileUploaded extends Target {
  /** Its own, and what its bytes are kept under. */
  id: string;
  name: string;
  type: string;
  /** The next version of this one. */
  nodeId?: string | undefined;
  /** Folders to make on the way – a dropped folder's own. */
  path?: string | undefined;
  /** As it lies there; the file it is a version of, as that is then. */
  node: CloudNode;
}

/** The folders of `path` are the server's to make: until then they stand there to be opened. */
const wayTo = (id: string, name: string, node: CloudNode): CloudNode => ({
  ...{ ...node, id, name, kind: 'folder', fileType: null, mimeType: null, sizeBytes: 0 },
  ...{ versionCount: 0, fileCount: null, access: 'view' },
});

const cloudUpload = unsentChange<InWorkspace, FileUploaded, CloudUploadResult>({
  name: 'cloud-upload',
  over: ['cloud'],
  scope: cloudLine,
  idOf: ({ id }) => id,
  fileOf: ({ id }) => id,
  send: async ({ args: { workspaceId }, input }) => {
    const { id, name, nodeId, parentId, areaId, path } = input;
    const file = await unsentFile(id);
    const type = input.type || 'application/octet-stream';
    const params = new URLSearchParams({ name });
    if (nodeId) params.set('nodeId', nodeId);
    else {
      params.set('id', id);
      params.set('orVersion', '1');
      if (parentId) params.set('parentId', parentId);
      if (areaId) params.set('areaId', areaId);
      if (path) params.set('path', path);
    }
    try {
      return await postFile(workspaceId, params, file, type);
    } catch (error) {
      const lost = error instanceof ApiError && (error.status === 403 || error.status === 404);
      if (!lost || !(nodeId ?? parentId ?? areaId ?? path)) throw error;
      // Its place is gone meanwhile, never the file with it.
      const own = new URLSearchParams({ id, name, keepBoth: '1' });
      const result = await postFile(workspaceId, own, file, type);
      showToast(
        t('„{{name}}“ liegt jetzt in deinen Dateien: Den Ort gibt es nicht mehr.', { name }),
        'danger',
      );
      return result;
    }
  },
  show: (queryClient, { args: { workspaceId }, input: { nodeId, path, node, ...target } }) => {
    if (nodeId) {
      const { sizeBytes, updatedAt, updatedBy } = node;
      patchNodes(queryClient, workspaceId, [nodeId], (now) => ({
        ...now,
        ...{ sizeBytes, updatedAt, updatedBy },
      }));
      return;
    }
    let place: Target = target;
    const area = listAt(queryClient, workspaceId, target);
    let crumbs = area?.path ?? [];
    for (const name of path?.split('/').filter(Boolean) ?? []) {
      const at = place.parentId ?? place.areaId ?? '';
      const list = listAt(queryClient, workspaceId, place);
      const there = list?.nodes.find(
        (each) => each.kind === 'folder' && cloudNameKey(each.name) === cloudNameKey(name),
      );
      const folder = there ?? {
        ...wayTo(`waiting:${at}/${name}`, name, node),
        parentId: place.parentId ?? null,
      };
      if (!there) addNodes(queryClient, workspaceId, place, [folder]);
      crumbs = [...crumbs, { id: folder.id, name: folder.name }];
      if (!there)
        beginList(queryClient, workspaceId, {
          scope: 'folder',
          area: area?.area ?? null,
          folder,
          path: crumbs,
          sharedBy: null,
          nodes: [],
          access: 'view',
        });
      place = { parentId: folder.id };
    }
    addNodes(queryClient, workspaceId, place, [node]);
    beginDetail(queryClient, workspaceId, node);
  },
  settle: settleCloud,
});

/** Files that may wait without a connection: what goes in one request, whole. */
export const canFileWait = (file: File) => file.size < CLOUD_UPLOAD_IN_PARTS_FROM;
export const tooBigToWait = () =>
  new Error(
    t('Ohne Verbindung warten nur Dateien bis {{size}} – lade sie hoch, sobald du online bist.', {
      size: formatFileSize(CLOUD_UPLOAD_IN_PARTS_FROM),
    }),
  );

/**
 * A file put somewhere with the server out of reach: it lies there at once, its bytes are kept in
 * this browser until they are through. Throws, in words, where it cannot wait. `id`: the new
 * file's, the one it was sent with before.
 */
export function useKeepCloudUpload(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(cloudUpload, { workspaceId });
  return useCallback(
    async (
      id: string,
      file: File,
      { nodeId, path, ...target }: { nodeId?: string; path?: string } & Target,
    ) => {
      if (!canFileWait(file)) throw tooBigToWait();
      await keepUnsentFile(id, file);
      const name = file.name.normalize('NFC');
      const node = newNode(queryClient, workspaceId, target, {
        ...{ id, name, kind: 'file' as const, sizeBytes: file.size, mimeType: file.type || null },
      });
      // One of its name lies there: with a connection it would be that one's next version.
      const same =
        nodeId ??
        (path
          ? undefined
          : listAt(queryClient, workspaceId, target)?.nodes.find(
              (each) => each.kind === 'file' && cloudNameKey(each.name) === cloudNameKey(name),
            )?.id);
      mutate({ ...target, id, name, type: file.type, nodeId: same, path, node });
    },
    [mutate, queryClient, workspaceId],
  );
}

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
  if (!navigator.onLine)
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

interface NodePinned {
  id: string;
  pinned: boolean;
  /** As the side bar shows it. */
  pin?: CloudPin | undefined;
}
const cloudPin = unsentChange<InWorkspace, NodePinned>({
  name: 'cloud-pin',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, pinned } }) => api.put<CloudNode>(`/cloud/nodes/${id}/pin`, { pinned }),
  show: (queryClient, { args: { workspaceId }, input: { id, pinned, pin } }) => {
    patchNodes(queryClient, workspaceId, [id], (node) => ({ ...node, pinned }));
    queryClient.setQueryData<CloudHome>(cloudKeys.home(workspaceId), (home) => {
      if (!home || home.pins.some((each) => each.id === id) === pinned) return home;
      if (!pinned) return { ...home, pins: home.pins.filter((each) => each.id !== id) };
      return pin ? { ...home, pins: [...home.pins, pin] } : home;
    });
  },
  settle: settleCloud,
});

/** „Anpinnen“ / „Lösen“: a folder in the side bar – shown at once, there too. */
export function usePinCloudNode(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(cloudPin, { workspaceId });
  return useCallback(
    ({ id, pinned }: { id: string; pinned: boolean }) => {
      const node = pinned ? heldNode(queryClient, workspaceId, id) : undefined;
      const area =
        node?.areaId &&
        queryClient
          .getQueryData<CloudHome>(cloudKeys.home(workspaceId))
          ?.areas.find((each) => each.id === node.areaId && !each.root);
      mutate({
        id,
        pinned,
        pin: node && { id, name: node.name, color: node.color ?? (area ? area.color : null) },
      });
    },
    [mutate, queryClient, workspaceId],
  );
}

/** Taken out of a list across the places by what is said of it. */
const leaveList = (queryClient: QueryClient, workspaceId: string, scope: CloudScope, id: string) =>
  queryClient.setQueryData<CloudListing>(
    cloudKeys.list(workspaceId, { scope }),
    (list) => list && { ...list, nodes: list.nodes.filter((node) => node.id !== id) },
  );
/** … and into it. */
const joinList = (
  queryClient: QueryClient,
  workspaceId: string,
  scope: CloudScope,
  node: CloudNode | undefined,
) =>
  queryClient.setQueryData<CloudListing>(cloudKeys.list(workspaceId, { scope }), (list) =>
    list && node && !list.nodes.some((each) => each.id === node.id)
      ? { ...list, nodes: [node, ...list.nodes] }
      : list,
  );

const cloudStar = unsentChange<InWorkspace, { id: string; starred: boolean }>({
  name: 'cloud-star',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, starred } }) => api.put<CloudNode>(`/cloud/nodes/${id}/star`, { starred }),
  show: (queryClient, { args: { workspaceId }, input: { id, starred } }) => {
    patchNodes(queryClient, workspaceId, [id], (node) => ({ ...node, starred }));
    if (starred)
      joinList(queryClient, workspaceId, 'starred', heldNode(queryClient, workspaceId, id));
    else leaveList(queryClient, workspaceId, 'starred', id);
  },
  settle: settleCloud,
});

/**
 * „Zu Favoriten“ / „Aus Favoriten entfernen“ – shown at once, in its details too; taken out, it
 * leaves the „Favoriten“.
 */
export const useStarCloudNode = (workspaceId: string) => useUnsent(cloudStar, { workspaceId });

const cloudColor = unsentChange<InWorkspace, { id: string; color: CloudAreaColor | null }>({
  name: 'cloud-color',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, color } }) => api.put<CloudNode>(`/cloud/nodes/${id}/color`, { color }),
  show: (queryClient, { args: { workspaceId }, input: { id, color } }) => {
    patchNodes(queryClient, workspaceId, [id], (node) => ({ ...node, color }));
    if (color)
      queryClient.setQueryData<CloudHome>(
        cloudKeys.home(workspaceId),
        (home) =>
          home && {
            ...home,
            pins: home.pins.map((pin) => (pin.id === id ? { ...pin, color } : pin)),
          },
      );
  },
  settle: settleCloud,
});

/** A folder's colour – shown at once. */
export const useColorCloudNode = (workspaceId: string) => useUnsent(cloudColor, { workspaceId });

const cloudTemplate = unsentChange<InWorkspace, { id: string; template: boolean }>({
  name: 'cloud-template',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, template } }) =>
    api.put<CloudNode>(`/cloud/nodes/${id}/template`, { template }),
  show: (queryClient, { args: { workspaceId }, input: { id, template } }) => {
    patchNodes(queryClient, workspaceId, [id], (node) => ({ ...node, template }));
    if (!template) leaveList(queryClient, workspaceId, 'slideTemplates', id);
  },
  settle: settleCloud,
});

/**
 * „Als Vorlage verwenden“ / „Aus Vorlagen entfernen“ – shown at once; taken out, it leaves
 * „Bibliothek“ › „Folien“.
 */
export const useTemplateCloudNode = (workspaceId: string) =>
  useUnsent(cloudTemplate, { workspaceId });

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
function listsPlace(
  key: readonly unknown[],
  { parentId, areaId }: Target,
  node: CloudNode,
  /** Its place's (`keptUnder`). */
  under: readonly string[],
) {
  if (key[3] === 'folder')
    return {
      place: true,
      here:
        under.includes(String(key[4])) &&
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
    const under = keptUnder(queryClient, workspaceId, { parentId, areaId });
    for (const [key, list] of queryClient.getQueriesData<CloudListing>({
      queryKey: cloudKeys.lists(workspaceId),
    })) {
      if (!list) continue;
      const kept = list.nodes.filter((node) => {
        if (!ids.includes(node.id)) return true;
        const { place, here } = listsPlace(key, { parentId, areaId }, node, under);
        return !place || here;
      });
      const added = moved.filter(
        (node) =>
          listsPlace(key, { parentId, areaId }, node, under).here &&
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

interface NodesCopied extends Target {
  ids: string[];
  /** The copies' own ids, by what they copy. */
  made: Record<string, string>;
  /** As they will lie there. */
  nodes: CloudNode[];
}
const cloudCopy = unsentChange<InWorkspace, NodesCopied, CloudBatchResult>({
  name: 'cloud-copy',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { nodes: _, ...input } }) =>
    api.post<CloudBatchResult>('/cloud/nodes/copy', input),
  show: (queryClient, { args: { workspaceId }, input }) => {
    addNodes(queryClient, workspaceId, input, input.nodes);
    for (const node of input.nodes) beginDetail(queryClient, workspaceId, node);
  },
  placed: (_queryClient, entry, result) => saySkippedLater(entry.id, result),
  settle: settleCloud,
});

/** Copied: they stand in their place at once, under ids of their own. */
export function useCopyCloudNodes(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUnsent(cloudCopy, { workspaceId });
  return useCallback(
    ({ nodes, ...target }: { nodes: readonly CloudNode[] } & Target) => {
      const taken = namesIn(queryClient, workspaceId, target);
      const copies = nodes.map((node) => {
        const name = cloudFreeName(node.name, taken);
        taken.add(cloudNameKey(name));
        const { fileType, mimeType, sizeBytes, fileCount, color, app } = node;
        return newNode(queryClient, workspaceId, target, {
          ...{ id: crypto.randomUUID(), name, kind: node.kind },
          ...{ fileType, mimeType, sizeBytes, fileCount, app },
          ...(color !== undefined && { color }),
        });
      });
      return mutateAsync({
        ...target,
        ids: nodes.map((node) => node.id),
        made: Object.fromEntries(nodes.map((node, at) => [node.id, copies[at]!.id])),
        nodes: copies,
      });
    },
    [mutateAsync, queryClient, workspaceId],
  );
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

/** What lies in the „Papierkorb“ of these, as it was read. */
const heldTrash = (queryClient: QueryClient, workspaceId: string, ids?: readonly string[]) =>
  (
    queryClient.getQueryData<CloudListing>(cloudKeys.list(workspaceId, { scope: 'trash' }))
      ?.nodes ?? []
  ).filter((node) => !ids || ids.includes(node.id));

/** Out of the „Papierkorb“: back, or gone for good. */
const leaveTrash = (queryClient: QueryClient, workspaceId: string, ids: readonly string[]) =>
  queryClient.setQueriesData<CloudListing>(
    { queryKey: cloudKeys.lists(workspaceId) },
    (list) =>
      list && {
        ...list,
        nodes: list.nodes.filter((node) => !(node.deleted && ids.includes(node.id))),
      },
  );

interface FromTrash {
  ids: string[];
  /** As they lay there. */
  nodes: CloudNode[];
}
/** Whoever asked for it says what was refused, beside its name – after a reload nobody is there to. */
const askerSays = (_input: unknown, id: string) => !isRestored(id);

const cloudRestore = unsentChange<InWorkspace, FromTrash, CloudBatchResult>({
  name: 'cloud-restore',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { ids } }) => api.post<CloudBatchResult>('/cloud/nodes/restore', { ids }),
  show: (queryClient, { args: { workspaceId }, input: { ids, nodes } }) => {
    leaveTrash(queryClient, workspaceId, ids);
    for (const { location: _, ...node } of nodes)
      addNodes(queryClient, workspaceId, node, [{ ...node, deleted: null }]);
  },
  placed: (_queryClient, entry, result) => saySkippedLater(entry.id, result),
  settle: settleCloud,
  quiet: askerSays,
});

/** „Wiederherstellen“: back where they were at once. */
export function useRestoreCloudNodes(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUnsent(cloudRestore, { workspaceId });
  return useCallback(
    (ids: string[]) => mutateAsync({ ids, nodes: heldTrash(queryClient, workspaceId, ids) }),
    [mutateAsync, queryClient, workspaceId],
  );
}

const cloudPurge = unsentChange<
  InWorkspace,
  { ids: string[] },
  CloudBatchResult & { purged: string[] }
>({
  name: 'cloud-purge',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input }) => api.post('/cloud/nodes/purge', input),
  show: (queryClient, { args: { workspaceId }, input: { ids } }) =>
    leaveTrash(queryClient, workspaceId, ids),
  placed: (_queryClient, entry, result) => saySkippedLater(entry.id, result),
  settle: settleCloud,
  quiet: askerSays,
});

/** „Endgültig löschen“ – gone from the list at once. */
export function usePurgeCloudNodes(workspaceId: string) {
  const { mutateAsync } = useUnsent(cloudPurge, { workspaceId });
  return useCallback((ids: string[]) => mutateAsync({ ids }), [mutateAsync]);
}

type TrashEmptied = { purged: number; skipped: CloudBatchResult['skipped'] };
const cloudEmpty = unsentChange<InWorkspace, { ids: string[]; gone: string[] }, TrashEmptied>({
  name: 'cloud-empty',
  over: ['cloud'],
  scope: cloudLine,
  // Only what lay there as it was asked: what is deleted until it is sent stays.
  send: ({ args: { workspaceId }, input: { ids } }) =>
    api.post<TrashEmptied>(`${base(workspaceId)}/trash/empty`, { ids }),
  show: (queryClient, { args: { workspaceId }, input: { gone } }) =>
    leaveTrash(queryClient, workspaceId, gone),
  placed: (_queryClient, entry, { skipped }) => saySkippedLater(entry.id, { nodes: [], skipped }),
  settle: settleCloud,
});

/** „Papierkorb leeren“: what one may delete for good leaves it at once. */
export function useEmptyCloudTrash(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUnsent(cloudEmpty, { workspaceId });
  return useCallback(() => {
    const me = myself(queryClient)?.id;
    const nodes = heldTrash(queryClient, workspaceId);
    return mutateAsync({
      ids: nodes.map((node) => node.id),
      gone: nodes
        .filter((node) => node.access === 'manage' || node.deleted?.by.id === me)
        .map((node) => node.id),
    });
  }, [mutateAsync, queryClient, workspaceId]);
}

// ── Areas ───────────────────────────────────────────────────────────────────

/** Changes an area wherever the shell has it. */
const patchArea = (
  queryClient: QueryClient,
  workspaceId: string,
  change: (area: CloudArea) => CloudArea,
) =>
  queryClient.setQueryData<CloudHome>(
    cloudKeys.home(workspaceId),
    (home) =>
      home && {
        ...home,
        areas: home.areas.map(change),
        closedAreas: (home.closedAreas ?? []).map(change),
        ownArea: home.ownArea && change(home.ownArea),
      },
  );

/** What an area is called and who sees it shows in its files, its chat and its calendars. */
const settleArea = (queryClient: QueryClient, args: InWorkspace) => {
  settleCloud(queryClient, args);
  void queryClient.invalidateQueries({ queryKey: ['chat', args.workspaceId, 'home'] });
  void queryClient.invalidateQueries({ queryKey: ['calendar', args.workspaceId] });
};

interface AreaMade {
  id: string;
  input: CloudAreaCreate;
  area: CloudArea;
}
const cloudAreaMade = unsentChange<InWorkspace, AreaMade, CloudArea>({
  name: 'cloud-area',
  over: ['cloud'],
  scope: cloudLine,
  idOf: ({ id }) => id,
  send: ({ args: { workspaceId }, input: { id, input } }) =>
    api.post<CloudArea>(`${base(workspaceId)}/areas`, { ...input, id }),
  show: (queryClient, { args: { workspaceId }, input: { area } }) => {
    queryClient.setQueryData<CloudHome>(cloudKeys.home(workspaceId), (home) =>
      home && !home.areas.some((each) => each.id === area.id)
        ? { ...home, areas: [...home.areas, area] }
        : home,
    );
    beginList(queryClient, workspaceId, {
      scope: 'folder',
      area,
      folder: null,
      path: [],
      sharedBy: null,
      nodes: [],
      access: 'manage',
    });
  },
  settle: settleArea,
});

/** A new area: in the list at once, under an id of its own. Answers with it once the server has it. */
export function useCreateCloudArea(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUnsent(cloudAreaMade, { workspaceId });
  return useCallback(
    (input: CloudAreaCreate): { id: string; made: Promise<CloudArea> } => {
      const id = crypto.randomUUID();
      const home = queryClient.getQueryData<CloudHome>(cloudKeys.home(workspaceId));
      const above = home?.areas.find((each) => each.id === input.parentId);
      const me = myself(queryClient);
      const area: CloudArea = {
        id,
        workspaceId,
        parentId: input.parentId ?? null,
        name: input.name.trim(),
        description: input.description ?? '',
        color: input.color as CloudAreaColor,
        visibility: input.visibility ?? (input.parentId ? 'parent' : 'workspace'),
        root: false,
        top: false,
        personal: false,
        inOwn: !!input.parentId && (home?.ownArea?.id === input.parentId || !!above?.inOwn),
        closed: false,
        archived: false,
        archivedItself: false,
        cover: input.cover ? shownAtOnce(input.cover) : (above?.cover ?? null),
        members: me ? [{ ...(me as AccountAuthor), title: null, role: 'member' }] : [],
        fileCount: 0,
        sizeBytes: 0,
        activeAt: null,
        peek: [],
        createdAt: new Date().toISOString(),
        access: 'manage',
      };
      return { id, made: mutateAsync({ id, input, area }) };
    },
    [mutateAsync, queryClient, workspaceId],
  );
}

const cloudAreaChanged = unsentChange<InWorkspace, CloudAreaUpdate & { id: string }>({
  name: 'cloud-area-change',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, ...input } }) => api.patch<CloudArea>(`/cloud/areas/${id}`, input),
  show: (queryClient, { args: { workspaceId }, input: { id, archived, ...change } }) =>
    patchArea(queryClient, workspaceId, (area) => {
      if (area.id === id)
        return {
          ...area,
          ...(change as Partial<CloudArea>),
          ...(archived !== undefined && { archived, archivedItself: archived }),
        };
      // „Archiv“ takes the areas under it along.
      return archived !== undefined && area.parentId === id
        ? { ...area, archived: archived || area.archivedItself }
        : area;
    }),
  settle: settleArea,
});

/** An area's name, words, colour, who sees it, „Archiv“ – shown at once. */
export const useUpdateCloudArea = (workspaceId: string) =>
  useUnsent(cloudAreaChanged, { workspaceId });

const cloudAreaDeleted = unsentChange<InWorkspace, { id: string }>({
  name: 'cloud-area-delete',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/cloud/areas/${id}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) => {
    const others = (area: CloudArea) => area.id !== id;
    queryClient.setQueryData<CloudHome>(
      cloudKeys.home(workspaceId),
      (home) =>
        home && {
          ...home,
          areas: home.areas.filter(others),
          closedAreas: (home.closedAreas ?? []).filter(others),
        },
    );
  },
  settle: settleArea,
});
export const useDeleteCloudArea = (workspaceId: string) =>
  useUnsent(cloudAreaDeleted, { workspaceId });

export interface CoverInput {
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

/** A picture on its way: one of ours, none, or an upload kept in this browser. */
export interface CoverSet {
  id: string;
  preset?: string | undefined;
  fileId?: string | undefined;
}
export const coverFileOf = ({ fileId }: CoverSet) => fileId;
/**
 * As it is shown until the server has drawn it – its tone not measured yet. An iPhone's photo
 * (HEIC) not every browser shows: what `was` there stays.
 */
export function shownCover<Was>({ preset, fileId }: CoverSet, was: Was) {
  if (!fileId) return shownAtOnce(preset);
  const file = heldFile(fileId);
  const url = heldFileUrl(fileId);
  if (!file || !url || /\.hei[cf]$|image\/hei[cf]/i.test(`${file.name} ${file.type}`)) return was;
  return { url, dark: null };
}
export const sendCoverSet = async (path: string, { preset, fileId }: CoverSet) =>
  sendCover(path, { preset, file: fileId ? await unsentFile(fileId) : null });
/** An upload is kept before it is sent: it may have to wait. */
export async function keepCover({ id, file, preset }: CoverInput): Promise<CoverSet> {
  if (preset || !file) return { id, preset };
  const fileId = crypto.randomUUID();
  await keepUnsentFile(fileId, file);
  return { id, fileId };
}

const cloudAreaCover = unsentChange<InWorkspace, CoverSet, MailboxCover | null>({
  name: 'cloud-area-cover',
  over: ['cloud'],
  scope: cloudLine,
  fileOf: coverFileOf,
  send: ({ input }) => sendCoverSet(`/cloud/areas/${input.id}/cover`, input),
  show: (queryClient, { args: { workspaceId }, input }) =>
    patchArea(queryClient, workspaceId, (area) =>
      area.id === input.id ? { ...area, cover: shownCover(input, area.cover) } : area,
    ),
  placed: (queryClient, { args: { workspaceId }, input }, cover) =>
    patchArea(queryClient, workspaceId, (area) =>
      area.id === input.id ? { ...area, cover } : area,
    ),
  settle: settleCloud,
});

/**
 * An area's picture (`CloudArea.cover`): one of the app's banners, an upload, or none (`file`
 * null) – shown at once in the area's head, as a mailbox's (`useSetMailboxCover`).
 */
export function useSetCloudAreaCover(workspaceId: string) {
  const { mutateAsync } = useUnsent(cloudAreaCover, { workspaceId });
  return useCallback(
    async (input: CoverInput) => void (await mutateAsync(await keepCover(input))),
    [mutateAsync],
  );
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
const putPageCover = (
  queryClient: QueryClient,
  workspaceId: string,
  id: string,
  coverOf: (was: CloudPageCard['cover']) => CloudPageCard['cover'],
) => {
  queryClient.setQueryData<CloudPageCard>(
    cloudKeys.card(workspaceId, id),
    (card) => card && { ...card, cover: coverOf(card.cover) },
  );
  // The notes' lists have it too (`CloudNode.cover`).
  patchNodes(queryClient, workspaceId, [id], (node) => ({
    ...node,
    cover: coverOf(node.cover ?? null),
  }));
};
const cloudPageCover = unsentChange<InWorkspace, CoverSet, MailboxCover | null>({
  name: 'cloud-page-cover',
  over: ['cloud'],
  scope: cloudLine,
  fileOf: coverFileOf,
  send: ({ input }) => sendCoverSet(`/cloud/nodes/${input.id}/cover`, input),
  show: (queryClient, { args: { workspaceId }, input }) =>
    putPageCover(queryClient, workspaceId, input.id, (was) => shownCover(input, was)),
  placed: (queryClient, { args: { workspaceId }, input }, cover) =>
    putPageCover(queryClient, workspaceId, input.id, () => cover),
  settle: settleCloud,
});
export function useSetPageCover(workspaceId: string) {
  const { mutateAsync } = useUnsent(cloudPageCover, { workspaceId });
  return useCallback(
    async (input: CoverInput) => void (await mutateAsync(await keepCover(input))),
    [mutateAsync],
  );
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

/** Changes the versions of the file one of them is of, wherever its details are open. */
function patchVersions(
  queryClient: QueryClient,
  workspaceId: string,
  id: string,
  change: (detail: CloudNodeDetail, version: CloudVersion) => CloudNodeDetail,
) {
  queryClient.setQueriesData<CloudNodeDetail>(
    { queryKey: cloudKeys.nodes(workspaceId) },
    (detail) => {
      const version = detail?.versions.find((each) => each.id === id);
      return detail && version ? change(detail, version) : detail;
    },
  );
}

const versionRestored = unsentChange<InWorkspace, { id: string }, CloudNode>({
  name: 'cloud-version-restore',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id } }) => api.post<CloudNode>(`/cloud/versions/${id}/restore`, {}),
  show: (queryClient, { id: entryId, args: { workspaceId }, input: { id } }) =>
    patchVersions(queryClient, workspaceId, id, (detail, version) => {
      if (detail.versions.some((each) => each.id === entryId)) return detail;
      const number = Math.max(...detail.versions.map((each) => each.number)) + 1;
      const back = { ...version, id: entryId, number, label: null, current: true };
      return {
        ...detail,
        // The same bytes: opened, it is that one.
        node: { ...detail.node, versionId: id, sizeBytes: version.sizeBytes },
        versions: [
          { ...back, restoredFrom: version.number, createdAt: new Date().toISOString() },
          ...detail.versions.map((each) => ({ ...each, current: false })),
        ],
      };
    }),
  settle: settleCloud,
});
export const useRestoreCloudVersion = (workspaceId: string) =>
  useUnsent(versionRestored, { workspaceId });

const versionLabelled = unsentChange<InWorkspace, { id: string; label: string | null }>({
  name: 'cloud-version-label',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id, label } }) => api.patch<CloudVersion>(`/cloud/versions/${id}`, { label }),
  show: (queryClient, { args: { workspaceId }, input: { id, label } }) =>
    patchVersions(queryClient, workspaceId, id, (detail) => ({
      ...detail,
      versions: detail.versions.map((each) => (each.id === id ? { ...each, label } : each)),
    })),
  settle: settleCloud,
});
export const useLabelCloudVersion = (workspaceId: string) =>
  useUnsent(versionLabelled, { workspaceId });

const versionDeleted = unsentChange<InWorkspace, { id: string }>({
  name: 'cloud-version-delete',
  over: ['cloud'],
  scope: cloudLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/cloud/versions/${id}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) =>
    patchVersions(queryClient, workspaceId, id, (detail) => ({
      ...detail,
      versions: detail.versions.filter((each) => each.id !== id),
    })),
  settle: settleCloud,
});
export const useDeleteCloudVersion = (workspaceId: string) =>
  useUnsent(versionDeleted, { workspaceId });
