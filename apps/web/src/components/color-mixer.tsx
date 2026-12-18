import { useState, type ReactNode } from 'react';
import { parseColor, type Color } from 'react-aria-components';
import { hexToHsv, hsvToHex, type Hsv } from '@/lib/hsv';
import { ColorArea, ColorField as ColorFieldPrimitive, ColorSlider } from '@/components/ui/color';
import { NumberField } from '@/components/ui/number-field';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

/*
 * The colour mixer of every app: a field to pick from (saturation × brightness), the hue under
 * it, how opaque (where the colour has an opacity), the colour as hex and in percent, a pipette
 * where the browser has one. Slider's editor adds the deck's colours under it (`ColorPalette`),
 * Cloud its swatches above.
 */

const sameColor = (a: string | null | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

/** A colour as `#RRGGBB`, typed – taken as soon as six digits stand (not only on Enter). */
export function HexField({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  const take = (typed: string) => {
    const hex = typed.trim().replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(hex) && !sameColor(value, `#${hex}`))
      onChange(`#${hex.toLowerCase()}`);
  };
  return (
    <ColorFieldPrimitive
      aria-label="Farbe als Hex"
      value={value}
      onChange={(color) => color && take(color.toString('hex'))}
      inputProps={{
        onChange: (event) => take(event.currentTarget.value),
        onKeyDown: (event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        },
      }}
    />
  );
}

/** A fraction (0–1) in percent: an opacity, where a colour sits (`NumberField`). */
export function PercentField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <NumberField
      label={label}
      unit="%"
      value={Math.round(value * 100)}
      onChange={(percent) => onChange(percent / 100)}
      min={0}
      max={100}
      step={1}
    />
  );
}

/** The colour picked as React Aria's colour (HSB keeps a grey's hue). */
const hsbColor = ({ h, s, v }: Hsv) =>
  parseColor(`hsb(${h.toFixed(2)}, ${(s * 100).toFixed(2)}%, ${(v * 100).toFixed(2)}%)`);
const hsvOf = (color: Color): Hsv => {
  const hsb = color.toFormat('hsb');
  return {
    h: hsb.getChannelValue('hue'),
    s: hsb.getChannelValue('saturation') / 100,
    v: hsb.getChannelValue('brightness') / 100,
  };
};

interface EyeDropperResult {
  sRGBHex: string;
}
interface EyeDropperLike {
  open: () => Promise<EyeDropperResult>;
}
const eyeDropper = (): (new () => EyeDropperLike) | null =>
  typeof window !== 'undefined' && 'EyeDropper' in window
    ? (window as unknown as { EyeDropper: new () => EyeDropperLike }).EyeDropper
    : null;

/** A colour from anywhere on screen, as hex; `null` when one cancels. */
async function pickFromScreen(): Promise<string | null> {
  const Dropper = eyeDropper();
  if (!Dropper) return null;
  try {
    const { sRGBHex } = await new Dropper().open();
    if (/^#[0-9a-f]{6}$/i.test(sRGBHex)) return sRGBHex.toLowerCase();
    // Some browsers answer `rgb(r, g, b)`.
    const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(sRGBHex);
    if (!rgb) return null;
    return `#${rgb
      .slice(1, 4)
      .map((part) => Number(part).toString(16).padStart(2, '0'))
      .join('')}`;
  } catch {
    return null;
  }
}

/**
 * The colour picked as HSV – kept while it is the colour shown, so a grey keeps its hue and the
 * field does not jump; taken anew when the colour changes elsewhere (undo, a swatch, hex).
 */
function useHsv(value: string | null): [Hsv, (hsv: Hsv) => void] {
  const fallback: Hsv = { h: 0, s: 0, v: 1 };
  const [state, setState] = useState<{ hsv: Hsv; for: string | null }>(() => ({
    hsv: (value && hexToHsv(value)) || fallback,
    for: value,
  }));
  let hsv = state.hsv;
  if (value && !sameColor(value, hsvToHex(state.hsv)) && state.for !== value) {
    const next = hexToHsv(value);
    if (next) {
      // A grey has no hue of its own: the one held stays.
      hsv = next.s === 0 || next.v === 0 ? { ...next, h: state.hsv.h } : next;
      setState({ hsv, for: value });
    }
  }
  return [hsv, (next) => setState({ hsv: next, for: hsvToHex(next) })];
}

/**
 * The mixer itself. `onChange` gets every step while one drags; `opacity` and `onOpacity`: the
 * colour has an opacity, picked under the hue and typed in percent.
 */
export function ColorMixer({
  value,
  onChange,
  opacity,
  onOpacity,
  trailing,
}: {
  value: string | null;
  onChange: (color: string) => void;
  opacity?: number;
  onOpacity?: (opacity: number) => void;
  /** At the end of the hex's row – a check that takes the colour, where a pick closes a panel. */
  trailing?: ReactNode;
}) {
  const [hsv, setHsv] = useHsv(value);
  const shown = value ?? hsvToHex(hsv);
  const pick = (next: Hsv) => {
    setHsv(next);
    onChange(hsvToHex(next));
  };
  const withAlpha = opacity !== undefined && onOpacity !== undefined;
  return (
    <div className="flex flex-col gap-2.5">
      <ColorArea
        aria-label="Sättigung und Helligkeit"
        colorSpace="hsb"
        xChannel="saturation"
        yChannel="brightness"
        value={hsbColor(hsv)}
        onChange={(color) => pick(hsvOf(color))}
      />
      <div className="flex items-center gap-2">
        {eyeDropper() && (
          <Button
            aria-label="Farbe vom Bildschirm nehmen"
            size="icon-sm"
            onPress={() =>
              void pickFromScreen().then((color) => {
                if (color) onChange(color);
              })
            }
            variant="ghost"
            title="Farbe vom Bildschirm nehmen"
          >
            <Icon name="colorize" />
          </Button>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 px-1.5">
          <ColorSlider
            aria-label="Farbton"
            channel="hue"
            colorSpace="hsb"
            value={hsbColor(hsv)}
            onChange={(color) => pick({ ...hsv, h: hsvOf(color).h })}
          />
          {withAlpha && (
            <ColorSlider
              aria-label="Deckkraft"
              channel="alpha"
              value={(hexToHsv(shown) ? parseColor(shown) : hsbColor(hsv)).withChannelValue(
                'alpha',
                opacity,
              )}
              onChange={(color) =>
                onOpacity(Math.round(color.getChannelValue('alpha') * 100) / 100)
              }
              className="checkerboard rounded-full"
            />
          )}
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <HexField value={shown} onChange={onChange} />
        {withAlpha && <PercentField label="Deckkraft (%)" value={opacity} onChange={onOpacity} />}
        {trailing}
      </div>
    </div>
  );
}
