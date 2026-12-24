import { accentColor } from '@/lib/accent';
import { useOwnColor } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * That something is there, on an icon's corner: a dot as Slack's, no number (the user, 2026-12-24).
 * Something new in it: one's own colour, as `Unread`'s; merely open: grey – on the picked place's ink
 * (`onInk`) the ink's own text colour. Its ring keeps it off the icon, as shadcn's `AvatarBadge`, which
 * itself only goes on an avatar. For the eye alone: the link says in words what is there.
 */
export function IconDot({
  unread,
  onInk,
  className,
}: {
  unread: boolean;
  onInk: boolean;
  className?: string;
}) {
  const color = useOwnColor();
  return (
    <span
      aria-hidden
      data-slot="icon-dot"
      data-unread={unread || undefined}
      className={cn(
        'pointer-events-none absolute size-2 rounded-full ring-2',
        onInk ? 'ring-primary' : 'ring-background',
        unread ? 'bg-logo' : onInk ? 'bg-primary-foreground' : 'bg-muted-foreground',
        className,
      )}
      style={unread && color ? { backgroundColor: accentColor(color) } : undefined}
    />
  );
}
