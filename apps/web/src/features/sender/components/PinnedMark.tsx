import { cn } from '@/lib/utils';
import { BellSlashIcon, PushPinIcon } from '@phosphor-icons/react';

/** A chat or mail pinned to the top of its list („Angepinnt“). */
export function PinnedMark({ className }: { className?: string }) {
  return (
    <PushPinIcon
      className={cn('size-3.5 shrink-0', 'shrink-0 rotate-45 text-muted-foreground', className)}
      aria-label="Angepinnt"
      role="img"
    />
  );
}

/** A conversation muted („Stummschalten“): no count on the app's icon, no notification. */
export function MutedMark({ className }: { className?: string }) {
  return (
    <BellSlashIcon
      className={cn('size-3.5 shrink-0', 'shrink-0 text-muted-foreground', className)}
      aria-label="Stummgeschaltet"
      role="img"
    />
  );
}
