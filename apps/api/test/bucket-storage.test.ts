import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { loadDataKey } from '../src/crypto/data-key';
import { sha256Hex } from '../src/import/common';
import { silentLogger } from '../src/logger';
import { EncryptedBlobStorage } from '../src/storage/encrypted-blob-storage';
import { FsBlobStorage } from '../src/storage/fs-blob-storage';
import { MovingBlobStorage } from '../src/storage/moving-blob-storage';
import { PART_BYTES, S3BlobStorage } from '../src/storage/s3-blob-storage';
import { S3Client, signV4 } from '../src/storage/s3-client';
import { startFakeS3, type FakeS3 } from './fake-s3';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function bucketOf(pageSize?: number): Promise<{ s3: FakeS3; client: S3Client }> {
  const s3 = await startFakeS3(pageSize);
  cleanups.push(() => s3.close());
  const client = new S3Client({
    endpoint: s3.url,
    bucket: s3.bucket,
    region: 'us-east-1',
    accessKeyId: 'office',
    secretAccessKey: 'secret',
  });
  return { s3, client };
}

async function folder(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'office-bucket-'));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function text(stream: ReadableStream<Uint8Array> | null): Promise<string | null> {
  return stream && Buffer.from(await new Response(stream).arrayBuffer()).toString();
}

async function* pieces(total: number, size = 64 * 1024): AsyncGenerator<Uint8Array> {
  for (let sent = 0; sent < total; sent += size) {
    yield new Uint8Array(Math.min(size, total - sent)).fill(sent / size);
  }
}

