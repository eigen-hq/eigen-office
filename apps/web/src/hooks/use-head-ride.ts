import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { glideHead, TAB_LEAVES } from '@/components/motion';

/** What of the page shows: not a tab's picture going out, nor a calendar's page beside. */
const shown = (page: HTMLElement, what: string) =>
  [...page.querySelectorAll<HTMLElement>(what)].filter((part) => !part.closest('[inert]'));

/** Moved, not drawn anew: the browser forgets the focus and how far something in it was scrolled. */
function moveTo(place: HTMLElement, part: HTMLElement) {
  const focused = document.activeElement;
  const scrolled = [...part.querySelectorAll('*')]
    .filter((each) => each.scrollLeft)
    .map((each) => [each, each.scrollLeft] as const);
  place.prepend(part);
  for (const [each, left] of scrolled) each.scrollLeft = left;
  if (
    focused instanceof HTMLElement &&
    focused !== document.activeElement &&
    part.contains(focused)
  )
    focused.focus({ preventScroll: true });
}

/**
 * On a phone a page's title stands in the third row of its head, on its picture, while the list under
 * it is at its start, and in the first one, beside the page's buttons, once that is scrolled – so one
 * sees where one is (the user, 2026-12-26).
 *
 * The head stands in the list itself, over its first row, and sticks once its first two rows are out
 * (`data-head-host`, index.css): the browser moves both as one. Moved after the list by a script it was
 * up to 43px behind, by a CSS scroll timeline up to 5 (Safari 27, measured in its pictures).
 *
 * The page draws the head into `host`, one element for good. It lies in the list that shows
 * (`head-list`), else at `home`, which keeps its room over the list: without one, as a tab slides (its
 * page takes the list along), and over a calendar's pages, which are swiped sideways – there it is moved
 * by the list's `scrollTop`, under a finger by a scroll timeline (`data-head-mark`).
 *
 * `at`: the page's tab – the next one's list may stand elsewhere, the head glides there.
 */
export function useHeadRide(on: boolean, at: string) {
  const page = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLElement | null>(null);
  const [host] = useState(() => {
    const element = document.createElement('div');
    element.dataset.headHost = '';
    return element;
  });
  const turned = useRef(false);

  const measure = useCallback(() => {
    const head = host.firstElementChild;
    if (head instanceof HTMLElement)
      host
        .closest<HTMLElement>('[data-head-rides]')
        ?.style.setProperty('--head-height', `${head.offsetHeight}px`);
  }, [host]);
  // Before anything in the page reads its height.
  const home = useCallback(
    (element: HTMLElement | null) => {
      homeRef.current = element;
      element?.prepend(host);
      measure();
    },
    [host, measure],
  );

  useLayoutEffect(() => {
    turned.current = true;
  }, [at]);

  useLayoutEffect(() => {
    const root = page.current;
    const rest = homeRef.current;
    const head = host.firstElementChild;
    if (!root || !rest || !on || !(head instanceof HTMLElement)) return;
    const way = parseFloat(getComputedStyle(root).getPropertyValue('--head-way'));
    // Its way out of the list is the head's way up: as long whatever the list's length, by which Safari 27
    // took a timeline of the scrolling itself.
    const mark = document.createElement('div');
    mark.dataset.headMark = '';
    let list: HTMLElement | undefined;
    let gone = 0;
    let drawn = false;
    const scrolled = () => {
      // Past its ends (an iPhone's bounce) the list is at them.
      gone = Math.min(Math.max(list?.scrollTop ?? 0, 0), way);
    };
    const put = () => {
      const translate = gone ? `0px ${-gone}px` : '';
      const parts = shown(root, '.head-ride');
      if (host.parentElement === rest) parts.push(host);
      for (const part of parts)
        if (part.style.translate !== translate) part.style.translate = translate;
    };
    /** In the list exactly where it stood over it: that has other edges, a pixel more room above. */
    const fit = () => {
      const { parentElement } = host;
      if (!parentElement || parentElement === rest) return;
      const stood = rest.getBoundingClientRect();
      const stands = host.getBoundingClientRect();
      const up = Math.min(Math.max(parentElement.scrollTop, 0), way);
      head.style.left = `${stood.left - stands.left}px`;
      head.style.width = `${stood.width}px`;
      head.style.bottom = `${stands.top + up - stood.bottom}px`;
    };
    const goHome = () => {
      if (host.parentElement === rest) return;
      moveTo(rest, host);
      host.style.marginBottom = '';
      head.style.left = head.style.width = head.style.bottom = '';
    };
    const goInto = (place: HTMLElement) => {
      if (host.parentElement === place) return;
      moveTo(place, host);
      host.style.translate = '';
      const gap = parseFloat(getComputedStyle(place).rowGap);
      host.style.marginBottom = gap ? `${-gap}px` : '';
      fit();
    };
    // Other parts or another list in the page: before it is painted.
    const look = () => {
      const now = shown(root, '.head-list')[0];
      const was = gone;
      const other = now !== list || turned.current;
      turned.current = false;
      list = now;
      if (other) scrolled();
      const slides = !!root.querySelector('[data-tab-left]');
      const strip = !!now?.closest('[data-strip]');
      if (now && !strip && !slides) goInto(now);
      else goHome();
      const marked = now && strip && !slides ? now : null;
      if (marked !== mark.parentElement) {
        if (marked) {
          mark.style.marginBottom = `${-way - (parseFloat(getComputedStyle(marked).rowGap) || 0)}px`;
          marked.prepend(mark);
        } else mark.remove();
      }
      put();
      if (drawn && gone !== was) glideHead(root, gone - was);
    };
    // Its last picture is taken without the head, which stays.
    const onLeave = () => {
      scrolled();
      // The next tab may keep the list and not be in `at` (Post's folders).
      turned.current = true;
      goHome();
      mark.remove();
      put();
    };
    const onScroll = (event: Event) => {
      if (event.target !== list) return;
      scrolled();
      put();
    };
    measure();
    look();
    const frame = requestAnimationFrame(() => {
      drawn = true;
    });
    const changed = new MutationObserver(look);
    changed.observe(root, { childList: true, subtree: true, attributeFilter: ['inert'] });
    const sized = new ResizeObserver(() => {
      measure();
      fit();
    });
    sized.observe(head);
    sized.observe(rest);
    root.addEventListener(TAB_LEAVES, onLeave);
    root.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      changed.disconnect();
      sized.disconnect();
      root.removeEventListener(TAB_LEAVES, onLeave);
      root.removeEventListener('scroll', onScroll, { capture: true });
      gone = 0;
      mark.remove();
      goHome();
      put();
    };
  }, [host, measure, on]);

  return { page, home, host, measure };
}
