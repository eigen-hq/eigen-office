import type { ReactNode, Ref } from 'react';
import {
  Autocomplete,
  TagGroup as TagGroupPrimitive,
  TagList,
  type AutocompleteProps,
  type Key,
  type ListBoxItemProps as RacListBoxItemProps,
  type ListBoxProps as RacListBoxProps,
} from 'react-aria-components';
import {
  ComboboxChip,
  ComboboxGroup,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
} from '@/components/ui/combobox';
import { cn } from '@/lib/utils';

/*
 * Pick lists – people pickers, address suggestions: shadcn's combobox list and items (React Aria's
 * ListBox), its chips (React Aria's TagGroup). A field that filters them stands in an
 * `Autocomplete` around both: ↑ ↓ move the pick while the focus stays in the field, ↵ takes it.
 */

export { Autocomplete, type AutocompleteProps, type Key };

export type ListBoxProps<T extends object> = RacListBoxProps<T> & { ref?: Ref<HTMLDivElement> };

/** shadcn's combobox list: React Aria's ListBox. */
export function ListBox<T extends object>(props: ListBoxProps<T>) {
  return <ComboboxList {...props} />;
}

export interface ListBoxItemProps<T extends object> extends Omit<
  RacListBoxItemProps<T>,
  'children'
> {
  children: ReactNode;
}

/** shadcn's combobox item: a ListBox option, ticked while selected. */
export function ListBoxItem<T extends object>({ className, ...props }: ListBoxItemProps<T>) {
  return <ComboboxItem {...props} className={className as string | undefined} />;
}

/** A group of a list's options under its heading (a calendar's mailbox): shadcn's combobox group. */
export function ListBoxSection({
  title,
  className,
  children,
}: {
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ComboboxGroup className={className}>
      {title && <ComboboxLabel className="truncate">{title}</ComboboxLabel>}
      {children}
    </ComboboxGroup>
  );
}

/** A line between a list's options: shadcn's combobox separator. */
export function ListBoxSeparator() {
  return <ComboboxSeparator />;
}

/**
 * Chips in a row (whom a mail goes to): React Aria's TagGroup with shadcn's combobox chips, each
 * with its ✕ (`onRemove`); ⌫/Entf on a focused one takes it away too.
 */
export function TagGroup<T extends { id: Key }>({
  label,
  items,
  onRemove,
  children,
  className,
}: {
  label: string;
  items: readonly T[];
  onRemove: (keys: Set<Key>) => void;
  children: (item: T) => ReactNode;
  className?: string;
}) {
  return (
    <TagGroupPrimitive aria-label={label} onRemove={onRemove} className="contents">
      <TagList items={items} className={cn('contents', className)}>
        {(item) => children(item)}
      </TagList>
    </TagGroupPrimitive>
  );
}

/** One chip of a `TagGroup`: shadcn's combobox chip; React Aria names its ✕ (its word + the chip). */
export function Tag({
  id,
  textValue,
  className,
  children,
}: {
  id: Key;
  textValue: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ComboboxChip id={id} textValue={textValue} className={className}>
      {children}
    </ComboboxChip>
  );
}
