import { useLayoutEffect, useRef, type RefObject } from 'react';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { scrollerOf } from '@/lib/press';
import { PAGE_MARGIN, PAGE_WIDTH } from '../lib/ink';
import { penState } from '../lib/pen';

/** The sheet is fitted to the room up to its own size (16 px text), never larger. */
const MAX_FIT = 1;

/** The sheet's room over its first line (`page.css`); `PageScreen` pulls the page up by as much. */
const SHEET_HEAD = 20;

/** The head's edge stands this far (px) left of the text's (`PageScreen`'s `pl-2.5`). */
const HEAD_EDGE = 10;

/** Two fingers bring the page up to this many times its fitted size (a phone: 16 px text). */
const MAX_ZOOM = 2.5;
/** Two taps this close in time (ms) and place (px) are a double tap. */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLACK = 24;

/** How tall the sheet is drawn: its text, or ink over the text reaching below it (`InkOver`). */
function tallOf(page: HTMLElement): number {
  let tall = page.offsetHeight;
  const top = page.getBoundingClientRect().top;
  const scale = page.getBoundingClientRect().height / Math.max(page.offsetHeight, 1) || 1;
  for (const ink of page.querySelectorAll<SVGElement>('.page-ink-anchor .page-ink-surface')) {
    const bottom = (ink.getBoundingClientRect().bottom - top) / scale;
    if (bottom + 24 > tall) tall = bottom + 24;
  }
  return tall;
}

/** What a touch on the page's own tools is left to. */
const TOOLS = '.page-palette, button, input, textarea, select, [role="menu"]';

const isFinger = (touch: Touch) => (touch as Touch & { touchType?: string }).touchType !== 'stylus';

/**
 * The fixed page shown as wide as the room is, up to its own size (MAX_FIT): the sheet stays
 * PAGE_WIDTH wide inside (same line breaks everywhere, ink stays on its words) and is drawn scaled –
 * a transform, not `zoom` (iOS Safari wraps zoomed text anew). Its left margin lies out in the
 * room's own, so the text stands on the room's left edge, under the page's title – in every window
 * (the user, 2026-12-24); a narrower room shrinks it, its right edge at the scroll box's, a wider
 * one leaves the rest free at the right. The box outside takes the scaled size, so the page under
 * it flows as before; what lies over the page at its own size (the drawing tools) stands outside
 * the sheet.
 *
 * Two fingers zoom the sheet alone – the header stays – from fitted up to MAX_ZOOM, panned sideways
 * then; a double tap brings it back (not in the text being typed: there it picks a word). The same
 * in the browser and both apps (the page's own touch, not the browser's zoom). A finger still
 * scrolls, the Pencil still draws.
 *
 * On a phone the fixed sheet would show its text at 7px: there the lines break anew at the window's
 * width (`data-flows`), the text as large as the phone's other words (the user, 2026-12-26) – unless
 * ink lies over the words, which would come off them, or a pen is used: then the fixed sheet.
 */
