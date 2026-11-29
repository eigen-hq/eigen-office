import { useSyncExternalStore } from 'react';
import { imageCreditSchema, type ImageCredit } from '@slider/shared';
import { THEMES, type ThemeSwatch } from './palette';
import { createStoredStore, readString } from './storage';

/** The account menu's choice: a fixed theme, or the system's. */
export type ThemePreference = 'light' | 'system' | 'dark';
/** What is shown: light or dark. */
export type ThemeMode = 'light' | 'dark';
/** The themes within dark and within light („Einstellungen › Darstellung“). */
export type DarkPalette = keyof typeof THEMES.dark;
export type LightPalette = keyof typeof THEMES.light;
export interface ThemePalettes {
  dark: DarkPalette;
  light: LightPalette;
}

const STORAGE_KEY = 'slider.theme';
const PALETTES_KEY = 'slider.theme.palettes';
const BACKDROP_KEY = 'slider.backdrop';
const TRANSPARENCY_KEY = 'slider.backdrop.transparency';
const CREDIT_KEY = 'slider.backdrop.credit';
const PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

/** Each mode's themes, in the order they are offered; the first is the plain one. */
export const PALETTES = {
  dark: Object.keys(THEMES.dark) as DarkPalette[],
  light: Object.keys(THEMES.light) as LightPalette[],
};

/** „Transparenz“ of the background picture: how much of it shows through the canvas. */
export const TRANSPARENCY = { min: 0.1, max: 0.9, step: 0.05, fallback: 0.5 } as const;

const store = createStoredStore<ThemePreference>({
  key: STORAGE_KEY,
  parse: (value) =>
    PREFERENCES.includes(value as ThemePreference) ? (value as ThemePreference) : 'system',
  // Nothing chosen: the system's light or dark.
  fallback: 'system',
  crossTab: true,
});

const STANDARD: ThemePalettes = { dark: 'standard', light: 'standard' };
const paletteStore = createStoredStore<ThemePalettes>({
  key: PALETTES_KEY,
  parse: (value) => {
    const stored = (value ?? {}) as Partial<Record<ThemeMode, unknown>>;
    const dark = stored.dark as DarkPalette;
    const light = stored.light as LightPalette;
    return {
      // Own keys only, as `theme-init.js`: never „constructor“ or the like.
      dark: typeof dark === 'string' && Object.hasOwn(THEMES.dark, dark) ? dark : 'standard',
      light: typeof light === 'string' && Object.hasOwn(THEMES.light, light) ? light : 'standard',
    };
  },
  fallback: STANDARD,
  crossTab: true,
});

const backdropStore = createStoredStore<string | null>({
  key: BACKDROP_KEY,
  parse: (value) => (typeof value === 'string' && value.startsWith('data:image/') ? value : null),
  fallback: null,
  crossTab: true,
});

/** Who took the background picture, when it came from a photo service (their terms: named). */
const creditStore = createStoredStore<ImageCredit | null>({
  key: CREDIT_KEY,
  parse: (value) => imageCreditSchema.safeParse(value).data ?? null,
  fallback: null,
  crossTab: true,
});

const clampTransparency = (value: number) =>
  Math.min(TRANSPARENCY.max, Math.max(TRANSPARENCY.min, value));
const transparencyStore = createStoredStore<number>({
  key: TRANSPARENCY_KEY,
  parse: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? clampTransparency(value)
      : TRANSPARENCY.fallback,
  fallback: TRANSPARENCY.fallback,
  crossTab: true,
});

const systemLight = () => window.matchMedia('(prefers-color-scheme: light)');

function apply() {
  const root = document.documentElement;
  const preference = store.getSnapshot();
  const theme: ThemeMode =
    preference === 'light' || (preference === 'system' && systemLight().matches) ? 'light' : 'dark';
  root.dataset.theme = theme;
  const palette = paletteStore.getSnapshot()[theme];
  if (palette === 'standard') delete root.dataset.palette;
  else root.dataset.palette = palette;
  const canvas = (THEMES[theme] as Record<string, ThemeSwatch>)[palette]!.canvas;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas);

  const backdrop = backdropStore.getSnapshot();
  if (backdrop) {
    root.dataset.backdrop = '';
    root.style.setProperty('--backdrop-image', `url("${backdrop}")`);
    root.style.setProperty('--backdrop-opacity', String(transparencyStore.getSnapshot()));
  } else {
    delete root.dataset.backdrop;
    root.style.removeProperty('--backdrop-image');
    root.style.removeProperty('--backdrop-opacity');
  }
}

/**
 * Keeps `<html data-theme data-palette data-backdrop>` on the chosen theme – following the system
 * while "System" is chosen, and other tabs' choices. `public/theme-init.js` sets it once before
 * the first paint.
 */
export function installTheme() {
  apply();
  store.subscribe(apply);
  paletteStore.subscribe(apply);
  backdropStore.subscribe(apply);
  transparencyStore.subscribe(apply);
  systemLight().addEventListener('change', apply);
}

/** The theme choice and its setter. */
export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  return [useSyncExternalStore(store.subscribe, store.getSnapshot), store.set];
}

/** The theme picked within dark and within light, and its setter. */
export function useThemePalettes(): [
  ThemePalettes,
  <M extends ThemeMode>(mode: M, palette: ThemePalettes[M]) => void,
] {
  const palettes = useSyncExternalStore(paletteStore.subscribe, paletteStore.getSnapshot);
  return [
    palettes,
    (mode, palette) => paletteStore.set({ ...paletteStore.getSnapshot(), [mode]: palette }),
  ];
}

/**
 * The background picture (a small JPEG as data URL, or `null`), its „Transparenz“, and who took it
 * when it came from a photo service.
 */
export function useBackdrop() {
  const image = useSyncExternalStore(backdropStore.subscribe, backdropStore.getSnapshot);
  const credit = useSyncExternalStore(creditStore.subscribe, creditStore.getSnapshot);
  const transparency = useSyncExternalStore(
    transparencyStore.subscribe,
    transparencyStore.getSnapshot,
  );
  return {
    image,
    credit,
    transparency,
    setTransparency: (next: number) => transparencyStore.set(clampTransparency(next)),
    /**
     * Keeps the picture in this browser – with its photo's credit, none for an own picture; `false`
     * when storage didn't take it (full, blocked) – it then shows only until the page is left, so
     * the caller says so.
     */
    setImage: (next: string | null, photo: ImageCredit | null = null): boolean => {
      creditStore.set(next === null ? null : photo);
      backdropStore.set(next);
      return next === null || readString(BACKDROP_KEY) === JSON.stringify(next);
    },
  };
}

/** Longest side of the stored picture: it is shown blurred, so a small one looks the same. */
const BACKDROP_EDGE = 640;
export const NOT_A_PICTURE = 'Dieses Bild konnte ich nicht lesen.';

/** Any picture the browser reads, as the small JPEG data URL kept for the background. */
export async function backdropFromFile(file: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(NOT_A_PICTURE);
  }
  try {
    const scale = Math.min(1, BACKDROP_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error(NOT_A_PICTURE);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    bitmap.close();
  }
}
