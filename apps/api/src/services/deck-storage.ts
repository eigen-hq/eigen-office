import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { DeckStorageBreakdown } from '@slider/shared';
import { type Database } from '../db/client';
import { decks, revisions, type DeckFilesBytes, type DeckRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { blobKeys, type BlobStorage } from '../storage/blob-storage';

/** Parallel `stat`s while sizing a deck's files – enough to hide latency, not a flood of fds. */
const SIZE_CONCURRENCY = 32;

interface StoredFile {
  key: string;
  bytes: number;
  /** The revision folder it lives in (`decks/<deck>/<revision>/…`), `null` outside one. */
  revisionId: string | null;
}

async function sizeAll(storage: BlobStorage, keys: string[]): Promise<number[]> {
  const sizes = new Array<number>(keys.length).fill(0);
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const index = next++;
      sizes[index] = (await storage.size(keys[index] ?? '').catch(() => null)) ?? 0;
    }
  };
  await Promise.all(Array.from({ length: Math.min(SIZE_CONCURRENCY, keys.length) }, worker));
  return sizes;
}

async function listFiles(storage: BlobStorage, deckId: string): Promise<StoredFile[]> {
  const prefix = blobKeys.deckPrefix(deckId);
  // Recordings live in the media store (sized from `media.size_bytes`); should `MEDIA_DIR` be the
  // blob folder itself, they must neither count twice nor ever be taken for a revision's files.
  const mediaPrefix = `${prefix}media/`;
  const keys = (await storage.list(prefix)).filter((key) => !key.startsWith(mediaPrefix));
  const sizes = await sizeAll(storage, keys);
  return keys.map((key, index) => {
    const rest = key.slice(prefix.length);
    const slash = rest.indexOf('/');
    return {
      key,
      bytes: sizes[index] ?? 0,
      revisionId: slash > 0 ? rest.slice(0, slash) : null,
    };
  });
}

function isOriginal(file: StoredFile): boolean {
  const name = file.key.slice(file.key.lastIndexOf('/') + 1);
  return file.revisionId !== null && /^source-.+\.(odp|pdf)$/.test(name);
}

function breakdownOf(files: StoredFile[], mediaBytes: number): DeckStorageBreakdown {
  const breakdown: DeckStorageBreakdown = {
    originals: 0,
    slideImages: 0,
    media: mediaBytes,
    other: 0,
  };
  for (const file of files) {
    if (file.revisionId && /\/slides\/[^/]+$/.test(file.key)) breakdown.slideImages += file.bytes;
    else if (isOriginal(file)) breakdown.originals += file.bytes;
    else breakdown.other += file.bytes;
  }
  return breakdown;
}

/** What a deck's blob files take up, without recordings (`decks.files_bytes`, BER-151). */
function filesBytesOf(files: StoredFile[]): DeckFilesBytes {
  const { originals, slideImages, other } = breakdownOf(files, 0);
  return { originals, slideImages, other };
}

/** The revision's import is still under way: a pending new version, or the deck's first import. */
function importUnderWay(
  deck: Pick<DeckRow, 'currentRevisionId' | 'importState'>,
  revision: { id: string; status: string },
): boolean {
  return (
    revision.status === 'pending' ||
    (revision.id === deck.currentRevisionId &&
      (deck.importState.status === 'queued' || deck.importState.status === 'running'))
  );
}

/**
 * Stores what `files` take up in `decks.files_bytes` and hands over from reservations
 * (`revisions.reserved_bytes`): an import that is over – ready, failed, given up – loses its
 * reservation in the same transaction that counts its real files, so the workspace's storage
 * never counts them twice nor not at all. Files of an import still under way are left out: its
 * reservation stands in for them until the measurement after it. Under a lock on the deck row,
 * so two measurements can't each decide with the other's half.
 */
async function storeFilesBytes(
  db: Database,
  deckId: string,
  files: StoredFile[],
): Promise<DeckFilesBytes> {
  return db.transaction(async (tx) => {
    const [deck] = await tx
      .select({ currentRevisionId: decks.currentRevisionId, importState: decks.importState })
      .from(decks)
      .where(eq(decks.id, deckId))
      .for('update');
    if (!deck) return filesBytesOf(files);
    const reserved = await tx
      .select({ id: revisions.id, status: revisions.status })
      .from(revisions)
      .where(and(eq(revisions.deckId, deckId), isNotNull(revisions.reservedBytes)));
    const held = new Set(reserved.filter((row) => importUnderWay(deck, row)).map((row) => row.id));
    const over = reserved.filter((row) => !held.has(row.id)).map((row) => row.id);
    const filesBytes = filesBytesOf(
      files.filter((file) => file.revisionId === null || !held.has(file.revisionId)),
    );
    await tx.update(decks).set({ filesBytes }).where(eq(decks.id, deckId));
    if (over.length > 0) {
      await tx.update(revisions).set({ reservedBytes: null }).where(inArray(revisions.id, over));
    }
    return filesBytes;
  });
}

/**
 * Measures the deck's files and stores the result in `decks.files_bytes`, which the
 * workspace's storage adds up (`workspace-storage`). After every import and prune; ends the
 * reservations of imports that are over ({@link storeFilesBytes}).
 */
export async function measureDeckFiles(
  deps: Pick<AppDeps, 'db' | 'storage'>,
  deckId: string,
): Promise<DeckFilesBytes> {
  return storeFilesBytes(deps.db, deckId, await listFiles(deps.storage, deckId));
}
