import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval';

/**
 * The bytes of files put somewhere without a connection – uploads, attachments, pictures –, kept
 * in this browser (IndexedDB) per account until the server has them. What is to become of one
 * says the entry that names it (`lib/api/unsent.ts`): it goes with it.
 */
interface KeptFile {
  file: File;
  at: number;
}

let opened: UseStore | null = null;
/** `null`: no IndexedDB (a test, a browser without). */
const store = (): UseStore | null =>
  typeof indexedDB === 'undefined' ? null : (opened ??= createStore('slider-files', 'files'));

const keyOf = (account: string, id: string) => `${account}\n${id}`;

/** Those of this page, at hand without asking the browser's store. */
const held = new Map<string, { file: File; url?: string }>();

/** Kept, or not at all: no room is said to whoever put it there (it throws). */
export async function keepFile(account: string, id: string, file: File): Promise<void> {
  const files = store();
  if (!files) throw new Error('No IndexedDB');
  await set(keyOf(account, id), { file, at: Date.now() } satisfies KeptFile, files);
  held.set(id, { file });
}

/** `null`: the browser let go of it. */
export async function keptFile(account: string, id: string): Promise<File | null> {
  const known = held.get(id);
  if (known) return known.file;
  const files = store();
  const kept = files && (await get<KeptFile>(keyOf(account, id), files).catch(() => undefined));
  if (!kept) return null;
  held.set(id, { file: kept.file });
  return kept.file;
}

/** The file if it is at hand – it is, once {@link keepFile} or {@link keptFile} went through. */
export const heldFile = (id: string): File | null => held.get(id)?.file ?? null;

/** Its address in this page, while it is at hand. */
export function heldFileUrl(id: string): string | null {
  const known = held.get(id);
  if (!known) return null;
  return (known.url ??= URL.createObjectURL(known.file));
}

/** What shows it may do so a while longer: until the server's has taken its place. */
const SHOWN_MS = 60_000;

export function dropFile(account: string, id: string): void {
  const files = store();
  if (files) void del(keyOf(account, id), files).catch(() => {});
  const known = held.get(id);
  if (!known) return;
  setTimeout(() => {
    held.delete(id);
    if (known.url) URL.revokeObjectURL(known.url);
  }, SHOWN_MS);
}

const DAY_MS = 24 * 60 * 60_000;

/** Drops what no entry names any more – not just put there: its entry follows it. */
export async function sweepFiles(account: string, named: ReadonlySet<string>): Promise<void> {
  const files = store();
  if (!files) return;
  const all = await entries<string, KeptFile>(files).catch(() => []);
  for (const [key, { at }] of all) {
    if (!key.startsWith(keyOf(account, '')) || at > Date.now() - DAY_MS) continue;
    if (!named.has(key.slice(keyOf(account, '').length))) await del(key, files).catch(() => {});
  }
}

/** Drops what who signed out left unsent. `null` – nobody did: it waits for its account. */
export async function forgetFiles(
  signedOut: null | 'everyone' | { userId: string },
): Promise<void> {
  const files = store();
  if (signedOut === null || !files) return;
  held.clear();
  const prefix = signedOut === 'everyone' ? '' : keyOf(signedOut.userId, '');
  const all = await entries<string, KeptFile>(files).catch(() => []);
  for (const [key] of all) if (key.startsWith(prefix)) await del(key, files).catch(() => {});
}
