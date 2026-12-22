import { type ReactNode } from 'react';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';

/**
 * A part of a column beside a thing (a person's profile), free on the page and parted from the next
 * by room alone (a line would read as a handle to drag): its icon and a small heading that says
 * what kind of thing stands under it.
 */
export function AsidePart({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: PhosphorIcon;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="flex shrink-0 flex-col gap-2.5">
      <h3 className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="size-4 shrink-0" />
        {label}
      </h3>
      {children}
    </section>
  );
}
