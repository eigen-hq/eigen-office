import { accentColor, onAccentClass } from '@/lib/accent';
import { useOwnColor } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * That something is there, on an icon's corner: a dot as Slack's (the user, 2026-12-24). With a
 * `count` it is that number under the pointer or with the keyboard on it (in a `group/menu-button`),
 * and all the time where one is (`open`). Something new in it: one's own colour, as `Unread`'s; merely
 * open: a grey dot, its number black. The ring keeps it off the icon, as shadcn's `AvatarBadge`, which
 * itself only goes on an avatar. For the eye alone: the link says in words what is there.
 */
export function IconDot({
  count,
  open = false,
  unread,
  className,
}: {
  count?: number;
  open?: boolean;
  unread: boolean;
  className?: string;
}) {
  const color = useOwnColor();
  return (
    <span
      aria-hidden
      data-slot="icon-dot"
      data-unread={unread || undefined}
      className={cn(
        'pointer-events-none absolute flex h-2 min-w-2 items-center justify-center rounded-full font-mono text-xs font-medium ring-2 ring-background',
        !unread
          ? open
            ? 'bg-primary text-primary-foreground'
            : 'bg-muted-foreground text-primary-foreground group-hover/menu-button:bg-primary group-focus-visible/menu-button:bg-primary'
          : color
            ? onAccentClass(color)
            : 'bg-logo text-white',
        count !== undefined &&
          'group-hover/menu-button:h-4 group-hover/menu-button:min-w-4 group-focus-visible/menu-button:h-4 group-focus-visible/menu-button:min-w-4',
        open && 'h-4 min-w-4',
        className,
      )}
      style={unread && color ? { backgroundColor: accentColor(color) } : undefined}
    >
      {count !== undefined && (
        <span
          className={cn(
            'px-1',
            !open && 'hidden group-hover/menu-button:block group-focus-visible/menu-button:block',
          )}
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </span>
  );
}
