import { useLayoutEffect, useRef, type RefObject } from 'react';
import { glideHead } from '@/components/motion';

/** The browser moves the head by itself (Safari from 26, Chrome); else each scroll tells it. */
const BY_ITSELF = CSS.supports('animation-timeline: --head-list');

/** The page's list that is shown: not a tab's picture going out, nor a calendar's page beside. */
const shownList = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('.head-list')].find((list) => !list.closest('[inert]')) ??
  null;

/**
 * On a phone a page's title stands in the third row of its head, on its picture, while the list under
 * it is at its start, and in the first one, beside the page's buttons, once that is scrolled – so one
 * sees where one is (the user, 2026-12-26). It goes there with the finger, px by px, and nothing is laid
 * out anew on the way: a list that changed its height under a finger stopped scrolling on an iPhone.
 *
 * The list reaches up behind the head as far as that will go (`head-room`, index.css) and begins with
 * as much room; what stands over it (`head-ride`) is moved by the list's own scrolling. Here only: which
 * list that is (`head-list`) – none, or one that does not scroll: the head stays open. A chat opens at
 * its end, the title up.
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
    let live: HTMLElement | null = null;
    let gone = 0;
    let drawn = false;
    const goneNow = () => {
      const way = parseFloat(getComputedStyle(root).getPropertyValue('--head-way'));
      return Math.min(Math.max(live?.scrollTop ?? 0, 0), way);
    };
    const tell = (next: number) => {
      gone = next;
      if (!BY_ITSELF) root.style.setProperty('--head-gone', `${next}px`);
    };
    const pick = () => {
      const next = shownList(root);
      const other = next !== live || turned.current;
      turned.current = false;
      if (next !== live) {
        live?.removeAttribute('data-head-live');
        next?.setAttribute('data-head-live', '');
        live = next;
      }
      if (!other) return;
      const was = gone;
      tell(goneNow());
      if (drawn && gone !== was) glideHead(root, gone - was);
    };
    const onScroll = (event: Event) => {
      if (event.target === live) tell(goneNow());
    };
    pick();
    const frame = requestAnimationFrame(() => {
      drawn = true;
    });
    const changed = new MutationObserver(pick);
    changed.observe(root, { childList: true, subtree: true, attributeFilter: ['inert'] });
    root.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      changed.disconnect();
      root.removeEventListener('scroll', onScroll, { capture: true });
      live?.removeAttribute('data-head-live');
      root.style.removeProperty('--head-gone');
    };
  }, [page, on]);
}
