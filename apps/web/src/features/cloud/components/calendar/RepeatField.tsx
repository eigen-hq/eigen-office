import { useState } from 'react';
import type { EventRepeat, EventScope } from '@slider/shared';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { Picker, PickItem, PickList } from '../todos/TodoList';
import { at } from './days';
import { linkVariants } from '@/components/ui/link';
import { Calendar } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { RadioGroup, RadioGroupCard } from '@/components/ui/radio-group';
import { ConfirmDialog } from '@/components/confirm-dialog';

/** What „Wiederholen“ offers – a series made elsewhere (every 3 weeks) is named as it is. */
const CHOICES: { label: string; repeat: Omit<EventRepeat, 'until'> | null }[] = [
  { label: 'Nie', repeat: null },
  { label: 'Täglich', repeat: { freq: 'daily', interval: 1 } },
  { label: 'Werktags', repeat: { freq: 'weekly', interval: 1, days: [0, 1, 2, 3, 4] } },
  { label: 'Wöchentlich', repeat: { freq: 'weekly', interval: 1 } },
  { label: 'Alle 2 Wochen', repeat: { freq: 'weekly', interval: 2 } },
  { label: 'Monatlich', repeat: { freq: 'monthly', interval: 1 } },
  { label: 'Jährlich', repeat: { freq: 'yearly', interval: 1 } },
];

/** „Ohne Ende“ in its list, beside the calendar for the day it ends. */
const NO_END = 'ohne-ende';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const UNITS = { daily: 'Tage', weekly: 'Wochen', monthly: 'Monate', yearly: 'Jahre' } as const;

const daysOf = (repeat: Pick<EventRepeat, 'days'>) =>
  [...new Set(repeat.days ?? [])].sort((a, b) => a - b).join(',');
const sameRule = (a: Omit<EventRepeat, 'until'> | null, b: EventRepeat | null) =>
  a === null || b === null
    ? a === b
    : a.freq === b.freq && a.interval === b.interval && daysOf(a) === daysOf(b);

/** „Wöchentlich“, „Alle 3 Wochen (Mo, Mi)“ – how a series repeats, in words. */
export function repeatLabel(repeat: EventRepeat | null): string {
  const named = CHOICES.find((choice) => sameRule(choice.repeat, repeat));
  if (named || !repeat) return named?.label ?? 'Nie';
  const base =
    repeat.interval === 1
      ? (CHOICES.find((choice) => choice.repeat?.freq === repeat.freq && !choice.repeat.days)
          ?.label ?? '')
      : `Alle ${repeat.interval} ${UNITS[repeat.freq]}`;
  const days = repeat.days?.length
    ? ` (${[...repeat.days]
        .sort((a, b) => a - b)
        .map((day) => WEEKDAYS[day])
        .join(', ')})`
    : '';
  return `${base}${days}`;
}

const dayLabel = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * „Wiederholen“ under an event's times: how often (a pick closes it), and – repeating – until
 * which day („ohne Ende“ else), as Apple's calendar asks it.
 */
export function RepeatField({
  repeat,
  firstDay,
  disabled,
  onChange,
}: {
  repeat: EventRepeat | null;
  /** The (first) one's day: its end lies on or after it. */
  firstDay: string;
  disabled: boolean;
  onChange: (repeat: EventRepeat | null) => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <Icon name="repeat" size="sm" className="shrink-0 text-fg-subtle" />
      <Select
        className="contents"
        aria-label="Wiederholen"
        isDisabled={disabled}
        // A series made elsewhere („Alle 3 Wochen“) is none of them: nothing ticked.
        value={repeatLabel(repeat)}
        onChange={(key) => {
          const choice = CHOICES.find((each) => each.label === key);
          if (!choice || sameRule(choice.repeat, repeat)) return;
          onChange(choice.repeat && { ...choice.repeat, until: repeat?.until ?? null });
        }}
      >
        <SelectTrigger
          title={`Wiederholen: ${repeatLabel(repeat)}`}
          variant="bare"
          // As the pickers beside it (`Picker`): words in a small field that lights while open.
          className={cn(
            linkVariants(),
            'flex h-7 items-center gap-1.5 rounded-control-sm px-1 text-sm aria-expanded:bg-hover data-disabled:cursor-default',
          )}
        >
          <SelectValue className="contents">
            {() => (
              <span className={repeat ? 'text-fg' : 'text-fg-faint'}>
                {repeat ? repeatLabel(repeat) : 'Nicht wiederholen'}
              </span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {CHOICES.map((choice) => (
              <SelectItem key={choice.label} id={choice.label}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {repeat && (
        <Picker
          label={`Endet: ${repeat.until ? dayLabel.format(at(repeat.until)) : 'nie'}`}
          calendar
          disabled={disabled}
          trigger={
            <span className="text-fg tabular-nums">
              {repeat.until ? `bis ${dayLabel.format(at(repeat.until))}` : 'ohne Ende'}
            </span>
          }
        >
          {(close) => (
            <div className="flex flex-col gap-1">
              <PickList
                label="Endet"
                picked={repeat.until ? [] : [NO_END]}
                onPick={() => {
                  close();
                  if (repeat.until) onChange({ ...repeat, until: null });
                }}
              >
                <PickItem id={NO_END} label="Ohne Ende" />
              </PickList>
              <Calendar
                value={dayValue(repeat.until ?? firstDay)}
                onChange={(next) => {
                  const day = next.toString();
                  close();
                  onChange({ ...repeat, until: day < firstDay ? firstDay : day });
                }}
                className="mx-auto bg-transparent"
              />
            </div>
          )}
        </Picker>
      )}
    </div>
  );
}

/**
 * Which of a series a change or „Löschen“ means – asked once as one changes it, the answer kept
 * while its panel stays open. A change of how it repeats is for the ones after or all.
 */
export function ScopeDialog({
  title,
  deleting,
  wholeOnly,
  onClose,
  onPick,
}: {
  title: string;
  deleting: boolean;
  wholeOnly: boolean;
  onClose: () => void;
  onPick: (scope: EventScope) => void;
}) {
  const options = [
    ...(wholeOnly ? [] : [{ scope: 'one' as const, label: 'Nur diesen Termin' }]),
    { scope: 'following' as const, label: 'Diesen und alle folgenden' },
    { scope: 'all' as const, label: 'Alle Termine der Serie' },
  ];
  const [scope, setScope] = useState<EventScope>(options[0]!.scope);
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`„${title}“ ${deleting ? 'löschen' : 'ändern'}?`}
      description="Der Termin wiederholt sich."
      confirmLabel={deleting ? 'Löschen' : 'Ändern'}
      confirmIcon={deleting ? 'delete' : undefined}
      tone={deleting ? 'danger' : 'primary'}
      onConfirm={() => onPick(scope)}
    >
      <RadioGroup
        aria-label="Welche Termine"
        value={scope}
        onChange={(next) => setScope(next as EventScope)}
      >
        {options.map((option) => (
          <RadioGroupCard key={option.scope} value={option.scope}>
            {option.label}
          </RadioGroupCard>
        ))}
      </RadioGroup>
    </ConfirmDialog>
  );
}
