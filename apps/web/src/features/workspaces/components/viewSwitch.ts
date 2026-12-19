import { useLayoutEffect } from 'react';

/*
 * Switching between views whose labels are the page's title (`ViewTitles`, the mailboxes'
 * `MailboxTabs`): the other view simply stands there, from the top – no motion (the user,
 * 2026-12-16: Cloud and Sender start without animations).
 */

/** Set by a click on another view, taken by the view that shows next (`useViewSwitchTop`). */
let switching = false;

/** TEMP until Cloud's `ScopeTabs` and `CalendarSourceTabs` stop passing it: no class any more. */
export const VIEW_TITLE_CLASS = '';

/** The other views' labels: as big as the open one, not bold and lighter. */
export const VIEW_LINK_CLASS = 'font-normal text-muted-foreground';

/** A click on another view's label: the view that shows next starts at the top. */
export function startViewSwitch() {
  switching = true;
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
