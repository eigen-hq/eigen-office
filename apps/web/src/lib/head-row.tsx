import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Where a page's own first row goes when its page has one in its head (`CloudPage` › `headRow`):
 * the row stands where the toolbar would, on the page's picture. `null`: no such place – the row
 * stays where it is written. `{ slot: null }`: the place is coming (its first render).
 */
const HeadRowContext = createContext<{ slot: HTMLElement | null } | null>(null);

export const HeadRowProvider = HeadRowContext.Provider;

/**
 * A page's first row (a field, its search, its view switch) – in the page's head where it has a
 * place there, as Dateien's toolbar is: so it stands on the page's picture too. Never shown twice
 * or moved after the first render: nothing until the place is there.
 */
export function InHead({ children }: { children: ReactNode }) {
  const head = useContext(HeadRowContext);
  if (!head) return children;
  return head.slot ? createPortal(children, head.slot) : null;
}
