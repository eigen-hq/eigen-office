import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { CalendarView } from './entries';

/**
 * Pinching through the calendar: pinched out on a month, the week under the fingers; pinched in,
 * the month around the day one is on. The view changes at once – nothing flies between the two
 * (the user, 2026-12-16: Cloud and Sender without motion). The views mark what lies under the
 * fingers: `data-day`, `data-month`.
 */

/** Finer to coarser: a pinch outwards goes one down, inwards one up. The list is not in it. */
export const ZOOM_CHAIN = ['tag', 'woche', 'monat', 'jahr'] as const satisfies CalendarView[];
export const zoomLevel = (view: CalendarView): number | undefined =>
  (ZOOM_CHAIN as readonly CalendarView[]).indexOf(view) === -1
    ? undefined
    : (ZOOM_CHAIN as readonly CalendarView[]).indexOf(view);

/** Two fingers this far apart or together (of their distance, as a logarithm) change the view. */
const STEP = 0.25;
/** A trackpad's pinch comes as the wheel (Ctrl): its units for a stretch of 1. */
const WHEEL_STRETCH = 100;
/** Ctrl and a mouse's wheel: this far (its units) changes the view. */
const NOTCH_STEP = 40;
/** A wheel's turn this big at once is a mouse's notch, not fingers. */
const NOTCH = 50;
/** The wheel has no end: still this long, the pinch or the turn is over. */
const QUIET_MS = 200;

/**
 * Pinching on the calendar: a trackpad (Chrome, Edge, Firefox, the desktop app: the wheel with
 * Ctrl; Safari: its gesture events), two fingers on a touch screen, Ctrl and the mouse's wheel.
 * `onZoom`: 1 in, -1 out, where – false where there is no further. One step per pinch.
 */
export function useZoomGestures(
  frameRef: RefObject<HTMLElement | null>,
  onZoom: (direction: 1 | -1, x: number, y: number) => boolean,
) {
  const zoom = useEffectEvent(onZoom);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    // One pinch, whichever way it comes: past `STEP` it changes the view, once.
    let pinch: { stepped: boolean } | null = null;
    const pinchStart = () => {
      pinch = { stepped: false };
    };
    const pinchMove = (stretch: number, x: number, y: number) => {
      if (!pinch || pinch.stepped || Math.abs(stretch) < STEP) return;
      pinch.stepped = true;
      zoom(stretch > 0 ? 1 : -1, x, y);
    };
    const pinchEnd = () => {
      pinch = null;
    };

    // The wheel with Ctrl: a trackpad's fingers, or a mouse's notches.
    let notches = false;
    let sum = 0;
    let timer = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      window.clearTimeout(timer);
      const delta = -event.deltaY * (event.deltaMode === 1 ? 20 : 1);
      if (!pinch) {
        pinchStart();
        notches = event.deltaMode !== 0 || Math.abs(delta) >= NOTCH;
        sum = 0;
      }
      sum += delta;
      timer = window.setTimeout(pinchEnd, QUIET_MS);
      pinchMove(
        notches ? (sum / NOTCH_STEP) * STEP : sum / WHEEL_STRETCH,
        event.clientX,
        event.clientY,
      );
    };

    // Safari's trackpad pinch (iOS sends its gestures beside the touches: those are theirs).
    let touching = false;
    type Gesture = UIEvent & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      if (!touching) pinchStart();
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      if (touching) return;
      const gesture = event as Gesture;
      pinchMove(Math.log(gesture.scale), gesture.clientX, gesture.clientY);
    };
    const onGestureEnd = () => {
      if (!touching) pinchEnd();
    };

    // Two fingers on a touch screen.
    const apart = (touches: TouchList) =>
      Math.hypot(
        touches[0]!.clientX - touches[1]!.clientX,
        touches[0]!.clientY - touches[1]!.clientY,
      );
    /** The fingers' distance as the second came down. */
    let base = 0;
    // Moves and lifts are heard on what the fingers came down on: once the view changed, the page
    // they touched is gone from the document, and what is sent to it no longer reaches the frame.
    const watched = new Set<EventTarget>();
    let last: Event | null = null;
    const once = (event: Event) => {
      if (event === last) return false;
      last = event;
      return true;
    };
    const unwatch = () => {
      for (const target of watched) {
        target.removeEventListener('touchmove', onTouchMove as EventListener);
        target.removeEventListener('touchend', onTouchEnd as EventListener);
        target.removeEventListener('touchcancel', onTouchEnd as EventListener);
      }
      watched.clear();
    };
    const onTouchStart = (event: TouchEvent) => {
      touching = true;
      for (const touch of event.touches) {
        if (watched.has(touch.target)) continue;
        watched.add(touch.target);
        touch.target.addEventListener('touchmove', onTouchMove as EventListener, {
          passive: false,
        });
        touch.target.addEventListener('touchend', onTouchEnd as EventListener);
        touch.target.addEventListener('touchcancel', onTouchEnd as EventListener);
      }
      if (event.touches.length !== 2 || pinch) return;
      base = apart(event.touches);
      pinchStart();
    };
    function onTouchMove(event: TouchEvent) {
      if (!once(event) || !pinch || event.touches.length !== 2) return;
      // The browser already scrolls (one finger swiped before the other came): a swipe, not a
      // pinch – never both at once.
      if (event.cancelable) event.preventDefault();
      else if (!pinch.stepped) return pinchEnd();
      pinchMove(
        Math.log(apart(event.touches) / base),
        (event.touches[0]!.clientX + event.touches[1]!.clientX) / 2,
        (event.touches[0]!.clientY + event.touches[1]!.clientY) / 2,
      );
    }
    function onTouchEnd(event: TouchEvent) {
      if (!once(event)) return;
      touching = event.touches.length > 0;
      if (!touching) unwatch();
      if (event.touches.length >= 2) return;
      pinchEnd();
    }
    frame.addEventListener('wheel', onWheel, { passive: false });
    frame.addEventListener('gesturestart', onGestureStart);
    frame.addEventListener('gesturechange', onGestureChange);
    frame.addEventListener('gestureend', onGestureEnd);
    frame.addEventListener('touchstart', onTouchStart, { passive: true });
    return () => {
      window.clearTimeout(timer);
      frame.removeEventListener('wheel', onWheel);
      frame.removeEventListener('gesturestart', onGestureStart);
      frame.removeEventListener('gesturechange', onGestureChange);
      frame.removeEventListener('gestureend', onGestureEnd);
      frame.removeEventListener('touchstart', onTouchStart);
      unwatch();
    };
  }, [frameRef]);
}
