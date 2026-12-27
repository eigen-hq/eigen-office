import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type RefObject,
} from 'react';
import { glideLeft, glideWithKeyboard, holdForKeyboard } from '@/components/motion';
import { scrollerOf } from '@/lib/press';
import { readJson, writeJson } from '@/lib/storage';

/** Less than any keyboard on the screen, more than a browser's bars take as they come and go (px). */
const KEYBOARD_MIN = 150;

function subscribe(changed: () => void) {
  const view = window.visualViewport;
  view?.addEventListener('resize', changed);
  return () => view?.removeEventListener('resize', changed);
}

/**
 * The keyboard leaves the page its height and covers it: only what is seen of it gets lower. By the
 * page's own height (index.css): an iPhone's installed app counts `clientHeight` a status bar short.
 */
function keyboardHeight() {
  const view = window.visualViewport;
  return view ? document.documentElement.offsetHeight - view.height * view.scale : 0;
}

/** That height, or that of what is on its way there or stands in its place. */
function coveredHeight() {
  const real = keyboardHeight();
  return real > KEYBOARD_MIN ? real : Math.max(real, expected, instead);
}

/**
 * The last keyboard's height, in a window this wide – kept, so the first one after a load is known
 * too; and that height while one is on its way.
 */
const LAST_KEY = 'slider.keyboard';
let last = readJson(
  LAST_KEY,
  (value) => {
    const { height, width } = value as { height: unknown; width: unknown };
    return { height: Number(height) || 0, width: Number(width) || 0 };
  },
  { height: 0, width: 0 },
);
let expected = 0;
let expectedTimer = 0;
/** The height of what stands in the keyboard's place (`useInKeyboardPlace`), and who gives way to it. */
let instead = 0;
let giveWay = () => {};
/** How far (px) that is down as the page goes along with it, and what tells the page. */
let downBy = 0;
let goAlong: ((px: number | null) => void) | null = null;
/** How the page makes or gives back that room: gliding, along with what stands there, or at once. */
let by: 'glide' | 'ride' | 'once' = 'glide';
let slideFrame = 0;

/** The page looks again how much of it is covered. */
const lookAgain = () => window.visualViewport?.dispatchEvent(new Event('resize'));

/** Longer than a keyboard takes to be told of (ms). */
const EXPECTED_MS = 600;

/**
 * A tap brings the keyboard: the page makes its room at once, by the last one's height. iOS tells of
 * it only when it is halfway up, and what goes up with it came out from behind it. None comes (keys
 * of its own on a tablet): the room goes again.
 */
export function expectKeyboard() {
  if (keyboardHeight() > KEYBOARD_MIN) return;
  if (last.height === 0 || last.width !== window.innerWidth) return;
  expected = last.height;
  lookAgain();
  giveWay();
  // Tapped again meanwhile: the time runs anew, the first tap's end would drop the page.
  window.clearTimeout(expectedTimer);
  expectedTimer = window.setTimeout(() => {
    expected = 0;
    lookAgain();
  }, EXPECTED_MS);
}

/**
 * A tap into `field`, which stands at the page's foot (a chat's): focused here, the caret where the
 * finger is, and the page makes its room. Left to iOS, it pushes the whole page up, head and all,
 * and taken back the page drops and slides up again. `false`: not a tap that brings the keyboard.
 */
export function tapOverKeyboard(event: MouseEvent, field: HTMLElement): boolean {
  if (event.button !== 0 || field.contains(document.activeElement)) return false;
  if (!(event.target instanceof Element)) return false;
  const inWords = field.contains(event.target);
  if (!inWords && !event.target.contains(field)) return false;
  event.preventDefault();
  // Before anything moves away under the finger.
  const caret = inWords ? document.caretRangeFromPoint(event.clientX, event.clientY) : null;
  // The room first: iOS asks where the field stands as it takes the focus.
  const made = instead > 0;
  expectKeyboard();
  field.focus({ preventScroll: true });
  if (made) holdForKeyboard(field);
  if (caret && field.contains(caret.startContainer)) {
    const picked = window.getSelection();
    picked?.removeAllRanges();
    picked?.addRange(caret);
  }
  return true;
}

