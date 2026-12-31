import type { AccentColor } from '@slider/shared';
import { parseColor } from 'react-aria-components';
import { accentColor } from '@/lib/accent';
import { usePickAgain } from '@/hooks/use-pick-again';
import { cn } from '@/lib/utils';
import { ColorSwatch, ColorSwatchPicker, ColorSwatchPickerItem } from '@/components/ui/color';

interface ColorSwatchesProps {
  value: AccentColor | null | undefined;
  onChange: (color: AccentColor) => void;
  /** Colours in order. */
  colors: readonly AccentColor[];
  /** Accessible name of the group. */
  label: string;
  /** Accessible name of one swatch. */
  swatchLabel: (color: AccentColor) => string;
  className?: string;
}

/**
 * A colour that names the accent for React Aria (its picker knows colours by value): the token's
 * own, read from the page; where there is none (a test's page), one of its own per place.
 */
function accentKey(color: AccentColor, index: number): string {
  const token = getComputedStyle(document.documentElement)
    .getPropertyValue(`--color-accent-${color}`)
    .trim();
  return /^#[0-9a-f]{6}$/i.test(token) ? token : `hsl(${index * 37}, 50%, 50%)`;
}

/** None of the swatches picked (React Aria's picker always holds a colour). */
const NONE = '#0000';

/**
 * Accent colours as small dots, the picked one on a ground, in a page's head underlined (React Aria's swatch picker, in shadcn's
 * manner): a page's format bar and the sketch tool bar. The arrows move between the colours, Space or Enter
 * picks; a press on the picked one picks it again.
 */
export function ColorSwatches({
  value,
  onChange,
  colors,
  label,
  swatchLabel,
  className,
}: ColorSwatchesProps) {
  const keys = colors.map((color, index) => accentKey(color, index));
  const colorOf = (key: string) => colors[keys.findIndex((each) => sameKey(each, key))];
  const { picked, pickAgain } = usePickAgain((element) => {
    const color = element.dataset.swatch as AccentColor | undefined;
    if (color) onChange(color);
  });
  const pickedKey = value ? keys[colors.indexOf(value)] : undefined;
  return (
    <div className="contents" {...pickAgain}>
      <ColorSwatchPicker
        aria-label={label}
        value={pickedKey ?? NONE}
        onChange={(next) => {
          const color = colorOf(next.toString('hex'));
          if (!color) return;
          picked();
          onChange(color);
        }}
        className={cn('flex-nowrap', className)}
      >
        {colors.map((color, index) => {
          const name = swatchLabel(color);
          return (
            <ColorSwatchPickerItem
              key={color}
              color={keys[index]!}
              aria-label={name}
              data-swatch={color}
            >
              <span title={name} className="size-4">
                {/* The token itself: it follows the theme. */}
                <ColorSwatch style={{ background: accentColor(color) }} />
              </span>
            </ColorSwatchPickerItem>
          );
        })}
      </ColorSwatchPicker>
    </div>
  );
}

const sameKey = (a: string, b: string) =>
  parseColor(a).toString('hex') === parseColor(b).toString('hex');
