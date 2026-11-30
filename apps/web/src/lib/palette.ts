/*
 * The few design tokens TypeScript needs as values rather than classes: canvas drawing (sketch
 * sheet, screen compositor) and anything else that can't take a `var(--…)`. They mirror
 * `styles/index.css` (`@theme`). Components use the token classes instead.
 */

/** `--color-canvas`: page background, dot-grid base. */
export const CANVAS = '#000000';

/** A theme as its picker shows it: its ground, a panel on it and its text. */
export interface ThemeSwatch {
  label: string;
  canvas: string;
  panel: string;
  text: string;
}

/**
 * The themes within dark and within light (`styles/index.css`, `data-palette`), in the order
 * „Einstellungen › Darstellung“ offers them: the plain one, one of Slider's own tints, one
 * well-liked editor scheme, then the playful ones (Windows 98, Mac OS Classic, Terminal, Dieter
 * Rams – for Windows 98 `panel` and `text` show its title bar in the tile, for Dieter Rams `text`
 * its orange). `canvas` is `--color-canvas` (the browser's chrome,
 * `theme-color`; mirrored in `public/theme-init.js` for the first paint). A stored theme no longer
 * listed here falls back to „Standard“ (`lib/theme.ts`).
 */
export const THEMES = {
  dark: {
    standard: { label: 'Standard', canvas: '#000000', panel: '#141414', text: '#ffffff' },
    mitternacht: { label: 'Mitternacht', canvas: '#0a0f1c', panel: '#131b2d', text: '#ffffff' },
    gruvbox: { label: 'Gruvbox', canvas: '#282828', panel: '#1d2021', text: '#ebdbb2' },
    'windows-98': { label: 'Windows 98', canvas: '#004040', panel: '#404040', text: '#ffffff' },
    'mac-os-classic': {
      label: 'Mac OS Classic',
      canvas: '#2b2b2b',
      panel: '#3c3c3c',
      text: '#ffffff',
    },
    terminal: { label: 'Terminal', canvas: '#050a06', panel: '#0a140c', text: '#33ff66' },
    'dieter-rams': { label: 'Dieter Rams', canvas: '#1f1e1c', panel: '#2b2a27', text: '#f07a2a' },
  },
  light: {
    standard: { label: 'Standard', canvas: '#f4f4f5', panel: '#ffffff', text: '#000000' },
    sand: { label: 'Sand', canvas: '#f3efe7', panel: '#fffcf6', text: '#000000' },
    nord: { label: 'Nord', canvas: '#e5e9f0', panel: '#eceff4', text: '#2e3440' },
    'windows-98': { label: 'Windows 98', canvas: '#c0c0c0', panel: '#000080', text: '#ffffff' },
    'mac-os-classic': {
      label: 'Mac OS Classic',
      canvas: '#cccccc',
      panel: '#ffffff',
      text: '#000000',
    },
    terminal: { label: 'Terminal', canvas: '#f1f5ec', panel: '#f8fbf5', text: '#0b6b2a' },
    'dieter-rams': { label: 'Dieter Rams', canvas: '#ecebe6', panel: '#f8f7f3', text: '#e8600f' },
  },
} as const satisfies Record<'dark' | 'light', Record<string, ThemeSwatch>>;

/** `--color-glass-solid`: opaque glass (tooltips, image backdrops, pending tiles). */
export const GLASS_SOLID = '#141414';

/** White alpha of `--color-hairline-strong` (field edges, elevated edges). */
export const HAIRLINE_STRONG_ALPHA = 0.16;

/** Black alpha of `--shadow-float` (`0 8px 32px`). */
export const FLOAT_SHADOW_ALPHA = 0.5;

/**
 * "Hilfslinien zeigen": PowerPoint's drawing guides (its own cyan) and the boxes that stick out
 * over them, as PowerPoint shows them – deliberately not the reviewer accents or `danger`, so a
 * guide never reads as somebody's mark.
 */
export const GUIDE_COLORS = {
  guide: 'rgb(6 182 212)',
  overflow: 'rgb(239 68 68)',
  /** A box with a misspelt word – amber, apart from a box over the guides. */
  spelling: 'rgb(245 158 11)',
} as const;

/**
 * Grounds of the generated avatars (DiceBear "slice", "Bold Pop" preset), as DiceBear takes them:
 * hex without `#`. Illustration colours drawn into the avatar image, not UI tokens.
 */
export const GENERATED_AVATAR_GROUNDS: readonly string[] = [
  'ff5d8f',
  'ffb703',
  '43aa8b',
  '4d96ff',
  'b57bff',
];

/** Pale grounds behind DiceBear's „Cameo“ heads (agents' pictures), hex without `#` like above. */
export const CAMEO_GROUNDS: readonly string[] = ['fde4ec', 'fdebd3', 'e6f4d7', 'dcf0f7', 'ebe4fb'];

/**
 * The current value of a CSS custom property on `:root` (e.g. `readToken('--color-accent-red',
 * GLASS_SOLID)`), or `fallback` when it is unset or there is no DOM (tests, SSR).
 */
export function readToken(name: `--${string}`, fallback: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}
