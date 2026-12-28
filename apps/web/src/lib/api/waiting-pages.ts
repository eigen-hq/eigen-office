import {
  CLOUD_NOTES_FOLDER,
  cloudFileType,
  WRITER_MARKDOWN_MIME,
  type CloudListing,
  type CloudNode,
  type CloudNodeDetail,
  type CloudPageCard,
  type WriterOpened,
} from '@slider/shared';
import { currentAccount } from '../api-client';
import { keptPage, pagesToMake, setKeptPage, type PageToMake } from '../kept-pages';

/*
 * Pages made without a connection (`lib/kept-pages.ts`): until the server has their file, the
 * lists, the page itself and what is done to it (named, moved, deleted) go by what is kept here.
 * The file is made as the server is back (`features/pages/lib/make-page.ts`).
 */

const nodeOf = (id: string, make: PageToMake): CloudNode => ({
  id,
  workspaceId: make.workspaceId,
  areaId: make.areaId ?? null,
  parentId: make.parentId ?? null,
  kind: 'file',
  name: `${make.title}.md`,
  fileType: cloudFileType(`${make.title}.md`),
  mimeType: WRITER_MARKDOWN_MIME,
  sizeBytes: 0,
  fileCount: null,
  app: 'pages',
  // None of the server's: that is how one still waiting is told in a list.
  versionId: null,
  versionCount: 0,
  thumbnail: false,
  createdAt: make.madeAt,
  updatedAt: make.madeAt,
  updatedBy: make.by,
  owner: make.by,
  pinned: false,
  namedByHand: make.namedByHand ?? false,
  shared: { people: 0, link: false },
  deleted: null,
  access: 'edit',
  // A note is told by the folder it lies in (`isNoteIn`), made with it.
  location: {
    areaId: make.areaId ?? null,
    areaName: null,
    areaColor: null,
    folders: foldersOf(make),
  },
});
/** By its name alone: there is no such folder here yet, or its id is not known. */
const foldersOf = ({ path }: PageToMake) => (path ? [{ id: `waiting:${path}`, name: path }] : []);

/** What is kept of the page, while the server has no file of it. */
function waiting(id: string) {
  const account = currentAccount();
  const kept = account ? keptPage(account, id) : null;
  return account && kept?.make ? { account, kept, make: kept.make } : null;
}

export const isPageWaiting = (id: string): boolean => waiting(id) !== null;

export function waitingPage(id: string): CloudNode | null {
  const found = waiting(id);
  return found && !found.kept.trash ? nodeOf(id, found.make) : null;
}

export function waitingDetail(id: string): CloudNodeDetail | null {
  const node = waitingPage(id);
  return (
    node && {
      node,
      area: null,
      path: node.location?.folders ?? [],
      versions: [],
      shares: [],
      audience: { kind: 'owner', count: 1 },
      events: [],
    }
  );
}

export function waitingCard(id: string): CloudPageCard | null {
  const node = waitingPage(id);
  return node && { name: node.name, areaId: node.areaId, cover: null, canEdit: false };
}

/** A page just made, as opening it says: what stands on it is its shared document's. */
export const openedPage = (node: CloudNode): WriterOpened => ({
  document: {
    id: node.id,
    workspaceId: node.workspaceId,
    title: node.name.replace(/\.md$/i, ''),
    fileName: node.name,
    place: '',
    sizeBytes: node.sizeBytes,
    hasThumbnail: false,
    versionId: node.versionId,
    updatedBy: node.updatedBy,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    deletedAt: null,
    permissions: { canEdit: true, canComment: true, canManage: true },
  },
  content: { seq: 0, versionId: node.versionId, blocks: [] },
});

export function waitingDocument(id: string): WriterOpened | null {
  const node = waitingPage(id);
  return node && openedPage(node);
}

/** The list with the pages that wait for the server on top; `at`: the folder's or area's id. */
export function withWaitingPages(
  list: CloudListing,
  workspaceId: string,
  scope: string,
  at: string,
  app: string | undefined,
): CloudListing {
  const account = currentAccount();
  if (!account || (scope !== 'notes' && scope !== 'pages' && !(scope === 'folder' && app)))
    return list;
  // A folder of pages („Notizen“) has no version either: files only.
  const sent = list.nodes.filter(
    ({ kind, versionId, app: of }) => kind !== 'file' || versionId !== null || of !== 'pages',
  );
  const known = new Set(sent.map(({ id }) => id));
  const lies = (make: PageToMake) => {
    if (scope === 'pages') return true;
    if (scope === 'folder') return !make.path && at === (make.parentId ?? make.areaId ?? '');
    const isNote =
      make.path === CLOUD_NOTES_FOLDER ||
      (!!make.parentId && sent.some(({ parentId }) => parentId === make.parentId));
    return isNote && (!at || at === (make.areaId ?? 'own'));
  };
  const nodes = pagesToMake(account).flatMap(({ id, make, trash }) =>
    make.workspaceId === workspaceId && !trash && !known.has(id) && lies(make)
      ? [nodeOf(id, make)]
      : [],
  );
  return nodes.length === 0 && sent.length === list.nodes.length
    ? list
    : { ...list, nodes: [...nodes, ...sent] };
}

/** Named, moved: the file is made so. */
export function changeWaitingPage(id: string, change: Partial<PageToMake>): CloudNode | null {
  const found = waiting(id);
  if (!found) return null;
  const make = { ...found.make, ...change };
  setKeptPage(found.account, id, { ...found.kept, make });
  return nodeOf(id, make);
}

/** Deleted: on the server it goes into the „Papierkorb“ – there it can be brought back from. */
export function trashWaitingPage(id: string): void {
  const found = waiting(id);
  if (found) setKeptPage(found.account, id, { ...found.kept, unsent: true, trash: true });
}
