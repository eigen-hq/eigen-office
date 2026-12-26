import { assertValidKey, type BlobStorage } from './blob-storage';
import {
  escapeXml,
  md5Base64,
  type S3Client,
  type S3Request,
  xmlValue,
  xmlValues,
} from './s3-client';

/**
 * Blobs as objects of an S3 bucket, all under `prefix` (`blobs/`, `media/`: both stores share the
 * cell's one bucket, as they share the data volume's folders). Below the encryption: the objects
 * are ciphertext, the key bound into it is the blob's key without the prefix.
 *
 * Differences to the folder that do not show to callers: a write of a large stream goes up in
 * parts (multipart upload, `PART_BYTES` each, cancelled when the stream fails – parts left by a
 * crash are swept by `sweepUploads`); a key is not locked against a concurrent write of the same
 * key (S3 keeps the last one whole – nothing in the app writes a key twice at once).
 */

/** Parts of a multipart upload: S3 needs ≥ 5 MiB (but the last), at most 10 000 → 160 GB a file. */
export const PART_BYTES = 16 * 1024 * 1024;
/** `DeleteObjects` takes at most this many keys. */
const DELETE_BATCH = 1000;
/** When the original file was last written, kept on an object copied over (`modifiedAt`). */
const MTIME_HEADER = 'x-amz-meta-mtime';

interface PutOptions {
  /** Kept as the blob's `modifiedAt` instead of the time of the write (a moved file). */
  modifiedAt?: Date;
}

export class S3BlobStorage implements BlobStorage {
  constructor(
    private readonly s3: S3Client,
    private readonly prefix: string,
  ) {
    if (prefix !== '' && !prefix.endsWith('/'))
      throw new Error(`Prefix must end with "/": ${prefix}`);
  }

  async put(key: string, data: Uint8Array, options: PutOptions = {}): Promise<void> {
    await this.done({
      method: 'PUT',
      key: this.objectKey(key),
      headers: metaHeaders(options),
      body: data,
    });
  }

  async putStream(
    key: string,
    data: AsyncIterable<Uint8Array>,
    options: PutOptions = {},
  ): Promise<number> {
    const objectKey = this.objectKey(key);
    const parts: Uint8Array[] = [];
    let held = 0;
    let written = 0;
    let uploadId: string | null = null;
    const etags: string[] = [];
    const takePart = (): Uint8Array => {
      const all = Buffer.concat(parts);
      const part = all.subarray(0, PART_BYTES);
      const rest = all.subarray(PART_BYTES);
      parts.length = 0;
      held = rest.length;
      if (rest.length > 0) parts.push(rest);
      return part;
    };
    const upload = async (part: Uint8Array) => {
      uploadId ??= await this.beginUpload(objectKey, options);
      const response = await this.ok({
        method: 'PUT',
        key: objectKey,
        query: { partNumber: String(etags.length + 1), uploadId },
        body: part,
      });
      etags.push(response.headers.get('etag') ?? '');
      await response.body?.cancel();
    };
    try {
      for await (const chunk of data) {
        parts.push(chunk);
        held += chunk.byteLength;
        written += chunk.byteLength;
        while (held >= PART_BYTES) await upload(takePart());
      }
      if (uploadId === null) {
        // Small enough for one request (most blobs).
        await this.put(key, Buffer.concat(parts), options);
        return written;
      }
      if (held > 0) await upload(takePart());
      const body = `<CompleteMultipartUpload>${etags
        .map(
          (etag, index) =>
            `<Part><PartNumber>${index + 1}</PartNumber><ETag>${escapeXml(etag)}</ETag></Part>`,
        )
        .join('')}</CompleteMultipartUpload>`;
      const response = await this.ok({
        method: 'POST',
        key: objectKey,
        query: { uploadId },
        body: Buffer.from(body),
      });
      // A completion can fail inside a 200 (S3 sends the status before it is done).
      const text = await response.text();
      if (text.includes('<Error>'))
        throw new Error(`S3 multipart upload of ${objectKey} failed: ${text}`);
      return written;
    } catch (error) {
      if (uploadId !== null) {
        await this.s3
          .send({ method: 'DELETE', key: objectKey, query: { uploadId } })
          .then((response) => response.body?.cancel())
          .catch(() => {});
      }
      throw error;
    }
  }

  async get(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const request: S3Request = { method: 'GET', key: this.objectKey(key) };
    const response = await this.s3.send(request);
    if (response.status === 404) {
      // Its body read or let go: the connection goes back to the pool.
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) return this.s3.fail(request, response);
    return new Uint8Array(await response.arrayBuffer());
  }

  async size(key: string): Promise<number | null> {
    const head = await this.head(key);
    return head && Number(head.get('content-length') ?? 0);
  }

