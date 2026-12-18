import type { ComponentPropsWithRef } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export type GlassPanelTone = 'default' | 'elevated';

type GlassPanelProps = {
  /** `elevated` was the more opaque glass over busy content – shadcn's card is opaque either way. */
  tone?: GlassPanelTone;
} & ComponentPropsWithRef<'div'>;

/**
 * UI kit "Pill": the container of every floating control – shadcn's card (`components/ui/card.tsx`)
 * as a box only: no padding, gap or column of its own (each caller lays out its row), nothing
 * clipped (a focus ring at its edge).
 */
export function GlassPanel({ tone = 'default', className, ...props }: GlassPanelProps) {
  return (
    <Card
      data-tone={tone}
      className={cn('flex-row gap-0 overflow-visible py-0', className)}
      {...props}
    />
  );
}
