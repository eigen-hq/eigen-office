import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * A number as shadcn's badge – the way its docs do one: a single digit is a circle, „9+“ (the most it says) a
 * pill (its own padding is a word's and makes one digit wider than high).
 */
function CountBadge({
  count,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, 'render'> & { count: number }) {
  return (
    <Badge className={cn('min-w-5 px-1 tabular-nums', className)} {...props}>
      {children ?? (count > 9 ? '9+' : count)}
    </Badge>
  );
}

export { CountBadge };
