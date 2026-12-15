import type { Logger } from '../logger';
import { isValidKey, type BlobStorage } from './blob-storage';
import type { FsBlobStorage } from './fs-blob-storage';
import type { S3BlobStorage } from './s3-blob-storage';

/**
 * The bucket in front, the data volume's folder behind (eigen-platform `needs.bucket`): an
 * instance that kept its blobs on the volume moves them into the bucket without a pause.
 *
 * - Reads ask the bucket, and the folder for what it does not have yet.
 * - Writes go to the bucket only; deletes go to both, so nothing gone comes back from the folder.
 * - `list` is both, each key once.
 * - `copyAll` copies the folder's files into the bucket in the background, as they are on disk
 *   (ciphertext – the key bound in is the blob's key, the same in both), keeping when each was
 *   written. A key the bucket has already is left: it is as new or newer.
 *
 * The folder's files stay where they are: an update rolled back starts the old version on them,
 * and the volume does not shrink anyway. Its reads stay a fallback for good – one `stat` on a
 * miss – so a file the old version newly wrote after a rollback is read too (one it rewrote that
 * the bucket also has reads as the bucket's older copy).
 *
 * Writes, deletes and the copy of one key run one after another (`KeyLocks`): a copy never puts
 * an old file over one written meanwhile, nor brings back one deleted meanwhile. In-process, as
 * Office runs one process per data folder.
 */
export class MovingBlobStorage implements BlobStorage {
  private readonly locks = new KeyLocks();

  /**
   * `owns`: which of the folder's files are this store's – `MEDIA_DIR` may be a folder with other
   * things in it; those are never copied (nor names no key can have, `.DS_Store`).
   */
  constructor(
    readonly bucket: S3BlobStorage,
    readonly folder: FsBlobStorage,
    private readonly owns: (key: string) => boolean = () => true,
  ) {}

  put(key: string, data: Uint8Array): Promise<void> {
    return this.locks.hold(key, () => this.bucket.put(key, data));
  }

  putStream(key: string, data: AsyncIterable<Uint8Array>): Promise<number> {
    return this.locks.hold(key, () => this.bucket.putStream(key, data));
  }

  async get(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
    return (await this.bucket.get(key)) ?? this.folder.get(key);
  }

  async size(key: string): Promise<number | null> {
    return (await this.bucket.size(key)) ?? this.folder.size(key);
  }

  async modifiedAt(key: string): Promise<Date | null> {
    return (await this.bucket.modifiedAt(key)) ?? this.folder.modifiedAt(key);
  }

  async stream(
    key: string,
    range?: { start: number; end: number },
  ): Promise<ReadableStream<Uint8Array> | null> {
    return (await this.bucket.stream(key, range)) ?? this.folder.stream(key, range);
  }

  delete(key: string): Promise<void> {
    return this.locks.hold(key, async () => {
      await this.bucket.delete(key);
      await this.folder.delete(key);
    });
  }

  deletePrefix(prefix: string): Promise<void> {
    return this.locks.hold(prefix, async () => {
      await this.bucket.deletePrefix(prefix);
      await this.folder.deletePrefix(prefix);
    });
  }

  async list(prefix: string): Promise<string[]> {
    const [inBucket, inFolder] = await Promise.all([
      this.bucket.list(prefix),
      this.folder.list(prefix),
    ]);
    return [...new Set([...inBucket, ...inFolder])];
  }

  /**
   * Copies every file of the folder the bucket does not have, `workers` at a time, streamed (a
   * recording of gigabytes is never held whole). Safe to run again: what is there is skipped. A
   * file that fails is logged and left for the next run; the count of those comes back.
   */
  async copyAll(log: Logger, workers = 4): Promise<{ copied: number; failed: number }> {
    const keys = (await this.folder.list('')).filter((key) => isValidKey(key) && this.owns(key));
    let next = 0;
    let copied = 0;
    let failed = 0;
    const work = async () => {
      while (next < keys.length) {
        const key = keys[next++] as string;
        try {
          if (await this.copyOne(key)) copied++;
        } catch (error) {
          failed++;
          log.warn(`Could not copy ${key} into the bucket: ${String(error)}`);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, keys.length) }, work));
    return { copied, failed };
  }

  /** `true` when the file was copied; `false` when the bucket has it or the folder not anymore. */
  private copyOne(key: string): Promise<boolean> {
    return this.locks.hold(key, async () => {
      if ((await this.bucket.size(key)) !== null) return false;
      const modifiedAt = await this.folder.modifiedAt(key);
      const stream = await this.folder.stream(key);
      if (!modifiedAt || !stream) return false;
      await this.bucket.putStream(key, stream, { modifiedAt });
      return true;
    });
  }
}

/**
 * Runs the work of one key (or of a prefix ending in `/`, which covers every key below it) after
 * the work already running on it.
 */
class KeyLocks {
  private readonly held = new Map<string, Promise<void>>();

  async hold<T>(scope: string, run: () => Promise<T>): Promise<T> {
    for (;;) {
      const blocking = [...this.held].filter(([held]) => overlaps(held, scope));
      if (blocking.length === 0) break;
      await Promise.all(blocking.map(([, done]) => done));
    }
    // Taken right after the check, with no `await` between: nothing else can slip in.
    let release!: () => void;
    this.held.set(scope, new Promise((resolve) => (release = resolve)));
    try {
      return await run();
    } finally {
      this.held.delete(scope);
      release();
    }
  }
}

const overlaps = (a: string, b: string) =>
  a === b || (a.endsWith('/') && b.startsWith(a)) || (b.endsWith('/') && a.startsWith(b));
