import { useRef, useState } from 'react';
import { Radio, RadioGroup } from 'react-aria-components';
import {
  BRAND_COLORS,
  freeBrandColor,
  type AccentColor,
  type CloudAreaColor,
} from '@slider/shared';
import { ACCENT_COLOR_NAMES, onAccentClass } from '@/lib/accent';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { usePickAgain } from '@/hooks/use-pick-again';
import { areaColor } from './AreaDot';
import { Button } from '@/components/ui/button';
import { ColorMixer } from '@/components/color-mixer';

/** The colours on offer: the brand's four (`BRAND_COLORS`), then one's own. */
export const AREA_COLORS: readonly { color: CloudAreaColor; name: string }[] = BRAND_COLORS.map(
  (color) => ({ color, name: ACCENT_COLOR_NAMES[color] }),
);

/** A colour for a new area: the brand colour fewest areas wear. */
export const freeAreaColor = (taken: readonly CloudAreaColor[]): CloudAreaColor =>
  freeBrandColor(taken);

/** Dark fills take a white check, bright ones a black one. */
function onFill(color: CloudAreaColor): string {
  if (!color.startsWith('#')) return onAccentClass(color as AccentColor);
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0) > 160 ? 'text-black' : 'text-white';
}

/** React Aria's Radio: a label round its hidden input – the swatch; its ring where the focus is. */
const SWATCH =
  'flex size-7 items-center justify-center rounded-full data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-focus';
const SWATCH_FACE = 'flex size-full items-center justify-center';
/** The swatches' values besides the colours: none of its own, one's own. */
const NONE = 'none';
const OWN = 'own';
const PICKED = 'ring-2 ring-fg ring-offset-2 ring-offset-glass-solid';

/**
 * An area's colour: one of the colours on offer, or – the last swatch – any colour of one's own,
 * picked in the system's colour dialog. A radio group: one Tab stop, the arrow keys step.
 */
/** Where one's own colour starts – none of the ones on offer. */
const START = '#3b82f7';

export function AreaColorPicker({
  value,
  onChange,
  labelledBy,
  none = false,
  noneColor = null,
  onDone,
}: {
  value: CloudAreaColor | null;
  onChange: (color: CloudAreaColor | null) => void;
  labelledBy: string;
  /** A first swatch for no colour of its own (folders): `null`. */
  none?: boolean;
  /** What that one takes instead – a folder its area's – drawn in it; else the plain one. */
  noneColor?: CloudAreaColor | null;
  /**
   * Where a pick closes its panel: called on a colour on offer, and by the check beside the hex
   * once one's own is mixed – not by the own swatch, which only opens the mixer.
   */
  onDone?: () => void;
}) {
  const [mixing, setMixing] = useState(false);
  const own = value !== null && !AREA_COLORS.some((each) => each.color === value);
  const pickedKey = value === null ? NONE : own ? OWN : value;
  const take = (key: string) => {
    if (key === OWN) {
      setMixing(true);
      if (!own) onChange(START);
      return;
    }
    setMixing(false);
    onChange(key === NONE ? null : (key as CloudAreaColor));
    onDone?.();
  };
  // A press on the one already picked closes the panel too (`onDone`) – not one's own: it mixes.
  const { picked, pickAgain } = usePickAgain((element) => {
    if (element.dataset.swatch !== OWN) onDone?.();
  });
  // The arrows pick as they walk – but one's own colour is mixed, not picked by walking past it.
  const walking = useRef(false);
  return (
    <div className="flex flex-col gap-3">
      <div
        className="contents"
        {...pickAgain}
        onKeyDownCapture={(event) => {
          walking.current = event.key.startsWith('Arrow');
        }}
        onPointerDownCapture={() => {
          walking.current = false;
        }}
      >
        <RadioGroup
          aria-labelledby={labelledBy}
          orientation="horizontal"
          value={pickedKey}
          onChange={(key) => {
            if (key === OWN && walking.current) return;
            picked();
            take(key);
          }}
          className="flex flex-wrap items-center gap-3 p-0.5"
        >
          {none && (
            <Radio
              value={NONE}
              data-swatch={NONE}
              aria-label={noneColor ? 'Farbe des Bereichs' : 'Ohne Farbe'}
              className={cn(
                SWATCH,
                !noneColor && 'bg-surface-3 text-fg inset-ring inset-ring-border',
                value === null && PICKED,
              )}
              style={noneColor ? { backgroundColor: areaColor(noneColor) } : undefined}
            >
              <span title={noneColor ? 'Farbe des Bereichs' : 'Ohne Farbe'} className={SWATCH_FACE}>
                {value === null && (
                  <Icon
                    name="check"
                    size={14}
                    className={noneColor ? onFill(noneColor) : undefined}
                  />
                )}
              </span>
            </Radio>
          )}
          {AREA_COLORS.map(({ color, name }) => (
            <Radio
              key={color}
              value={color}
              data-swatch={color}
              aria-label={name}
              className={cn(SWATCH, color === value && PICKED)}
              style={{ backgroundColor: areaColor(color) }}
            >
              <span title={name} className={SWATCH_FACE}>
                {color === value && <Icon name="check" size={14} className={onFill(color)} />}
              </span>
            </Radio>
          ))}
          {/* One's own colour: the swatch opens the mixer under the row – the same one as in Slider. */}
          <Radio
            value={OWN}
            data-swatch={OWN}
            aria-label="Eigene Farbe"
            className={cn(SWATCH, own && PICKED)}
            style={{
              // An accent no longer on offer (cyan, violet) shows as one's own, in its own tone.
              background: own
                ? areaColor(value)
                : 'conic-gradient(from 90deg, #ef4444, #f59e0b, #84cc16, #06b6d4, #6366f1, #ec4899, #ef4444)',
            }}
          >
            <span title={own ? `Eigene Farbe ${value}` : 'Eigene Farbe'} className={SWATCH_FACE}>
              {own && value ? (
                <Icon name="check" size={14} className={onFill(value)} />
              ) : (
                <Icon name="add" size={16} className="text-white" />
              )}
            </span>
          </Radio>
        </RadioGroup>
      </div>
      {(mixing || own) && (
        <div className="w-64 max-w-full rounded-panel bg-surface-1 p-3">
          <ColorMixer
            value={own && value.startsWith('#') ? value : START}
            onChange={(color) => onChange(color.toLowerCase() as `#${string}`)}
            trailing={
              onDone && (
                <Button
                  aria-label="Farbe übernehmen"
                  size="icon-sm"
                  onPress={onDone}
                  title="Farbe übernehmen"
                >
                  <Icon name="check" />
                </Button>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