const covered = () => coveredHeight() > KEYBOARD_MIN;

/** Left between the row typed in and the keyboard (px). */
const ROOM_UNDER_ROW = 8;

/** The list's row a field stands in. */
const rowOf = (field: Element | null) =>
  field instanceof HTMLInputElement ? field.closest('[role="row"]') : null;

/**
 * A field in a list's row that would lie under the keyboard („Neuer Bereich“ at the list's end): its
 * list scrolls it over that, the whole row – there is room under it now. iOS pushes the page up for it
 * instead, by the field alone, and the row was cut off at the page's foot (the user, 2026-12-26).
 */
function scrollRowOverKeyboard(field: Element, seen: number) {
  const row = rowOf(field);
  const list = row instanceof HTMLElement ? scrollerOf(row) : null;
  if (!row || !list) return;
  const under =
    row.getBoundingClientRect().bottom - glideLeft(row) + window.scrollY + ROOM_UNDER_ROW - seen;
  if (under > 0) list.scrollTop += under;
}

/** Where no keyboard was seen yet: this much of the window's height; none in its place takes more than `MOST`. */
const SHARE = 0.42;
const MOST = 0.6;

/** The room for what stands in the keyboard's place, made (its `height`) or given back (0). */
function makeRoomInstead(height: number, how: typeof by) {
  goAlong?.(how === 'once' ? null : downBy);
  goAlong = null;
  by = how;
  instead = height;
  lookAgain();
  by = 'glide';
}

/** Every frame of a panel sliding in (`to` 0) or out (1) by itself: the page goes along with it. */
function followSlide(panel: HTMLElement, height: number, to: 0 | 1, there: () => void) {
  const step = () => {
    const out = panel.isConnected
      ? Number(getComputedStyle(panel).getPropertyValue('--panel-out'))
      : to;
    downBy = out * height;
    goAlong?.(downBy);
    if (out !== to) {
      slideFrame = requestAnimationFrame(step);
      return;
    }
    goAlong?.(null);
    goAlong = null;
    downBy = 0;
    there();
  };
  cancelAnimationFrame(slideFrame);
  step();
}

/**
 * Something of the page's own in the keyboard's place while it is `there` (a chat's camera, a panel from
 * below): the page makes the same room as for it – as high as the last keyboard, so nothing moves as
 * one takes the other's place – and goes up and down right on it, as one movement, under a finger too
 * (`onPull` for its `usePanelSwipe`). `leave`: the keyboard comes, or the window turned. `arrived`: it
 * has slid in; what is heavy waits for that.
 */
export function useInKeyboardPlace(
  ref: RefObject<HTMLElement | null>,
  there: boolean,
  leave: () => void,
) {
  const [{ width, height }] = useState(() => {
    const { innerWidth, innerHeight } = window;
    const known = last.width === innerWidth ? last.height : 0;
    return {
      width: innerWidth,
      height: Math.round(Math.min(known || innerHeight * SHARE, innerHeight * MOST)),
    };
  });
  const [arrived, setArrived] = useState(false);
  const left = useEffectEvent(leave);
  useEffect(() => {
    const panel = ref.current;
    if (!there || !panel) return;
    const view = window.visualViewport;
    const look = () => {
      if (keyboardHeight() > KEYBOARD_MIN || window.innerWidth !== width) left();
    };
    giveWay = () => left();
    // Opened again on its way out: the page turns back by itself.
    const anew = downBy === 0;
    if (anew) downBy = height;
    makeRoomInstead(height, anew ? 'ride' : 'glide');
    followSlide(panel, height, 0, () => setArrived(true));
    view?.addEventListener('resize', look);
    return () => {
      view?.removeEventListener('resize', look);
      giveWay = () => {};
      // Pulled down, the page has given the room back already; else it goes along from where it is.
      if (instead) {
        const how = downBy === 0 && panel.isConnected ? 'ride' : 'glide';
        makeRoomInstead(0, downBy === height ? 'once' : how);
      }
      followSlide(panel, height, 1, () => {});
    };
  }, [ref, there, height, width]);
  const onPull = (out: number) => {
    cancelAnimationFrame(slideFrame);
    downBy = out * height;
    if (!out) {
      makeRoomInstead(height, 'once');
      setArrived(true);
    } else if (goAlong) goAlong(downBy);
    else makeRoomInstead(0, 'ride');
  };
  return { height, arrived, onPull };
}

