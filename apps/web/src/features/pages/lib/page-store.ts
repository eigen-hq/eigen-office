import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';
import { pageDatabase } from '@/lib/kept-pages';

/** IndexedDB blocked or hanging (a private window, Safari's first start): the page goes on without. */
const OPEN_MS = 2000;

/**
 * Binds the document to its database: what is kept is read into it (updates whose origin is the
 * returned store), every change from then on is written there. `null`: no IndexedDB here.
 */
export async function openPageStore(
  account: string,
  documentId: string,
  lineage: string,
  doc: Y.Doc,
): Promise<IndexeddbPersistence | null> {
  if (typeof indexedDB === 'undefined') return null;
  const store = new IndexeddbPersistence(pageDatabase(account, documentId, lineage), doc);
  const opened = await Promise.race([
    store.whenSynced.then(() => true),
    // It cannot be opened: `whenSynced` never comes.
    store._db.then(
      () => new Promise<boolean>(() => {}),
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), OPEN_MS)),
  ]);
  if (opened) return store;
  store.destroy().catch(() => {});
  return null;
}
