import type { Author } from '@slider/shared';

/** Where a new page goes, and what it is called. */
export interface PagePlaceAndName {
  title: string;
  parentId?: string | null;
  areaId?: string | null;
  path?: string;
  /**
   * Only as a new file: one of that name there already is refused (409, nothing stored) instead
   * of a „… 2.md“ beside it – an area's Startseite is one file.
   */
  onlyNew?: boolean;
  /** A project's „Übersicht“: made as that, where the project's pages lie. */
  projectId?: string;
}

/** A page made here that the server has no file of yet: what the file is made with. */
export interface PageToMake extends PagePlaceAndName {
  workspaceId: string;
  by: Author;
  /** When it was made here. */
  madeAt: string;
  /** Its title given by hand, not by its first line. */
  namedByHand?: boolean;
}

export type KeptPageAbout = Pick<PageToMake, 'workspaceId' | 'title' | 'by'>;

/**
 * The pages this browser keeps (`features/pages/lib/collab.ts`): each opened page's Yjs document
 * in an IndexedDB database of its own (`y-indexeddb`), so it opens without a connection and what
 * is typed outlives the tab. Which there are stands in `localStorage`, per account and page: the
 * document's lineage – part of the database's name, so two lineages never mix – and whether
 * something in it waits to go to the server.
 */
export interface KeptPage {
  lineage: string;
  /** Opened last: the oldest go first (`MAX_PAGES`). */
  at: number;
  /** Typed here and not on the server yet. */
  unsent: boolean;
  /** What it is: gone from the server, what was typed becomes a note called so (`keepAsNote`). */
  page?: KeptPageAbout;
  /** Made here: no file on the server yet. */
  make?: PageToMake;
  /** Its file is there, made from this document: that one is to become the page's (`page/adopt`). */
  adopt?: true;
  /** Deleted before the server had it: there it goes into the „Papierkorb“. */
  trash?: true;
}

const PREFIX = 'slider.page:';
const MAX_PAGES = 200;

const keyOf = (account: string, documentId: string) => `${PREFIX}${account}:${documentId}`;
/** The name of a page's database. */
const nameOf = (key: string, lineage: string) => `${key}:${lineage}`;
export const pageDatabase = (account: string, documentId: string, lineage: string) =>
  nameOf(keyOf(account, documentId), lineage);

function read(key: string): KeptPage | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as KeptPage | null;
    return kept && typeof kept.lineage === 'string' ? kept : null;
  } catch {
    return null;
  }
}

/** Every page kept, of every account, by its key. */
function allKept(): { key: string; account: string; documentId: string; kept: KeptPage }[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).flatMap(
      (key) => {
        const [account, documentId] = key?.startsWith(PREFIX)
          ? key.slice(PREFIX.length).split(':')
          : [];
        const kept = key && read(key);
        return key && account && documentId && kept ? [{ key, account, documentId, kept }] : [];
      },
    );
  } catch {
    return [];
  }
}

export const keptPage = (account: string, documentId: string) => read(keyOf(account, documentId));

export function setKeptPage(account: string, documentId: string, kept: KeptPage): void {
  try {
    localStorage.setItem(keyOf(account, documentId), JSON.stringify(kept));
  } catch {
    // No room or no storage: not kept.
  }
}

/** The database of a lineage the page had before. */
export function dropPageDatabase(account: string, documentId: string, lineage: string): void {
  if (typeof indexedDB !== 'undefined')
    indexedDB.deleteDatabase(pageDatabase(account, documentId, lineage));
}

/** The pages of the account made here that wait for the server, the last made first. */
export const pagesToMake = (account: string): { id: string; make: PageToMake; trash: boolean }[] =>
  allKept()
    .flatMap(({ account: whose, documentId, kept }) =>
      whose === account && kept.make
        ? [{ id: documentId, make: kept.make, trash: !!kept.trash }]
        : [],
    )
    .sort((a, b) => b.make.madeAt.localeCompare(a.make.madeAt));

/** Told the workspace once a page made here is on the server – or is made somewhere else. */
const madeListeners = new Set<(workspaceId: string) => void>();
export function onPageMade(listener: (workspaceId: string) => void): () => void {
  madeListeners.add(listener);
  return () => void madeListeners.delete(listener);
}
export const tellPageMade = (workspaceId: string) =>
  madeListeners.forEach((listener) => listener(workspaceId));

function drop(key: string, lineage: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // No storage: nothing was kept.
  }
  // Still open in another tab: gone once it is closed there.
  if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase(nameOf(key, lineage));
}

/** The page is not kept any more: gone, not one's to see, or another lineage. */
export function dropKeptPage(account: string, documentId: string): void {
  const kept = keptPage(account, documentId);
  if (kept) drop(keyOf(account, documentId), kept.lineage);
}

/** The pages of the account with something typed that the server lacks. */
export const unsentPages = (account: string): string[] =>
  allKept().flatMap((each) =>
    each.account === account && each.kept.unsent ? [each.documentId] : [],
  );

/** The pages opened longest ago go, but none with something unsent. */
export function trimKeptPages(account: string): void {
  allKept()
    .filter((each) => each.account === account)
    .sort((a, b) => b.kept.at - a.kept.at)
    .slice(MAX_PAGES)
    .forEach(({ key, kept }) => {
      if (!kept.unsent) drop(key, kept.lineage);
    });
}

/**
 * Drops the kept pages of who signed out. `null` – nobody did (a session that ended, another
 * account): what was typed and not sent waits for its account, the rest goes.
 */
export function forgetPages(signedOut: null | 'everyone' | { userId: string }): void {
  for (const { key, account, kept } of allKept()) {
    const left = signedOut === 'everyone' || (signedOut !== null && signedOut.userId === account);
    if (left || !kept.unsent) drop(key, kept.lineage);
  }
}
