import { cn } from '@/lib/utils';
import { PushPinIcon } from '@phosphor-icons/react';

/** A chat or mail pinned to the top of its list („Angepinnt“). */
export function PinnedMark({ className }: { className?: string }) {
  return (
    <PushPinIcon
      className={cn('size-3.5 shrink-0 rotate-45 text-muted-foreground', className)}
      aria-label="Angepinnt"
      role="img"
    />
  );
}
