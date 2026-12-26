import { eq } from 'drizzle-orm';
import type { DeckStorageBreakdown } from '@slider/shared';
import { decks, type DeckFilesBytes } from '../db/schema';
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

/**
 * Measures the deck's files and stores the result in `decks.files_bytes`, which the
 * workspace's storage adds up (`workspace-storage`).
 */
export async function measureDeckFiles(
  deps: Pick<AppDeps, 'db' | 'storage'>,
  deckId: string,
): Promise<DeckFilesBytes> {
  const filesBytes = filesBytesOf(await listFiles(deps.storage, deckId));
  await deps.db.update(decks).set({ filesBytes }).where(eq(decks.id, deckId));
  return filesBytes;
}
