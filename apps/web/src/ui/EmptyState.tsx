import type { ReactNode } from 'react';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  title: ReactNode;
  message: ReactNode;
  /** Below the text, e.g. a button or a link. */
  action?: ReactNode;
  /** Above the text: an illustration, a logo, an `IconTile`. */
  illustration?: ReactNode;
  /**
   * `md`: placeholder inside a page (16px heading, generous vertical padding).
   * `lg`: full-page message (24px heading, no padding of its own – the page shell has it).
   */
  size?: 'md' | 'lg';
  /** Defaults to 2 for `md` and 1 for `lg`. */
  headingLevel?: 1 | 2 | 3;
}

/**
 * Placeholder for "nothing here yet" or a full-page message – shadcn's empty
 * (`components/ui/empty.tsx`): illustration, title, text, action.
 */
export function EmptyState({
  title,
  message,
  action,
  illustration,
  size = 'md',
  headingLevel,
}: EmptyStateProps) {
  const large = size === 'lg';
  return (
    // `lg` fills a page whose shell has the padding.
    <Empty className={cn(large ? 'p-0' : 'py-20')}>
      <EmptyHeader>
        {illustration && <EmptyMedia>{illustration}</EmptyMedia>}
        <EmptyTitle
          role="heading"
          aria-level={headingLevel ?? (large ? 1 : 2)}
          className={cn(large && 'text-2xl')}
        >
          {title}
        </EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
