import { useLayoutEffect, useRef, type RefObject } from 'react';
import { glideHead } from '@/components/motion';

/** What of the page shows: not a tab's picture going out, nor a calendar's page beside. */
const shown = (page: HTMLElement, what: string) =>
  [...page.querySelectorAll<HTMLElement>(what)].filter((part) => !part.closest('[inert]'));

/**
 * On a phone a page's title stands in the third row of its head, on its picture, while the list under
 * it is at its start, and in the first one, beside the page's buttons, once that is scrolled – so one
 * sees where one is (the user, 2026-12-26). It goes there with the finger, px by px, and nothing is laid
 * out anew on the way: a list that changed its height under a finger stopped scrolling on an iPhone.
 *
 * The list (`head-list`) reaches up behind the head as far as that will go (`head-room`, index.css) and
 * begins with as much room; what stands over it (`head-ride`) is put as much higher as the list is
 * scrolled. No list, or one that does not scroll: the head stays open. A chat opens at its end, the
 * title up. Not by a CSS scroll timeline: Safari 27 draws that by the length the list had at first, and
 * the head stopped on its way once more rows came.
 *
 * `at`: the page's tab – the next one's list may stand elsewhere, the head glides there.
 */
export function useHeadRide(page: RefObject<HTMLElement | null>, on: boolean, at: string) {
  const turned = useRef(false);
  useLayoutEffect(() => {
    turned.current = true;
  }, [at]);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || !on) return;
    const way = parseFloat(getComputedStyle(root).getPropertyValue('--head-way'));
    let list: HTMLElement | undefined;
    let gone = 0;
    let drawn = false;
    const put = () => {
      const translate = gone ? `0px ${-gone}px` : '';
      for (const part of shown(root, '.head-ride'))
        if (part.style.translate !== translate) part.style.translate = translate;
    };
    // Past its ends (an iPhone's bounce) the list is at them.
    const measure = () => {
      gone = Math.min(Math.max(list?.scrollTop ?? 0, 0), way);
    };
    // Other parts or another list in the page: before it is painted.
    const look = () => {
      const now = shown(root, '.head-list')[0];
      const was = gone;
      const other = now !== list || turned.current;
      turned.current = false;
      list = now;
      if (other) measure();
      put();
      if (drawn && gone !== was) glideHead(root, gone - was);
    };
    const onScroll = (event: Event) => {
      if (event.target !== list) return;
      measure();
      put();
    };
    look();
    const frame = requestAnimationFrame(() => {
      drawn = true;
    });
    const changed = new MutationObserver(look);
    changed.observe(root, { childList: true, subtree: true, attributeFilter: ['inert'] });
    root.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      changed.disconnect();
      root.removeEventListener('scroll', onScroll, { capture: true });
      gone = 0;
      put();
    };
  }, [page, on]);
}
