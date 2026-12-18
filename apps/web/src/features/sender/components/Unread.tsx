import { cn } from '@/lib/utils';
import { accentColor, onAccentClass } from '@/lib/accent';
import { useOwnColor } from '@/lib/api';

/** What is unread: a count in one's own colour (Einstellungen), „@“ when someone wrote one's name. */
export function Unread({ count, mentioned }: { count: number; mentioned?: boolean }) {
  const color = useOwnColor();
  if (count === 0 && !mentioned) return null;
  return (
    <span
      aria-label={mentioned ? `${count} ungelesen, du bist erwähnt` : `${count} ungelesen`}
      className={cn(
        'flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-micro font-semibold tabular-nums',
        color ? onAccentClass(color) : 'bg-logo text-white',
      )}
      style={color ? { backgroundColor: accentColor(color) } : undefined}
    >
      {mentioned && count === 0 ? '@' : count}
    </span>
  );
}
