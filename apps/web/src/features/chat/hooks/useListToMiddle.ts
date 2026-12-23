import { useLayoutEffect, useState, type RefObject } from 'react';
import { onSidePanelMoved } from '@/lib/page-give';

/** Between the list and what is open beside it: the handle (`even`), as between side bar and page. */
const HANDLE = 16;

/**
 * Not pulled (or double-clicked back): the handle in the window's middle – measured again as the window changes or the side bar folds (where its slide will end, so the
 * list has its width from the slide's first frame).
 */
export function useListToMiddle(
  columnRef: RefObject<HTMLDivElement | null>,
  on: boolean,
  /** What the list keeps at least. */
  min: number,
) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    const fit = () => {
      const column = columnRef.current;
      if (!column) return;
      const left = column.getBoundingClientRect().left;
      // The handle's middle at the window's (the user, 2026-12-20).
      const end = window.innerWidth / 2 - HANDLE / 2;
      setWidth(Math.max(min, Math.round(end - left)));
    };
    fit();
    window.addEventListener('resize', fit);
    const off = onSidePanelMoved(fit);
    return () => {
      window.removeEventListener('resize', fit);
      off();
    };
  }, [columnRef, on, min]);
  return width;
}
