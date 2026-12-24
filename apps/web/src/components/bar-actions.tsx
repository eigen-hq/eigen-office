import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { InBarProvider, useBarActions } from '@/lib/path-end';

/**
 * What one does on a page: on a phone beside the folded bar at the lower edge, under the thumb, in a
 * bar of its own (the user, 2026-12-24) – else, and while that bar is open, where it is written. A
 * place's settings stay in its head. Its buttons are `PageAction`s.
 */
export function BarActions({ children }: { children: ReactNode }) {
  const place = useBarActions();
  return place
    ? createPortal(<InBarProvider value={true}>{children}</InBarProvider>, place)
    : children;
}
