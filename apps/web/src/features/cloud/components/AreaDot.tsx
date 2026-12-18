import type { CSSProperties } from 'react';
import { ACCENT_COLORS, type AccentColor, type CloudAreaColor } from '@slider/shared';
import { accentColor, isLightAccent } from '@/lib/accent';
import { generatedAreaInitials } from '@/lib/generated-avatar';
import { cn } from '@/lib/utils';
import { markRadius } from '@/lib/mark-radius';

const isAccent = (color: CloudAreaColor): color is AccentColor =>
  (ACCENT_COLORS as readonly string[]).includes(color);

/** An area's colour as CSS: an accent follows the theme, one's own colour is itself. */
export const areaColor = (color: CloudAreaColor): string =>
  isAccent(color) ? accentColor(color) : color;

const fill = (color: CloudAreaColor): CSSProperties => ({ backgroundColor: areaColor(color) });

/** Whether letters on the colour must be dark: a light accent, or one's own light colour. */
const isLight = (color: CloudAreaColor): boolean => {
  if (isAccent(color)) return isLightAccent(color);
  const hex = /^#?([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return false;
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4) > 0.6;
};

/**
 * An area as an avatar – its colour with DiceBear's initials of its name on it, as large and as
 * round as the workspace's mark beside it (`WorkspaceMark`).
 */
export function AreaAvatar({
  area,
  size = 24,
  className,
}: {
  area: { name: string; color: CloudAreaColor };
  size?: 16 | 24 | 28 | 32;
  className?: string;
}) {
  const letters = generatedAreaInitials(area.name, isLight(area.color));
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 overflow-hidden', className)}
      style={{ width: size, height: size, borderRadius: markRadius(size), ...fill(area.color) }}
    >
      {letters && <img src={letters} alt="" draggable={false} className="size-full" />}
    </span>
  );
}

/** An area's colour as its small square – beside its name everywhere it is named. */
export function AreaDot({
  color,
  size = 'sm',
  className,
}: {
  color: CloudAreaColor;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'shrink-0',
        size === 'md' ? 'size-3 rounded-thumb' : 'size-2.5 rounded-mark',
        className,
      )}
      style={fill(color)}
    />
  );
}
