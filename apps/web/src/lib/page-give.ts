import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

/** A side panel came or went (`SidePanel`, after its commit): the page's column has a new width. */
export const SIDE_PANEL_MOVED = 'side-panel-moved';

/**
 * TEMP until sender/workspaces are swept (their toolbars still ask): the page's column no longer
 * eases beside a panel or the side bar – it stands at its width at once, nothing still to give.
 */
export const stillToGive = (_element: Element): number => 0;
/** TEMP, as `stillToGive`: nothing still to slide. */
export const stillToSlide = (_element: Element): number => 0;

/** Fits a toolbar again the moment a side panel comes or goes – its column has a new width. */
export function onSidePanelMoved(fit: () => void): () => void {
  const refit = () => flushSync(fit);
  window.addEventListener(SIDE_PANEL_MOVED, refit);
  return () => window.removeEventListener(SIDE_PANEL_MOVED, refit);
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
