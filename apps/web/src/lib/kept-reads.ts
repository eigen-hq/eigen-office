import { clear, createStore, del, get, set, type UseStore } from 'idb-keyval';

/**
 * What the lists and conversations last showed, kept in this browser (IndexedDB) per account and
 * query: shown when the server is out of reach (`app/query-client.ts`), never instead of it.
 * Goes with the account (`forgetOffline`).
 */
interface KeptRead {
  data: unknown;
  at: number;
}

const DAY_MS = 24 * 60 * 60_000;
/** Not shown this long: dropped at the next start. */
const MAX_AGE_MS = 30 * DAY_MS;

let opened: UseStore | null = null;
/** `null`: no IndexedDB (a test, a browser without). */
const store = (): UseStore | null =>
  typeof indexedDB === 'undefined' ? null : (opened ??= createStore('slider-reads', 'reads'));

const keyOf = (account: string, query: string) => `${account}\n${query}`;

export async function keptRead(account: string, query: string): Promise<unknown> {
  const reads = store();
  if (!reads) return undefined;
  const kept = await get<KeptRead>(keyOf(account, query), reads).catch(() => undefined);
  return kept?.data;
}

/** Best effort: no room, or something in it that cannot be kept – then it is not. */
export async function keepRead(account: string, query: string, data: unknown): Promise<void> {
  const reads = store();
  if (!reads || leaving) return;
  await set(keyOf(account, query), { data, at: Date.now() } satisfies KeptRead, reads).catch(
    () => {},
  );
}

export async function dropRead(account: string, query: string): Promise<void> {
  const reads = store();
  if (reads) await del(keyOf(account, query), reads).catch(() => {});
}

/** Signed out: the page still stands for a moment, and must not write anything down again. */
let leaving = false;

/** Drops everything kept. `stays`: the page goes on, for the account now signed in. */
export async function forgetReads(stays = false): Promise<void> {
  if (!stays) leaving = true;
  const reads = store();
  if (reads) await clear(reads).catch(() => {});
}

/** Drops what was not shown for long – one after the other, never all of it in memory. */
export async function trimReads(): Promise<void> {
  const reads = store();
  if (!reads) return;
  const before = Date.now() - MAX_AGE_MS;
  await reads(
    'readwrite',
    (all) =>
      new Promise<void>((resolve, reject) => {
        const walk = all.openCursor();
        walk.onerror = () => reject(walk.error);
        walk.onsuccess = () => {
          const at = walk.result;
          if (!at) return resolve();
          if ((at.value as KeptRead).at < before) at.delete();
          at.continue();
        };
      }),
  ).catch(() => {});
}
