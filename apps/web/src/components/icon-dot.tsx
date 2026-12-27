import { useState, type CSSProperties } from 'react';
import { DotGrow } from '@/components/motion';
import { CountSign } from '@/components/ui/count-badge';
import { accentColor, onAccentClass } from '@/lib/accent';
import { useOwnColor } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * That something is there, on an icon's corner: a dot as Slack's, always in one's own
 * colour (the user, 2026-12-24), the number on it as `Unread`'s. With a `count` it grows to that number
 * under the pointer or with the keyboard on it, and is it all the time where one is (`open`). The ring keeps
 * it off the icon, as shadcn's `AvatarBadge`, which itself only goes on an avatar. For the eye alone:
 * the link says in words what is there.
 */
export function IconDot({
  count,
  shown = true,
  open = false,
  className,
}: {
  count?: number;
  /** Whether anything is there: come or gone while it is in the page, it grows in and shrinks away. */
  shown?: boolean;
  open?: boolean;
  className?: string;
}) {
  const color = useOwnColor();
  // Shrinking away it keeps the last number, no „0“.
  const [last, setLast] = useState(count);
  if (shown && last !== count) setLast(count);
  const number = shown ? count : last;
  return (
    <DotGrow
      aria-hidden
      shown={shown}
      open={open}
      data-slot="icon-dot"
      className={cn(
        'pointer-events-none absolute font-mono text-xs font-medium ring-2 ring-background',
        color ? onAccentClass(color) : 'text-white',
        className,
      )}
      style={{ '--dot': color ? accentColor(color) : 'var(--color-logo)' } as CSSProperties}
    >
      {number === undefined ? undefined : <CountSign count={number} />}
    </DotGrow>
  );
}
