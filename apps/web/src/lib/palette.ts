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
 * „Einstellungen › Darstellung“ offers them: the plain one, Slider's own tints, then the
 * best-liked editor and terminal schemes. `canvas` is `--color-canvas` (the browser's chrome,
 * `theme-color`; mirrored in `public/theme-init.js` for the first paint).
 */
export const THEMES = {
  dark: {
    standard: { label: 'Standard', canvas: '#000000', panel: '#141414', text: '#ffffff' },
    graphit: { label: 'Graphit', canvas: '#161618', panel: '#222226', text: '#ffffff' },
    mitternacht: { label: 'Mitternacht', canvas: '#0a0f1c', panel: '#131b2d', text: '#ffffff' },
    wald: { label: 'Wald', canvas: '#0b1410', panel: '#14211b', text: '#ffffff' },
    dracula: { label: 'Dracula', canvas: '#282a36', panel: '#21222c', text: '#f8f8f2' },
    'one-dark': { label: 'One Dark', canvas: '#282c34', panel: '#21252b', text: '#abb2bf' },
    nord: { label: 'Nord', canvas: '#2e3440', panel: '#3b4252', text: '#eceff4' },
    'tokyo-night': { label: 'Tokyo Night', canvas: '#1a1b26', panel: '#16161e', text: '#c0caf5' },
    catppuccin: { label: 'Catppuccin', canvas: '#1e1e2e', panel: '#181825', text: '#cdd6f4' },
    gruvbox: { label: 'Gruvbox', canvas: '#282828', panel: '#1d2021', text: '#ebdbb2' },
    solarized: { label: 'Solarized', canvas: '#002b36', panel: '#073642', text: '#93a1a1' },
    monokai: { label: 'Monokai', canvas: '#272822', panel: '#1e1f1c', text: '#f8f8f2' },
    'rose-pine': { label: 'Rosé Pine', canvas: '#191724', panel: '#1f1d2e', text: '#e0def4' },
    'night-owl': { label: 'Night Owl', canvas: '#011627', panel: '#0b2942', text: '#d6deeb' },
  },
  light: {
    standard: { label: 'Standard', canvas: '#f4f4f5', panel: '#ffffff', text: '#000000' },
    sand: { label: 'Sand', canvas: '#f3efe7', panel: '#fffcf6', text: '#000000' },
    nebel: { label: 'Nebel', canvas: '#edf1f6', panel: '#fbfdff', text: '#000000' },
    salbei: { label: 'Salbei', canvas: '#ecf2ed', panel: '#fbfffc', text: '#000000' },
    solarized: { label: 'Solarized', canvas: '#eee8d5', panel: '#fdf6e3', text: '#586e75' },
    catppuccin: { label: 'Catppuccin', canvas: '#e6e9ef', panel: '#eff1f5', text: '#4c4f69' },
    'one-light': { label: 'One Light', canvas: '#eaeaeb', panel: '#fafafa', text: '#383a42' },
    gruvbox: { label: 'Gruvbox', canvas: '#f2e5bc', panel: '#fbf1c7', text: '#3c3836' },
    nord: { label: 'Nord', canvas: '#e5e9f0', panel: '#eceff4', text: '#2e3440' },
    'rose-pine': { label: 'Rosé Pine', canvas: '#f2e9e1', panel: '#fffaf3', text: '#575279' },
    ayu: { label: 'Ayu', canvas: '#f3f4f5', panel: '#fcfcfc', text: '#5c6166' },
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
