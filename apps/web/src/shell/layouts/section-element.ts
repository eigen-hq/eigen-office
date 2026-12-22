import type { RefObject } from 'react';

/**
 * A group by its `id` – in a panel (`box`) its own only: what stands beside it may have the same `id`.
 */
export function sectionElement(
  id: string,
  box?: RefObject<HTMLElement | null>,
): HTMLElement | null {
  if (!id) return null;
  return box
    ? (box.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`) ?? null)
    : document.getElementById(id);
}
