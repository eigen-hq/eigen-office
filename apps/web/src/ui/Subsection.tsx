import { useId, useState, type ReactNode } from 'react';
import { CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';

export interface SubsectionProps {
  title: string;
  /** Leading mark in the heading, e.g. a provider logo (16–18px). */
  icon?: ReactNode;
  description?: ReactNode;
  /** Right of the heading, e.g. a small "Verbinden" button. */
  aside?: ReactNode;
  /** Layout only (margins, `order-*`). */
  className?: string;
  /** The heading opens and closes the content (shadcn's collapsible); closed at first. */
  collapsible?: boolean;
  children?: ReactNode;
}

/**
 * A group inside a `Section` card: the card's header parts (`components/ui/card.tsx`) one step down
 * (h3), optional explanation, content. Stack them in a `divide-y` column so hidden groups leave no
 * stray rule.
 */
export function Subsection({
  title,
  icon,
  description,
  aside,
  className,
  collapsible = false,
  children,
}: SubsectionProps) {
  const headingId = useId();
  const [open, setOpen] = useState(!collapsible);
  const heading = (
    <>
      {icon}
      {title}
    </>
  );
  const header = (
    // The section card's spacing is not this group's: flush with the card's content.
    <CardHeader className="px-0">
      <CardTitle
        id={headingId}
        role="heading"
        aria-level={3}
        className={cn('text-sm', (icon || collapsible) && 'flex items-center gap-2')}
      >
        {collapsible ? (
          <CollapsibleTrigger className="-ml-1 flex items-center gap-1 rounded-md pr-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Icon
              name={open ? 'expandMore' : 'chevronRight'}
              size={18}
              className="shrink-0 text-muted-foreground"
            />
            {heading}
          </CollapsibleTrigger>
        ) : (
          heading
        )}
      </CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
      {aside && <CardAction>{aside}</CardAction>}
    </CardHeader>
  );
  if (!collapsible)
    return (
      <section aria-labelledby={headingId} className={cn('flex flex-col gap-3', className)}>
        {header}
        {children}
      </section>
    );
  return (
    <Collapsible
      isExpanded={open}
      onExpandedChange={setOpen}
      className={cn('flex flex-col gap-3', className)}
    >
      {header}
      <CollapsibleContent className="flex flex-col gap-3">{open && children}</CollapsibleContent>
    </Collapsible>
  );
}
