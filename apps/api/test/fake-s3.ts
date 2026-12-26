import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sha256Hex } from '../src/import/common';
import { signV4 } from '../src/storage/s3-client';

/**
 * An S3 server in the test's process, as much of the API as `S3BlobStorage` uses: objects with
 * ranges and metadata, ListObjectsV2 in pages of `pageSize`, DeleteObjects, multipart uploads. It
 * recomputes each request's signature from what came over the wire (path, query, signed
 * headers) and checks that the signed payload hash is the body's (the signer itself is tested
 * against AWS's own examples).
 */
export interface FakeS3 {
  url: string;
  bucket: string;
  objects: Map<string, { data: Buffer; meta: Record<string, string> }>;
  uploads: Map<
    string,
    { key: string; parts: Map<number, Buffer>; initiated: Date; meta: Record<string, string> }
  >;
  /** How many multipart uploads were begun. */
  readonly begun: number;
  close(): Promise<void>;
}

export async function startFakeS3(pageSize = 1000): Promise<FakeS3> {
  const bucket = 'office';
  const objects: FakeS3['objects'] = new Map();
  const uploads: FakeS3['uploads'] = new Map();
  let uploadCount = 0;

  const server: Server = createServer((req, res) => {
    void (async () => {
      const body = await readBody(req);
      const url = new URL(req.url ?? '/', 'http://fake');
      const send = (status: number, text = '', headers: Record<string, string> = {}) => {
        res.writeHead(status, headers);
        res.end(text);
      };
      if (!signedRight(req, url)) {
        return send(403, '<Error><Code>SignatureDoesNotMatch</Code></Error>');
      }
      if (req.headers['x-amz-content-sha256'] !== sha256Hex(body)) {
        return send(400, '<Error><Code>XAmzContentSHA256Mismatch</Code></Error>');
      }
      const [, bucketName, ...rest] = url.pathname.split('/');
      if (bucketName !== bucket) return send(404, '<Error><Code>NoSuchBucket</Code></Error>');
      const key = rest.map(decodeURIComponent).join('/');
      const query = url.searchParams;
      const meta = Object.fromEntries(
        Object.entries(req.headers)
          .filter(([name]) => name.startsWith('x-amz-meta-'))
          .map(([name, value]) => [name, String(value)]),
      );

      if (key === '') {
        if (req.method === 'GET' && query.has('uploads')) {
          const prefix = query.get('prefix') ?? '';
          const listed = [...uploads].filter(([, upload]) => upload.key.startsWith(prefix));
          return send(
            200,
            `<ListMultipartUploadsResult><IsTruncated>false</IsTruncated>${listed
              .map(
                ([id, upload]) =>
                  `<Upload><Key>${upload.key}</Key><UploadId>${id}</UploadId><Initiated>${upload.initiated.toISOString()}</Initiated></Upload>`,
              )
              .join('')}</ListMultipartUploadsResult>`,
          );
        }
        if (req.method === 'GET' && query.get('list-type') === '2') {
          const prefix = query.get('prefix') ?? '';
          const all = [...objects.keys()].filter((name) => name.startsWith(prefix)).sort();
          const start = Number(query.get('continuation-token') ?? 0);
          const max = Math.min(pageSize, Number(query.get('max-keys') ?? 1000));
          const page = all.slice(start, start + max);
          const truncated = start + max < all.length;
          return send(
            200,
            `<ListBucketResult><IsTruncated>${truncated}</IsTruncated>${page
              .map(
                (name) =>
                  `<Contents><Key>${name}</Key><Size>${objects.get(name)?.data.length}</Size></Contents>`,
              )
              .join(
                '',
              )}${truncated ? `<NextContinuationToken>${start + max}</NextContinuationToken>` : ''}</ListBucketResult>`,
          );
        }
        if (req.method === 'POST' && query.has('delete')) {
          if (!req.headers['content-md5'])
            return send(400, '<Error><Code>InvalidRequest</Code></Error>');
          for (const match of body.toString().matchAll(/<Key>([^<]*)<\/Key>/g)) {
            objects.delete(match[1] ?? '');
          }
          return send(200, '<DeleteResult></DeleteResult>');
        }
        return send(400);
      }

      const uploadId = query.get('uploadId');
      if (req.method === 'POST' && query.has('uploads')) {
        const id = `upload-${++uploadCount}`;
        uploads.set(id, { key, parts: new Map(), initiated: new Date(), meta });
        return send(
          200,
          `<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`,
        );
      }
      if (uploadId !== null) {
        const upload = uploads.get(uploadId);
        if (!upload) return send(404, '<Error><Code>NoSuchUpload</Code></Error>');
        if (req.method === 'PUT') {
          const number = Number(query.get('partNumber'));
          upload.parts.set(number, body);
          return send(200, '', { etag: `"part-${number}"` });
        }
        if (req.method === 'DELETE') {
          uploads.delete(uploadId);
          return send(204);
        }
        if (req.method === 'POST') {
          const ordered = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map(
            (m) => Number(m[1]),
          );
          for (const [index, number] of ordered.entries()) {
            const part = upload.parts.get(number);
            // S3's rule: every part but the last at least 5 MiB.
            if (!part || (index < ordered.length - 1 && part.length < 5 * 1024 * 1024)) {
              return send(400, '<Error><Code>EntityTooSmall</Code></Error>');
            }
          }
          objects.set(upload.key, {
            data: Buffer.concat(ordered.map((number) => upload.parts.get(number) as Buffer)),
            meta: upload.meta,
          });
          uploads.delete(uploadId);
          return send(200, '<CompleteMultipartUploadResult></CompleteMultipartUploadResult>');
        }
      }

      const object = objects.get(key);
      switch (req.method) {
        case 'PUT':
          objects.set(key, { data: body, meta });
          return send(200, '', { etag: '"x"' });
        case 'DELETE':
          objects.delete(key);
          return send(204);
        case 'HEAD':
          if (!object) return send(404);
          return send(200, '', {
            'content-length': String(object.data.length),
            'last-modified': new Date().toUTCString(),
            ...object.meta,
          });
        case 'GET': {
          if (!object) return send(404, '<Error><Code>NoSuchKey</Code></Error>');
          const range = /^bytes=(\d+)-(\d+)$/.exec(String(req.headers.range ?? ''));
          if (!range) {
            res.writeHead(200, { 'content-length': String(object.data.length) });
            return res.end(object.data);
          }
          const start = Number(range[1]);
          if (start >= object.data.length)
            return send(416, '<Error><Code>InvalidRange</Code></Error>');
          const end = Math.min(Number(range[2]), object.data.length - 1);
          res.writeHead(206, { 'content-length': String(end - start + 1) });
          return res.end(object.data.subarray(start, end + 1));
        }
      }
      return send(400);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    bucket,
    objects,
    uploads,
    get begun() {
      return uploadCount;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * The signature recomputed from the request as it came in (its path, query and signed headers),
 * with the key the tests sign with: what is signed is what went over the wire.
 */
function signedRight(req: IncomingMessage, url: URL): boolean {
  const authorization = String(req.headers.authorization ?? '');
  const signed = /SignedHeaders=([^,]+)/.exec(authorization)?.[1]?.split(';') ?? [];
  const amzDate = String(req.headers['x-amz-date'] ?? '');
  const date = new Date(
    `${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`,
  );
  const region = /Credential=[^/]+\/\d{8}\/([^/]+)\//.exec(authorization)?.[1] ?? '';
  const headers = Object.fromEntries(
    signed
      .filter((name) => !['host', 'x-amz-date', 'x-amz-content-sha256'].includes(name))
      .map((name) => [name, String(req.headers[name] ?? '')]),
  );
  const again = signV4({
    method: req.method ?? 'GET',
    host: String(req.headers.host ?? ''),
    path: (req.url ?? '/').split('?')[0] ?? '/',
    query: [...url.searchParams],
    headers,
    payloadHash: String(req.headers['x-amz-content-sha256'] ?? ''),
    region,
    accessKeyId: 'office',
    secretAccessKey: 'secret',
    date,
  });
  return again.authorization === authorization;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts);
}