/**
 * Whether the phone's keyboard is on the screen. By the keyboard, not by the focus: a press beside
 * the field takes the focus before it lands, and what it was meant for would move away under it.
 */
export function useScreenKeyboard(): boolean {
  return useSyncExternalStore(subscribe, covered, () => false);
}

/**
 * While the phone's keyboard is on the screen, the page ends at it: its height (`--keyboard`) is
 * `--app-foot`, the room every page leaves at the window's foot (index.css) – with the page's search
 * floating there (`BottomNav`) that row more –, so a field at the foot stands right over the keyboard. iOS instead pushes the whole page up, head and all, and leaves a gap: taken back
 * wherever the field typed in is seen without it.
 */
export function useRoomOverKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    // The height the page has made room for: 0 without a keyboard.
    let room = 0;
    // A row still growing in („Neuer Unterbereich“) goes on over the keyboard as it gets higher.
    const grows = new ResizeObserver(() => {
      const field = document.activeElement;
      if (field && covered() && view.scale <= 1.01) scrollRowOverKeyboard(field, view.height);
    });
    const clear = () => {
      room = 0;
      grows.disconnect();
      root.style.removeProperty('--app-foot');
      root.style.removeProperty('--keyboard');
      delete root.dataset.keyboard;
    };
    const change = (to: () => void, over: number, up: boolean) => {
      goAlong = null;
      if (by === 'once') to();
      // A keyboard coming as that goes: the page is the keyboard's.
      else if (by === 'ride' && up === instead > 0)
        goAlong = glideWithKeyboard(to, { over, px: downBy, up });
      else glideWithKeyboard(to);
    };
    const fit = () => {
      // It has come: from here on only its own height counts, so closed at once the room goes with it.
      if (keyboardHeight() > KEYBOARD_MIN) expected = 0;
      if (!covered()) {
        if (room > 0) change(clear, room, false);
        return;
      }
      const height = coveredHeight();
      if (height !== room) {
        const make = () => {
          room = height;
          root.style.setProperty('--keyboard', `${height}px`);
          root.style.setProperty('--app-foot', 'calc(var(--keyboard) + var(--bottom-nav-field))');
          root.dataset.keyboard = '';
        };
        change(make, height, true);
        // A keyboard's only, not that of what stands in its place.
        const real = keyboardHeight();
        if (real > KEYBOARD_MIN && (last.height !== real || last.width !== window.innerWidth)) {
          last = { height: real, width: window.innerWidth };
          writeJson(LAST_KEY, last);
        }
      }
      const field = document.activeElement;
      // Zoomed in, the view is where the fingers put it.
      if (!field || view.scale > 1.01) return;
      scrollRowOverKeyboard(field, view.height);
      grows.disconnect();
      const row = rowOf(field);
      if (row) grows.observe(row);
      if (window.scrollY === 0 && view.offsetTop === 0) return;
      // The page's search is on its way there (`BottomNav`).
      if (
        field.closest(
          '[data-slot="bottom-nav-field"], [data-slot="bottom-nav-over"], [data-slot="panel-search"]',
        ) ||
        field.getBoundingClientRect().bottom - glideLeft(field) + window.scrollY <= view.height
      )
        window.scrollTo({ top: 0, behavior: 'instant' });
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
      clear();
    };
  }, []);
}
