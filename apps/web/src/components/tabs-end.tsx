import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { InBarProvider, useTabsEnd } from '@/lib/path-end';

/**
 * The menu of what a page's tabs show (a chat's „Mehr“): on a phone it stays at the right end of
 * those tabs, never beside the bar at the lower edge (the user, 2026-12-24) – else where it is
 * written.
 */
export function TabsEnd({ children }: { children: ReactNode }) {
  const end = useTabsEnd();
  if (!end) return children;
  return end.slot
    ? createPortal(<InBarProvider value={false}>{children}</InBarProvider>, end.slot)
    : null;
}
