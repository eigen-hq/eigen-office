import { useLayoutEffect } from 'react';

/*
 * Switching between views whose labels are the page's title (`ViewTitles`, the mailboxes'
 * `MailboxTabs`): the other view simply stands there, from the top – no motion (the user,
 * 2026-12-16: Cloud and Sender start without animations).
 */

/** Set by a click on another view, taken by the view that shows next (`useViewSwitchTop`). */
let switching = false;

/** Every view's label in the title, open or not: the title's size, room for its bold. */
export const VIEW_TITLE_CLASS = 'view-label';

/** The other views' labels: as big as the open one, not bold and lighter. */
export const VIEW_LINK_CLASS = 'font-normal text-fg-subtle';

/** A click on another view's label: the view that shows next starts at the top. */
export function startViewSwitch() {
  switching = true;
}

/**
 * Clicks while a view transition still runs (Slider's): what moves is pictures over the page, and
 * the real things under them take no click (the browser's rule) – so the click lands on the
 * page's root. It ends the transition at once and goes on to what stands there now.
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
 * the switch, and the whole page dropped by that much. Before paint. `current`: the open view – a
 * page that stays mounted (the mailboxes) switches without mounting anew.
 */
export function useViewSwitchTop(current: string) {
  useLayoutEffect(() => {
    if (!switching) return;
    switching = false;
    window.scrollTo(0, 0);
  }, [current]);
}
