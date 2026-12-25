import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';
import { holdDown } from '@/components/motion';
import { isTextTarget } from '@/lib/dom';
import { holdMs } from '@/lib/preferences/motion-ms';
import {
  dropClick,
  dropPress,
  LONG_PRESS_SLOP,
  scrolledByFinger,
  stopsGliding,
  tick,
} from '@/lib/press';

/** On a row with such a menu: no text picked, no iOS link preview on a long press. */
export const ROW_MENU_CLASS = 'select-none [-webkit-touch-callout:none]';

/** Where a menu opens: at a point (the pointer), or under a box (what a finger holds). */
export interface MenuPlace {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** What a popover keeps free to the window's edges (px, React Aria's default). */
const EDGE = 12;

/**
 * The same, but no more than what is held keeps itself: a phone's row stands closer to the edge, and
 * the menu under it began a little further in than the row (the user, 2026-12-25).
 */
export function edgeOf({ x, width = 0 }: MenuPlace) {
  if (!width) return EDGE;
  return Math.max(0, Math.min(EDGE, x, window.innerWidth - x - width));
}

/** Less room (px) under what is held: about three options, too few to hang the menu there. */
const ROOM = 140;
/** So far (px) under the finger it hangs then. */
const FINGER = 28;

/**
 * Under what is held, never under the finger – which else lay on „Löschen“ now and then – and never
 * over it: what has no room at the window's foot is scrolled to in the menu (the user, 2026-12-25). A
 * message that reaches down there leaves none: right under the finger, over the message.
 */
function underHeld(box: Required<MenuPlace>, finger: number): MenuPlace {
  const bottom = box.y + box.height;
  if (window.innerHeight - bottom >= ROOM) return box;
  return { ...box, height: Math.min(bottom, finger + FINGER) - box.y };
}

/** Held this long (ms), React Aria's own long press picks the row (`useLongPress`'s default). */
const THEIR_LONG_PRESS_MS = 500;

/**
 * From what the row opened over the page (a card, a menu): React passes its events on to the row
 * though it lies elsewhere – they are not the row's.
 */
const fromElsewhere = (event: SyntheticEvent<HTMLElement>) =>
  !event.currentTarget.contains(event.target as Node);

/** A finger on a row: from the touch until its menu closes, or it turns out to be none. */
interface Press {
  opened: boolean;
  touch: boolean;
  /** Held long enough: the menu. */
  open: () => void;
  /** No press (any more), or its menu has closed: the row as it was. */
  end: () => void;
}

/**
 * A row's menu, at the pointer (`ContextMenu`): a right click (Shift + right
 * click keeps the browser's own – open in a new tab), Shift+F10 or the menu key (under the row),
 * a long press on touch (`holdMs`) – which does not also open the row. The finger is felt meanwhile
 * (`holdDown`), and scrolling is never a press: neither once it moves nor where it stops a list
 * gliding on. No library has all of that (looked up 2026-12-24): React Aria's `useLongPress` and
 * `useContextMenu` and `use-long-press` only count the time, Material Web's ripple only shows a
 * press. Held, its menu opens under it and it comes out of the page (`lift`; not where something
 * else opens than a menu: `lift: false`). Spread `props` on the row's link.
 */
