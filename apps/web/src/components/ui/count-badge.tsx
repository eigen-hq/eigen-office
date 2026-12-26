import { InfinityIcon } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * What every count shows: its digit, over 9 a sign in its place – never „9+“ (the user, 2026-12-26), so
 * the badge stays a circle. As large as shadcn's badge has its icons and in the number's colour, in a side
 * bar row too (it makes all its icons 16px, and dark where it is picked). A screen reader still hears the
 * number.
 */
function CountSign({ count }: { count: number }) {
  if (count <= 9) return count;
  return (
    <>
      <InfinityIcon aria-hidden weight="bold" className="size-3! text-current!" />
      <span className="sr-only">{count}</span>
    </>
  );
}

/**
 * A number as shadcn's badge – the way its docs do one: always a circle (its own padding is a word's
 * and makes one digit wider than high).
 */
function CountBadge({
  count,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, 'render'> & { count: number }) {
  return (
    <Badge className={cn('min-w-5 px-1 tabular-nums', className)} {...props}>
      {children ?? <CountSign count={count} />}
    </Badge>
  );
}

export { CountBadge, CountSign };
