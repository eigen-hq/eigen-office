/*
 * A finger's press and what ends it – for the menu of a held row (`hooks/use-row-menu`) and the
 * swipes (`components/motion.tsx`).
 */

/** Finger travel (px) that turns a press into a scroll. */
export const LONG_PRESS_SLOP = 10;

/** The phone's own tick (ms) as a hold counts – Android; an iPhone lets no web page have it. */
const TICK_MS = 20;
export const tick = () => navigator.vibrate?.(TICK_MS);
/** A lighter one, for each step of what a finger scrolls through. */
const STEP_TICK_MS = 10;
export const stepTick = () => navigator.vibrate?.(STEP_TICK_MS);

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

/** The click a mouse makes where a drag ends (on a link or an item under it): not made. */
export function swallowClick() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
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

/**
 * The touch just begun on `target` presses nothing: it opens no row, let go or held (React Aria's
 * own long press picks one). Once React Aria has heard of it, so its press is there to end.
 */
export function dropPress(target: EventTarget) {
  window.setTimeout(() => cancelPress(target));
}

/**
 * Where `element` stands at rest: from its middle – held, it has gone down and is still springing back
 * up (`holdDown`'s `scale`). On whole px, so all that goes with it stands on the same ones.
 *
 * With `data-lift-room` (px; a message, that has no ground of its own) as the card it is lifted on:
 * so much larger all around, and moved inwards where it would stick out of its list. `aside`: how far
 * it moves for that.
 */
export function atRest(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect();
  const own = {
    x: Math.round(left + (width - element.offsetWidth) / 2),
    y: Math.round(top + (height - element.offsetHeight) / 2),
    width: element.offsetWidth,
    height: element.offsetHeight,
    aside: 0,
  };
  const room = Number(element.dataset.liftRoom ?? 0);
  if (!room) return own;
  const list = scrollerOf(element)?.getBoundingClientRect();
  const from = list?.left ?? 0;
  const to = list?.right ?? window.innerWidth;
  const beside = Math.max(0, Math.min(room, (to - from - own.width) / 2));
  const wide = own.width + 2 * beside;
  const x = Math.max(from, Math.min(to - wide, own.x - beside));
  return {
    x,
    y: own.y - room,
    width: wide,
    height: own.height + 2 * room,
    aside: x + beside - own.x,
  };
}

/**
 * What can be seen of `element` in the boxes that scroll around it, as they stand each time it is
 * asked: a row half under its page's head only its lower half. A card's room (`atRest`) counts over
 * the box's edge too, else the first message in it would have none above.
 */
export function seenOf(element: HTMLElement) {
  const boxes: Element[] = [];
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement)
    if (getComputedStyle(box).overflowY !== 'visible') boxes.push(box);
  const room = Number(element.dataset.liftRoom ?? 0);
  return () => {
    const { x, y, width, height } = atRest(element);
    let [left, top, right, bottom] = [x, y, x + width, y + height];
    for (const box of boxes) {
      const around = box.getBoundingClientRect();
      left = Math.max(left, around.left);
      top = Math.max(top, around.top - room);
      right = Math.min(right, around.right);
      bottom = Math.min(bottom, around.bottom + room);
    }
    return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  };
}

/** The box that scrolls `element` up and down. */
export function scrollerOf(element: HTMLElement) {
  for (let box = element.parentElement; box; box = box.parentElement)
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  return null;
}

/** The box around `element` that scrolls and holds more than it shows. */
export function overflowingBoxOf(element: HTMLElement) {
  for (let box = scrollerOf(element); box; box = scrollerOf(box))
    if (box.scrollHeight > box.clientHeight) return box;
  return null;
}

/** A list scrolled this short a time (ms) before is still gliding: a touch now stops it. */
const GLIDING_MS = 100;
/** A pause this long (ms) in what scrolls is no hitch any more (Safari before 26.2: no `scrollend`). */
const HITCH_MS = 300;

/** The box a finger last scrolled, and when – its gliding on after it counts too. */
let scrolled: { box: Node; at: number } | null = null;
/** A finger is down and scrolls: the browser has taken its press for that (`pointercancel`). */
let panning = false;

/**
 * Whether a finger scrolls that box, or has thrown it. Not what the app scrolls itself: messages
 * moving up while an agent writes stay there to be pressed and held.
 */
export const scrolledByFinger = (scroll: Event) => scrolled?.at === scroll.timeStamp;

if (typeof window !== 'undefined') {
  const options = { capture: true, passive: true };
  window.addEventListener(
    'pointercancel',
    (event) => {
      if (event.isTrusted && event.pointerType === 'touch') panning = true;
    },
    options,
  );
  for (const type of ['touchend', 'touchcancel', 'pointerdown'])
    window.addEventListener(type, () => (panning = false), options);
  // Before any row's own listener: this one is there first.
  window.addEventListener(
    'scroll',
    ({ target: box, timeStamp: at }) => {
      if (!(box instanceof Node)) return;
      const glides = scrolled?.box === box && at - scrolled.at < HITCH_MS;
      if (panning || glides) scrolled = { box, at };
    },
    options,
  );
  window.addEventListener('scrollend', () => (scrolled = null), options);
}

/**
 * Whether this touch stops a list gliding on under it: it is the list's then, no press on the row
 * that happens to pass – as on Android (`ScrollView.onInterceptTouchEvent`: a touch during a fling
 * is a drag from the start, the row never hears of it).
 */
export const stopsGliding = (touch: { target: EventTarget | null; timeStamp: number }) =>
  scrolled !== null &&
  touch.timeStamp - scrolled.at < GLIDING_MS &&
  scrolled.box.contains(touch.target as Node);
