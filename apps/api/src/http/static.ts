import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createMiddleware } from 'hono/factory';
import { parseAccept } from 'hono/utils/accept';
import { getMimeType } from 'hono/utils/mime';
import type { Logger } from '../logger';
import { cspHeaders } from './csp';

/** Vite puts content-hashed files here; they never change, so browsers may keep them for a year. */
const HASHED_ASSETS = '/assets/';
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** `index.html` names the current hashed assets, so it must be revalidated on every load. */
const NO_CACHE = 'no-cache';
/**
 * The heads' pictures: shown at once from the browser's copy, which is asked about behind it – a
 * redrawn one keeps its name and stands the next time (`ETag`, `app.ts`).
 */
const COVERS = '/covers/';
const COVER_CACHE = 'public, max-age=3600, stale-while-revalidate=31536000';

/**
 * Serves the built web app (`apps/web/dist`) from the API process, so one container is the whole
 * deployment. GET/HEAD only; `/api` and `/files` stay with the API. Unknown paths without a file
 * extension get `index.html` (client-side routes); unknown files are 404.
 */
export function serveWebApp(
  distDir: string,
  excludedPrefixes: readonly string[],
  log: Logger,
  /** More origins the page connects to (LiveKit's for calls), for its `connect-src`. */
  connect: readonly string[],
) {
  const root = path.resolve(distDir);
  const indexFile = path.join(root, 'index.html');
  if (!existsSync(indexFile)) {
    log.warn(`No web app at ${root} (run \`bun run build\`); serving the API only.`);
    return createMiddleware(async (_c, next) => next());
  }

  return createMiddleware(async (c, next) => {
    const method = c.req.method;
    const pathname = c.req.path;
    if ((method !== 'GET' && method !== 'HEAD') || isExcluded(pathname, excludedPrefixes)) {
      return next();
    }

    const file = await existingFile(root, pathname);
    if (file) {
      // Made with the build (`vite.config.ts`): smaller than gzip, and nothing to pack per request.
      if (pathname.startsWith(HASHED_ASSETS) && takesBrotli(c.req.header('Accept-Encoding'))) {
        const packed = await existingFile(root, `${pathname}.br`);
        if (packed) {
          return sendFile(method, packed, IMMUTABLE, {
            'Content-Type': getMimeType(file) ?? 'application/octet-stream',
            'Content-Encoding': 'br',
            Vary: 'Accept-Encoding',
          });
        }
      }
      const cache = pathname.startsWith(HASHED_ASSETS)
        ? IMMUTABLE
        : pathname.startsWith(COVERS)
          ? COVER_CACHE
          : NO_CACHE;
      return sendFile(
        method,
        file,
        cache,
        path.extname(file) === '.html' ? cspHeaders(connect) : {},
      );
    }
    // `/assets/old-hash.js` after a deploy, `/favicon.png` typos, …: no HTML in place of a script.
    if (looksLikeFile(pathname)) return next();
    return sendFile(method, indexFile, NO_CACHE, cspHeaders(connect));
  });
}

/**
 * Whether a missing path names a file rather than a client-side route. A dot alone doesn't make a
 * file: a link with a dot in its token is a route.
 */
function looksLikeFile(pathname: string): boolean {
  if (path.extname(pathname) === '') return false;
  return pathname.startsWith(HASHED_ASSETS) || getMimeType(pathname) !== undefined;
}

function takesBrotli(accepted: string | undefined): boolean {
  return parseAccept(accepted ?? '').some(({ type, q }) => type.toLowerCase() === 'br' && q > 0);
}

function isExcluded(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** The file for a URL path inside `root`, or `null`; never escapes `root`. */
async function existingFile(root: string, pathname: string): Promise<string | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = path.resolve(root, `.${path.posix.normalize(decoded)}`);
  if (!file.startsWith(root + path.sep)) return null;
  try {
    return (await stat(file)).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** `extraHeaders`: the Content Security Policy for HTML documents, a packed file's own. */
async function sendFile(
  method: string,
  file: string,
  cacheControl: string,
  extraHeaders: Record<string, string>,
): Promise<Response> {
  const body = await readFile(file);
  const headers = {
    'Content-Type': getMimeType(file) ?? 'application/octet-stream',
    'Content-Length': String(body.byteLength),
    'Cache-Control': cacheControl,
    ...extraHeaders,
  };
  return new Response(method === 'HEAD' ? null : body, { status: 200, headers });
}
