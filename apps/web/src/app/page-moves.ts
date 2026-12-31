import { parsePath, type Location, type To } from 'react-router';
import { isTextTarget } from '@/lib/dom';
import { historyIndex } from '@/lib/history';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { takePressed } from '@/lib/next-move';
import { isApplePlatform } from '@/lib/platform';
import { motionMs } from '@/lib/preferences/motion-ms';
import { ALL_SCOPE, SCOPE_PARAM, WORKSPACE_SCOPE } from '@/lib/routes';
import type { router as appRouter } from './router';

/*
 * On a phone every page fills the screen, so going from one to the next moves the pages themselves,
 * as its own apps do (the user, 2026-12-23: „als ob die volle E-Mail einfach rechts von der Liste
 * ist“): deeper, the next one comes over from the right; back, the page goes off to the right again;
 * a new mail comes up from below. The bar's places change at once, as tabs do. The browser's view
 * transition moves two pictures of the pages (index.css, „Seiten schieben“) – the page left is not
 * kept alive for it, it would read the next one's address. Which way is a matter of what lies in
 * what, not of the history: the button back is a step forward there.
 *
 * On every device a call goes from its place in the head to its own page and back (`callMoves`; the
 * user, 2026-12-31): its pictures and buttons grow into their new places, the rest fades over.
 */

type PageMove = 'forward' | 'back' | 'up' | 'down' | 'call';

interface Page {
  /** The bar's place it lies in – unknown: a folder or a page can lie in several. */
  place: string | null;
  /** 0 a place itself, 1 what opens from it, 2 what opens from that. */
  level: number;
  /** The same: another view of one page (an area's tabs). */
  unit: string;
  /** Over what one was on: a new mail. */
  asks: boolean;
  /** What it makes opens in its place: a new group – itself opened as a mail is (the user, 2026-12-26). */
  makes: boolean;
}

/** An area opened as a folder in „Dateien“ (`?von=`): a page of its own at the same path. */
function areaIn({ pathname, search }: Pick<Location, 'pathname' | 'search'>): string | null {
  if (!pathname.endsWith('/dateien/meine')) return null;
  const scope = new URLSearchParams(search).get(SCOPE_PARAM);
  return scope === ALL_SCOPE || scope === WORKSPACE_SCOPE ? null : scope;
}

/** Which page an address opens: two of them with the same one are the same page. */
function addressOf(location: Pick<Location, 'pathname' | 'search'>): string {
  const area = areaIn(location);
  return area ? `${location.pathname}?${area}` : location.pathname;
}

function pageOf(location: Pick<Location, 'pathname' | 'search'>): Page {
  const { pathname } = location;
  const [kind = '', id, more, inside] = pathname.split('/dateien')[1]?.split('/').slice(1) ?? [];
  const asks = kind === 'mail' && id === 'neu';
  const makes = kind === 'team' && id === 'neu';
  const page = (place: string | null, level: number, unit = pathname): Page => ({
    place,
    level,
    unit,
    asks,
    makes,
  });
  if (areaIn(location)) return page(kind, 1, addressOf(location));
  if (!id) return page(kind, 0);
  // A note open in an area's „Notizen“: deeper than its tabs.
  if (kind === 'bereich' && more === 'notizen' && inside)
    return page('bereiche', 2, `seite/${inside}`);
  if (kind === 'bereich') return page('bereiche', 1, `bereich/${id}`);
  if (kind === 'chat') return page('team', 1);
  // One's own page is passed on to „Notizen“ (`PagePage`): the same one.
  if (kind === 'seite') return page(null, 2, `seite/${id}`);
  if (kind === 'notizen') return page(kind, 1, `seite/${id}`);
  if (kind === 'ordner') return page(null, 2);
  return page(kind, more ? 2 : 1);
}

