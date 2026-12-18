import type { HTMLAttributes, ReactNode } from 'react';
import { Badge as ShadcnBadge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type BadgeTone =
  'success' | 'warning' | 'info' | 'danger' | 'powerpoint' | 'neutral' | 'overlay';

/**
 * shadcn's badge (`components/ui/badge.tsx`): `neutral` its `secondary`, `danger` its `destructive`;
 * the other tones tint as `destructive` does (10 % fill, coloured text).
 */
const TONES: Record<BadgeTone, { variant: 'secondary' | 'destructive'; className?: string }> = {
  success: { variant: 'secondary', className: 'bg-success/10 text-success' },
  warning: { variant: 'secondary', className: 'bg-warning/10 text-warning' },
  info: { variant: 'secondary', className: 'bg-info/10 text-info' },
  danger: { variant: 'destructive' },
  powerpoint: { variant: 'secondary', className: 'bg-powerpoint/10 text-powerpoint' },
  neutral: { variant: 'secondary' },
  /** Over a slide or thumbnail: dark frosted chip; full `fg` so it reads over bright slides. */
  overlay: { variant: 'secondary', className: 'bg-scrim text-fg backdrop-blur-sm dark-ink' },
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /**
   * A single icon or mark in a 24px square chip (origin logos on a thumbnail). Give it an
   * accessible name (`aria-label` or a labelled icon) or a `title`.
   */
  iconOnly?: boolean;
  children: ReactNode;
}

export function Badge({
  tone = 'neutral',
  iconOnly = false,
  children,
  className,
  ...props
}: BadgeProps) {
  const { variant, className: toneClass } = TONES[tone];
  return (
    <ShadcnBadge
      variant={variant}
      className={cn(
        toneClass,
        // The mark keeps its own size (shadcn shrinks a badge's svg to 12px).
        iconOnly && 'size-6 rounded-lg px-0 py-0 [&>svg]:size-auto!',
        className,
      )}
      {...props}
    >
      {children}
    </ShadcnBadge>
  );
}
