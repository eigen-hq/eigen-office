import { useLayoutEffect, useRef, type RefObject } from 'react';
import { readPageAlign } from '@/lib/preferences/page-align';
import { PAGE_MARGIN, PAGE_WIDTH } from '../lib/ink';
import { penState } from '../lib/pen';

/** The sheet is fitted to the room up to its own size (16 px text), never larger. */
const MAX_FIT = 1;

/** Two fingers bring the page up to this many times its fitted size (a phone: 16 px text). */
export const MAX_ZOOM = 2.5;
/** Two taps this close in time (ms) and place (px) are a double tap. */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLACK = 24;

/** The box the page scrolls in (Cloud's content), whether it scrolls yet or not. */
function scrollBoxOf(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return null;
}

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
 * room's own; a narrower room shrinks it, its right edge at the scroll box's. A wider room leaves
 * the rest free – the sheet in the middle of the window (`screen`, the default: the text stays put
 * as the side bar folds), in the middle of the room (`center`), or the text under the page's title
 * (`left`), as set in `/einstellungen` (`lib/preferences/page-align.ts`). The box
 * outside takes the scaled size, so the page under it flows as before; what lies over the page at
 * its own size (the drawing tools) stands outside the sheet.
 *
 * Two fingers zoom the sheet alone – the header stays – from fitted up to MAX_ZOOM, panned sideways
 * then; a double tap brings it back (not in the text being typed: there it picks a word). The same
 * in the browser and both apps (the page's own touch, not the browser's zoom). A finger still
 * scrolls, the Pencil still draws; zoomed past the room, a centred sheet goes left to pan. The dots behind it
 * clear under the sheet and fade in round it (`dot-grid`'s `--dot-clear-*`).
 */
export function usePageScale(frame: RefObject<HTMLDivElement | null>) {
  const pan = useRef<HTMLDivElement>(null);
  const fit = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = frame.current;
    const area = pan.current;
    const box = fit.current;
    const page = sheet.current;
    if (!room || !area || !box || !page) return;
    const scroller = scrollBoxOf(room);
    // Room kept for a scroll bar that comes and goes: else the page, scaled to the room left, would
    // shrink till it is gone and grow till it is back.
    const gutter = scroller?.style.scrollbarGutter ?? '';
    if (scroller) scroller.style.scrollbarGutter = 'stable';
    let zoom = 1;
    let fitted = 1;
    const align = readPageAlign();
    // The dots behind the page (`dot-grid`) clear under the sheet, fading out round it.
    const ground = room.closest<HTMLElement>('.dot-grid');

    // The gap in the dots, from the ground's left edge – set only as it changes (`--dot-clear-*`
    // inherit nothing, `@property` in `index.css`: a change repaints the ground alone).
    let clear = '';
    const clearDots = (sheetLeft: number, drawn: number, groundLeft: number) => {
      if (!ground) return;
      // Clear from 16px out of its text, not from the sheet's margin: as the dots end 16px before
      // a page beside the side bar – between a note and the notes' column, not under the column.
      const inset = Math.max(0, PAGE_MARGIN * (drawn / PAGE_WIDTH) - 16);
      const l = Math.round(sheetLeft + inset - groundLeft);
      const r = Math.round(sheetLeft + drawn - inset - groundLeft);
      if (`${l} ${r}` === clear) return;
      clear = `${l} ${r}`;
      ground.style.setProperty('--dot-clear-l', `${l}px`);
      ground.style.setProperty('--dot-clear-r', `${r}px`);
    };

    /** Across only (scale, width, place, the dots' gap): writes no size the observer watches, so it
     *  runs in the frame the room changed – one frame late, the sheet slid with the side bar. All
     *  read before anything is written: no layout forced in between. */
    let sheetLeft = 0;
    let drawn = 0;
    const place = () => {
      const at = room.getBoundingClientRect();
      let right = at.right;
      if (scroller) {
        const outer = scroller.getBoundingClientRect();
        right = outer.left + scroller.clientLeft + scroller.clientWidth;
      }
      const groundLeft = ground?.getBoundingClientRect().left ?? 0;
      const panned = area.scrollLeft;
      const across = Math.max(right - at.left, 1);
      fitted = Math.min(MAX_FIT, across / (PAGE_WIDTH - PAGE_MARGIN) || 1);
      const scale = fitted * zoom;
      const wide = across + PAGE_MARGIN * fitted;
      area.style.marginLeft = `${-PAGE_MARGIN * fitted}px`;
      area.style.width = `${wide}px`;
      // Only when it changes: the page's own style is watched for ink (below).
      const transform = `scale(${scale})`;
      if (page.style.transform !== transform) page.style.transform = transform;
      drawn = PAGE_WIDTH * scale;
      box.style.width = `${drawn}px`;
      // Its left edge from the room's (its margin out beside the title), as set: the middle of the
      // window – never past the room's edges –, the middle of the room, or none.
      const free = Math.max(0, wide - drawn);
      const fromLeft =
        align === 'screen'
          ? Math.min(
              free,
              Math.max(0, window.innerWidth / 2 - drawn / 2 - (at.left - PAGE_MARGIN * fitted)),
            )
          : align === 'center'
            ? free / 2
            : 0;
      box.style.marginLeft = fromLeft ? `${fromLeft}px` : '';
      // Where the sheet now stands, worked out rather than read back.
      sheetLeft = at.left - PAGE_MARGIN * fitted + fromLeft;
      clearDots(sheetLeft - panned, drawn, groundLeft);
      return scale;
    };

    const measure = () => {
      const scale = place();
      box.style.height = `${tallOf(page) * scale}px`;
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
    window.addEventListener('pointerup', penUp, true);
    window.addEventListener('pointercancel', penUp, true);
    area.addEventListener('touchstart', onStart, { passive: false });
    area.addEventListener('touchmove', onMove, { passive: false });
    area.addEventListener('touchend', onEnd, { passive: false });
    area.addEventListener('touchcancel', onEnd);
    area.addEventListener('gesturestart', keep);
    area.addEventListener('gesturechange', keep);
    // Zoomed and panned sideways: the gap in the dots goes along.
    const onPan = () => {
      if (zoom > 1)
        clearDots(sheetLeft - area.scrollLeft, drawn, ground?.getBoundingClientRect().left ?? 0);
    };
    area.addEventListener('scroll', onPan, { passive: true });
    return () => {
      observer.disconnect();
      inked.disconnect();
      cancelAnimationFrame(frameId);
      if (scroller) scroller.style.scrollbarGutter = gutter;
      ground?.style.removeProperty('--dot-clear-l');
      ground?.style.removeProperty('--dot-clear-r');
      window.removeEventListener('pointerdown', penDown, true);
      window.removeEventListener('pointerup', penUp, true);
      window.removeEventListener('pointercancel', penUp, true);
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', onEnd);
      area.removeEventListener('gesturestart', keep);
      area.removeEventListener('gesturechange', keep);
      area.removeEventListener('scroll', onPan);
    };
  }, [frame]);
  return { pan, fit, sheet };
}
