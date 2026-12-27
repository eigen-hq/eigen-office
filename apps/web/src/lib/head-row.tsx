import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTabRow } from '@/components/motion';
import { cn } from '@/lib/utils';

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

/** Where what stands between a page's head and its list goes on a phone. */
const UnderHeadContext = createContext<HTMLElement | null>(null);

export const UnderHeadProvider = UnderHeadContext.Provider;

/**
 * What stays over a list as it scrolls (its column names, pinned messages): on a phone in the page's
 * head, which stands in the list there and sticks (`useHeadRide`); else where it is written.
 */
export function UnderHead({ className, children }: { className?: string; children: ReactNode }) {
  const place = useContext(UnderHeadContext);
  // On a phone it goes with its tab's page as that slides (`TabSlide`), though it stands in the head.
  const row = useTabRow();
  const part = (
    <div className={cn('shrink-0', className)} {...(place && { 'data-tab-names': row })}>
      {children}
    </div>
  );
  return place ? createPortal(part, place) : part;
}