function moveBetween(
  from: Page,
  to: Page,
  how: { pressed: ReturnType<typeof takePressed>; replace: boolean; steps: number },
): PageMove | null {
  // The bar's places are tabs: also the last page of one, which it opens (`useLastPages`).
  if (how.pressed === 'tab' && !(to.level === 0 && from.place === to.place)) return null;
  if (from.asks !== to.asks) return to.asks ? 'up' : 'down';
  if (from.unit === to.unit) return null;
  if (how.pressed === 'back') return 'back';
  // The phone's own back (or forward): by the level, among equals by the history.
  if (how.steps !== 0) {
    if (from.level !== to.level) return to.level > from.level ? 'forward' : 'back';
    return to.level === 0 ? null : how.steps < 0 ? 'back' : 'forward';
  }
  // The place one is in leads back to its start.
  if (to.level === 0) return from.level > 0 && from.place === to.place ? 'back' : null;
  if (to.level < from.level) return 'back';
  // The next mail in the place of the one ticked off, a redirect.
  return how.replace && !from.makes ? null : 'forward';
}

/** A call's own page (`CallPage`), one below its conversation. */
const CALL_PAGE = /\/anruf\/?$/;

/** Into a call's page – from wherever it stood small –, back out of it, or up to its conversation. */
function callMoves(from: string, to: string, back = false): boolean {
  if (CALL_PAGE.test(from) === CALL_PAGE.test(to)) return false;
  return CALL_PAGE.test(to) || back || to.startsWith(from.replace(CALL_PAGE, '/'));
}

type Way = { currentLocation: Location; nextLocation: Location };

const mayMove = () =>
  'startViewTransition' in document &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const moves = () => mayMove() && window.matchMedia(NARROW_QUERY).matches;

const runningMove = () =>
  (document as Document & { activeViewTransition?: ViewTransition | null }).activeViewTransition;

/**
 * A field focused as its page comes: only once that stands. Android's keyboard makes the window
 * smaller, and the browser drops the movement then. Not on an iPhone: its keyboard lies over the page,
 * and focused later than the tap it would not open at all.
 */
function focusAfterMoves() {
  if (isApplePlatform()) return;
  let waiting: HTMLElement | null = null;
  document.addEventListener(
    'focusin',
    ({ target }) => {
      const run = runningMove();
      if (!run || !(target instanceof HTMLElement) || !isTextTarget(target)) return;
      const first = !waiting;
      waiting = target;
      target.blur();
      if (!first) return;
      void run.finished.finally(() => {
        const field = waiting;
        waiting = null;
        field?.focus();
      });
    },
    true,
  );
}

/**
 * How far down each page stood when it was left, by its address: its scrolled parts by their classes, and
 * which of those alike (a board's columns).
 */
type Left = { part: string; nth: number; top: number };
const leftAt = new Map<string, Left[]>();
const SCROLLERS = '[class*="overflow-y-auto"], [class*="overflow-auto"]';
/** A long list's height is there some frames after its page. */
const FRAMES_TO_WAIT = 20;

const partsLike = (part: string) =>
  [...document.querySelectorAll(SCROLLERS)].filter((one) => one.className === part);

function keepScroll(path: string) {
  const parts = [...document.querySelectorAll(SCROLLERS)].filter((part) => part.scrollTop > 0);
  leftAt.set(
    path,
    parts.map((part) => ({
      part: part.className,
      nth: partsLike(part.className).indexOf(part),
      top: part.scrollTop,
    })),
  );
}

/** Back on it, the page stands where it was left: it lay beside the one gone all along. */
function restoreScroll(path: string, left = leftAt.get(path) ?? [], frames = FRAMES_TO_WAIT) {
  const missing = left.filter(({ part, nth, top }) => {
    const box = partsLike(part)[nth];
    if (!box || box.scrollHeight - box.clientHeight < top - 1) return true;
    box.scrollTop = top;
    return false;
  });
  if (missing.length > 0 && frames > 0 && addressOf(window.location) === path)
    requestAnimationFrame(() => restoreScroll(path, missing, frames - 1));
}

