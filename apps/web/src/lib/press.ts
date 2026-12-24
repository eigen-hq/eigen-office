/*
 * A finger's press and what ends it – for the menu of a held row (`hooks/use-row-menu`) and the
 * swipes (`components/motion.tsx`).
 */

/** Finger travel (px) that turns a press into a scroll. */
export const LONG_PRESS_SLOP = 10;

/**
 * The finger that opened the menu lifts: iOS clicks what lies under it by then, the row or what has
 * just opened over it. None of that counts, till the next touch or key.
 */
export function dropClick() {
  const till = new AbortController();
  const options = { capture: true, signal: till.signal };
  const drop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  for (const type of ['mousedown', 'mouseup', 'click'])
    window.addEventListener(type, drop, options);
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, () => till.abort(), options);
}

/**
 * The press going on ends without a click – what is under the finger is swiped, not pressed: React
 * Aria's by a `pointercancel` (its `useLongPress`'s way), a held row's menu with it. By no finger's
 * number: Motion, following the real one, leaves it alone.
 */
export function cancelPress(target: EventTarget) {
  target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: -1 }));
  dropClick();
}

/** The touch just begun on `target` presses nothing: let go, it opens no row. */
export function dropPress(target: EventTarget) {
  const till = new AbortController();
  const options = { capture: true, signal: till.signal };
  const lifted = (event: Event) => {
    till.abort();
    // Before React Aria hears of it.
    if (event.type === 'pointerup') cancelPress(target);
  };
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, lifted, options);
}

/** A list scrolled this short a time (ms) before a touch was still gliding: the touch stops it. */
const GLIDING_MS = 100;

/** The last box that scrolled, and when. */
let scrolled: { box: Node; at: number } | null = null;
if (typeof document !== 'undefined')
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target instanceof Node) scrolled = { box: event.target, at: event.timeStamp };
    },
    { capture: true, passive: true },
  );

/**
 * Whether this touch stops a list gliding on under it: it is the list's then, no press on the row
 * that happens to pass – as on Android (`ScrollView.onInterceptTouchEvent`: a touch during a fling
 * is a drag from the start, the row never hears of it).
 */
export const stopsGliding = (touch: { target: EventTarget; timeStamp: number }) =>
  scrolled !== null &&
  touch.timeStamp - scrolled.at < GLIDING_MS &&
  scrolled.box.contains(touch.target as Node);
