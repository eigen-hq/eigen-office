import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';

/** A chat or mail pinned to the top of its list („Angepinnt“). */
export function PinnedMark({ className }: { className?: string }) {
  return (
    <Icon
      name="pushPin"
      size={14}
      className={cn('shrink-0 rotate-45 text-muted-foreground', className)}
      label="Angepinnt"
    />
  );
}

/** A conversation muted („Stummschalten“): no count on the app's icon, no notification. */
export function MutedMark({ className }: { className?: string }) {
  return (
    <Icon
      name="notificationsOff"
      size={14}
      className={cn('shrink-0 text-muted-foreground', className)}
      label="Stummgeschaltet"
    />
  );
}
