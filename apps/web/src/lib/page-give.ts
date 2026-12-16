import { flushSync } from 'react-dom';

/**
 * A side panel came or went (`SidePanel`, after its commit): the page's column starts giving way
 * (or back) in this very frame (`page-gives-way`, `index.css`).
 */
export const SIDE_PANEL_MOVED = 'side-panel-moved';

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
