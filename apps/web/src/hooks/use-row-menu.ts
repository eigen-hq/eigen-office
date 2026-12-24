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
import { isTextTarget } from '@/lib/dom';

/** On a row with such a menu: no text picked, no iOS link preview on a long press. */
export const ROW_MENU_CLASS = 'select-none [-webkit-touch-callout:none]';

/** Press length (ms) that opens the menu on touch – iOS Safari fires no `contextmenu`. */
const LONG_PRESS_MS = 500;
/** Finger travel (px) that turns a long press into a scroll. */
export const LONG_PRESS_SLOP = 10;

/**
 * From what the row opened over the page (a card, a menu): React passes its events on to the row
 * though it lies elsewhere – they are not the row's.
 */
const fromElsewhere = (event: SyntheticEvent<HTMLElement>) =>
  !event.currentTarget.contains(event.target as Node);

/**
 * The finger that opened the menu lifts: iOS clicks what lies under it by then, the row or what has
 * just opened over it. None of that counts, till the next touch or key.
 */
function dropClick() {
  const till = new AbortController();
  const options = { capture: true, signal: till.signal };
  const drop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  for (const type of ['mousedown', 'mouseup', 'click'])
    window.addEventListener(type, drop, options);
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, () => till.abort(), options);
}

/**
 * The press going on ends without a click – what is under the finger is swiped, not pressed: React
 * Aria's by a `pointercancel` (its `useLongPress`'s way), a held row's menu with it. By no finger's
 * number: Motion, following the real one, leaves it alone.
 */
export function cancelPress(target: EventTarget) {
  target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: -1 }));
  dropClick();
}

/**
 * A row's menu at the pointer (`ContextMenu`): a right click (Shift + right
 * click keeps the browser's own – open in a new tab), Shift+F10 or the menu key (under the row),
 * a long press on touch – which does not also open the row. Spread `props` on the row's link.
 */
export function useRowMenu() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  // A touch press: its timer, where it started, whether it opened the menu already.
  const press = useRef<{ timer: number; x: number; y: number; opened: boolean } | null>(null);
  const endPress = () => {
    if (press.current) clearTimeout(press.current.timer);
  };
  useEffect(() => endPress, []);
  const startPress = (event: ReactPointerEvent<HTMLElement>, endTheirs = false) => {
    // Held in a field (a name typed anew): its words are picked, no menu.
    if (fromElsewhere(event) || isTextTarget(event.target)) return;
    endPress();
    press.current = null;
    if (event.pointerType === 'mouse') return;
    const { target } = event;
    const current = {
      x: event.clientX,
      y: event.clientY,
      opened: false,
      timer: window.setTimeout(() => {
        if (endTheirs) target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
        // After it: it ends ours too.
        press.current = current;
        current.opened = true;
        dropClick();
        setAt({ x: current.x, y: current.y });
      }, LONG_PRESS_MS),
    };
    press.current = current;
  };
  const props = {
    'aria-keyshortcuts': 'Shift+F10',
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (event.shiftKey || fromElsewhere(event)) return;
      event.preventDefault();
      // Android's long press: ours may have opened it already – keep it where it is.
      if (press.current?.opened) return;
      setAt({ x: event.clientX, y: event.clientY });
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (fromElsewhere(event)) return;
      // macOS has no menu key and fires no `contextmenu` for Shift+F10: both here (prevented, so
      // Windows sends no `contextmenu` on top).
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      setAt({ x: box.left + 12, y: box.bottom });
    },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => startPress(event),
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const current = press.current;
      if (!current || current.opened) return;
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > LONG_PRESS_SLOP) {
        endPress();
        press.current = null;
      }
    },
    onPointerUp: () => {
      endPress();
      if (press.current && !press.current.opened) press.current = null;
    },
    onPointerCancel: () => {
      endPress();
      press.current = null;
    },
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
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => startPress(event, true),
    onPointerMoveCapture: props.onPointerMove,
    onPointerUpCapture: props.onPointerUp,
    onPointerCancelCapture: props.onPointerCancel,
  };
  return { at, close, props, captureProps };
}
