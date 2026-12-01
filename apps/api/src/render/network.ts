import type { BrowserContext } from 'playwright-core';

/*
 * The server Chrome reaches nothing but our own server (plan Phase 2, gate „Sicherheit: kein Netz
 * nach außen“). Two locks:
 *
 * 1. Every request of a render context is routed (`context.route`, so frames, popups and workers
 *    too): what `serve` answers is answered in-process, a URL `allow` accepts is fetched by the API
 *    itself (Node's fetch; a redirect only to an allowed URL again), everything else is refused. Chrome's own network stack never sends a
 *    routed request. WebSockets are closed, service workers blocked (they would bypass routes).
 * 2. Chrome's network stack is dead underneath ({@link NO_NETWORK_ARGS}): every connection goes to
 *    a proxy that cannot be resolved, loopback included, and no host name resolves. What the route
 *    does not see (preconnect, DNS prefetch, WebRTC, a worker's request) fails there.
 *
 * `data:` and `blob:` URLs never reach the network and are not routed.
 */

/** Launch flags that leave Chrome without a way out of its own. */
export const NO_NETWORK_ARGS = [
  // A proxy for everything (loopback too: `<-loopback>` drops Chrome's implicit bypass) …
  '--proxy-server=http://render-network-blocked.invalid:9',
  '--proxy-bypass-list=<-loopback>',
  // … whose name, like every other, does not resolve.
  '--host-resolver-rules=MAP * ~NOTFOUND',
  // WebRTC only through that proxy, i.e. not at all.
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  // Nothing of Google's in the background.
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-domain-reliability',
  '--disable-sync',
  '--no-pings',
];

/** What a render page may load. */
export interface RenderNetwork {
  /** URLs fetched over the network by the API: our own server's pictures and fonts. */
  allow: (url: URL) => boolean;
  /** Answers a URL in-process (the render bundle, a deck's pictures); `null` → `allow` decides. */
  serve?: (url: URL) => Promise<Response | null>;
}

/** What happened to one request of a render page. */
export interface RouteEntry {
  url: string;
  outcome: 'served' | 'fetched' | 'refused';
}

/**
 * Accepts `origin` (e.g. `http://127.0.0.1:8787`) under the given path prefixes only – exact
 * origin, no other port, scheme or host.
 */
export function allowOwn(origin: string, prefixes: readonly string[]): (url: URL) => boolean {
  const own = new URL(origin).origin;
  return (url) =>
    url.origin === own &&
    // A path that climbs out (`/fonts/../x`) is already resolved by URL; refuse encoded ones.
    !/%2e|%2f|%5c/i.test(url.pathname) &&
    prefixes.some((prefix) => url.pathname.startsWith(prefix));
}

/** Largest answer fetched for a page (a picture, a font); more is refused. */
const MAX_FETCHED_BYTES = 64 * 1024 * 1024;

/** Headers passed on to the page; the rest (cookies, our server's internals) stays here. */
const PASSED_HEADERS = ['content-type', 'cache-control', 'last-modified', 'etag'];

/** Routes every request of `context` as described above; `record` hears each one. */
export async function lockNetwork(
  context: BrowserContext,
  network: RenderNetwork,
  record: (entry: RouteEntry) => void,
): Promise<void> {
  await context.routeWebSocket(/.*/, (socket) => {
    record({ url: socket.url(), outcome: 'refused' });
    void socket.close({ code: 1008, reason: 'no network' });
  });
  await context.route('**/*', async (route) => {
    const raw = route.request().url();
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      record({ url: raw, outcome: 'refused' });
      return route.abort('blockedbyclient');
    }
    try {
      const served = network.serve ? await network.serve(url) : null;
      if (served) {
        record({ url: raw, outcome: 'served' });
        return await fulfill(route, served);
      }
      if (network.allow(url) && route.request().method() === 'GET') {
        const response = await fetchOwn(url, network.allow, record);
        if (response) {
          record({ url: raw, outcome: 'fetched' });
          return await fulfill(route, response);
        }
      }
    } catch {
      // A failed fetch is refused like any other.
    }
    record({ url: raw, outcome: 'refused' });
    return route.abort('blockedbyclient').catch(() => {});
  });
}

/** Redirects followed for a page, each hop checked again. */
const MAX_REDIRECTS = 5;

/**
 * Fetches an allowed URL, following redirects here (Chrome does not follow a fulfilled one) as
 * long as each hop is allowed too; `null` when one is not (it is recorded as refused).
 */
async function fetchOwn(
  url: URL,
  allow: (url: URL) => boolean,
  record: (entry: RouteEntry) => void,
): Promise<Response | null> {
  let at = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(at, { redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return response;
    await response.body?.cancel();
    at = new URL(location, at);
    if (!allow(at)) {
      record({ url: at.href, outcome: 'refused' });
      return null;
    }
  }
  return null;
}

async function fulfill(
  route: Parameters<Parameters<BrowserContext['route']>[1]>[0],
  response: Response,
): Promise<void> {
  const size = Number(response.headers.get('content-length') ?? 0);
  if (size > MAX_FETCHED_BYTES) throw new Error('too large');
  const body = Buffer.from(await response.arrayBuffer());
  if (body.byteLength > MAX_FETCHED_BYTES) throw new Error('too large');
  const headers: Record<string, string> = {};
  for (const name of PASSED_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers[name] = value;
  }
  await route.fulfill({ status: response.status, headers, body });
}
