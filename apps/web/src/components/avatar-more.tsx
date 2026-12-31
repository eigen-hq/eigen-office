import { AvatarGroupCount } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { pluralize } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * The last in a list row's avatar group (a mail's files, a person's areas): how many more („+2“),
 * its tooltip the next one by name, then how many besides.
 */
export function AvatarMore({
  more,
  next,
  unnamed = '',
  className,
}: {
  more: number;
  /** The next one's name, where the list knows it. */
  next?: string;
  /** What it says where the list does not. */
  unnamed?: string;
  className?: string;
}) {
  if (more <= 0) return null;
  const words = !next
    ? unnamed
    : more > 1
      ? t('{{name}} und {{amount}}', {
          name: next,
          amount: pluralize(more - 1, t('weiterer'), t('weitere')),
        })
      : next;
  return (
    // shadcn writes the count `text-sm` at every size: `text-xs` as its own `sm` avatars.
    <TooltipTrigger>
      <AvatarGroupCount
        role="img"
        aria-label={words}
        className={cn('rounded-[25%] text-xs', className)}
      >
        +{more}
      </AvatarGroupCount>
      <Tooltip>{words}</Tooltip>
    </TooltipTrigger>
  );
}