describe('blobs in an S3 bucket (eigen-platform needs.bucket)', () => {
  it('signs requests as AWS does (its own examples), path-style and with the body hashed', () => {
    const example = {
      host: 'examplebucket.s3.amazonaws.com',
      region: 'us-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      date: new Date('2013-05-24T00:00:00Z'),
      payloadHash: sha256Hex(''),
    };
    // „GET Object“ with a range, from AWS's Signature Version 4 documentation.
    const getObject = signV4({
      ...example,
      method: 'GET',
      path: '/test.txt',
      query: [],
      headers: { Range: 'bytes=0-9' },
    });
    expect(getObject.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(getObject['x-amz-date']).toBe('20130524T000000Z');
    // „List objects“: the query sorted and encoded.
    const listObjects = signV4({
      ...example,
      method: 'GET',
      path: '/',
      query: [
        ['prefix', 'J'],
        ['max-keys', '2'],
      ],
      headers: {},
    });
    expect(listObjects.authorization).toContain(
      'Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    );

    const client = new S3Client({
      endpoint: 'http://cell-s3.cell-system.svc.cluster.local:3900',
      bucket: 'app-office',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    });
    const [url, init] = client.sign({
      method: 'PUT',
      key: 'blobs/decks/a b/x.odp',
      query: { partNumber: '1', uploadId: 'u/1' },
      body: Buffer.from('bytes'),
    });
    expect(url).toBe(
      'http://cell-s3.cell-system.svc.cluster.local:3900/app-office/blobs/decks/a%20b/x.odp?partNumber=1&uploadId=u%2F1',
    );
    expect((init.headers as Record<string, string>)['x-amz-content-sha256']).toBe(
      sha256Hex('bytes'),
    );

    // Every S3 value or none: a half-set bucket stops the start instead of keeping files on disk.
    const env = { NODE_ENV: 'test', DATA_DIR: '/tmp/office-test' } as NodeJS.ProcessEnv;
    expect(loadConfig(env).bucket).toBeNull();
    expect(() => loadConfig({ ...env, S3_ENDPOINT: 'http://s3:3900', S3_BUCKET: 'b' })).toThrow(
      /S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/,
    );
    expect(
      loadConfig({
        ...env,
        S3_ENDPOINT: 'http://s3:3900',
        S3_BUCKET: 'b',
        S3_ACCESS_KEY_ID: 'k',
        S3_SECRET_ACCESS_KEY: 's',
      }).bucket,
    ).toEqual({
      endpoint: 'http://s3:3900',
      bucket: 'b',
      region: 'us-east-1',
      accessKeyId: 'k',
      secretAccessKey: 's',
    });
  });

  it('keeps blobs as objects under its prefix, as the data folder keeps files', async () => {
    const { s3, client } = await bucketOf(2);
    const store = new S3BlobStorage(client, 'blobs/');
    await store.check();

    await store.put('decks/d1/r1/source.odp', Buffer.from('0123456789'));
    expect([...s3.objects.keys()]).toEqual(['blobs/decks/d1/r1/source.odp']);
    expect(Buffer.from((await store.get('decks/d1/r1/source.odp')) ?? []).toString()).toBe(
      '0123456789',
    );
    expect(await store.size('decks/d1/r1/source.odp')).toBe(10);
    expect(await store.modifiedAt('decks/d1/r1/source.odp')).toBeInstanceOf(Date);
    expect(await text(await store.stream('decks/d1/r1/source.odp', { start: 2, end: 4 }))).toBe(
      '234',
    );
    expect(await text(await store.stream('decks/d1/r1/source.odp'))).toBe('0123456789');
    // Missing reads as missing; an empty object's range (the encryption peeks at every head) as empty.
    expect(await store.get('decks/none')).toBeNull();
    expect(await store.size('decks/none')).toBeNull();
    expect(await store.modifiedAt('decks/none')).toBeNull();
    expect(await store.stream('decks/none')).toBeNull();
    await store.put('decks/d1/empty', new Uint8Array());
    expect(await text(await store.stream('decks/d1/empty', { start: 0, end: 40 }))).toBe('');
    await expect(store.get('../escape')).rejects.toThrow(/Invalid blob key/);

    // Listed over pages (two keys a page here), deleted by prefix, the other store's keys untouched.
    for (const name of ['a', 'b', 'c', 'd', 'e'])
      await store.put(`decks/d2/${name}`, Buffer.from(name));
    const media = new S3BlobStorage(client, 'media/');
    await media.put('decks/d2/media/m.webm', Buffer.from('m'));
    expect((await store.list('decks/d2/')).sort()).toEqual(
      ['a', 'b', 'c', 'd', 'e'].map((name) => `decks/d2/${name}`),
    );
    expect(await store.list('')).toHaveLength(7);
    await store.deletePrefix('decks/d2/');
    expect(await store.list('decks/d2/')).toEqual([]);
    expect(await media.list('decks/d2/')).toEqual(['decks/d2/media/m.webm']);
    await store.delete('decks/d1/empty');
    expect(await store.size('decks/d1/empty')).toBeNull();

    // A stream: small ones in one request, large ones in parts of PART_BYTES, never held whole.
    expect(await store.putStream('workspaces/w/cloud/n/v1', pieces(1000))).toBe(1000);
    expect(s3.begun).toBe(0);
    const large = 2 * PART_BYTES + 12345;
    expect(await store.putStream('workspaces/w/cloud/n/v2', pieces(large))).toBe(large);
    expect(await store.size('workspaces/w/cloud/n/v2')).toBe(large);
    expect(s3.uploads.size).toBe(0);
    // A stream that fails leaves no object and no parts.
    async function* failing() {
      yield* pieces(PART_BYTES + 1);
      throw new Error('connection lost');
    }
    await expect(store.putStream('workspaces/w/cloud/n/v3', failing())).rejects.toThrow(
      'connection lost',
    );
    expect(await store.size('workspaces/w/cloud/n/v3')).toBeNull();
    expect(s3.uploads.size).toBe(0);
    // Parts a crash left behind are swept on start, recent ones (a write going on) kept.
    s3.uploads.set('old', { key: 'blobs/x', parts: new Map(), initiated: new Date(0), meta: {} });
    s3.uploads.set('new', { key: 'blobs/y', parts: new Map(), initiated: new Date(), meta: {} });
    expect(await store.sweepUploads(new Date(Date.now() - 60_000))).toBe(1);
    expect([...s3.uploads.keys()]).toEqual(['new']);
  });

  it('moves the data folder into the bucket without a pause, the files still sealed', async () => {
    const { s3, client } = await bucketOf();
    const dir = await folder();
    const key = loadDataKey(
      { OFFICE_DATA_KEY: Buffer.alloc(32, 7).toString('base64url') } as NodeJS.ProcessEnv,
      dir,
    ).key;
    const oldFolder = new EncryptedBlobStorage(new FsBlobStorage(dir), key);
    await oldFolder.put('decks/d1/r1/source.odp', Buffer.from('old deck'));
    await oldFolder.put('decks/d1/edit-images/p.png', Buffer.from('picture'));
    await oldFolder.put('decks/d2/r1/source.odp', Buffer.from('deleted deck'));
    const written = new Date('2026-01-02T03:04:05Z');
    await utimes(path.join(dir, 'decks/d1/edit-images/p.png'), written, written);

    // Not ours, or no key at all: left in the folder, never counted as failed.
    await writeFile(path.join(dir, '.DS_Store'), 'finder');
    await mkdir(path.join(dir, 'other'));
    await writeFile(path.join(dir, 'other/holiday.jpg'), 'someone else');
    const moving = new MovingBlobStorage(
      new S3BlobStorage(client, 'blobs/'),
      new FsBlobStorage(dir),
      (name) => name.startsWith('decks/'),
    );
    const store = new EncryptedBlobStorage(moving, key);
    // Before the copy: read from the folder, written to the bucket only.
    expect(Buffer.from((await store.get('decks/d1/r1/source.odp')) ?? []).toString()).toBe(
      'old deck',
    );
    await store.put('decks/d3/new.odp', Buffer.from('new'));
    expect(s3.objects.has('blobs/decks/d3/new.odp')).toBe(true);
    expect((await store.list('decks/')).sort()).toEqual([
      'decks/d1/edit-images/p.png',
      'decks/d1/r1/source.odp',
      'decks/d2/r1/source.odp',
      'decks/d3/new.odp',
    ]);
    // A delete reaches both: nothing deleted comes back from the folder or is copied over.
    await store.deletePrefix('decks/d2/');
    // A write meanwhile is not overwritten by the folder's older file.
    await store.put('decks/d1/r1/source.odp', Buffer.from('edited deck'));

    expect(await moving.copyAll(silentLogger)).toEqual({ copied: 1, failed: 0 });
    expect(
      [...s3.objects.keys()].some((name) => name.includes('holiday') || name.includes('DS_Store')),
    ).toBe(false);
    expect(await moving.copyAll(silentLogger)).toEqual({ copied: 0, failed: 0 });
    // Copied as it lay on disk – ciphertext, which opens under the same key in the bucket.
    expect(s3.objects.get('blobs/decks/d1/edit-images/p.png')?.data.subarray(0, 4).toString()).toBe(
      'SLS2',
    );
    const bucketOnly = new EncryptedBlobStorage(new S3BlobStorage(client, 'blobs/'), key);
    expect(Buffer.from((await bucketOnly.get('decks/d1/edit-images/p.png')) ?? []).toString()).toBe(
      'picture',
    );
    expect(Buffer.from((await bucketOnly.get('decks/d1/r1/source.odp')) ?? []).toString()).toBe(
      'edited deck',
    );
    expect(await bucketOnly.get('decks/d2/r1/source.odp')).toBeNull();
    // When it was written stays (old editor pictures go by it, `old-edit-images`).
    expect((await bucketOnly.modifiedAt('decks/d1/edit-images/p.png'))?.toISOString()).toBe(
      written.toISOString(),
    );
    // The folder keeps its files: an update rolled back starts on them.
    expect(await new FsBlobStorage(dir).size('decks/d1/edit-images/p.png')).not.toBeNull();
  });
});
