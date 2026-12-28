import { useSyncExternalStore } from 'react';
import { createStoredStore } from './storage';

/** The account menu's choice: a fixed theme, or the system's. */
export type ThemePreference = 'light' | 'system' | 'dark';
/** Nothing chosen: the system's light or dark. */
export const THEME_DEFAULT: ThemePreference = 'system';
/** What is shown: light or dark. */
type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'slider.theme';
const PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

/** shadcn's `--background` of each (oklch 0.145 / 1 as hex) – the browser's chrome (`theme-color`),
 *  as `public/theme-init.js`. */
const CANVAS: Record<ThemeMode, string> = { dark: '#0a0a0a', light: '#ffffff' };

const store = createStoredStore<ThemePreference>({
  key: STORAGE_KEY,
  parse: (value) =>
    PREFERENCES.includes(value as ThemePreference) ? (value as ThemePreference) : THEME_DEFAULT,
  fallback: THEME_DEFAULT,
  crossTab: true,
});

const systemLight = () => window.matchMedia('(prefers-color-scheme: light)');

/** Light or dark, by the choice and the system. */
function currentMode(): ThemeMode {
  const preference = store.getSnapshot();
  return preference === 'light' || (preference === 'system' && systemLight().matches)
    ? 'light'
    : 'dark';
}

/** What a page's picture colours the chrome with (`StatusBarGround`) – none: the canvas. */
let chromeColor: string | null = null;

function paintChrome() {
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', chromeColor ?? CANVAS[currentMode()]);
}

/** Colours the browser's chrome, a phone's status bar, in the page's own – `null`: the canvas again. */
export function setChromeColor(color: string | null) {
  chromeColor = color;
  paintChrome();
}

function apply() {
  const theme = currentMode();
  document.documentElement.classList.toggle('dark', theme === 'dark');
  paintChrome();
}

/**
 * Keeps shadcn's `.dark` on `<html>` for the chosen theme – following the system while "System" is chosen,
 * and other tabs' choices. `public/theme-init.js` sets it once before the first paint.
 */
export function installTheme() {
  apply();
  store.subscribe(apply);
  systemLight().addEventListener('change', apply);
}

function subscribeMode(changed: () => void) {
  const stop = store.subscribe(changed);
  const system = systemLight();
  system.addEventListener('change', changed);
  return () => {
    stop();
    system.removeEventListener('change', changed);
  };
}

/** Light or dark, as shown now. */
export const useThemeMode = (): ThemeMode => useSyncExternalStore(subscribeMode, currentMode);

/** The theme choice and its setter. */
export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  return [useSyncExternalStore(store.subscribe, store.getSnapshot), store.set];
}
