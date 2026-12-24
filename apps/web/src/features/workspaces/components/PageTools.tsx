import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { InBarProvider, PHONE_QUERY, useBarActions, usePathEnd } from '@/lib/path-end';

/**
 * The right end of a page's toolbar: its search, its filter and what is made here. On a phone they
 * stand at the end of the path's row at the top, as in an iPhone app's bar, and the tabs have
 * their own row to themselves (the user, 2026-12-23: wrapped under the tabs they looked broken) –
 * the search left of them (`ViewSearch` goes there by itself); open, it has the row to itself. With
 * the bar at the lower edge folded they stand beside it instead (`useBarActions`).
 */
export function PageTools({
  children,
  className,
  inHead = false,
  besideSearch = false,
}: {
  children: ReactNode;
  className?: string;
  /** Nothing one does, but what is shown (which mailbox's rules): never beside the folded bar. */
  inHead?: boolean;
  /** On a computer and a tablet too right of the search, wherever that stands (a chat's). */
  besideSearch?: boolean;
}) {
  const pathEnd = usePathEnd();
  const phone = useMediaQuery(PHONE_QUERY);
  const bar = useBarActions();
  if (bar && !inHead)
    return createPortal(<InBarProvider value={true}>{children}</InBarProvider>, bar);
  if ((phone || besideSearch) && pathEnd)
    return createPortal(
      <div className="order-last flex shrink-0 items-center gap-1 sm:gap-2 group-has-[search[data-open]]/path:hidden">
        {children}
      </div>,
      pathEnd,
    );
  return (
    <div className={cn('flex flex-1 items-center justify-end gap-2', className)}>{children}</div>
  );
}
