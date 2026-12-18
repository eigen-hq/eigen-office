import type { Ref } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import {
  composeRenderProps,
  Header as HeaderPrimitive,
  ListBoxItem as ListBoxItemPrimitive,
  ListBox as ListBoxPrimitive,
  ListBoxSection as ListBoxSectionPrimitive,
  Separator as SeparatorPrimitive,
  type HeaderProps,
  type ListBoxItemProps,
  type ListBoxProps,
  type ListBoxSectionProps,
  type SeparatorProps,
} from 'react-aria-components';

import { Icon } from '@/components/icon';

/*
 * A list to pick from (people pickers, address suggestions, a page's „/“ list): React Aria's
 * ListBox in shadcn's way – shadcn has no list box of its own, so its look is its combobox's list
 * and items' (registry `combobox`). A field that filters it stands in React Aria's
 * `Autocomplete` around both: ↑ ↓ move the pick while the focus stays in the field, ↵ takes it.
 */

function ListBox<T extends object>({
  className,
  ...props
}: ListBoxProps<T> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <ListBoxPrimitive
      data-slot="list-box"
      className={cn(
        'group/list-box no-scrollbar max-h-[inherit] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0',
        className,
      )}
      {...props}
    />
  );
}

// Ours besides shadcn's: `data-hovered` backs it under the pointer as under the keys – a list
// outside a combobox isn't focused by hover.
const listBoxItemVariants = cva(
  "relative flex w-full cursor-default items-center gap-2 rounded-md text-sm outline-hidden select-none data-focused:bg-accent data-focused:text-accent-foreground not-data-[variant=destructive]:data-focused:**:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'py-1 pr-8 pl-1.5',
        // Ours: a picture alone in a column as narrow as a folded side bar – no room for the
        // tick, so the picked one is backed instead.
        icon: 'size-9 justify-center p-0 data-selected:bg-muted',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

/** An option, ticked while selected (`icon`: backed). */
function ListBoxItem<T extends object>({
  className,
  variant,
  children,
  ...props
}: ListBoxItemProps<T> & VariantProps<typeof listBoxItemVariants>) {
  return (
    <ListBoxItemPrimitive
      data-slot="list-box-item"
      textValue={typeof children === 'string' ? children : undefined}
      className={cn(listBoxItemVariants({ variant }), className)}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          {children}
          {variant !== 'icon' && (
            <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
              {isSelected ? <Icon name="check" className="pointer-events-none" /> : null}
            </span>
          )}
        </>
      ))}
    </ListBoxItemPrimitive>
  );
}

/** A group of options under its `ListBoxHeader` (a calendar's mailbox). */
function ListBoxSection<T extends object>({ className, ...props }: ListBoxSectionProps<T>) {
  return (
    <ListBoxSectionPrimitive data-slot="list-box-section" className={cn(className)} {...props} />
  );
}

function ListBoxHeader({ className, ...props }: HeaderProps) {
  return (
    <HeaderPrimitive
      data-slot="list-box-header"
      className={cn('px-2 py-1.5 text-xs text-muted-foreground', className)}
      {...props}
    />
  );
}

function ListBoxSeparator({ className, ...props }: SeparatorProps) {
  return (
    <SeparatorPrimitive
      data-slot="list-box-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

export { ListBox, ListBoxItem, ListBoxSection, ListBoxHeader, ListBoxSeparator };
export type { ListBoxItemProps, ListBoxProps };
