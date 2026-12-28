import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { holdDown, makeRoom, pastEnd } from '@/components/motion';
import { isTextTarget } from '@/lib/dom';
import { holdMs } from '@/lib/preferences/motion-ms';
import {
  atRest,
  dropClick,
  dropPress,
  LONG_PRESS_SLOP,
  scrolledByFinger,
  scrollerOf,
  seenOf,
  stopsGliding,
  tick,
} from '@/lib/press';

/** On a row with such a menu: no text picked, no iOS link preview on a long press. */
export const ROW_MENU_CLASS = 'select-none [-webkit-touch-callout:none]';

/** The same on touch alone, where the mouse marks its words (a mail's head). */
export const ROW_MENU_TOUCH_CLASS =
  'pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]';

/** Where a menu opens: at a point (the pointer), or under a box (what a finger holds). */
export interface MenuPlace {
  x: number;
  y: number;
  width?: number;
  height?: number;
  /** What a finger holds, out of the page: the menu goes with it as the list scrolls (`useHeldMenu`). */
  held?: HTMLElement;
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

/** So much (px) of what is held stays in sight as its menu is scrolled to. */
const IN_SIGHT = 28;

/**
 * Where that is by now, the list scrolled: right under what is held, always – however little room is
 * left there: the list is scrolled for more (the user, 2026-12-25: no least height, no menu over it).
 * `closed`: where it is once the menu has, and the list is back at its end (`makeRoom`).
 */
export function placeNow(at: MenuPlace, { closed = false } = {}): MenuPlace {
  const { held } = at;
  if (!held) return at;
  const list = closed && scrollerOf(held);
  const back = list ? Math.max(0, pastEnd(list)) : 0;
  const { x, y, height } = atRest(held);
  return { ...at, x, y: y + back, height };
}

/** Between what is held and its menu (px, `ContextMenu`'s own). */
export const MENU_GAP = 4;

/**
 * Room for the whole menu under what is held, by scrolling: what the list has not left before its end
 * it gets on top (`makeRoom`) – but the end of what is held stays in sight. Returns what gives it back.
 */
function roomForMenu(at: MenuPlace, held: HTMLElement) {
  const list = scrollerOf(held);
  const menu = document.querySelector('[data-trigger=MenuTrigger] [role=menu]');
  const around = menu?.parentElement;
  if (!list || !menu || !around) return;
  const { y, height = 0 } = placeNow(at);
  const high = menu.scrollHeight + around.offsetHeight - menu.clientHeight;
  const bottom = y + height;
  const up = Math.min(
    bottom + MENU_GAP + high + edgeOf(at) - window.innerHeight,
    bottom - list.getBoundingClientRect().top - IN_SIGHT,
  );
  const more = Math.ceil(up + pastEnd(list));
  return more > 0 ? makeRoom(list, more) : undefined;
}

/** The menu itself, and one it opened beside it. */
const IN_MENU = '[data-trigger=MenuTrigger], [data-trigger=SubmenuTrigger]';

/**
 * The menu of what a finger holds, while it is open: the page behind it scrolls as ever – on what is
 * held too – and takes both along, so a row at the window's foot makes room for its menu (the user,
 * 2026-12-25). Nothing else there is pressed: a tap closes the menu, as the scroll that takes what is
 * held out of sight. Returns where it hangs now. For a popover that leaves the page free
 * (`isNonModal`); at a pointer (no `held`) it does nothing.
 */
export function useHeldMenu(at: MenuPlace, onClose: () => void) {
  const [place, setPlace] = useState(at);
  const close = useEffectEvent(onClose);
  const { held } = at;
  useEffect(() => {
    if (!held) return;
    const seen = seenOf(held);
    let last = at;
    let giveBack: (() => void) | undefined;
    // A finger on the menu, or past the list's end: else the whole page springs, and the menu in it
    // away from the row.
    const page = document.documentElement.style;
    const springs = page.overscrollBehaviorY;
    page.overscrollBehaviorY = 'none';
    let measured = false;
    let frame = requestAnimationFrame(function follow() {
      const now = placeNow(at);
      if (!held.isConnected || !seen().height) return close();
      frame = requestAnimationFrame(follow);
      // Its options are there by now.
      if (!measured) giveBack = roomForMenu(at, held);
      measured = true;
      if (Math.abs(now.y - last.y) < 0.5 && Math.abs(now.x - last.x) < 0.5) return;
      last = now;
      // In this frame, as what is held: a frame later it trailed behind.
      flushSync(() => setPlace(now));
      // A menu beside it hangs from its row there: React Aria looks anew only as the window changes.
      if (document.querySelector('[data-trigger=SubmenuTrigger]'))
        window.dispatchEvent(new Event('resize'));
    });

    const gone = new AbortController();
    const options = { capture: true, signal: gone.signal };
    const outside = ({ target }: Event) => !(target instanceof Element && target.closest(IN_MENU));
    let tap: { id: number; x: number; y: number } | null = null;
    window.addEventListener(
      'pointerdown',
      (event) => {
        tap = null;
        if (!outside(event)) return;
        // No row hears of it: none is pressed, held or swiped.
        event.stopPropagation();
        dropClick();
        // One that stops the list gliding on is no tap.
        if (event.isPrimary && !stopsGliding(event))
          tap = { id: event.pointerId, x: event.clientX, y: event.clientY };
      },
      options,
    );
    window.addEventListener(
      'pointerup',
      (event) => {
        if (tap?.id !== event.pointerId) return;
        const way = Math.hypot(event.clientX - tap.x, event.clientY - tap.y);
        tap = null;
        if (way <= LONG_PRESS_SLOP) close();
      },
      options,
    );
    // The browser scrolls with it.
    window.addEventListener('pointercancel', () => (tap = null), options);
    window.addEventListener(
      'contextmenu',
      (event) => {
        if (!outside(event)) return;
        event.preventDefault();
        event.stopPropagation();
      },
      options,
    );
    return () => {
      cancelAnimationFrame(frame);
      gone.abort();
      page.overscrollBehaviorY = springs;
      giveBack?.();
    };
  }, [at, held]);
  return held ? place : at;
}

/** Where the marking began and ended as the pointer last went down. */
let markedAtPress: readonly unknown[] = [];
const markingNow = () => {
  const marked = window.getSelection();
  return [marked?.anchorNode, marked?.anchorOffset, marked?.focusNode, marked?.focusOffset];
};
window.addEventListener('pointerdown', () => (markedAtPress = markingNow()), {
  capture: true,
  passive: true,
});

/**
 * Something is marked since this press began: by the browser itself. Safari marks the word under a
 * right click, and that before `contextmenu` (Chrome after it, only if nobody prevents it).
 */
const markedByBrowser = () =>
  window.getSelection()?.isCollapsed === false &&
  markingNow().some((part, index) => part !== markedAtPress[index]);

/** For `unless`: the words a person marked – never the one Safari marks by the right click itself. */
export function markedWords() {
  const marked = window.getSelection();
  return marked && !marked.isCollapsed && !markedByBrowser() ? marked : null;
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

/** Which part a press or right click belongs to, menus lying in each other: the innermost one. */
const taken = new WeakMap<Event, { row: HTMLElement; end: () => void }>();

/** Taken by `row` – from one around it that heard of it first (`captureProps`) –, or not its own. */
function take({ nativeEvent, currentTarget: row }: SyntheticEvent<HTMLElement>, end: () => void) {
  const other = taken.get(nativeEvent);
  if (other && other.row !== row) {
    if (row.contains(other.row)) return false;
    other.end();
  }
  taken.set(nativeEvent, { row, end });
  return true;
}

export interface RowMenuOptions {
  /** Held, it comes out of the page; not where something else opens than a menu. */
  lift?: boolean;
  /** Opened there instead: on one of several picked, what they can do together. */
  instead?: ((at: MenuPlace) => void) | false;
  /** Not here, by a right click or held: what is under the pointer keeps the browser's own. */
  unless?: (target: Element, row: HTMLElement, by: 'click' | 'hold') => boolean;
}

/**
 * The one way to a menu on something in the page: never an `onContextMenu` of its own (ESLint says
 * so) – a right click alone leaves touch without it.
 *
 * A row's menu, at the pointer (`ContextMenu`): a right click (Shift + right
 * click keeps the browser's own – open in a new tab), Shift+F10 or the menu key (under the row),
 * a long press on touch (`holdMs`) – which does not also open the row. The finger is felt meanwhile
 * (`holdDown`), and scrolling is never a press: neither once it moves nor where it stops a list
 * gliding on. No library has all of that (looked up 2026-12-24): React Aria's `useLongPress` and
 * `useContextMenu` and `use-long-press` only count the time, Material Web's ripple only shows a
 * press. Held, its menu opens under it and it comes out of the page (`lift`; not where something
 * else opens than a menu: `lift: false`). In a text field the browser's own menu stays; of menus
 * lying in each other the innermost opens. Spread `props` on the row's link – what else there is to
 * spread stands at each below; one menu for many rows: `useRowMenus`.
 */
export function useRowMenu({ lift = true, instead, unless }: RowMenuOptions = {}) {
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
  const show = (place: MenuPlace) => (instead ? instead(place) : setAt(place));
  /** Opens it under `box`, as the keys do. */
  const openUnder = (box: Element) => {
    const { left, bottom } = box.getBoundingClientRect();
    show({ x: left + 12, y: bottom });
  };
  const startPress = (
    event: ReactPointerEvent<HTMLElement>,
    { mouse = false, ground = false } = {},
  ) => {
    // Held in a field (a name typed anew): its words are picked, no menu.
    if (fromElsewhere(event) || isTextTarget(event.target)) return;
    // Held in something in it with a menu of its own: that one.
    if (!take(event, endPress)) return;
    endPress();
    // A second finger is no press.
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && !(mouse && event.button === 0)) return;
    if (unless?.(event.target as Element, event.currentTarget, 'hold')) return;
    if (stopsGliding(event)) return dropPress(event.target);
    const { target, currentTarget: row, clientX: x, clientY: y } = event;
    const hold = holdMs();
    const look = ground ? null : holdDown(row, hold);
    // What ends it is heard at the window: a row in a list that scrolls does not hear all of it.
    const pending = new AbortController();
    const touching = new AbortController();
    // A React Aria part's own press, on it or in it: gone on after the menu opened, it misses the click,
    // takes the focus back – which closes the menu – and clicks itself.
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
        endTheirPress();
        dropClick();
        tick();
        // Another's menu: this row has nothing to wait for.
        if (instead) {
          endPress();
          return instead({ x, y });
        }
        if (look && lift && event.pointerType !== 'mouse') return setAt(look.lift());
        look?.spring();
        setAt({ x, y });
      },
      end: () => {
        window.clearTimeout(timer);
        window.clearTimeout(theirs);
        pending.abort();
        look?.letGo();
      },
    };
    const timer = window.setTimeout(current.open, hold);
    // Ours takes longer: theirs would pick the row meanwhile.
    const theirs =
      hold > THEIR_LONG_PRESS_MS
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
    // A sheet there, the finger still down: the page stays where it is under it. Under a menu it
    // scrolls, with this finger too (`useHeldMenu`).
    const stay = (move: Event) => {
      if (!lift && current.opened && move.cancelable) move.preventDefault();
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
      // In a field its own menu (paste …); one in it has taken it (`defaultPrevented`).
      if (event.shiftKey || event.defaultPrevented || fromElsewhere(event)) return;
      if (isTextTarget(event.target)) return;
      if (unless?.(event.target as Element, event.currentTarget, 'click')) return;
      event.preventDefault();
      if (markedByBrowser()) window.getSelection()?.removeAllRanges();
      // Android's own long press, at a time of its own: the menu comes at ours, and only once.
      if (press.current?.touch) return;
      if (press.current) return press.current.open();
      show({ x: event.clientX, y: event.clientY });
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
   * its way up, so the long press is taken on its way down.
   */
  const captureProps = {
    'aria-keyshortcuts': props['aria-keyshortcuts'],
    onContextMenu: props.onContextMenu,
    onKeyDown: props.onKeyDown,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => startPress(event),
  };
  /** The same, held with the mouse too: for what is never dragged (the side bar's app name). */
  const holdProps = {
    ...captureProps,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) =>
      startPress(event, { mouse: true }),
  };
  /**
   * An empty ground, not a thing (a page's, the side bar's), or a line far wider than the window: the
   * menu opens at the finger, nothing goes down or comes out of the page.
   */
  const groundProps = {
    onContextMenu: props.onContextMenu,
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) =>
      startPress(event, { ground: true }),
  };
  /**
   * The right click alone, where a finger held marks words (a mail's): only around a part that has
   * the same menu held (`captureProps`, a mail's head).
   */
  const clickProps = {
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if ((event.nativeEvent as PointerEvent).pointerType !== 'touch') props.onContextMenu(event);
    },
  };
  return { at, close, props, captureProps, holdProps, groundProps, clickProps };
}

