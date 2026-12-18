import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export interface DividerProps {
  /** A word in the line, e.g. "oder". Without it: a plain 1px hairline rule. */
  label?: ReactNode;
  /** Where the label sits: between two lines (`center`, default) or before one (`start`). */
  labelPosition?: 'center' | 'start';
  /** Purely decorative (no separator read out). */
  'aria-hidden'?: boolean;
  className?: string;
}

/**
 * Horizontal rule – shadcn's separator (`components/ui/separator.tsx`, React Aria's `Separator`).
 * Without a label a `role="separator"` hairline; with one a text row ("— oder —") whose lines are
 * decorative, so the word itself is read.
 */
export function Divider({
  label,
  labelPosition = 'center',
  'aria-hidden': hidden,
  className,
}: DividerProps) {
  if (label === undefined || label === null || label === false) {
    const line = <Separator className={className} />;
    // React Aria passes no `aria-hidden` on: hide the line from inside a box that takes no room.
    return hidden ? (
      <div aria-hidden className="contents">
        {line}
      </div>
    ) : (
      line
    );
  }
  const line = (
    <span aria-hidden className="contents">
      <Separator elementType="span" className="h-px w-auto flex-1" />
    </span>
  );
  return (
    <p className={cn('flex items-center gap-3 text-xs text-muted-foreground', className)}>
      {labelPosition === 'center' && line}
      {label}
      {line}
    </p>
  );
}
