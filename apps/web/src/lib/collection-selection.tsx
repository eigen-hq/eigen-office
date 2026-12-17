import { useRef, type MouseEvent, type RefObject } from 'react';
import { SELECT_ID } from '@/ui/GridList';
import { SelectionBox } from '@/ui/SelectionMarks';
import { useMarqueeSelect } from './marquee-select';
import { useMultiSelect } from './multi-select';

/** The attribute every selectable item of a collection carries, holding its id. */
export { SELECT_ID };

/**
 * Marks the button that opens an item, as a link would (a to-do's title opens its panel): a
 * modified click on it picks the item, as on a link – other buttons keep theirs.
 */
export const ITEM_OPENS = 'data-item-opens';

/** Clicks on these inside an item keep their own meaning, even with a modifier key. */
const ITEM_CONTROLS = `button:not([${ITEM_OPENS}]), input, [role="menu"], [role="listbox"], [role="option"]`;

/**
 * Selection on a page of items – "Präsentationen", "Bibliothek" (templates and fonts) – one
 * behaviour everywhere: ⌘/Shift-click, ⌘A, Escape and a box dragged over empty space
 * (`useMultiSelect` + `useMarqueeSelect`). Put `onMouseDown` and `selectionStyle` on the
 * positioned page (`containerRef`), render `box` inside it and spread `itemProps(id)` on each item.
 */
export function useCollectionSelection(
  containerRef: RefObject<HTMLElement | null>,
  visibleIds: readonly string[],
  /** What scrolls under the items, when it isn't the window (`containerRef` lies inside it). */
  scroller?: RefObject<HTMLElement | null>,
) {
  // ⌘A and a Shift range go by what stands on the page, as it is shown – not what a folded group
  // hides.
  const selection = useMultiSelect(visibleIds, () => {
    const container = containerRef.current;
    if (!container) return null;
    return Array.from(container.querySelectorAll(`[${SELECT_ID}]`), (el) =>
      el.getAttribute(SELECT_ID)!,
    );
  });
  const boxRef = useRef<HTMLDivElement>(null);
  const marquee = useMarqueeSelect(containerRef, boxRef, {
    attribute: SELECT_ID,
    ...selection.marquee,
    ...(scroller ? { scroller } : {}),
  });
  return {
    ...selection,
    // Nothing to pick on the page (a calendar, a form): no box drawn over nothing.
    onMouseDown: visibleIds.length > 0 ? marquee.onMouseDown : undefined,
    box: marquee.active ? <SelectionBox ref={boxRef} /> : null,
  };
}

export interface SelectableItems {
  selected: ReadonlySet<string>;
  /** ⌘/Ctrl/Shift-click on an item, or a plain one while several are selected; true when it changed the selection. */
  onModifiedClick: (id: string, event: MouseEvent) => boolean;
  /** Right click on one of several selected: their shared actions instead of its own. */
  onSelectionMenu: (at: { x: number; y: number }) => void;
}

/**
 * Props for one item of a collection (its `<li>`): the id the selection box finds, a modified
 * click selecting instead of opening, a right click on the selection opening its menu.
 * `ownControls`: more places inside the item that keep their clicks.
 */
export function selectableItemProps(
  id: string,
  { selected, onModifiedClick, onSelectionMenu }: SelectableItems,
  ownControls?: string,
) {
  const controls = ownControls ? `${ownControls}, ${ITEM_CONTROLS}` : ITEM_CONTROLS;
  return {
    [SELECT_ID]: id,
    'data-selected': selected.has(id) ? '' : undefined,
    onClickCapture: (event: MouseEvent) => {
      if ((event.target as Element).closest(controls)) return;
      if (onModifiedClick(id, event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onContextMenuCapture: (event: MouseEvent) => {
      if (event.shiftKey || selected.size < 2 || !selected.has(id)) return;
      event.preventDefault();
      event.stopPropagation();
      onSelectionMenu({ x: event.clientX, y: event.clientY });
    },
  };
}
