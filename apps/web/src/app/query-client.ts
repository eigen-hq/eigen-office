import {
  MutationCache,
  QueryCache,
  QueryClient,
  type Query,
  type QueryKey,
  type QueryPersister,
} from '@tanstack/react-query';
import type { MeResponse } from '@slider/shared';
import { ApiError, currentAccount, isStoredAnswer, signedInAs } from '@/lib/api-client';
import { isGoneError, queryKeys, watchUnsent } from '@/lib/api';
import { dropRead, forgetReads, keepRead, keptRead, trimReads } from '@/lib/kept-reads';
import { sendOutcome } from '@/lib/outbox';
import { currentPath, routes } from '@/lib/routes';
import { whenIdle } from '@/lib/when-idle';

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: {
      /** Lays what waits to be sent (`lib/api/unsent.ts`) over an answer kept from before. */
      withWaiting?: (data: unknown) => unknown;
    };
  }
}

/**
 * The session ended while the app still thinks it is signed in (signed out in another tab,
 * `sessionTtlDays` reached, session revoked): any request answers 401 `unauthorized`. Instead of
 * every list and action failing on its own, go to the login and come back here afterwards.
 *
 * Only for `unauthorized`, and only while `me` says signed in – signed-out pages
 * (login, setup, join) handle their own 401s.
 */
function signedOutHandler(getClient: () => QueryClient) {
  let redirecting = false;
  return (error: unknown) => {
    if (redirecting) return;
    if (!(error instanceof ApiError) || error.status !== 401 || error.code !== 'unauthorized') {
      return;
    }
    if (!getClient().getQueryData<MeResponse>(queryKeys.me)?.user) return;
    redirecting = true;
    // A full page load: everything cached belongs to the ended session.
    window.location.assign(routes.login(currentPath()));
  };
}

/** What is kept for offline, by the start of its key: what the pages show of the workspace. */
const KEPT_READS = new Set([
  'account',
  'call-records',
  'calendar',
  'chat',
  'chat-files',
  'cloud',
  'mail',
  'people',
  'todo-activity',
  'todo-milestones',
  'todo-projects',
  'todos',
  'workspaces',
  'writer-document',
]);
/** Not who is here just now (`queryKeys.online`): old, it says the wrong thing. */
const isKeptRead = ({ queryKey }: { queryKey: QueryKey }) =>
  KEPT_READS.has(String(queryKey[0])) && queryKey[2] !== 'online';

/** Bursts of changes (a list, its rows, the counts) are written once. */
const KEEP_AFTER_MS = 1000;

/** The server not reached, or only its proxy (502–504): no answer to this question. */
const isUnreachable = (error: unknown) =>
  error instanceof ApiError && (error.status === 503 || sendOutcome(error) === 'unreachable');

/**
 * The server out of reach (no connection, its proxy answering 502–504): a query keeps what it
 * holds – asked when the tab comes back, or by a live update: no error over what is on screen –,
 * and one with nothing yet takes what this browser last showed for it (`lib/kept-reads.ts`; the
 * service worker's stored answer for the few it keeps, `public/sw.js`). Such a query is
 * remembered (`waiting`) and asked again once the server answers: the first real answer of any
 * query says so, as do the connection coming back and the tab coming to the front. Without it one
 * that never goes stale (a conversation) would keep the old one for good.
 *
 * Every real answer – and every change made to it since, by the live stream or by hand – is kept
 * for the next time.
 */
function keptForOffline(client: () => QueryClient) {
  const waiting = new WeakSet<object>();

  /** Wraps every query's fetch; a query with a `persister` of its own would go without – none has. */
  const persister: QueryPersister<unknown, QueryKey> = async (queryFn, context, query) => {
    try {
      const data = await queryFn(context);
      if (!isStoredAnswer(data)) {
        waiting.delete(query);
        return data;
      }
      // Read after the answer came: an edit's answer may have been stored meanwhile.
      const held = query.state.data;
      waiting.add(query);
      return held === undefined ? data : held;
    } catch (error) {
      const account = currentAccount();
      if (isUnreachable(error)) {
        const held = query.state.data;
        if (held !== undefined) {
          // More of a list asked for: there is none, and asking on would never end.
          if (query.state.fetchMeta) throw error;
          waiting.add(query);
          return held;
        }
        const kept =
          account && isKeptRead(query) ? await keptRead(account, query.queryHash) : undefined;
        if (kept !== undefined) {
          waiting.add(query);
          return query.meta?.withWaiting?.(kept) ?? kept;
        }
      } else if (error instanceof ApiError && account) {
        // Signed out elsewhere: nothing of the account stays. Gone, or not one's to see any
        // more: not from this browser either.
        if (error.code === 'unauthorized') void forgetReads();
        else if (isGoneError(error)) void dropRead(account, query.queryHash);
      }
      throw error;
    }
  };

  let asking = false;
  const refresh = () => {
    if (asking) return;
    const predicate = (query: Query) => waiting.has(query);
    if (client().getQueryCache().findAll({ predicate }).length === 0) return;
    asking = true;
    void client()
      .invalidateQueries({ predicate })
      .finally(() => {
        asking = false;
      });
  };

  const changed = new Map<string, Query>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keep = () => {
    clearTimeout(timer);
    timer = undefined;
    // Whose they are is known once `/me` answered: until then they wait.
    const account = signedInAs();
    if (!account) return;
    for (const [hash, query] of changed) void keepRead(account, hash, query.state.data);
    changed.clear();
  };

  const watch = () => {
    client()
      .getQueryCache()
      .subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'success') return;
        const { query } = event;
        if (waiting.has(query)) return;
        if (!event.action.manual) refresh();
        if (!isKeptRead(query)) return;
        changed.set(query.queryHash, query);
        timer ??= setTimeout(keep, KEEP_AFTER_MS);
      });
    if (typeof window === 'undefined') return;
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pagehide', keep);
    whenIdle(() => void trimReads());
  };
  return { persister, watch };
}

export function createQueryClient(): QueryClient {
  const onError = signedOutHandler(() => client);
  const offline = keptForOffline(() => client);
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        // Client errors (403/404/…) are final; only retry network and server hiccups (and 408/429).
        retry: (failureCount, error) => failureCount < 2 && !isGoneError(error),
        persister: offline.persister,
        // Asked without a connection too: `persister` has an answer, or the page says there is
        // none – paused, it would wait without a word.
        networkMode: 'always',
        refetchOnReconnect: true,
      },
      // Tried without a connection too: it fails at once and says so. Paused, it would look done,
      // and be gone with the page. What can wait is kept (`lib/api/unsent.ts`).
      mutations: { networkMode: 'always' },
    },
  });
  offline.watch();
  watchUnsent(client);
  return client;
}