/**
 * One menu for many rows (`useRowMenu`), with the one it was opened on: `of` stays once it is closed,
 * so what the menu opened (a picker, a question) has it still. `propsFor(row)` has what
 * `useRowMenu` returns to spread, for that row; `open` for a gesture of one's own that ends in it.
 */
export function useRowMenus<T>(options?: RowMenuOptions) {
  const menu = useRowMenu(options);
  const [of, setOf] = useState<T | null>(null);
  const [own, setOwn] = useState<MenuPlace | null>(null);
  const { props, captureProps, groundProps, clickProps } = menu;
  const propsFor = (row: T) => {
    const click =
      (then: (event: MouseEvent<HTMLElement>) => void) => (event: MouseEvent<HTMLElement>) => {
        if (!event.shiftKey && !event.defaultPrevented) setOf(row);
        then(event);
      };
    const key = (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) setOf(row);
      props.onKeyDown(event);
    };
    const press =
      (then: (event: ReactPointerEvent<HTMLElement>) => void) =>
      (event: ReactPointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'mouse') setOf(row);
        then(event);
      };
    return {
      props: {
        ...props,
        onContextMenu: click(props.onContextMenu),
        onKeyDown: key,
        onPointerDown: press(props.onPointerDown),
      },
      captureProps: {
        ...captureProps,
        onContextMenu: click(captureProps.onContextMenu),
        onKeyDown: key,
        onPointerDownCapture: press(captureProps.onPointerDownCapture),
      },
      groundProps: {
        onContextMenu: click(groundProps.onContextMenu),
        onPointerDownCapture: press(groundProps.onPointerDownCapture),
      },
      clickProps: { onContextMenu: click(clickProps.onContextMenu) },
    };
  };
  return {
    of,
    at: menu.at ?? own,
    open: (row: T, at: MenuPlace) => {
      setOf(row);
      setOwn(at);
    },
    close: () => {
      setOwn(null);
      menu.close();
    },
    propsFor,
  };
}
