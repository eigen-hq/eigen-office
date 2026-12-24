import { useEffect, useSyncExternalStore } from 'react';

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
function coveredHeight() {
  const view = window.visualViewport;
  const real = view ? document.documentElement.offsetHeight - view.height * view.scale : 0;
  return real > KEYBOARD_MIN ? real : Math.max(real, expected);
}

/** The last keyboard's height, in a window this wide; and that height while one is on its way. */
let last = { height: 0, width: 0 };
let expected = 0;

/** Longer than a keyboard takes to be told of (ms). */
const EXPECTED_MS = 600;

/**
 * A tap brings the keyboard: the page makes its room at once, by the last one's height. iOS tells of
 * it only when it is halfway up, and what goes up with it came out from behind it. None comes (keys
 * of its own on a tablet): the room goes again.
 */
export function expectKeyboard() {
  const view = window.visualViewport;
  if (!view || covered() || last.height === 0 || last.width !== window.innerWidth) return;
  const changed = () => view.dispatchEvent(new Event('resize'));
  expected = last.height;
  changed();
  window.setTimeout(() => {
    expected = 0;
    changed();
  }, EXPECTED_MS);
}

const covered = () => coveredHeight() > KEYBOARD_MIN;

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
    const clear = () => {
      root.style.removeProperty('--app-foot');
      root.style.removeProperty('--keyboard');
      delete root.dataset.keyboard;
    };
    const fit = () => {
      if (!covered()) return clear();
      last = { height: coveredHeight(), width: window.innerWidth };
      root.style.setProperty('--keyboard', `${coveredHeight()}px`);
      root.style.setProperty('--app-foot', 'calc(var(--keyboard) + var(--bottom-nav-field))');
      root.dataset.keyboard = '';
      const field = document.activeElement;
      // Zoomed in, the view is where the fingers put it.
      if (!field || view.scale > 1.01 || (window.scrollY === 0 && view.offsetTop === 0)) return;
      // The page's search is on its way there (`BottomNav`).
      if (
        field.closest('[data-slot="bottom-nav-field"]') ||
        field.getBoundingClientRect().bottom + window.scrollY <= view.height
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
