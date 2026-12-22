import type { RefObject } from 'react';

/**
 * A group by its `id` – in a panel (`box`) its own only: the page beside it may show one of the same
 * name (`/konto` beside the account's panel).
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
