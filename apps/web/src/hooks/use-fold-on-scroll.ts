import { useEffect, useState } from 'react';
import { useMotionMs } from '@/lib/preferences/motion-ms';

/** How far a finger's way goes back up before it counts (px): no trembling on the spot. */
const WAY_MIN = 24;

/** How many times „Animationsdauer“ the bar waits before it folds (the user, 2026-12-24). */
const WAIT_TIMES = 5;

/** A list that scrolls by less than this neither folds nor opens it. */
const ROOM_MIN = 80;

/**
 * Whether what floats over the page is folded (the user, 2026-12-24): a moment after a page is
 * chosen (`fold`, or another page: `at`), and it stays so. The moment is five times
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
 *
 * `held`: it stays as it is meanwhile, and waits anew after – something stands on it.
 */
export function useFoldOnScroll(at: string, atFirst: boolean, held = false) {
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
    if (!waiting || held) return;
    let timer = 0;
    let pressed = false;
    const start = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setFolded(true);
        setWaiting(null);
      }, wait);
    };
    const onDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-slot="bottom-nav"]'))
        return;
      pressed = true;
      window.clearTimeout(timer);
    };
    const onLift = () => {
      if (!pressed) return;
      pressed = false;
      start();
    };
    start();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onLift, true);
    document.addEventListener('pointercancel', onLift, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onLift, true);
      document.removeEventListener('pointercancel', onLift, true);
    };
  }, [waiting, wait, held]);
  useEffect(() => {
    if (held || (!byScroll && !waiting)) return;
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
  }, [byScroll, waiting, held]);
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