export function installPageMoves(router: typeof appRouter) {
  focusAfterMoves();
  const root = document.documentElement;
  let here = pageOf(router.state.location);
  let left = router.state.location;
  let at = left.key;
  let index = historyIndex();
  let next: PageMove | null = null;
  // An iPhone's swipe from the edge, Android's back gesture: the phone moved the page already.
  let moved = false;
  window.addEventListener('popstate', (event) => (moved = event.hasUAVisualTransition), true);

  const go = router.navigate.bind(router) as (
    to: To | number | null,
    options?: object,
  ) => Promise<void>;
  router.navigate = ((to: To | number | null, options?: { replace?: boolean }) => {
    const pressed = takePressed();
    next = null;
    if (typeof to === 'number') return go(to);
    const path = typeof to === 'string' ? parsePath(to) : to;
    if (path?.pathname?.startsWith('/') || (path?.search && !path.pathname)) {
      const { location } = router.state;
      const pathname = path.pathname ?? location.pathname;
      const target = pageOf({ pathname, search: path.search ?? '' });
      // Hung up, its page is empty and passed on: nothing to move from.
      if (mayMove() && !options?.replace && callMoves(location.pathname, pathname)) next = 'call';
      else if (moves())
        next = moveBetween(here, target, { pressed, replace: !!options?.replace, steps: 0 });
    }
    return go(to, options);
  }) as typeof router.navigate;

  // Before the page is drawn anew: the pictures' styles go by it.
  let arrival: {
    state: unknown;
    how: { flushSync?: true; viewTransitionOpts?: Way };
    returns: boolean;
  } | null = null;
  router.subscribe((state) => {
    const { location, historyAction } = state;
    if (location.key === at) return;
    const to = pageOf(location);
    const elsewhere = addressOf(location) !== addressOf(left);
    if (historyAction === 'POP') {
      const steps = historyIndex() - index;
      if (moved) next = null;
      else if (mayMove() && callMoves(left.pathname, location.pathname, true)) next = 'call';
      else next = moves() ? moveBetween(here, to, { pressed: null, replace: false, steps }) : null;
    }
    const narrow = window.matchMedia(NARROW_QUERY).matches && elsewhere;
    if (narrow) keepScroll(addressOf(left));
    // A page that writes itself into its own entry as it comes (`useOpenedFrom`) or passes one on (an
    // area without a chat) goes nowhere: the movement to it runs just then, and without its direction
    // it stood still until its time was over.
    if (next || historyAction !== 'REPLACE') root.dataset.pageMove = next ?? 'none';
    root.toggleAttribute('data-under-sheet', !!document.querySelector('[data-cloud-panel]'));
    root.style.setProperty('--page-move-ms', `${motionMs()}ms`);
    arrival = {
      state,
      how: {
        viewTransitionOpts: next ? { currentLocation: left, nextLocation: location } : undefined,
        // Moved by the phone already: at once, or the page left shows again for a moment.
        ...((next || moved) && { flushSync: true }),
      },
      returns: narrow && (next === 'back' || next === 'down' || historyAction === 'POP'),
    };
    here = to;
    left = location;
    at = location.key;
    index = historyIndex();
    next = null;
    moved = false;
  });

  // Whether the pages move is decided above alone – the router would on its own when going back, also
  // after a phone's gesture.
  const subscribe = router.subscribe.bind(router);
  router.subscribe = (draw) =>
    subscribe((state, how) => {
      if (arrival?.state !== state) return draw(state, how);
      draw(state, { ...how, ...arrival.how });
      if (!arrival.returns) return;
      const restore = () => restoreScroll(addressOf(state.location));
      // As soon as the page is there, before it shows.
      const run = runningMove();
      if (run) void run.updateCallbackDone.then(restore);
      // Safari before 26.2 does not say so: the next frame is still the page left, for its picture.
      else if (arrival.how.viewTransitionOpts)
        requestAnimationFrame(() => requestAnimationFrame(restore));
      else requestAnimationFrame(restore);
    });
}
