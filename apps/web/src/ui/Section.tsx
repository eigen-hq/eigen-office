import { useId, type ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';

export interface SectionProps {
  /** Anchor for links into the page, e.g. `#einladen`. */
  id?: string;
  title: string;
  /** Leading icon in the heading (muted), e.g. the onboarding cards. */
  icon?: IconName;
  description?: ReactNode;
  /** Right of the heading, e.g. a count or an action. */
  aside?: ReactNode;
  /**
   * `below` on phones: a wide aside (a segmented control) goes under the heading there instead of
   * squeezing it; from `sm` on it stays to the right.
   */
  asideOnPhones?: 'right' | 'below';
  /** `danger`: red heading and a red edge (leave / delete). */
  tone?: 'default' | 'danger';
  /** `compact` (the onboarding cards): shadcn's card has one spacing; kept for our own look later. */
  density?: 'default' | 'compact';
  /** Layout only (`order-*`, margins); the look comes from the props. */
  className?: string;
  /** Optional: a section can be just a heading with an aside. */
  children?: ReactNode;
}

/**
 * A settings card – shadcn's card (`components/ui/card.tsx`): heading, short explanation, aside as its
 * action, content (workspace, account, setup pages). A region named by its heading.
 */
export function Section({
  id,
  title,
  icon,
  description,
  aside,
  asideOnPhones = 'right',
  tone = 'default',
  className,
  children,
}: SectionProps) {
  const headingId = useId();
  const below = asideOnPhones === 'below';
  return (
    <Card
      id={id}
      role="region"
      aria-labelledby={headingId}
      className={cn('scroll-mt-4', tone === 'danger' && 'ring-destructive/30', className)}
    >
      <CardHeader className={cn(below && 'max-sm:grid-cols-1!')}>
        <CardTitle
          id={headingId}
          role="heading"
          aria-level={2}
          className={cn(icon && 'flex items-center gap-2', tone === 'danger' && 'text-destructive')}
        >
          {icon && <Icon name={icon} size={20} className="text-muted-foreground" />}
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {aside && (
          <CardAction
            className={cn(
              below &&
                'max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-auto max-sm:justify-self-start',
            )}
          >
            {aside}
          </CardAction>
        )}
      </CardHeader>
      {children && (
        <CardContent className="flex flex-col gap-(--card-spacing)">{children}</CardContent>
      )}
    </Card>
  );
}
