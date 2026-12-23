import { useSyncExternalStore } from 'react';

/** Less than any keyboard on the screen, more than a browser's bars take as they come and go (px). */
const KEYBOARD_MIN = 150;

function subscribe(changed: () => void) {
  const view = window.visualViewport;
  view?.addEventListener('resize', changed);
  return () => view?.removeEventListener('resize', changed);
}

/** The keyboard leaves the page its height and covers it: only what is seen of it gets lower. */
function covered() {
  const view = window.visualViewport;
  if (!view) return false;
  return document.documentElement.clientHeight - view.height * view.scale > KEYBOARD_MIN;
}

/**
 * Whether the phone's keyboard is on the screen. By the keyboard, not by the focus: a press beside
 * the field takes the focus before it lands, and what it was meant for would move away under it.
 */
export function useScreenKeyboard(): boolean {
  return useSyncExternalStore(subscribe, covered, () => false);
}