export function usePageScale(frame: RefObject<HTMLDivElement | null>) {
  const pan = useRef<HTMLDivElement>(null);
  const fit = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = frame.current;
    const area = pan.current;
    const box = fit.current;
    const page = sheet.current;
    const under = ground.current;
    if (!room || !area || !box || !page || !under) return;
    const scroller = scrollerOf(room);
    // Room kept for a scroll bar that comes and goes: else the page, scaled to the room left, would
    // shrink till it is gone and grow till it is back.
    const gutter = scroller?.style.scrollbarGutter ?? '';
    if (scroller) scroller.style.scrollbarGutter = 'stable';
    let zoom = 1;
    let fitted = 1;
    const narrow = window.matchMedia(NARROW_QUERY);
    /** A pen (or a mouse drawing) was at the page: what it draws lies on the fixed sheet's lines. */
    let penned = false;
    let flows = false;
    /** The sheet's own width: the fixed one, or on a phone its margin and the window's. */
    let wide = PAGE_WIDTH;
    /** Across only (scale, width): writes no size the observer watches, so it
     *  runs in the frame the room changed – one frame late, the sheet slid with the side bar. All
     *  read before anything is written: no layout forced in between. */
    const place = () => {
      const at = room.getBoundingClientRect();
      let right = at.right;
      if (scroller) {
        const outer = scroller.getBoundingClientRect();
        right = outer.left + scroller.clientLeft + scroller.clientWidth;
      }
      const across = Math.max(right - at.left, 1);
      const flow = narrow.matches && !penned && !page.querySelector('.page-ink-over');
      if (flow !== flows) zoom = 1;
      flows = flow;
      // As the app's own sizes there: by the root's (index.css, a step larger for a finger).
      fitted = flow
        ? parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1
        : Math.min(MAX_FIT, across / (PAGE_WIDTH - PAGE_MARGIN) || 1);
      wide = flow ? PAGE_MARGIN + Math.floor(across / fitted) : PAGE_WIDTH;
      page.toggleAttribute('data-flows', flow);
      const width = flow ? `${wide}px` : '';
      if (page.style.width !== width) page.style.width = width;
      const scale = fitted * zoom;
      area.style.marginLeft = `${-PAGE_MARGIN * fitted}px`;
      area.style.width = `${across + PAGE_MARGIN * fitted}px`;
      // That room shrinks with the sheet, the pull does not: a phone's first line lay under the search.
      area.style.marginTop = `${SHEET_HEAD * (1 - fitted)}px`;
      // Only when it changes: the page's own style is watched for ink (below).
      const transform = `scale(${scale})`;
      if (page.style.transform !== transform) page.style.transform = transform;
      box.style.width = `${wide * scale}px`;
      // The sheet's ground (`page.css`) scales with it, so ink stays on its squares.
      under.style.setProperty('--page-scale', String(scale));
      under.style.width = `${Math.max(across + PAGE_MARGIN * fitted, wide * scale)}px`;
      edge();
      return scale;
    };
    /** The ground from the head's edge on: the sheet's margin reaches out under the column beside. */
    const edge = () => {
      const out = Math.max(0, PAGE_MARGIN * fitted - HEAD_EDGE);
      under.style.clipPath = `inset(0 0 0 ${area.scrollLeft + out}px)`;
    };

    const measure = () => {
      const scale = place();
      const tall = tallOf(page) * scale;
      box.style.height = `${tall}px`;
      // The ground at least down to the window's foot, never so far that it makes the page scroll.
      const view = scroller ?? document.documentElement;
      const from = area.getBoundingClientRect().top + view.scrollTop;
      const top = scroller ? scroller.getBoundingClientRect().top + scroller.clientTop : 0;
      under.style.height = `${Math.max(tall, Math.floor(view.clientHeight - (from - top)))}px`;
      if (zoom > 1) area.dataset.zoomed = '';
      else delete area.dataset.zoomed;
    };

    /** Zoomed to `next`, the page's point under (x, y) kept there. */
    const zoomTo = (next: number, x: number, y: number) => {
      const before = page.getBoundingClientRect();
      const was = fitted * zoom;
      const px = (x - before.left) / was;
      const py = (y - before.top) / was;
      zoom = Math.min(MAX_ZOOM, Math.max(1, next));
      measure();
      const after = page.getBoundingClientRect();
      const now = fitted * zoom;
      area.scrollLeft += after.left + px * now - x;
      if (scroller) scroller.scrollTop += after.top + py * now - y;
    };

    measure();
    // Across at once, the height in the next frame: the frame's own height follows the box (no
    // resize loop).
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      place();
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    });
    observer.observe(room);
    observer.observe(page);
    if (scroller) observer.observe(scroller);
    // Ink drawn below the text: the page grows with it (its picture is placed by its style).
    const inked = new MutationObserver(() => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    });
    inked.observe(page, { subtree: true, attributeFilter: ['style'], childList: true });

    // ── Two fingers ──────────────────────────────────────────────────────
    let pinch: { distance: number; zoom: number } | null = null;
    let lastTap: { at: number; x: number; y: number } | null = null;
    let tapStart: { at: number; x: number; y: number } | null = null;
    const middle = (a: Touch, b: Touch) => ({
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    });
    // A pen down (or a stroke going on): a hand resting beside it is no pinch.
    let pens = 0;
    const penDown = (event: PointerEvent) => {
      if (event.pointerType === 'pen') pens += 1;
      penAt(event);
    };
    // Before the page's own pen hears of it (`PenCatcher`): it measures the fixed sheet already.
    const penAt = (event: PointerEvent) => {
      const { tool } = penState();
      const draws =
        event.pointerType === 'pen' ||
        (event.type === 'pointerdown' &&
          event.pointerType === 'mouse' &&
          tool !== 'view' &&
          tool !== 'select');
      if (penned || !draws || !(event.target instanceof Node) || !page.contains(event.target))
        return;
      penned = true;
      if (flows) measure();
    };
    const penUp = (event: PointerEvent) => {
      if (event.pointerType === 'pen') pens = Math.max(0, pens - 1);
    };
    const writing = () => pens > 0 || penState().start !== null;
    const onStart = (event: TouchEvent) => {
      const [a, b] = [event.touches[0], event.touches[1]];
      if (writing() || (event.target as Element).closest(TOOLS)) {
        pinch = null;
        tapStart = null;
        return;
      }
      if (event.touches.length === 1 && a && isFinger(a))
        tapStart = { at: event.timeStamp, x: a.clientX, y: a.clientY };
      else tapStart = null;
      if (event.touches.length !== 2 || !a || !b || !isFinger(a) || !isFinger(b)) return;
      event.preventDefault();
      pinch = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom };
    };
    const onMove = (event: TouchEvent) => {
      const [a, b] = [event.touches[0], event.touches[1]];
      if (!pinch || event.touches.length !== 2 || !a || !b || writing()) return;
      event.preventDefault();
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const { x, y } = middle(a, b);
      zoomTo((pinch.zoom * distance) / Math.max(pinch.distance, 1), x, y);
    };
    const onEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
      const touch = event.changedTouches[0];
      if (event.touches.length > 0 || !touch || !tapStart || !isFinger(touch)) return;
      const tap = { at: event.timeStamp, x: touch.clientX, y: touch.clientY };
      const still =
        tap.at - tapStart.at < DOUBLE_TAP_MS &&
        Math.hypot(tap.x - tapStart.x, tap.y - tapStart.y) < DOUBLE_TAP_SLACK;
      tapStart = null;
      if (!still) {
        lastTap = null;
        return;
      }
      // In a typable text two taps pick a word, as anywhere one types.
      const typing = (event.target as Element).closest('[contenteditable="true"]');
      if (
        lastTap &&
        zoom > 1 &&
        !typing &&
        tap.at - lastTap.at < DOUBLE_TAP_MS &&
        Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < DOUBLE_TAP_SLACK
      ) {
        event.preventDefault();
        lastTap = null;
        zoomTo(1, tap.x, tap.y);
        return;
      }
      lastTap = tap;
    };
    // Safari's own pinch (and the iPad app's): the page's two fingers, not the browser's.
    const keep = (event: Event) => event.preventDefault();
    window.addEventListener('pointerdown', penDown, true);
    window.addEventListener('pointerover', penAt, true);
    window.addEventListener('pointerup', penUp, true);
    window.addEventListener('pointercancel', penUp, true);
    area.addEventListener('touchstart', onStart, { passive: false });
    area.addEventListener('touchmove', onMove, { passive: false });
    area.addEventListener('touchend', onEnd, { passive: false });
    area.addEventListener('touchcancel', onEnd);
    area.addEventListener('scroll', edge, { passive: true });
    area.addEventListener('gesturestart', keep);
    area.addEventListener('gesturechange', keep);
    return () => {
      observer.disconnect();
      inked.disconnect();
      cancelAnimationFrame(frameId);
      if (scroller) scroller.style.scrollbarGutter = gutter;
      window.removeEventListener('pointerdown', penDown, true);
      window.removeEventListener('pointerover', penAt, true);
      window.removeEventListener('pointerup', penUp, true);
      window.removeEventListener('pointercancel', penUp, true);
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', onEnd);
      area.removeEventListener('scroll', edge);
      area.removeEventListener('gesturestart', keep);
      area.removeEventListener('gesturechange', keep);
    };
  }, [frame]);
  return { pan, fit, sheet, ground };
}
