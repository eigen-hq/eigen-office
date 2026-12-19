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
