import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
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
const NO_IDS: readonly string[] = [];
type AriaSet = new (
  keys: Iterable<string>,
  anchorKey: string,
  currentKey: string,
) => ReadonlySet<string>;

/*
 * React Aria's own kind of set (its `Selection`, not exported): it holds where a ⇧ range starts
 * (`anchorKey`) – from a plain set React Aria starts it at the row ⇧-clicked, picking that one
 * alone. Known from the first it hands over (`select`), so one picked here (`pickOne`: opened by
 * j/k) starts a range as a clicked one does.
 */
let ariaSet: AriaSet | null = null;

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
  container: RefObject<HTMLElement | null>,
  /** What scrolls under the items. */
  scroller: RefObject<HTMLElement | null>,
  /** Among them, but picked one at a time only (an area among the files): never with others. */
  alone: readonly string[] = NO_IDS,
) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(NONE);
  const selectedIds = useMemo(
    () => [...alone, ...ids].filter((id) => picked.has(id)),
    [alone, ids, picked],
  );
  // React Aria's own set as it came (`select`), while all of it is shown: it holds where a ⇧
  // range starts – a copy would start every range at the list's top.
  const selected = useMemo(
    () => (selectedIds.length === picked.size ? picked : new Set(selectedIds)),
    [selectedIds, picked],
  );
  // ⇧ held at the last click or key: a range is meant (`select`).
  const shift = useRef(false);
  // The same ones at every render: what is handed on (`CloudPage`) draws a list again only when
  // something else is picked.
  const clear = useCallback(() => setPicked(NONE), []);
  const pickOne = useCallback(
    (id: string) =>
      setPicked((was) =>
        // Already that one alone (a click picked it, then it opened): React Aria's own kept.
        was.size === 1 && was.has(id) ? was : ariaSet ? new ariaSet([id], id, id) : new Set([id]),
      ),
    [],
  );
  /**
   * ⇧ on `id` where the range starts in another of the page's lists (`apart` says which one an id is in):
   * all of `all` between them. Within one list React Aria picks the range itself.
   */
  const pickAcross = useCallback(
    (id: string, all: readonly string[], apart: (id: string) => boolean) =>
      setPicked((was) => {
        const start = (was as { anchorKey?: string | null }).anchorKey ?? [...was][0];
        if (start === undefined) return was;
        if (apart(start) === apart(id)) {
          // What a range picked in the other list goes: React Aria knows this one alone.
          const here = [...was].filter((each) => apart(each) === apart(id));
          if (here.length === was.size) return was;
          return ariaSet ? new ariaSet(here, start, id) : new Set(here);
        }
        const [from, to] = [all.indexOf(start), all.indexOf(id)];
        if (from < 0 || to < 0) return was;
        const range = all.slice(Math.min(from, to), Math.max(from, to) + 1);
        return ariaSet ? new ariaSet(range, start, id) : new Set(range);
      }),
    [],
  );
  const select = useCallback<GridSelection['select']>(
    (keys, all) => {
      if (keys === 'all') return setPicked(new Set(all));
      if (!ariaSet && keys.constructor !== Set) ariaSet = keys.constructor as AriaSet;
      let next = keys as ReadonlySet<string>;
      if (next.size > 1 && alone.some((id) => next.has(id))) {
        const { anchorKey, currentKey } = next as { anchorKey?: string; currentKey?: string };
        const rest = [...next].filter((id) => !alone.includes(id));
        const start = anchorKey && rest.includes(anchorKey) ? anchorKey : rest[0];
        const end = currentKey && rest.includes(currentKey) ? currentKey : rest.at(-1);
        next = ariaSet && start && end ? new ariaSet(rest, start, end) : new Set(rest);
      }
      setPicked((was) => {
        // ⇧ from one picked without a start (the top row on coming, before React Aria handed over
        // its kind of set): the range from it, in the list's order – not that row alone.
        const [only] = was;
        const added = [...next].filter((key) => !was.has(key));
        const start = (was as { anchorKey?: unknown }).anchorKey;
        const from = only === undefined ? -1 : all.indexOf(only);
        const to = added[0] === undefined ? -1 : all.indexOf(added[0]);
        if (
          !shift.current ||
          start != null ||
          was.size !== 1 ||
          next.size !== 2 ||
          from < 0 ||
          to < 0
        )
          return next;
        const range = all.slice(Math.min(from, to), Math.max(from, to) + 1);
        return ariaSet ? new ariaSet(range, only!, added[0]!) : new Set(range);
      });
    },
    [alone],
  );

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
    const noteShift = (event: PointerEvent | globalThis.KeyboardEvent) => {
      shift.current = event.shiftKey;
    };
    window.addEventListener('pointerdown', noteShift, true);
    window.addEventListener('keydown', noteShift, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', noteShift, true);
      window.removeEventListener('keydown', noteShift, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // The box: what it touches is picked, with what was picked before when ⌘/⇧ is held.
  const boxRef = useRef<HTMLDivElement>(null);
  const base = useRef<ReadonlySet<string>>(NONE);
  const marquee = useMarqueeSelect(container, boxRef, {
    attribute: SELECT_ID,
    onStart: (additive) => {
      base.current = additive ? selected : NONE;
    },
    onChange: (hits) => setPicked(new Set([...base.current, ...hits])),
    onClick: (additive) => {
      if (!additive) clear();
    },
    scroller,
  });

  return {
    selected,
    selectedIds,
    select,
    pickOne,
    pickAcross,
    clear,
    // Nothing to pick on the page: no box drawn over nothing.
    onMouseDown: ids.length + alone.length > 0 ? marquee.onMouseDown : undefined,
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
