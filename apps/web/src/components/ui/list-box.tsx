import type { Ref } from 'react';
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

import { CheckIcon } from '@phosphor-icons/react';

/*
 * A list to pick from (people pickers, address suggestions, a page's „/“ list): React Aria's
 * ListBox – shadcn has no list box of its own, so its parts are its combobox's list, item, label
 * and separator as they ship (`ComboboxList` …, registry `combobox`). A field that filters it stands in React Aria's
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

/** An option, ticked while selected – shadcn's combobox item. */
function ListBoxItem<T extends object>({ className, children, ...props }: ListBoxItemProps<T>) {
  return (
    <ListBoxItemPrimitive
      data-slot="list-box-item"
      textValue={typeof children === 'string' ? children : undefined}
      className={cn(
        "relative flex w-full cursor-pointer items-center gap-2 rounded-md py-1 pr-8 pl-1.5 text-sm pointer-coarse:min-h-(--row-height) outline-hidden select-none data-focused:bg-accent data-focused:text-accent-foreground not-data-[variant=destructive]:data-focused:**:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          {children}
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
            {isSelected ? <CheckIcon className="pointer-events-none" /> : null}
          </span>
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
