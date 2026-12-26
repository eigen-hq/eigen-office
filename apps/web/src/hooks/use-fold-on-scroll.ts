import { useEffect, useState } from 'react';
import { useMotionMs } from '@/lib/preferences/motion-ms';

/** How far a finger's way goes back up before it counts (px): no trembling on the spot. */
const WAY_MIN = 24;

/** How many times „Animationsdauer“ the bar waits before it folds (the user, 2026-12-24; ten since 2026-12-26). */
const WAIT_TIMES = 10;

const BAR = '[data-slot="bottom-nav"]';

/** A list that scrolls by less than this neither folds nor opens it. */
const ROOM_MIN = 80;

/**
 * Whether what floats over the page is folded (the user, 2026-12-24): a moment after a page is
 * chosen (`fold`, or another page: `at`), and it stays so. The moment is ten times
 * the „Animationsdauer“ set, counted anew with each page: one can go through the places
 * without the bar folding under the thumb – nor does it while a finger is on it: a place opens as
 * that lifts, so the wait stands still till then. Scrolling ends the wait: it folds with the first
 * step (the user, 2026-12-24). Loaded, a page counts as chosen, and opened by hand (`unfold`) it
 * waits as long: what one does on the page is seen only with the bar folded (the user, 2026-12-25),
 * and a short page has nothing to scroll. Opened by hand it goes by the scrolling from then on, as an
 * iPhone's own bar since iOS 26: folded on the way down any list of the page, open again on the way
 * back up and at the top. Every page scrolls in boxes of its
 * own, so it listens at the document; what lies over the page (panels, menus) is not in
 * `[data-cloud-page]`.
 *
 * Only since a finger or a wheel was on the page: a list put where it was, or a chat going to its
 * newest message, scrolls by itself.
 *
 * `atFirst`: loaded on a page deeper than a place (a reload in an open mail), it starts folded, as it
 * was there before (the user, 2026-12-25).
 */
export function useFoldOnScroll(at: string, atFirst: boolean) {
  const [folded, setFolded] = useState(atFirst);
  const [byScroll, setByScroll] = useState(false);
  // Open, about to fold: a new object each time, so the wait starts anew.
  const [waiting, setWaiting] = useState<object | null>(atFirst ? null : {});
  const wait = WAIT_TIMES * useMotionMs();
  const [was, setWas] = useState(at);
  const foldSoon = () => {
    setWaiting({});
    setByScroll(false);
  };
  if (was !== at) {
    setWas(at);
    foldSoon();
  }
  useEffect(() => {
    if (!waiting) return;
    let timer = 0;
    let held = false;
    const start = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setFolded(true);
        setWaiting(null);
      }, wait);
    };
    const onDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(BAR)) return;
      held = true;
      window.clearTimeout(timer);
    };
    const onLift = () => {
      if (!held) return;
      held = false;
      start();
    };
    // Its places gliding on after a swipe: only once they stand.
    const onGlide = (event: Event) => {
      if (!held && event.target instanceof Element && event.target.closest(BAR)) start();
    };
    start();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onLift, true);
    // Not `pointercancel`: that comes as a swipe through the places begins, the finger still down.
    document.addEventListener('touchend', onLift, true);
    document.addEventListener('touchcancel', onLift, true);
    document.addEventListener('scroll', onGlide, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onLift, true);
      document.removeEventListener('touchend', onLift, true);
      document.removeEventListener('touchcancel', onLift, true);
      document.removeEventListener('scroll', onGlide, true);
    };
  }, [waiting, wait]);
  useEffect(() => {
    if (!byScroll && !waiting) return;
    const tops = new WeakMap<Element, number>();
    let byHand = false;
    let way = 0;
    const hand = (event: Event) => {
      byHand = true;
      // Where the boxes under it stand before they move.
      for (let box = event.target; box instanceof Element; box = box.parentElement)
        if (!tops.has(box)) tops.set(box, box.scrollTop);
    };
    const onScroll = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLElement) || !box.closest('[data-cloud-page]')) return;
      const room = box.scrollHeight - box.clientHeight;
      // Past its ends (an iPhone's bounce) it is at them.
      const top = Math.min(Math.max(box.scrollTop, 0), room);
      const before = tops.get(box);
      tops.set(box, top);
      if (before === undefined || top === before || !byHand) return;
      // Over the keyboard there is no bar, and its coming and going scrolls the lists.
      if ('keyboard' in document.documentElement.dataset) return;
      if (waiting) {
        setFolded(true);
        setWaiting(null);
        return;
      }
      const step = top - before;
      way = Math.sign(step) === Math.sign(way) ? way + step : step;
      if (room <= ROOM_MIN) return;
      if (top === 0 || way < -WAY_MIN) setFolded(false);
      else if (way > 0) setFolded(true);
    };
    const listen = { capture: true, passive: true };
    document.addEventListener('touchstart', hand, listen);
    document.addEventListener('wheel', hand, listen);
    document.addEventListener('scroll', onScroll, listen);
    return () => {
      document.removeEventListener('touchstart', hand, listen);
      document.removeEventListener('wheel', hand, listen);
      document.removeEventListener('scroll', onScroll, listen);
    };
  }, [byScroll, waiting]);
  return {
    folded,
    fold: foldSoon,
    unfold: () => {
      setWaiting({});
      setFolded(false);
      setByScroll(true);
    },
  };
}
