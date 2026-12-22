import { useEffect, useRef, useSyncExternalStore } from 'react';
import { parsePath, useLocation } from 'react-router';
import { CLOUD_DAY_PARAM } from '@/lib/routes';
import { createStoredStore } from '@/lib/storage';
import { PANEL_PARAMS } from './useKeptPanel';
import { openedFrom, openedFromState } from './useOpenedFrom';

/** The page one was last on in a place of the side bar. */
export interface LastPage {
  /** Its address with what it says of the page (the mailbox, the tab) – no panel beside it. */
  to: string;
  /** The overview it was opened from (`useOpenedFrom`): its path and lit row are as they were. */
  from: string | null;
}
type LastPages = Readonly<Record<string, LastPage>>;

/** What is of the moment, not of the page: a panel beside it, „Neu“'s page over it, a fresh note. */
const PASSING_PARAMS = [...PANEL_PARAMS, 'neu'];
/** A search over the page (`useBarSearch`) – `von` is a list's own choice without one. */
const SEARCH_PARAMS = ['suche', 'ort', 'von'];

function without(to: string, params: readonly string[]): string {
  const { pathname = '', search } = parsePath(to);
  const kept = new URLSearchParams(search);
  const passing = kept.has('suche') ? [...params, ...SEARCH_PARAMS] : params;
  for (const param of passing) kept.delete(param);
  return kept.size ? `${pathname}?${kept}` : pathname;
}

/**
 * By the place's route, which names the workspace and the app: Cloud and Sender each their own.
 * Kept in this browser; the calendar's day only until it is loaded anew – then it opens on today.
 */
const store = createStoredStore<LastPages>({
  key: 'slider.cloud.lastPages',
  parse: (value) => {
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, Partial<LastPage> | null>).flatMap(([route, page]) =>
        typeof page?.to === 'string' && page.to.startsWith('/w/')
          ? [
              [
                route,
                {
                  to: without(page.to, [CLOUD_DAY_PARAM]),
                  from: typeof page.from === 'string' ? page.from : null,
                },
              ],
            ]
          : [],
      ),
    );
  },
  fallback: {},
});

export const useLastPages = () => useSyncExternalStore(store.subscribe, store.getSnapshot);

/** The history state that goes with the way there. */
export const lastPageState = (page: LastPage) => openedFromState(page.from);

function put(route: string, page: LastPage | undefined) {
  const { [route]: was, ...others } = store.getSnapshot();
  if (was?.to === page?.to && was?.from === page?.from) return;
  store.set(page ? { ...others, [route]: page } : others);
}

/**
 * For the side bar: keeps the page open now as the last one of its place (`route`, the lit row;
 * `null`: in none). Where a page lies can come after it – the row of the page before stands a
 * moment longer, an agent's area comes with the agent –: once it lies elsewhere, the place it was
 * kept for gets back what it had.
 */
export function useKeepLastPage(route: string | null) {
  const { key, pathname, search, state } = useLocation();
  const to = without(pathname + search, PASSING_PARAMS);
  const from = openedFrom(state) ?? null;
  const kept = useRef<{ key: string; route: string; had: LastPage | undefined } | null>(null);
  useEffect(() => {
    const last = kept.current;
    const samePage = last?.key === key;
    if (samePage && last.route === route) return put(route, { to, from });
    if (samePage) put(last.route, last.had);
    kept.current = route ? { key, route, had: store.getSnapshot()[route] } : null;
    if (route) put(route, { to, from });
  }, [key, route, to, from]);
}
