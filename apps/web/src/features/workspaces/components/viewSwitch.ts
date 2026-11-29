import type { Query, QueryClient } from '@tanstack/react-query';
import { useLayoutEffect } from 'react';

/*
 * Switching between views whose labels are the page's title (`ViewTitles`, the mailboxes'
 * `MailboxTabs`): the labels morph into each other, the page crossfades (`styles/index.css`).
 */

/**
 * A click that never turns into a view transition (the page refused, an error): its
 * `data-transition` goes after this. One that does keeps it until its transition is finished
 * (`installViewSwitchWait`) – a fixed time was cut short by a first visit's wait and lazy page.
 */
const SWITCH_FALLBACK_MS = 4000;
/**
 * Longest the switch waits for the other view's first data before it plays – meanwhile the old
 * view stands still, so a slow answer only shows the rest of it arriving after the crossfade.
 */
const FIRST_DATA_MS = 500;

/** Set by a click on another view, taken by the view that shows next (`useViewSwitchTop`). */
let switching = false;
/** Clicks on other views so far: a transition only clears what no later click has set again. */
let switchClicks = 0;
/** Clears `data-transition` after a click that led nowhere (`SWITCH_FALLBACK_MS`). */
let transitionReset: ReturnType<typeof setTimeout> | undefined;

/** The other views' labels: smaller and lighter than the open one, ink on hover. */
export const VIEW_LINK_CLASS =
  'text-xl font-medium text-fg-subtle transition-colors duration-200 hover:text-fg';

/**
 * A click on another view's label (a `Link` with `viewTransition`): the labels morph and the
 * page crossfades (`styles/index.css`) instead of the import stage's transition. Also the
 * mailboxes' (`MailboxTabs`), with their own names.
 */
export function startViewSwitch() {
  switching = true;
  switchClicks += 1;
  // Picks the light switch transition instead of the import stage's (index.css).
  const root = document.documentElement;
  root.dataset.transition = 'workspace-view';
  // An earlier click's timer would clear it in the middle of this switch: the page
  // then fell back to the import stage's blur and the header to the crossfade.
  clearTimeout(transitionReset);
  transitionReset = setTimeout(() => delete root.dataset.transition, SWITCH_FALLBACK_MS);
}

/**
 * A view opened for the first time – nothing of it read yet – showed its empty, loading state in
 * the switch's new picture, and its content popped in after the crossfade; a second visit, read
 * from the cache, morphed fine. So a switch's transition (React Router starts it) waits after
 * its update until the queries the new view started have their first answer – and the ones those
 * answers start in turn – at most `FIRST_DATA_MS`. Every row of views at once: the workspace's,
 * an area's, „Seiten“' places, the calendars, the mailboxes, a chat's.
 */
export function installViewSwitchWait(client: QueryClient) {
  if (typeof document.startViewTransition !== 'function') return;
  const start = document.startViewTransition.bind(document);
  const root = document.documentElement;
  document.startViewTransition = ((update?: ViewTransitionUpdateCallback) => {
    if (root.dataset.transition !== 'workspace-view' || typeof update !== 'function') {
      return start(update);
    }
    clearTimeout(transitionReset);
    const clicks = switchClicks;
    const before = new Set(firstLoads(client));
    let skipped = false;
    const transition = start(async () => {
      await update();
      await firstAnswers(client, before, () => skipped);
    });
    // Skipped (another click, one on a moving picture): nothing to wait for any more.
    transition.ready.catch(() => (skipped = true));
    void transition.finished.finally(() => {
      if (switchClicks === clicks && root.dataset.transition === 'workspace-view') {
        delete root.dataset.transition;
      }
    });
    return transition;
  }) as typeof document.startViewTransition;
}

/** Queries on the page still waiting for their first answer. */
function firstLoads(client: QueryClient): Query[] {
  return client.getQueryCache().findAll({
    predicate: (query) =>
      query.state.status === 'pending' &&
      query.state.fetchStatus === 'fetching' &&
      query.getObserversCount() > 0,
  });
}

/**
 * Until none the new view started waits for its first answer – a few quiet turns in a row, as an
 * answer reaches React a turn later (`notifyManager`) and may start the next query (a place's
 * pages, then its Startseite).
 */
async function firstAnswers(client: QueryClient, before: Set<Query>, skipped: () => boolean) {
  const end = performance.now() + FIRST_DATA_MS;
  let quiet = 0;
  while (quiet < 3 && !skipped() && performance.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const loading = firstLoads(client).some((query) => !before.has(query));
    quiet = loading ? 0 : quiet + 1;
  }
}

/**
 * Clicks while a view transition still runs – a switch of views or mailboxes, a folder's files
 * flying in: what moves is pictures over the page, and the real things under them take no click
 * (the browser's rule) – so the click lands on the page's root. It ends the transition at once
 * and goes on to what stands there now: the next view, mailbox or folder opens without waiting.
 */
export function installClickThrough() {
  document.addEventListener('click', clickThrough);
}

function clickThrough(event: MouseEvent) {
  if (event.target !== document.documentElement) return;
  const transition = (document as Document & { activeViewTransition?: ViewTransition | null })
    .activeViewTransition;
  if (!transition) return;
  const { clientX: x, clientY: y } = event;
  transition.skipTransition();
  void transition.finished.finally(() =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('a[href], button')?.click(),
  );
}

/**
 * The other view starts at the top. Without this it kept the scroll offset (a trackpad nudge
 * of 1px is enough): on a view too short to scroll, Safari only clamps it to 0 a moment after
 * the switch, and the whole page dropped by that much. Before paint – and inside the view
 * transition's update, so its new snapshot already shows the page at the top. `current`: the
 * open view – a page that stays mounted (the mailboxes) switches without mounting anew.
 */
export function useViewSwitchTop(current: string) {
  useLayoutEffect(() => {
    if (!switching) return;
    switching = false;
    window.scrollTo(0, 0);
  }, [current]);
}
