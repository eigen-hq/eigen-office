import { useLayoutEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

/** Between the list and what is open beside it: the handle (`even`), as between side bar and page. */
const HANDLE = 16;

/**
 * Not pulled (or double-clicked back): the handle in the window's middle – measured again as the
 * room for list and open one changes: with the window, a side panel, and in every frame the side bar
 * glides, so the handle stands still meanwhile.
 */
export function useListToMiddle(
  columnRef: RefObject<HTMLDivElement | null>,
  on: boolean,
  /** What the list keeps at least. */
  min: number,
) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const column = columnRef.current;
    if (!on || !column?.parentElement) return;
    const fit = () => {
      const left = column.getBoundingClientRect().left;
      // The handle's middle at the window's (the user, 2026-12-20).
      const end = window.innerWidth / 2 - HANDLE / 2;
      setWidth(Math.max(min, Math.round(end - left)));
    };
    fit();
    // Drawn in the frame it is measured in, not one behind the gliding bar.
    const observer = new ResizeObserver(() => flushSync(fit));
    observer.observe(column.parentElement);
    return () => observer.disconnect();
  }, [columnRef, on, min]);
  return width;
}
