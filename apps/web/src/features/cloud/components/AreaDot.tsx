import { ACCENT_COLORS, type AccentColor, type CloudAreaColor } from '@slider/shared';
import { accentColor } from '@/lib/accent';

const isAccent = (color: CloudAreaColor): color is AccentColor =>
  (ACCENT_COLORS as readonly string[]).includes(color);

/**
 * A colour as CSS (a folder's, a calendar's, words'): an accent follows the theme, one's own colour
 * is itself. Areas have none of their own (the user, 2026-12-21): `AreaMark` shows theirs.
 */
export const areaColor = (color: CloudAreaColor): string =>
  isAccent(color) ? accentColor(color) : color;
