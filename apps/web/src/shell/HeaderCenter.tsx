import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/*
 * The middle of the app's header (`AppHeader`), for what a page below it puts there – Cloud's and
 * Sender's search. The header stands above the pages' providers (`WorkspaceLayout`), so a page
 * fills it from where it is (a portal), keeping what it knows.
 */

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const setSlot = (next: HTMLElement | null) => {
  slot = next;
  for (const listener of listeners) listener();
};

/** The header's middle, as its ref: there is one header at a time. */
export function headerCenterRef(element: HTMLElement | null) {
  if (!element) return;
  setSlot(element);
  return () => {
    if (slot === element) setSlot(null);
  };
}

/** Shows `children` in the middle of the app's header, as long as it is rendered. */
export function HeaderCenter({ children }: { children: ReactNode }) {
  const target = useSyncExternalStore(
    subscribe,
    () => slot,
    () => null,
  );
  return target ? createPortal(children, target) : null;
}
