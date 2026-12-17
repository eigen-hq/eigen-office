import { useId } from 'react';
import { DECK_KINDS, MAX_CREATED_SLIDES, MIN_CREATED_SLIDES, type DeckKind } from '@slider/shared';
import { Button, cn, NumberField, RadioCard, RadioGroup, type IconName } from '@/ui';

const KIND_ICONS: Record<DeckKind, IconName> = {
  auto: 'autoAwesome',
  school: 'article',
  pitch: 'arrowUpward',
  consulting: 'compareArrows',
  brand: 'localOffer',
  status: 'checkCircleOutline',
  training: 'draw',
  keynote: 'mic',
};

/**
 * „Art der Präsentation“: „Automatisch“ and the 7 kinds as cards, one picked – on Neue Präsentation and in the
 * prompt on Folie 1 alike.
 */
export function KindChoice({
  kind,
  onChange,
  className,
  columns = 'grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]',
}: {
  kind: DeckKind;
  onChange: (kind: DeckKind) => void;
  className?: string;
  /** The grid's columns – as many as fit, unless the place wants even rows. */
  columns?: string;
}) {
  const id = useId();
  return (
    <RadioGroup
      label="Art der Präsentation"
      labelClassName="mb-2 text-xs text-muted-foreground"
      value={kind}
      onChange={(next) => onChange(next as DeckKind)}
      aria-describedby={id}
      className={className}
    >
      <div className={cn('grid gap-2', columns)}>
        {DECK_KINDS.map((each) => (
          <RadioCard
            key={each.id}
            value={each.id}
            title={each.label}
            tooltip={each.meaning}
            icon={KIND_ICONS[each.id]}
          />
        ))}
      </div>
      <p id={id} className="sr-only">
        Die Art bestimmt Aufbau, Ton und Textmenge der Folien.
      </p>
    </RadioGroup>
  );
}

/**
 * „Seitenzahl“: „Automatisch“ (the default – as many slides as the content needs) or a number,
 * starting from the kind's suggestion.
 */
export function PagesChoice({
  pages,
  byAi,
  onPages,
  onByAi,
}: {
  pages: number;
  byAi: boolean;
  onPages: (pages: number) => void;
  onByAi: (byAi: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-2 text-xs font-medium text-fg-muted">
        Seitenzahl
        {!byAi && (
          <NumberField
            label="Seitenzahl"
            value={pages}
            onChange={(value) => onPages(Math.round(value))}
            min={MIN_CREATED_SLIDES}
            max={MAX_CREATED_SLIDES}
            step={1}
            decimals={0}
            size="md"
          />
        )}
      </label>
      <Button
        size="sm"
        variant={byAi ? 'secondary' : 'ghost'}
        icon="autoAwesome"
        aria-pressed={byAi}
        title={`Die KI wählt ${MIN_CREATED_SLIDES}–${MAX_CREATED_SLIDES} Folien, so viele der Inhalt braucht`}
        onClick={() => onByAi(!byAi)}
      >
        Automatisch
      </Button>
    </div>
  );
}
