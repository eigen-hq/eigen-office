import type { ReactNode, Ref } from 'react';
import {
  DropIndicator as DropIndicatorPrimitive,
  GridList as GridListPrimitive,
  GridListItem as GridListItemPrimitive,
  useDragAndDrop,
  type DropTarget,
  type GridListItemProps as RacGridListItemProps,
  type GridListProps as RacGridListProps,
  type KeyboardEvent,
} from 'react-aria-components';
import { Icon } from './Icon';
import { Button as ShadcnButton } from './shadcn/button';
import { cn } from './shadcn/utils';

/*
 * Rows or tiles with keyboard navigation, actions and dragging – React Aria's GridList (shadcn has
 * none; its items' look: a rounded row, the focus ring where the keys are). `layout="grid"` walks
 * tiles in two directions. Dragged to reorder with `useDragAndDrop` (its `renderDropIndicator`:
 * `GridListDropIndicator`), by the row or its `GridListDragHandle`.
 */

export { useDragAndDrop, type DropTarget };

export type GridListProps<T extends object> = Omit<RacGridListProps<T>, 'className'> & {
  className?: string;
  ref?: Ref<HTMLDivElement>;
};

/** React Aria's GridList: one Tab stop, the arrows walk the items. */
export function GridList<T extends object>({ className, ...props }: GridListProps<T>) {
  return <GridListPrimitive {...props} className={cn('outline-none', className)} />;
}

export type GridListItemProps<T extends object> = Omit<
  RacGridListItemProps<T>,
  'className' | 'children'
> & {
  className?: string;
  children: ReactNode;
};

/** One row or tile: the focus ring where the keys are, faint while it is dragged. */
export function GridListItem<T extends object>({ className, ...props }: GridListItemProps<T>) {
  return (
    <GridListItemPrimitive
      {...props}
      className={cn(
        'rounded-md outline-none data-dragging:opacity-50 data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
        className,
      )}
    />
  );
}

/**
 * The handle a row is dragged by (React Aria's drag button: Enter on it starts dragging with the
 * keys too) – shadcn's ghost icon button. `onKeyDown`: React Aria's key event (`continuePropagation`
 * for the keys it leaves).
 */
export function GridListDragHandle({
  label,
  className,
  onKeyDown,
}: {
  label: string;
  className?: string;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <ShadcnButton
      slot="drag"
      variant="ghost"
      size="icon"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('cursor-grab text-muted-foreground', className)}
    >
      <Icon name="dragIndicator" size={20} />
    </ShadcnButton>
  );
}

/** Where a dragged row would land: a line between the rows. */
export function GridListDropIndicator({ target }: { target: DropTarget }) {
  return (
    <DropIndicatorPrimitive
      target={target}
      className="h-0.5 rounded-full data-drop-target:bg-primary"
    />
  );
}
