import type { AccentColor } from '@slider/shared';
import { BRAND_COLORS } from '@slider/shared';
import { parseColor } from 'react-aria-components';
import { accentColor, ACCENT_COLOR_NAMES, onAccentClass } from '@/lib/accent';
import { usePickAgain } from '@/hooks/use-pick-again';
import { cn } from '@/lib/utils';
import { ColorSwatch, ColorSwatchPicker, ColorSwatchPickerItem } from '@/components/ui/color';
import { Icon } from '@/components/icon';

/** The surface right behind the swatches – the gap of the selection ring is painted in it. */
export type SwatchRingOffset = 'canvas' | 'glass-solid' | 'placeholder' | 'well-dark' | 'scrim';

const ringOffsetClasses: Record<SwatchRingOffset, string> = {
  canvas: 'ring-offset-canvas',
  'glass-solid': 'ring-offset-glass-solid',
  placeholder: 'ring-offset-placeholder',
  'well-dark': 'ring-offset-well-dark',
  scrim: 'ring-offset-scrim',
};

interface ColorSwatchesProps {
  value: AccentColor | null | undefined;
  onChange: (color: AccentColor) => void;
  /** Colours in order; the six reviewer accents by default. */
  colors?: readonly AccentColor[];
  /** Id of the visible label of the group. */
  labelledBy?: string;
  /** Accessible name of the group when there is no visible label. */
  label?: string;
  /** Accessible name of one swatch; the German colour name by default. */
  swatchLabel?: (color: AccentColor) => string;
  /** Tooltip of one swatch; the swatch label by default. */
  swatchTitle?: string | ((color: AccentColor) => string);
  /** While saving: swatches show a wait cursor and stop reacting. */
  disabled?: boolean;
  /** Button size in px. */
  size?: 28 | 32;
  /**
   * `fill`: the swatch is the colour, the picked one has a check and a ring (pick your colour).
   * `dot`: a small dot, the picked one ringed (a pen's colour in a tool bar).
   */
  variant?: 'fill' | 'dot';
  ringOffset?: SwatchRingOffset;
  className?: string;
}

/**
 * A colour that names the accent for React Aria (its picker knows colours by value): the token's
 * own, read from the page; where there is none (a test's page), one of its own per place.
 */
function accentKey(color: AccentColor, index: number): string {
  const token =
    typeof document === 'undefined'
      ? ''
      : getComputedStyle(document.documentElement)
          .getPropertyValue(`--color-accent-${color}`)
          .trim();
  return /^#[0-9a-f]{6}$/i.test(token) ? token : `hsl(${index * 37}, 50%, 50%)`;
}

/** None of the swatches picked (React Aria's picker always holds a colour). */
const NONE = '#0000';

/**
 * Accent colour picker (React Aria's swatch picker, in shadcn's manner): preferences, the avatar
 * popover and the sketch tool bar. The arrows move between the colours, Space or Enter picks; a
 * press on the picked one picks it again.
 */
export function ColorSwatches({
  value,
  onChange,
  colors = BRAND_COLORS,
  labelledBy,
  label,
  swatchLabel = (color) => ACCENT_COLOR_NAMES[color],
  swatchTitle,
  disabled = false,
  size = 28,
  variant = 'fill',
  ringOffset = variant === 'dot' ? 'placeholder' : 'glass-solid',
  className,
}: ColorSwatchesProps) {
  const fill = variant === 'fill';
  const keys = colors.map((color, index) => accentKey(color, index));
  const colorOf = (key: string) => colors[keys.findIndex((each) => sameKey(each, key))];
  const { picked, pickAgain } = usePickAgain((element) => {
    const color = element.dataset.swatch as AccentColor | undefined;
    if (color && !disabled) onChange(color);
  });
  const ring = cn('ring-2 ring-foreground ring-offset-2', ringOffsetClasses[ringOffset]);
  const pickedKey = value ? keys[colors.indexOf(value)] : undefined;
  return (
    <div className="contents" {...pickAgain}>
      <ColorSwatchPicker
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        value={pickedKey ?? NONE}
        onChange={(next) => {
          const color = colorOf(next.toString('hex'));
          if (!color || disabled) return;
          picked();
          onChange(color);
        }}
        className={cn('flex-nowrap gap-0', className)}
      >
        {colors.map((color, index) => {
          const name = swatchLabel(color);
          const title =
            swatchTitle === undefined
              ? name
              : typeof swatchTitle === 'function'
                ? swatchTitle(color)
                : swatchTitle;
          return (
            <ColorSwatchPickerItem
              key={color}
              color={keys[index]!}
              aria-label={name}
              isDisabled={disabled}
              data-swatch={color}
              className={size === 32 ? 'size-8' : 'size-7'}
            >
              {({ isSelected }) => (
                <span
                  title={title}
                  className={cn(
                    'relative flex items-center justify-center rounded-full',
                    fill ? 'size-full' : 'size-4',
                    isSelected && ring,
                  )}
                >
                  <ColorSwatch
                    // The token itself: it follows the theme.
                    style={{ background: accentColor(color) }}
                  />
                  {fill && isSelected && (
                    <Icon
                      name="check"
                      size={size === 32 ? 16 : 14}
                      className={cn('absolute', onAccentClass(color))}
                    />
                  )}
                </span>
              )}
            </ColorSwatchPickerItem>
          );
        })}
      </ColorSwatchPicker>
    </div>
  );
}

const sameKey = (a: string, b: string) => {
  try {
    return parseColor(a).toString('hex') === parseColor(b).toString('hex');
  } catch {
    return false;
  }
};
