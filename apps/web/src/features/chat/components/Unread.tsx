import { accentColor, onAccentClass } from '@/lib/accent';
import { useOwnColor } from '@/lib/api';
import { CountBadge } from '@/components/ui/count-badge';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

/**
 * What is unread: a count in one's own colour (Einstellungen), „@“ in its place where someone wrote
 * one's name and nothing is counted (a muted chat) – shadcn's badge, its colour and mono digits ours.
 */
export function Unread({ count, mentioned }: { count: number; mentioned?: boolean }) {
  const color = useOwnColor();
  if (count === 0 && !mentioned) return null;
  return (
    <CountBadge
      count={count}
      aria-label={
        mentioned
          ? t('{{number}} ungelesen, du bist erwähnt', { number: count })
          : t('{{number}} ungelesen', { number: count })
      }
      className={cn('font-mono', color ? onAccentClass(color) : 'bg-logo text-white')}
      style={color ? { backgroundColor: accentColor(color) } : undefined}
    >
      {mentioned && count === 0 ? '@' : undefined}
    </CountBadge>
  );
}
