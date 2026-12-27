import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FIELD_FOCUSED_WITHIN, FIELD_GROUND } from '@/lib/field-ground';
import {
  Group,
  Input as InputPrimitive,
  TagGroup as TagGroupPrimitive,
  TagList as TagListPrimitive,
  Tag as TagPrimitive,
  type TagGroupProps,
  type TagListProps,
  type TagProps,
} from 'react-aria-components';

import { Button } from '@/components/ui/button';
import { XIcon } from '@phosphor-icons/react';

/*
 * Chips in a row (whom a mail goes to): React Aria's TagGroup in shadcn's way – shadcn has no tag
 * group of its own, so its chips are its combobox's chips (registry `combobox`). ← → walk the
 * chips; the ✕ of one, ⌫ or Entf on it calls the group's `onRemove`.
 */

function TagGroup({
  className,
  ...props
}: Omit<TagGroupProps, 'className'> & { className?: string }) {
  return (
    <TagGroupPrimitive data-slot="tag-group" className={cn('contents', className)} {...props} />
  );
}

function TagList<T extends object>({
  className,
  ...props
}: Omit<TagListProps<T>, 'className'> & { className?: string }) {
  return <TagListPrimitive data-slot="tag-list" className={cn('contents', className)} {...props} />;
}

/** A chip with its ✕ (React Aria names it: its word and the chip's). */
function Tag({
  className,
  children,
  ...props
}: Omit<TagProps, 'children' | 'className'> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <TagPrimitive
      data-slot="combobox-chip"
      className={cn(
        'flex h-[calc(--spacing(5.25))] w-fit items-center justify-center gap-1 rounded-sm bg-muted px-1.5 text-xs font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pr-0',
        className,
      )}
      {...props}
    >
      {children}
      <Button
        slot="remove"
        variant="ghost"
        size="icon-xs"
        className="-ml-1 opacity-50 hover:opacity-100"
        data-slot="combobox-chip-remove"
      >
        <XIcon className="pointer-events-none" />
      </Button>
    </TagPrimitive>
  );
}

/*
 * The field the chips stand in, with the input typed into after them, the row wrapping: shadcn's
 * combobox chips (registry `combobox`, aria-nova) – without its ComboBox, whose value the chips
 * here are not (`TagGroup`'s `onRemove`, the field's own keys).
 */
function ComboboxChips({ children, className, ...props }: ComponentProps<typeof Group>) {
  return (
    <Group
      data-slot="combobox-chips"
      className={cn(
        FIELD_GROUND,
        FIELD_FOCUSED_WITHIN,
        'flex min-h-(--row-height) flex-wrap items-center gap-1 rounded-lg border bg-clip-padding px-2.5 py-1 text-sm transition-colors has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    >
      {children}
    </Group>
  );
}

function ComboboxChipsInput({ className, ...props }: ComponentProps<typeof InputPrimitive>) {
  return (
    <InputPrimitive
      data-slot="combobox-chip-input"
      className={cn('min-w-16 flex-1 outline-none', className)}
      {...props}
    />
  );
}

export { TagGroup, TagList, Tag, ComboboxChips, ComboboxChipsInput };
