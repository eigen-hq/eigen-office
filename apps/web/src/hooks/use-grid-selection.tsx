import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react';
import type { Selection } from 'react-aria-components';
import { isTextTarget } from '@/lib/dom';
import { isModKey } from '@/lib/keyboard';
import { useMarqueeSelect } from '@/lib/marquee-select';
import { overlayOpen } from '@/lib/overlays';
import { SELECT_ID } from '@/components/ui/grid-list';
import { SelectionBox } from '@/components/selection-marks';

/*
 * A page's lists of things (Cloud's files) as the Finder's: one set of picks over its
 * `GridList`s (`components/ui/grid-list`) – a click picks, ⌘/⇧-click adds, a double click or Enter
 * is the list's `onAction`; ⌘A, Esc and a box over empty space are the page's.
 */

const NONE: ReadonlySet<string> = new Set();
type AriaSet = new (
  keys: Iterable<string>,
  anchorKey: string,
  currentKey: string,
) => ReadonlySet<string>;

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
  // React Aria's own kind of set (its `Selection`, not exported): it holds where a ⇧-click's range
  // starts – a plain set makes such a click pick only its own row. Taken from the first it hands
  // over (`select`), so one picked here (opened by j/k) starts a range as a clicked one does.
  const ariaSet = useRef<AriaSet | null>(null);
  const pickOne = (id: string) =>
    setPicked((was) =>
      // Already that one alone (a click picked it, then it opened): React Aria's own kept.
      was.size === 1 && was.has(id)
        ? was
        : ariaSet.current
          ? new ariaSet.current([id], id, id)
          : new Set([id]),
    );
  const select: GridSelection['select'] = (keys, all) => {
    if (keys !== 'all' && keys.constructor !== Set) ariaSet.current = keys.constructor as AriaSet;
    setPicked(keys === 'all' ? new Set(all) : (keys as ReadonlySet<string>));
  };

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
