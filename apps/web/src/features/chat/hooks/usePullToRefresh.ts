import { useEffect, useRef, useState, type RefObject } from 'react';

/** How far it is pulled (px) until letting go fetches. */
export const PULL_AT = 64;
/** It follows the finger at half its way, up to this far. */
const PULL_MAX = 96;

/**
 * Pulled down at the top of a scroll box, it fetches (`onPull`), as a phone's mail program: by
 * touch only – the box moves with the finger, let go far enough, it fetches. Not by wheel or
 * trackpad (the user, 2026-12-17): on a desktop the refresh button does it.
 * `pull`: how far it is pulled now, for the sign above the list. Touch moves are listened for
 * from the start, not passive: Safari moves the page otherwise.
 */
export function usePullToRefresh(
  ref: RefObject<HTMLElement | null>,
  onPull: () => void,
  enabled = true,
) {
  const [pull, setPull] = useState(0);
  const onPullRef = useRef(onPull);
  useEffect(() => {
    onPullRef.current = onPull;
  });
  useEffect(() => {
    const box = ref.current;
    if (!box || !enabled) return;
    let startY: number | null = null;
    let startX = 0;
    let pulled = 0;
    const set = (next: number) => {
      pulled = next;
      setPull(next);
    };
    const onTouchStart = (event: TouchEvent) => {
      startX = event.touches[0]!.clientX;
      startY = box.scrollTop <= 0 && event.touches.length === 1 ? event.touches[0]!.clientY : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (startY === null) return;
      const way = event.touches[0]!.clientY - startY;
      // More sideways than down: a row's swipe (`useRowSwipe`), not a pull.
      if (!pulled && Math.abs(event.touches[0]!.clientX - startX) > Math.abs(way)) {
        startY = null;
        return;
      }
      if (way <= 0 || box.scrollTop > 0) {
        if (pulled) set(0);
        if (way < 0) startY = null;
        return;
      }
      event.preventDefault();
      set(Math.min(way / 2, PULL_MAX));
    };
    const onTouchEnd = () => {
      if (startY !== null && pulled >= PULL_AT) onPullRef.current();
      startY = null;
      if (pulled) set(0);
    };
    box.addEventListener('touchstart', onTouchStart, { passive: true });
    box.addEventListener('touchmove', onTouchMove, { passive: false });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('touchcancel', onTouchEnd);
    return () => {
      box.removeEventListener('touchstart', onTouchStart);
      box.removeEventListener('touchmove', onTouchMove);
      box.removeEventListener('touchend', onTouchEnd);
      box.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [ref, enabled]);
  return pull;
}
