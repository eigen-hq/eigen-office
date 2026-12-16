import { createHash, createHmac } from 'node:crypto';

/**
 * A small S3 client over `fetch`: AWS Signature V4, path-style addresses, the bodies buffered and
 * hashed (no streaming request bodies – Node's and Bun's `fetch` differ there). Enough for one
 * bucket of our own (eigen-platform `needs.bucket`: Garage in the cell, plain HTTP, path-style);
 * works against AWS, Hetzner, R2 and MinIO alike.
 */

export interface S3Config {
  /** `http://cell-s3.cell-system.svc.cluster.local:3900` – without the bucket. */
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface S3Request {
  method: 'GET' | 'HEAD' | 'PUT' | 'POST' | 'DELETE';
  /** The object's key in the bucket; `''` for the bucket itself. */
  key: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: Uint8Array;
}

export class S3Error extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'S3Error';
  }
}

const EMPTY_HASH = sha256Hex(new Uint8Array());
const ATTEMPTS = 3;
/** How long a request but an object's read may take (a 16 MiB part at ~60 KB/s). */
const REQUEST_TIMEOUT_MS = 300_000;

export class S3Client {
  private readonly base: URL;

  constructor(
    private readonly config: S3Config,
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.base = new URL(config.endpoint);
  }

  /**
   * Sends the request, signed; retried on a network error or a 5xx (every request here can be
   * repeated: bodies are buffered). Statuses ≥ 400 come back as they are – the caller decides
   * what a 404 or 416 means; `fail` turns one into an `S3Error`.
   */
  async send(request: S3Request): Promise<Response> {
    // A bucket that stops answering must not hang the start or a key's lock: every request but an
    // object's read (its body may take as long as it is big) gives up after a while – and is retried.
    const timed = request.method !== 'GET' || request.key === '';
    for (let attempt = 1; ; attempt++) {
      try {
        const [url, init] = this.sign(request);
        const response = await this.fetcher(
          url,
          timed ? { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) } : init,
        );
        if (response.status < 500 || attempt === ATTEMPTS) return response;
        await response.body?.cancel();
      } catch (error) {
        if (attempt === ATTEMPTS) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 200 * 4 ** (attempt - 1)));
    }
  }

  /** The response's S3 error as an exception (its `<Code>` and `<Message>` when it has them). */
  async fail(request: S3Request, response: Response): Promise<never> {
    const text = request.method === 'HEAD' ? '' : await response.text().catch(() => '');
    const code = xmlValue(text, 'Code');
    const message = xmlValue(text, 'Message');
    throw new S3Error(
      response.status,
      code,
      `S3 ${request.method} ${request.key || this.config.bucket}: ${response.status}${code ? ` ${code}` : ''}${message ? ` – ${message}` : ''}`,
    );
  }

  /** `fetch` arguments of the signed request. */
  sign(request: S3Request): [string, RequestInit] {
    const path = `/${encodeSegment(this.config.bucket)}${request.key ? `/${request.key.split('/').map(encodeSegment).join('/')}` : ''}`;
    const basePath = this.base.pathname.replace(/\/$/, '');
    const url = new URL(this.base.origin);
    url.pathname = basePath + path;
    const query = Object.entries(request.query ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
    const search = query.map(([name, value]) => `${encodeSegment(name)}=${encodeSegment(value)}`);
    const href = `${url.origin}${url.pathname}${search.length ? `?${search.join('&')}` : ''}`;
    const headers = signV4({
      method: request.method,
      host: url.host,
      path: url.pathname,
      query,
      headers: request.headers ?? {},
      payloadHash: request.body ? sha256Hex(request.body) : EMPTY_HASH,
      region: this.config.region,
      accessKeyId: this.config.accessKeyId,
      secretAccessKey: this.config.secretAccessKey,
      date: this.now(),
    });
    return [
      href,
      {
        method: request.method,
        headers,
        ...(request.body && { body: request.body as unknown as RequestInit['body'] }),
      },
    ];
  }
}

export interface SignInput {
  method: string;
  host: string;
  /** Already URI-encoded, as sent. */
  path: string;
  query: [string, string][];
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  date: Date;
}

/**
 * AWS Signature Version 4 for S3: the request's headers with `Authorization`,
 * `x-amz-date` and `x-amz-content-sha256` added. Every header given is signed.
 */
export function signV4(input: SignInput): Record<string, string> {
  const amzDate = input.date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const all: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(input.headers).map(([name, value]) => [name.toLowerCase(), value.trim()]),
    ),
    host: input.host,
    'x-amz-content-sha256': input.payloadHash,
    'x-amz-date': amzDate,
  };
  const names = Object.keys(all).sort();
  const signedHeaders = names.join(';');
  const canonicalQuery = [...input.query]
    .map(([name, value]) => [encodeSegment(name), encodeSegment(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
  const canonicalRequest = [
    input.method,
    input.path,
    canonicalQuery,
    names.map((name) => `${name}:${all[name]}\n`).join(''),
    signedHeaders,
    input.payloadHash,
  ].join('\n');
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  let signingKey: Buffer = hmac(`AWS4${input.secretAccessKey}`, day);
  for (const part of [input.region, 's3', 'aws4_request']) signingKey = hmac(signingKey, part);
  const signature = hmac(signingKey, stringToSign).toString('hex');
  const { host: _host, ...headers } = all;
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

/** RFC 3986 unreserved characters stay, everything else is percent-encoded (S3's rule). */
export function encodeSegment(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function sha256Hex(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function md5Base64(data: Uint8Array | string): string {
  return createHash('md5').update(data).digest('base64');
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** The first `<tag>…</tag>` of an XML text, entities decoded; `null` without it. */
export function xmlValue(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match?.[1] === undefined ? null : decodeXml(match[1]);
}

/** Every `<tag>…</tag>` of an XML text, in order. */
export function xmlValues(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((match) =>
    decodeXml(match[1] ?? ''),
  );
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
