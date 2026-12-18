import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  DropIndicator as DropIndicatorPrimitive,
  GridList as GridListPrimitive,
  GridListItem as GridListItemPrimitive,
  useDragAndDrop,
  type DropItem,
  type DropTarget,
  type GridListItemProps as RacGridListItemProps,
  type GridListItemRenderProps,
  type GridListProps as RacGridListProps,
  type Selection,
} from 'react-aria-components';
import { isTextTarget } from '@/lib/dom';
import { isModKey } from '@/lib/keyboard';
import { useMarqueeSelect } from '@/lib/marquee-select';
import { overlayOpen } from '@/lib/overlays';
import { Icon } from '@/components/icon';
import { SelectionBox } from './SelectionMarks';
import { Button as ShadcnButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/*
 * Rows or tiles with keyboard navigation, actions and dragging – React Aria's GridList (shadcn has
 * none; its items' look: a rounded row, the focus ring where the keys are). `layout="grid"` walks
 * tiles in two directions. Dragged to reorder with `useDragAndDrop` (its `renderDropIndicator`:
 * `GridListDropIndicator`), by the row or its `GridListDragHandle`.
 *
 * A page's lists of things (Cloud's files) behave as the Finder's: `selection` (`useGridSelection`)
 * makes a click pick (⌘/⇧-click add), a double click or Enter `onAction` (open), ⌘A, Esc and a box
 * over empty space the page's.
 */

export { useDragAndDrop, type DropItem, type DropTarget, type Selection };

/** The attribute every selectable item carries, holding its id – the box finds items by it. */
export const SELECT_ID = 'data-select-id';

const NONE: ReadonlySet<string> = new Set();

/** What a list needs of the page's picks (`useGridSelection`). */
export interface GridSelection {
  selected: ReadonlySet<string>;
  /** React Aria's new selection – `'all'` (⌘A in the list) is every one of `all`. */
  select: (keys: Selection, all: readonly string[]) => void;
}

/**
 * A page's picks over its lists – one set, however many lists (columns side by side) show it:
 * each list takes it as its `selection`. ⌘A and Esc where the focus is in none of them (the lists
 * do their own), a box dragged over empty space (`onMouseDown` on the positioned `container`,
 * `box` drawn inside it – items carry `SELECT_ID`). Only `ids` count: what a filter hides is let go.
 */
export function useGridSelection(
  ids: readonly string[],
  container?: RefObject<HTMLElement | null>,
  /** What scrolls under the items, when it isn't the window. */
  scroller?: RefObject<HTMLElement | null>,
) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(NONE);
  const selectedIds = useMemo(() => ids.filter((id) => picked.has(id)), [ids, picked]);
  // React Aria's own set as it came (`select`), while all of it is shown: it holds where a ⇧
  // range starts – a copy would start every range at the list's top.
  const selected = useMemo(
    () => (selectedIds.length === picked.size ? picked : new Set(selectedIds)),
    [selectedIds, picked],
  );
  const clear = () => setPicked(NONE);
  const pickOne = (id: string) => setPicked(new Set([id]));
  const select: GridSelection['select'] = (keys, all) =>
    setPicked(keys === 'all' ? new Set(all) : (keys as ReadonlySet<string>));

  const onKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || isTextTarget(event.target) || overlayOpen()) return;
    if (event.key === 'Escape' && selectedIds.length > 0) {
      event.preventDefault();
      clear();
    } else if (event.key.toLowerCase() === 'a' && isModKey(event) && !event.altKey && ids.length) {
      event.preventDefault();
      setPicked(new Set(ids));
    }
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // The box: what it touches is picked, with what was picked before when ⌘/⇧ is held.
  const boxRef = useRef<HTMLDivElement>(null);
  const base = useRef<ReadonlySet<string>>(NONE);
  const fallback = useRef<HTMLElement | null>(null);
  const marquee = useMarqueeSelect(container ?? fallback, boxRef, {
    attribute: SELECT_ID,
    onStart: (additive) => {
      base.current = additive ? selected : NONE;
    },
    onChange: (hits) => setPicked(new Set([...base.current, ...hits])),
    onClick: (additive) => {
      if (!additive) clear();
    },
    ...(scroller ? { scroller } : {}),
  });

  return {
    selected,
    selectedIds,
    select,
    pickOne,
    clear,
    // Nothing to pick on the page: no box drawn over nothing.
    onMouseDown: container && ids.length > 0 ? marquee.onMouseDown : undefined,
    box: marquee.active ? <SelectionBox ref={boxRef} /> : null,
  };
}

/**
 * The props that make a `GridList` the page's (`useGridSelection`): Finder's picking – a click
 * picks one, ⌘ adds, ⇧ a range; a double click or Enter is the list's `onAction`.
 */
export function gridSelectionProps(selection: GridSelection, all: readonly string[]) {
  return {
    selectionMode: 'multiple' as const,
    selectionBehavior: 'replace' as const,
    selectedKeys: selection.selected,
    onSelectionChange: (keys: Selection) => selection.select(keys, all),
  };
}

/**
 * On a control inside an item (its menu, a picker, a button): a press there – or Enter, Space –
 * neither picks, opens nor drags the item.
 */
export const itemControlProps = {
  onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
  onKeyDown: (event: ReactKeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  },
};

/** On a field inside an item (a name typed anew): its keys and presses its own – no typing ahead, no pick, no drag. */
export const itemFieldProps = {
  onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
  onKeyDown: (event: ReactKeyboardEvent) => event.stopPropagation(),
};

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
  /** What it shows – or by its state (`isDropTarget`, `isSelected` …). */
  children: ReactNode | ((state: GridListItemRenderProps) => ReactNode);
  /**
   * Dragged by the whole item: the name of its hidden drag button, by which keys and screen
   * readers drag it (React Aria's `slot="drag"`).
   */
  dragLabel?: string;
};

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
            <ShadcnButton
              slot="drag"
              aria-label={dragLabel}
              {...itemControlProps}
              onClick={(event) => event.stopPropagation()}
              className="sr-only"
            >
              {null}
            </ShadcnButton>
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
    <ShadcnButton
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
