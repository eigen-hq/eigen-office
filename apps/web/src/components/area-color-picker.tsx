import { useRef, useState } from 'react';
import { Radio, RadioGroup } from 'react-aria-components';
import { BRAND_COLORS, type AccentColor, type CloudAreaColor } from '@slider/shared';
import { ACCENT_COLOR_NAMES, areaColor, onAccentClass } from '@/lib/accent';
import { cn } from '@/lib/utils';
import { usePickAgain } from '@/hooks/use-pick-again';
import { Button } from '@/components/ui/button';
import { ColorMixer } from '@/components/color-mixer';
import { CheckIcon, PlusIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The colours on offer: the brand's (`BRAND_COLORS`), then one's own. */
const AREA_COLORS: readonly { color: CloudAreaColor; name: string }[] = BRAND_COLORS.map(
  (color) => ({ color, name: ACCENT_COLOR_NAMES[color] }),
);

/** Dark fills take a white check, bright ones a black one. */
function onFill(color: CloudAreaColor): string {
  if (!color.startsWith('#')) return onAccentClass(color as AccentColor);
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0) > 160 ? 'text-black' : 'text-white';
}

/**
 * React Aria's Radio: a label round its hidden input – the swatch, a flat bar (the press reaches
 * above and below it, as at shadcn's checkbox); its ring where the focus is. As
 * wide as its column: on a phone all of them narrower, still in one row.
 */
const SWATCH =
  'relative flex h-5 w-full items-center justify-center rounded-md outline-none after:absolute after:-inset-x-1 after:-inset-y-2 data-focus-visible:ring-3 data-focus-visible:ring-ring/50';
const SWATCH_FACE = 'flex size-full items-center justify-center [&_svg]:size-3.5';
/** The swatches' values besides the colours: none of its own, one's own. */
const NONE = 'none';
const OWN = 'own';

/** Where one's own colour starts – none of the ones on offer. */
const START = '#3b82f7';

/**
 * An area's colour: one of the colours on offer, or – the last swatch – any colour of one's own,
 * mixed under the row (`ColorMixer`). A radio group: one Tab stop, the arrow keys step.
 */
export function AreaColorPicker({
  value,
  onChange,
  labelledBy,
  none = false,
  onDone,
}: {
  value: CloudAreaColor | null;
  onChange: (color: CloudAreaColor | null) => void;
  labelledBy: string;
  /** A first swatch for no colour of its own (folders): `null`. */
  none?: boolean;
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
          className="grid auto-cols-[minmax(0,--spacing(10))] grid-flow-col gap-2 p-0.5"
        >
          {none && (
            <Radio
              value={NONE}
              data-swatch={NONE}
              aria-label={t('Ohne Farbe')}
              className={cn(SWATCH, 'bg-muted text-foreground inset-ring inset-ring-border')}
            >
              <span title={t('Ohne Farbe')} className={SWATCH_FACE}>
                {value === null && <CheckIcon />}
              </span>
            </Radio>
          )}
          {AREA_COLORS.map(({ color, name }) => (
            <Radio
              key={color}
              value={color}
              data-swatch={color}
              aria-label={name}
              className={SWATCH}
              style={{ backgroundColor: areaColor(color) }}
            >
              <span title={name} className={SWATCH_FACE}>
                {color === value && <CheckIcon className={onFill(color)} />}
              </span>
            </Radio>
          ))}
          {/* One's own colour: the swatch opens the mixer under the row (`ColorMixer`). */}
          <Radio
            value={OWN}
            data-swatch={OWN}
            aria-label={t('Eigene Farbe')}
            className={SWATCH}
            style={{
              // An accent no longer on offer (cyan) shows as one's own, in its own tone.
              background: own
                ? areaColor(value)
                : 'conic-gradient(from 90deg, #ef4444, #f59e0b, #84cc16, #06b6d4, #6366f1, #ec4899, #ef4444)',
            }}
          >
            <span
              title={own ? t('Eigene Farbe {{value}}', { value }) : t('Eigene Farbe')}
              className={SWATCH_FACE}
            >
              {own ? <CheckIcon className={onFill(value)} /> : <PlusIcon className="text-white" />}
            </span>
          </Radio>
        </RadioGroup>
      </div>
      {(mixing || own) && (
        <div className="w-64 max-w-full">
          <ColorMixer
            value={own && value.startsWith('#') ? value : START}
            onChange={(color) => onChange(color as `#${string}`)}
            trailing={
              onDone && (
                <Button
                  aria-label={t('Farbe übernehmen')}
                  size="icon-sm"
                  onPress={onDone}
                  title={t('Farbe übernehmen')}
                >
                  <CheckIcon />
                </Button>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
