import { eq } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { instanceSettings } from '../db/schema';
import type { Logger } from '../logger';
import type { BlobStorage } from './blob-storage';
import { FsBlobStorage } from './fs-blob-storage';
import { MovingBlobStorage } from './moving-blob-storage';
import { S3BlobStorage } from './s3-blob-storage';
import { S3Client, type S3Config } from './s3-client';

/**
 * Where blobs and recordings are kept: the data folder (`<dataDir>/blobs`, `MEDIA_DIR`), or with
 * `S3_*` set an S3 bucket – on eigen-platform the cell's (`needs.bucket` in cell.yaml) – under
 * `blobs/` and `media/`, with the folders behind it until their files are copied over
 * (`MovingBlobStorage`).
 */
export interface BlobStores {
  storage: BlobStorage;
  media: BlobStorage;
  /** After the start, in the background: copies the folders into the bucket, sweeps old parts. */
  settle(deps: { db: Executor; log: Logger }): Promise<void>;
}

/** Leftover parts of a multipart upload older than this are a write cut short. */
const UPLOAD_KEPT_MS = 24 * 60 * 60_000;
/** Set once the folders' files are all in the bucket (`instance_settings`). */
const MOVED = '__blobs_in_bucket';
const MOVED_VERSION = 'v1';
/** Where recordings lie in the media store (`blobKeys.media`). */
const RECORDING = /^decks\/[^/]+\/media\/[^/]+$/;

export async function openBlobStores(folders: {
  blobsDir: string;
  mediaDir: string;
  bucket: S3Config | null;
  log: Logger;
}): Promise<BlobStores> {
  const { blobsDir, mediaDir, bucket, log } = folders;
  if (!bucket) {
    return {
      storage: new FsBlobStorage(blobsDir),
      media: new FsBlobStorage(mediaDir),
      settle: async () => {},
    };
  }
  const client = new S3Client(bucket);
  const stores = [
    new MovingBlobStorage(new S3BlobStorage(client, 'blobs/'), new FsBlobStorage(blobsDir)),
    // Only recordings: `MEDIA_DIR` may hold other things.
    new MovingBlobStorage(new S3BlobStorage(client, 'media/'), new FsBlobStorage(mediaDir), (key) =>
      RECORDING.test(key),
    ),
  ] as const;
  // A bucket that cannot be reached stops the start: nothing could be read or kept.
  await stores[0].bucket.check();
  log.info(`Files are kept in the bucket ${bucket.bucket} at ${bucket.endpoint}.`);
  return {
    storage: stores[0],
    media: stores[1],
    settle: async ({ db, log }) => {
      const before = new Date(Date.now() - UPLOAD_KEPT_MS);
      for (const store of stores) {
        // A provider that lists no uploads (403, 501) must not keep the files from moving in.
        try {
          const swept = await store.bucket.sweepUploads(before);
          if (swept > 0) log.info(`Cancelled ${swept} uploads into the bucket left unfinished.`);
        } catch (error) {
          log.warn(`Unfinished uploads in the bucket not swept: ${(error as Error).message}`);
        }
      }
      const [moved] = await db
        .select({ value: instanceSettings.value })
        .from(instanceSettings)
        .where(eq(instanceSettings.key, MOVED));
      if (moved?.value === MOVED_VERSION) return;
      let copied = 0;
      let failed = 0;
      for (const store of stores) {
        const result = await store.copyAll(log);
        copied += result.copied;
        failed += result.failed;
      }
      if (copied > 0) log.info(`Copied ${copied} files from the data folder into the bucket.`);
      // A file that failed is tried again on the next start.
      if (failed > 0) {
        log.warn(
          `${failed} files of the data folder are not in the bucket yet – read from the folder until then.`,
        );
        return;
      }
      await db
        .insert(instanceSettings)
        .values({ key: MOVED, value: MOVED_VERSION })
        .onConflictDoUpdate({ target: instanceSettings.key, set: { value: MOVED_VERSION } });
    },
  };
}