export function useRowMenu({ lift = true }: { lift?: boolean } = {}) {
  const [at, setAt] = useState<MenuPlace | null>(null);
  const press = useRef<Press | null>(null);
  const endPress = useCallback(() => {
    press.current?.end();
    press.current = null;
  }, []);
  const close = useCallback(() => {
    setAt(null);
    endPress();
  }, [endPress]);
  useEffect(() => endPress, [endPress]);
  /** Opens it under `box`, as the keys do. */
  const openUnder = (box: Element) => {
    const { left, bottom } = box.getBoundingClientRect();
    setAt({ x: left + 12, y: bottom });
  };
  const startPress = (
    event: ReactPointerEvent<HTMLElement>,
    { endTheirs = false, mouse = false } = {},
  ) => {
    // Held in a field (a name typed anew): its words are picked, no menu.
    if (fromElsewhere(event) || isTextTarget(event.target)) return;
    endPress();
    // A second finger is no press.
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && !(mouse && event.button === 0)) return;
    if (stopsGliding(event)) return dropPress(event.target);
    const { target, currentTarget: row, clientX: x, clientY: y } = event;
    const hold = holdMs();
    const look = holdDown(row, hold);
    // What ends it is heard at the window: a row in a list that scrolls does not hear all of it.
    const pending = new AbortController();
    const touching = new AbortController();
    let endingTheirs = false;
    const endTheirPress = () => {
      endingTheirs = true;
      target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: -1 }));
      endingTheirs = false;
    };
    const current: Press = {
      opened: false,
      touch: event.pointerType === 'touch',
      open: () => {
        if (current.opened) return;
        current.opened = true;
        window.clearTimeout(timer);
        window.clearTimeout(theirs);
        pending.abort();
        if (endTheirs) endTheirPress();
        dropClick();
        tick();
        if (lift && event.pointerType !== 'mouse') return setAt(underHeld(look.lift(), y));
        look.spring();
        setAt({ x, y });
      },
      end: () => {
        window.clearTimeout(timer);
        window.clearTimeout(theirs);
        pending.abort();
        look.letGo();
      },
    };
    const timer = window.setTimeout(current.open, hold);
    // Ours takes longer: theirs would pick the row meanwhile.
    const theirs =
      endTheirs && hold > THEIR_LONG_PRESS_MS
        ? window.setTimeout(endTheirPress, THEIR_LONG_PRESS_MS)
        : undefined;
    press.current = current;
    const over = () => {
      if (press.current === current && !endingTheirs) endPress();
    };
    const options = { capture: true, passive: true, signal: pending.signal };
    for (const type of ['pointerdown', 'pointerup', 'pointercancel'])
      window.addEventListener(type, over, options);
    window.addEventListener(
      'pointermove',
      (move) => {
        if (Math.hypot(move.clientX - x, move.clientY - y) > LONG_PRESS_SLOP) over();
      },
      options,
    );
    window.addEventListener(
      'scroll',
      (scroll) => {
        if (scrolledByFinger(scroll) && (scroll.target as Node).contains(row)) over();
      },
      options,
    );
    // The menu there, the finger still down: the list stays where it is under it.
    const stay = (move: Event) => {
      if (current.opened && move.cancelable) move.preventDefault();
    };
    target.addEventListener('touchmove', stay, { passive: false, signal: touching.signal });
    // Android's own long press after ours: it would fall on the menu that has just opened.
    if (current.touch)
      window.addEventListener(
        'contextmenu',
        (event) => {
          if (!current.opened) return;
          event.preventDefault();
          event.stopPropagation();
        },
        { capture: true, signal: touching.signal },
      );
    for (const type of ['touchend', 'touchcancel'])
      target.addEventListener(type, () => touching.abort(), { signal: touching.signal });
  };
  const props = {
    'aria-keyshortcuts': 'Shift+F10',
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (event.shiftKey || fromElsewhere(event)) return;
      event.preventDefault();
      // Android's own long press, at a time of its own: the menu comes at ours, and only once.
      if (press.current?.touch) return;
      if (press.current) return press.current.open();
      setAt({ x: event.clientX, y: event.clientY });
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (fromElsewhere(event)) return;
      // macOS has no menu key and fires no `contextmenu` for Shift+F10: both here (prevented, so
      // Windows sends no `contextmenu` on top).
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      openUnder(event.currentTarget);
    },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => startPress(event),
  };
  /**
   * The same on a box around a React Aria link or button (a tree's row): they stop the pointer on
   * its way up, so the long press is taken on its way down. Theirs ends as the menu opens
   * (`pointercancel`, as React Aria's own `useLongPress`): else they miss the click, take the focus
   * back from the menu and click themselves.
   */
  const captureProps = {
    'aria-keyshortcuts': props['aria-keyshortcuts'],
    onContextMenu: props.onContextMenu,
    onKeyDown: props.onKeyDown,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) =>
      startPress(event, { endTheirs: true }),
  };
  /** The same, held with the mouse too: for what is never dragged (the side bar's app name). */
  const holdProps = {
    ...captureProps,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) =>
      startPress(event, { endTheirs: true, mouse: true }),
  };
  return { at, close, props, captureProps, holdProps };
}
