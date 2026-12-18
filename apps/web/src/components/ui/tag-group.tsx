import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  TagGroup as TagGroupPrimitive,
  TagList as TagListPrimitive,
  Tag as TagPrimitive,
  type TagGroupProps,
  type TagListProps,
  type TagProps,
} from 'react-aria-components';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

/*
 * Chips in a row (whom a mail goes to): React Aria's TagGroup in shadcn's way – shadcn has no tag
 * group of its own, so its chips are the combobox's (`components/ui/combobox.tsx`). ← → walk the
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
  showRemove = true,
  ...props
}: Omit<TagProps, 'children' | 'className'> & {
  className?: string;
  showRemove?: boolean;
  children?: ReactNode;
}) {
  return (
    <TagPrimitive
      data-slot="tag"
      className={cn(
        'flex h-[calc(--spacing(5.25))] w-fit items-center justify-center gap-1 rounded-sm bg-muted px-1.5 text-xs font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=tag-remove]:pr-0',
        className,
      )}
      {...props}
    >
      {children}
      {showRemove && (
        <Button
          slot="remove"
          variant="ghost"
          size="icon-xs"
          className="-ml-1 opacity-50 hover:opacity-100"
          data-slot="tag-remove"
        >
          <Icon name="close" className="pointer-events-none" />
        </Button>
      )}
    </TagPrimitive>
  );
}

export { TagGroup, TagList, Tag };
