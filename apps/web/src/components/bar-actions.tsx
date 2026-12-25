import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { InBarProvider, useBarActions, useBarMake } from '@/lib/path-end';

/**
 * What one does on a page: on a phone beside the folded bar at the lower edge, under the thumb, in a
 * bar of its own (the user, 2026-12-24), not seen while that one is open (the user, 2026-12-25) – else
 * where it is written. A place's settings stay in its head. Its buttons are `PageAction`s.
 */
export function BarActions({ children }: { children: ReactNode }) {
  const place = useBarActions();
  return place
    ? createPortal(<InBarProvider value={true}>{children}</InBarProvider>, place)
    : children;
}

/**
 * What one makes on a page whose search stands in the phone's bar: folded, left of the search's
 * circle in one dock with it (the user, 2026-12-25) – else where it is written. A `HeadButton` or
 * two (Agenten), on Post its filter after it; the page's other tools stay in its head.
 */
export function BarMake({ children }: { children: ReactNode }) {
  const place = useBarMake();
  return place
    ? createPortal(<InBarProvider value={true}>{children}</InBarProvider>, place)
    : children;
}
