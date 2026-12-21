import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  Ref,
} from 'react';
import {
  DropIndicator as DropIndicatorPrimitive,
  GridList as GridListPrimitive,
  GridListHeader as GridListHeaderPrimitive,
  GridListItem as GridListItemPrimitive,
  GridListSection as GridListSectionPrimitive,
  type DropTarget,
  type GridListHeaderProps,
  type GridListSectionProps,
  type GridListItemProps as RacGridListItemProps,
  type GridListItemRenderProps,
  type GridListProps as RacGridListProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DotsSixVerticalIcon } from '@phosphor-icons/react';

/*
 * Rows or tiles with keyboard navigation, actions and dragging – React Aria's GridList in shadcn's
 * way (shadcn has none; its items' look: a rounded row, the focus ring where the keys are).
 * `layout="grid"` walks tiles in two directions. Dragged to reorder with React Aria's
 * `useDragAndDrop` (its `renderDropIndicator`: `GridListDropIndicator`), by the row or its
 * `GridListDragHandle`.
 *
 * A page's lists of things (Cloud's files) behave as the Finder's: `useGridSelection` +
 * `gridSelectionProps` (`hooks/use-grid-selection`) make a click pick (⌘/⇧-click add), a double
 * click or Enter `onAction` (open), ⌘A, Esc and a box over empty space the page's.
 */

/** The attribute every selectable item carries, holding its id – a box drawn over a page's lists
 * (`hooks/use-grid-selection`) finds items by it. */
export const SELECT_ID = 'data-select-id';

/**
 * On a control inside an item (its menu, a picker, a button): a press there – or Enter, Space –
 * neither picks, opens nor drags the item.
 */
export const itemControlProps = {
  onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
  onKeyDown: (event: ReactKeyboardEvent & { continuePropagation?: () => void }) => {
    const own = event.key === 'Enter' || event.key === ' ';
    // On a React Aria button its keys stop by themselves: the others go on to the page.
    if (event.continuePropagation) {
      if (!own) event.continuePropagation();
    } else if (own) event.stopPropagation();
  },
};

/** On a field inside an item (a name typed anew): its keys and presses its own – no typing ahead, no pick, no drag. */
export const itemFieldProps = {
  onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
  onKeyDown: (event: ReactKeyboardEvent) => event.stopPropagation(),
};

type GridListProps<T extends object> = Omit<RacGridListProps<T>, 'className'> & {
  className?: string;
  ref?: Ref<HTMLDivElement>;
};

/** React Aria's GridList: one Tab stop, the arrows walk the items. */
export function GridList<T extends object>({ className, ...props }: GridListProps<T>) {
  return <GridListPrimitive {...props} className={cn('outline-none', className)} />;
}

type GridListItemProps<T extends object> = Omit<
  RacGridListItemProps<T>,
  'className' | 'children'
> & {
  className?: string;
  /** What it shows – or by its state (`isDropTarget`, `isSelected` …). */
  children: ReactNode | ((state: GridListItemRenderProps) => ReactNode);
  /**
   * Dragged by the whole item: the name of its hidden drag button, by which keys and screen
   * readers drag it (React Aria's `slot="drag"`).
   */
  dragLabel?: string;
};

/** A group of the list's items – the arrows walk on through it into the next. */
export function GridListSection<T extends object>(props: GridListSectionProps<T>) {
  return <GridListSectionPrimitive {...props} />;
}

/** A section's head: read out with it, never focused by the arrows. */
export function GridListHeader(props: GridListHeaderProps) {
  return <GridListHeaderPrimitive {...props} />;
}

/** One row or tile: the focus ring where the keys are, faint while it is dragged. */
export function GridListItem<T extends object>({
  className,
  children,
  dragLabel,
  ...props
}: GridListItemProps<T>) {
  return (
    <GridListItemPrimitive
      {...props}
      className={cn(
        'rounded-md outline-none data-dragging:opacity-50 data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
        className,
      )}
    >
      {(state) => (
        <>
          {typeof children === 'function' ? children(state) : children}
          {dragLabel && (
            <Button
              slot="drag"
              aria-label={dragLabel}
              {...itemControlProps}
              onClick={(event) => event.stopPropagation()}
              className="sr-only"
            >
              {null}
            </Button>
          )}
        </>
      )}
    </GridListItemPrimitive>
  );
}

/**
 * The handle a row is dragged by (React Aria's drag button: Enter on it starts dragging with the
 * keys too) – shadcn's ghost icon button. `onKeyDown`: the key as it comes – `preventDefault` keeps
 * React Aria's own handling off, `stopPropagation` the list's.
 */
export function GridListDragHandle({
  label,
  className,
  onKeyDown,
}: {
  label: string;
  className?: string;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Button
      slot="drag"
      variant="ghost"
      size="icon"
      aria-label={label}
      // Its press its own (the kit's button lets presses bubble): not the row's too.
      onPointerDown={itemControlProps.onPointerDown}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        itemControlProps.onKeyDown(event);
      }}
      className={cn('cursor-grab', className)}
    >
      <DotsSixVerticalIcon />
    </Button>
  );
}

/**
 * Where a dragged card would land: an empty card in its place, the others moving aside (the user,
 * 2026-12-21) – its size from `className`; while it is not the target it takes no room.
 */
export function GridListDropBox({ target, className }: { target: DropTarget; className?: string }) {
  return (
    <DropIndicatorPrimitive
      target={target}
      className={cn('hidden rounded-xl bg-muted data-drop-target:block', className)}
    />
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
