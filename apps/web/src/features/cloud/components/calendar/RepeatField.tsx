import { useId, useState } from 'react';
import type { EventRepeat, EventScope } from '@slider/shared';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Picker, PickItem, PickList } from '../todos/TodoList';
import { at, WEEKDAYS } from './days';
import { Calendar } from '@/components/ui/calendar';
import { dayValue } from '@/lib/date-values';
import { longDate } from '@/lib/format';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PanelFact } from '@/components/panel';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** What „Wiederholen“ offers – a series made elsewhere (every 3 weeks) is named as it is. */
const CHOICES: { label: string; repeat: Omit<EventRepeat, 'until'> | null }[] = [
  { label: t('Nie'), repeat: null },
  { label: t('Täglich'), repeat: { freq: 'daily', interval: 1 } },
  { label: t('Werktags'), repeat: { freq: 'weekly', interval: 1, days: [0, 1, 2, 3, 4] } },
  { label: t('Wöchentlich'), repeat: { freq: 'weekly', interval: 1 } },
  { label: t('Alle 2 Wochen'), repeat: { freq: 'weekly', interval: 2 } },
  { label: t('Monatlich'), repeat: { freq: 'monthly', interval: 1 } },
  { label: t('Jährlich'), repeat: { freq: 'yearly', interval: 1 } },
];

/** „Ohne Ende“ in its list, beside the calendar for the day it ends. */
const NO_END = 'ohne-ende';

const UNITS = {
  daily: t('Tage'),
  weekly: t('Wochen'),
  monthly: t('Monate'),
  yearly: t('Jahre'),
} as const;

const daysOf = (repeat: Pick<EventRepeat, 'days'>) =>
  [...new Set(repeat.days ?? [])].sort((a, b) => a - b).join(',');
const sameRule = (a: Omit<EventRepeat, 'until'> | null, b: EventRepeat | null) =>
  a === null || b === null
    ? a === b
    : a.freq === b.freq && a.interval === b.interval && daysOf(a) === daysOf(b);

/** „Wöchentlich“, „Alle 3 Wochen (Mo, Mi)“ – how a series repeats, in words. */
function repeatLabel(repeat: EventRepeat | null): string {
  const named = CHOICES.find((choice) => sameRule(choice.repeat, repeat));
  if (named || !repeat) return named?.label ?? t('Nie');
  const base =
    repeat.interval === 1
      ? (CHOICES.find((choice) => choice.repeat?.freq === repeat.freq && !choice.repeat.days)
          ?.label ?? '')
      : t('Alle {{interval}} {{units}}', { interval: repeat.interval, units: UNITS[repeat.freq] });
  const days = repeat.days?.length
    ? ` (${[...repeat.days]
        .sort((a, b) => a - b)
        .map((day) => WEEKDAYS[day])
        .join(', ')})`
    : '';
  return `${base}${days}`;
}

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
    <PanelFact label={t('Wiederholen')} control>
      <Select
        aria-label={t('Wiederholen')}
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
          aria-label={t('Wiederholen: {{repeatLabel}}', { repeatLabel: repeatLabel(repeat) })}
          className="w-fit"
        >
          <SelectValue className="contents">
            {() => (
              <span className={repeat ? 'text-foreground' : 'text-muted-foreground'}>
                {repeatLabel(repeat)}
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
          label={t('Endet: {{value}}', {
            value: repeat.until ? longDate.format(at(repeat.until)) : t('nie'),
          })}
          calendar
          disabled={disabled}
          trigger={
            <span className="text-foreground tabular-nums">
              {repeat.until
                ? t('bis {{at}}', { at: longDate.format(at(repeat.until)) })
                : t('ohne Ende')}
            </span>
          }
        >
          {(close) => (
            <div className="flex flex-col gap-1">
              <PickList
                label={t('Endet')}
                picked={repeat.until ? [] : [NO_END]}
                onPick={() => {
                  close();
                  if (repeat.until) onChange({ ...repeat, until: null });
                }}
              >
                <PickItem id={NO_END} label={t('Ohne Ende')} />
              </PickList>
              <Calendar
                value={dayValue(repeat.until ?? firstDay)}
                onChange={(next) => {
                  const day = next.toString();
                  close();
                  onChange({ ...repeat, until: day < firstDay ? firstDay : day });
                }}
                className="mx-auto"
              />
            </div>
          )}
        </Picker>
      )}
    </PanelFact>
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
    ...(wholeOnly ? [] : [{ scope: 'one' as const, label: t('Nur diesen Termin') }]),
    { scope: 'following' as const, label: t('Diesen und alle folgenden') },
    { scope: 'all' as const, label: t('Alle Termine der Serie') },
  ];
  const [scope, setScope] = useState<EventScope>(options[0]!.scope);
  const id = useId();
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`„${title}“ ${deleting ? t('löschen') : t('ändern')}?`}
      description={t('Der Termin wiederholt sich.')}
      confirmLabel={deleting ? t('Löschen') : t('Ändern')}
      confirmIcon={deleting ? TrashIcon : undefined}
      tone={deleting ? 'danger' : 'primary'}
      onConfirm={() => onPick(scope)}
    >
      <RadioGroup
        aria-label={t('Welche Termine')}
        value={scope}
        onChange={(next) => setScope(next as EventScope)}
      >
        {options.map((option) => (
          <div key={option.scope} className="flex items-center gap-3">
            <RadioGroupItem value={option.scope} id={`${id}-${option.scope}`} />
            <Label htmlFor={`${id}-${option.scope}`}>{option.label}</Label>
          </div>
        ))}
      </RadioGroup>
    </ConfirmDialog>
  );
}
