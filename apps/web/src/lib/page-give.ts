import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

/** A side panel came or went (`useSidePanelMoves`): the page's column has a new width. */
export const SIDE_PANEL_MOVED = 'side-panel-moved';

/** Fits a toolbar again the moment a side panel comes or goes – its column has a new width. */
export function onSidePanelMoved(fit: () => void): () => void {
  const refit = () => flushSync(fit);
  window.addEventListener(SIDE_PANEL_MOVED, refit);
  return () => window.removeEventListener(SIDE_PANEL_MOVED, refit);
}

/** A side panel, while it is there (`on`): come and gone, the page's toolbars fit at once. */
export function useSidePanelMoves(on = true) {
  useLayoutEffect(() => {
    if (!on) return;
    // After the commit: the panel stands in the page, or is gone from it.
    const moved = () => queueMicrotask(() => window.dispatchEvent(new Event(SIDE_PANEL_MOVED)));
    moved();
    return moved;
  }, [on]);
}

/** The side bar folding or opening (`sideBarNav`): the page's toolbars fit their new width. */
export function useSideBarMoves(folded: boolean) {
  const before = useRef(folded);
  useLayoutEffect(() => {
    if (before.current === folded) return;
    before.current = folded;
    queueMicrotask(() => window.dispatchEvent(new Event(SIDE_PANEL_MOVED)));
  }, [folded]);
}
