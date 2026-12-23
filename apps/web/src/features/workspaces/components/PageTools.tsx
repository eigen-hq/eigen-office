import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { PHONE_QUERY, usePathEnd } from '@/lib/path-end';

/**
 * The right end of a page's toolbar: its search, its filter and what is made here. On a phone they
 * stand at the end of the path's row at the top, as in an iPhone app's bar, and the tabs have
 * their own row to themselves (the user, 2026-12-23: wrapped under the tabs they looked broken) –
 * the search left of them (`ViewSearch` goes there by itself); open, it has the row to itself.
 */
export function PageTools({ children, className }: { children: ReactNode; className?: string }) {
  const pathEnd = usePathEnd();
  const phone = useMediaQuery(PHONE_QUERY);
  if (phone && pathEnd)
    return createPortal(
      <div className="order-last flex shrink-0 items-center gap-1 group-has-[search[data-open]]/path:hidden">
        {children}
      </div>,
      pathEnd,
    );
  return (
    <div className={cn('flex flex-1 items-center justify-end gap-2', className)}>{children}</div>
  );
}