  async modifiedAt(key: string): Promise<Date | null> {
    const head = await this.head(key);
    if (!head) return null;
    const kept = head.get(MTIME_HEADER);
    const written = kept ? Number(kept) : head.get('last-modified');
    if (written === null) return null;
    const date = new Date(written);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  async stream(
    key: string,
    range?: { start: number; end: number },
  ): Promise<ReadableStream<Uint8Array> | null> {
    const request: S3Request = {
      method: 'GET',
      key: this.objectKey(key),
      ...(range && { headers: { range: `bytes=${range.start}-${range.end}` } }),
    };
    const response = await this.s3.send(request);
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    // A range past the end (also any range of an empty object): no bytes, as a file read there.
    if (response.status === 416) {
      await response.body?.cancel();
      return emptyStream();
    }
    if (!response.ok) return this.s3.fail(request, response);
    return response.body ?? emptyStream();
  }

  async delete(key: string): Promise<void> {
    await this.done({ method: 'DELETE', key: this.objectKey(key) });
  }

  async deletePrefix(prefix: string): Promise<void> {
    if (!prefix.endsWith('/')) throw new Error(`Prefix must end with "/": ${prefix}`);
    const keys = await this.listObjects(this.prefix + prefix);
    for (let index = 0; index < keys.length; index += DELETE_BATCH) {
      const batch = keys.slice(index, index + DELETE_BATCH);
      const body = Buffer.from(
        `<Delete><Quiet>true</Quiet>${batch
          .map((key) => `<Object><Key>${escapeXml(key)}</Key></Object>`)
          .join('')}</Delete>`,
      );
      const response = await this.ok({
        method: 'POST',
        key: '',
        query: { delete: '' },
        headers: { 'content-md5': md5Base64(body), 'content-type': 'application/xml' },
        body,
      });
      const text = await response.text();
      const failed = xmlValues(text, 'Error');
      if (failed.length > 0) {
        throw new Error(
          `S3 could not delete ${failed.length} objects under ${prefix}: ${failed[0]}`,
        );
      }
    }
  }

  /** Every key under `prefix`; `''` lists the whole store. */
  async list(prefix: string): Promise<string[]> {
    if (prefix !== '' && !prefix.endsWith('/'))
      throw new Error(`Prefix must end with "/": ${prefix}`);
    const keys = await this.listObjects(this.prefix + prefix);
    return keys.map((key) => key.slice(this.prefix.length));
  }

  /**
   * Cancels multipart uploads under this store's prefix begun before `olderThan` – what a crash in
   * the middle of a large write leaves (its parts take room but are no object). Run on start.
   */
  async sweepUploads(olderThan: Date): Promise<number> {
    let swept = 0;
    let keyMarker: string | null = null;
    let uploadIdMarker: string | null = null;
    for (;;) {
      const request: S3Request = {
        method: 'GET',
        key: '',
        query: {
          uploads: '',
          prefix: this.prefix,
          ...(keyMarker !== null && { 'key-marker': keyMarker }),
          ...(uploadIdMarker !== null && { 'upload-id-marker': uploadIdMarker }),
        },
      };
      const text = await (await this.ok(request)).text();
      for (const upload of xmlValues(text, 'Upload')) {
        const key = xmlValue(upload, 'Key');
        const uploadId = xmlValue(upload, 'UploadId');
        const started = xmlValue(upload, 'Initiated');
        // Without its start it may be going on: left be.
        if (!key || !uploadId || !started || new Date(started) >= olderThan) continue;
        try {
          await this.done({ method: 'DELETE', key, query: { uploadId } });
          swept++;
        } catch {
          // The next start tries it again; the others are cancelled all the same.
        }
      }
      if (xmlValue(text, 'IsTruncated') !== 'true') return swept;
      keyMarker = xmlValue(text, 'NextKeyMarker');
      uploadIdMarker = xmlValue(text, 'NextUploadIdMarker');
      if (keyMarker === null) return swept;
    }
  }

  /** Fails when the bucket cannot be reached or the key does not open it – checked on start. */
  async check(): Promise<void> {
    await this.done({ method: 'GET', key: '', query: { 'list-type': '2', 'max-keys': '1' } });
  }

  private async head(key: string): Promise<Headers | null> {
    const request: S3Request = { method: 'HEAD', key: this.objectKey(key) };
    const response = await this.s3.send(request);
    if (response.status === 404) return null;
    if (!response.ok) return this.s3.fail(request, response);
    return response.headers;
  }

  private async beginUpload(objectKey: string, options: PutOptions): Promise<string> {
    const response = await this.ok({
      method: 'POST',
      key: objectKey,
      query: { uploads: '' },
      headers: metaHeaders(options),
    });
    const uploadId = xmlValue(await response.text(), 'UploadId');
    if (!uploadId) throw new Error(`S3 gave no upload id for ${objectKey}.`);
    return uploadId;
  }

  /** Object keys (with the store's prefix) under `prefix`, every page of them. */
  private async listObjects(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | null = null;
    for (;;) {
      const request: S3Request = {
        method: 'GET',
        key: '',
        query: {
          'list-type': '2',
          prefix,
          ...(token !== null && { 'continuation-token': token }),
        },
      };
      const text = await (await this.ok(request)).text();
      for (const entry of xmlValues(text, 'Contents')) {
        const key = xmlValue(entry, 'Key');
        if (key !== null) keys.push(key);
      }
      token = xmlValue(text, 'NextContinuationToken');
      if (xmlValue(text, 'IsTruncated') !== 'true' || token === null) return keys;
    }
  }

  /** The response when it is a success; else an `S3Error`. */
  private async ok(request: S3Request): Promise<Response> {
    const response = await this.s3.send(request);
    if (!response.ok) return this.s3.fail(request, response);
    return response;
  }

  /** `ok` for a request whose answer is not read: its body is let go, freeing the connection. */
  private async done(request: S3Request): Promise<void> {
    const response = await this.ok(request);
    await response.body?.cancel();
  }

  private objectKey(key: string): string {
    assertValidKey(key);
    return this.prefix + key;
  }
}

const metaHeaders = (options: PutOptions): Record<string, string> =>
  options.modifiedAt ? { [MTIME_HEADER]: String(options.modifiedAt.getTime()) } : {};

const emptyStream = () =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close();
    },
  });
