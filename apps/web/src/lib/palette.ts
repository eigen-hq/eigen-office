/*
 * The few colours TypeScript needs as values rather than classes: canvas drawing (the screen
 * compositor) and anything else that can't take a `var(--…)`. Components use shadcn's classes.
 */

/** The compositor's ground: shadcn's dark `--background` (oklch 0.145). */
export const CANVAS = '#0a0a0a';

/** White alpha of the compositor's edges: shadcn's dark `--border` (10 %). */
export const HAIRLINE_STRONG_ALPHA = 0.1;

/** Black alpha of the compositor's shadow. */
export const FLOAT_SHADOW_ALPHA = 0.5;

/** The centre lines while a picture is cut (`crop-panel.tsx`): a cyan that is no accent of ours. */
export const GUIDE_COLORS = {
  guide: 'rgb(6 182 212)',
} as const;
