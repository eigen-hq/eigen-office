import { useLayoutEffect } from 'react';

/**
 * What lies open over the page – a dialog, a menu –, asked here instead of the DOM: the kit's
 * overlays (React Aria's modals and popovers, portalled into `<body>`) say so themselves while
 * they are open, so the page's keys can step back.
 */
export type OverlayKind = 'dialog' | 'menu';

interface Shown {
  kind: OverlayKind;
  /** Which one, where a key must tell it from the rest (⌘K's own panel: „Befehle“). */
  name?: string | undefined;
}

const shown = new Set<Shown>();

/** While `open`, this overlay counts as open over the page. */
export function useOpenOverlay(open: boolean, kind: OverlayKind, name?: string) {
  useLayoutEffect(() => {
    if (!open) return;
    const entry: Shown = { kind, name };
    shown.add(entry);
    return () => {
      shown.delete(entry);
    };
  }, [open, kind, name]);
}

/** Something open over the page – of `kinds` (default: any), other than the one named `except`. */
export function overlayOpen({
  kinds,
  except,
}: { kinds?: readonly OverlayKind[]; except?: string } = {}): boolean {
  for (const entry of shown) {
    if (kinds && !kinds.includes(entry.kind)) continue;
    if (except !== undefined && entry.name === except) continue;
    return true;
  }
  return false;
}

/** Marks an overlay's own element: what happens in it is not the page's (`inOverlay`). */
export const OVERLAY_ATTR = 'data-overlay';

/** The event's target lies in an overlay (a dialog and what it portals into itself). */
export const inOverlay = (target: EventTarget | null | undefined): boolean =>
  target instanceof Element && target.closest(`[${OVERLAY_ATTR}]`) !== null;
