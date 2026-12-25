import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY, usePathEnd } from '@/lib/path-end';

/**
 * The menu of the open page („…“): on a phone at the right end of its first row, across from the
 * button back, never beside the bar at the lower edge (the user, 2026-12-25) – else where it is
 * written.
 */
export function PathEnd({ children }: { children: ReactNode }) {
  const end = usePathEnd();
  const phone = useMediaQuery(PHONE_QUERY);
  return phone && end ? createPortal(children, end) : children;
}
