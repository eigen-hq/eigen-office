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
import { dropClick, dropPress, LONG_PRESS_SLOP, scrolledByFinger, stopsGliding } from '@/lib/press';

/** On a row with such a menu: no text picked, no iOS link preview on a long press. */
export const ROW_MENU_CLASS = 'select-none [-webkit-touch-callout:none]';

/** Press length (ms) that opens the menu on touch – iOS Safari fires no `contextmenu`. */
const LONG_PRESS_MS = 500;
/** The phone's own tick as the menu opens (ms) – Android; an iPhone lets no web page have it. */
const TICK_MS = 20;

/**
 * From what the row opened over the page (a card, a menu): React passes its events on to the row
 * though it lies elsewhere – they are not the row's.
 */
const fromElsewhere = (event: SyntheticEvent<HTMLElement>) =>
  !event.currentTarget.contains(event.target as Node);

/** A finger on a row: from the touch until its menu closes, or it turns out to be none. */
interface Press {
  opened: boolean;
  /** Held long enough: the menu. */
  open: () => void;
  /** No press (any more), or its menu has closed: the row as it was. */
  end: () => void;
}

/**
 * A row's menu at the pointer (`ContextMenu`): a right click (Shift + right
 * click keeps the browser's own – open in a new tab), Shift+F10 or the menu key (under the row),
 * a long press on touch – which does not also open the row. The finger is felt meanwhile
 * (`holdDown`), and scrolling is never a press: neither once it moves nor where it stops a list
 * gliding on. No library has all of that (looked up 2026-12-24): React Aria's `useLongPress` and
 * `useContextMenu` and `use-long-press` only count the time, Material Web's ripple only shows a
 * press. Spread `props` on the row's link.
 */
export function useRowMenu() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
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
    const look = holdDown(row, LONG_PRESS_MS);
    // What ends it is heard at the window: a row in a list that scrolls does not hear all of it.
    const pending = new AbortController();
    const touching = new AbortController();
    const current: Press = {
      opened: false,
      open: () => {
        if (current.opened) return;
        current.opened = true;
        window.clearTimeout(timer);
        pending.abort();
        if (endTheirs) target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
        dropClick();
        look.spring();
        navigator.vibrate?.(TICK_MS);
        setAt({ x, y });
      },
      end: () => {
        window.clearTimeout(timer);
        pending.abort();
        look.letGo();
      },
    };
    const timer = window.setTimeout(current.open, LONG_PRESS_MS);
    press.current = current;
    const over = () => {
      if (press.current === current) endPress();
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
    for (const type of ['touchend', 'touchcancel'])
      target.addEventListener(type, () => touching.abort(), { signal: touching.signal });
  };
  const props = {
    'aria-keyshortcuts': 'Shift+F10',
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (event.shiftKey || fromElsewhere(event)) return;
      event.preventDefault();
      // Android's own long press, which may come before ours or after it: one menu, where it is.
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
  return { at, close, openUnder, props, captureProps, holdProps };
}
