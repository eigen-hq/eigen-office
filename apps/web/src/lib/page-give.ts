import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

/**
 * A side panel came or went (`SidePanel`, after its commit): the page's column starts giving way
 * (or back) in this very frame (`page-gives-way`, `index.css`).
 */
export const SIDE_PANEL_MOVED = 'side-panel-moved';

/**
 * While a side panel comes or goes (`--duration-fast`): what gives way to it and what morphs on
 * the page's column runs with it (`data-panel-moves`: `motion-give`, `motion-morph`, `index.css`)
 * – any other time those change at once. Set as the panel's node comes or goes (`SidePanel`'s
 * ref), before anything reads the layout: else the page took its new place at once, before the
 * flag (the user, 2026-12-16: a jolt).
 */
let panelMovesEnd: ReturnType<typeof setTimeout> | undefined;
export function panelMoves() {
  const root = document.documentElement;
  root.dataset.panelMoves = '';
  clearTimeout(panelMovesEnd);
  panelMovesEnd = setTimeout(() => delete root.dataset.panelMoves, 300);
}
if (typeof window !== 'undefined') window.addEventListener(SIDE_PANEL_MOVED, panelMoves);

/**
 * How much wider the page's column (`page-gives-way`) still gets as it eases beside a side panel
 * – negative while it narrows. Added to a width measured now, it is the width the column is
 * heading for: a toolbar fits that, not one frame of the way.
 */
export function stillToGive(element: Element): number {
  const column = element.closest('.page-gives-way');
  if (!column) return 0;
  const style = getComputedStyle(column);
  const give = parseFloat(style.getPropertyValue('--page-give')) || 0;
  const room = parseFloat(style.getPropertyValue('--page-room')) || 0;
  return give - room;
}

/**
 * Fits a toolbar again the moment a side panel comes or goes – in the frame the column starts
 * moving, so its own changes (labels folding, the search narrowing) start with it, run as long
 * (`--morph-duration` in that column) and the row never runs over on the way (the user,
 * 2026-12-16: the search caught up only after the panel was in).
 */
export function onSidePanelMoved(fit: () => void): () => void {
  const refit = () => flushSync(fit);
  window.addEventListener(SIDE_PANEL_MOVED, refit);
  return () => window.removeEventListener(SIDE_PANEL_MOVED, refit);
}

/**
 * How far the page's column still slides with the side bar's edge as it folds or opens – negative
 * while it slides left. Added to a left edge measured now, it is where the column is heading.
 */
export function stillToSlide(element: Element): number {
  const column = element.closest('.page-gives-way');
  if (!column) return 0;
  const style = getComputedStyle(column);
  const to = parseFloat(style.getPropertyValue('--bar-to')) || 0;
  const at = parseFloat(style.getPropertyValue('--bar-at')) || 0;
  return to - at;
}

/**
 * The side bar folding or opening (`sideBarNav`): the page's column takes its new width at once
 * and slides with the bar's edge (`--bar-at`, index.css). A toolbar on it fits that width in this
 * frame, its labels and search going there at once too (`data-bar-moves`: no `--morph-duration`)
 * – the whole page slides as it will stand, nothing on it narrows or wraps on the way.
 */
export function useSideBarMoves(folded: boolean) {
  const before = useRef(folded);
  useLayoutEffect(() => {
    if (before.current === folded) return;
    before.current = folded;
    const root = document.documentElement;
    root.dataset.barMoves = '';
    queueMicrotask(() => window.dispatchEvent(new Event(SIDE_PANEL_MOVED)));
    const done = window.setTimeout(() => delete root.dataset.barMoves, 300);
    return () => {
      window.clearTimeout(done);
      delete root.dataset.barMoves;
    };
  }, [folded]);
}
