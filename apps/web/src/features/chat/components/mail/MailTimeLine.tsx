import { useState } from 'react';
import { AlarmIcon, XIcon, type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { DateFieldGroup, DateInput, TimeField } from '@/components/ui/date-field';
import { DatePicker, DatePickerButton, DatePickerContent } from '@/components/ui/date-picker';
import { dayValue, hhmm, timeValue } from '@/lib/date-values';
import { cn } from '@/lib/utils';
import { dayInput, fromInputs, timeInput } from '../../lib/later';
import { atHour } from '../../lib/snooze';
import { t } from '@/lib/i18n';

/**
 * A time typed in where it is meant („Zeit wählen …“ for „Später“, „Erinnern, wenn keine Antwort
 * kommt“ and „Später senden“): day and time in a line over the open mail or the field (`Composer`)
 * – Enter or the button takes it, Esc or ✕ lets go. Starts tomorrow at 9:00.
 */
export function MailTimeLine({
  label,
  action,
  icon: Icon = AlarmIcon,
  closeLabel = t('Abbrechen'),
  className,
  ready = true,
  onPick,
  onClose,
}: {
  /** What it is for, as its group is named („Später“). */
  label: string;
  /** The button's word („Später“, „Erinnern“). */
  action: string;
  icon?: PhosphorIcon;
  closeLabel?: string;
  className?: string;
  /** `false`: there is nothing to do at that time yet. */
  ready?: boolean;
  onPick: (at: Date) => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState(() => {
    const tomorrow = atHour(new Date(), 1, 9);
    return { day: dayInput(tomorrow), time: timeInput(tomorrow) };
  });
  // „Now“ for the picked time, taken when the day or time is set – not read while drawing.
  const [pickedNow, setPickedNow] = useState(0);
  const pick = (next: { day: string; time: string }) => {
    setPicking(next);
    setPickedNow(Date.now());
  };
  const pickedAt = fromInputs(picking.day, picking.time);
  const late = !!pickedAt && pickedAt.getTime() > pickedNow;
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex flex-wrap items-center gap-2', className)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        // Enter on ✕ or the button is that button's own press.
        if (event.target instanceof HTMLButtonElement) return;
        if (event.key === 'Enter' && pickedAt && late && ready) {
          event.preventDefault();
          onPick(pickedAt);
        }
      }}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <DatePicker
        aria-label={t('Tag')}
        autoFocus
        isRequired
        minValue={dayValue(dayInput(new Date()))}
        value={dayValue(picking.day)}
        onChange={(day) => pick({ ...picking, day: day ? day.toString() : '' })}
        className="w-40"
      >
        <DateFieldGroup>
          <DateInput />
          <DatePickerButton />
        </DateFieldGroup>
        <DatePickerContent />
      </DatePicker>
      <TimeField
        aria-label={t('Uhrzeit')}
        isRequired
        hourCycle={24}
        value={timeValue(picking.time)}
        onChange={(time) => pick({ ...picking, time: time ? hhmm(time) : '' })}
        className="w-20"
      >
        <DateFieldGroup>
          <DateInput />
        </DateFieldGroup>
      </TimeField>
      <Button
        isDisabled={!late || !ready}
        title={pickedAt && !late ? t('Dieser Zeitpunkt ist schon vorbei.') : undefined}
        onPress={() => pickedAt && onPick(pickedAt)}
      >
        {action}
      </Button>
      <Button
        aria-label={closeLabel}
        title={closeLabel}
        size="icon-xs"
        variant="ghost"
        onPress={onClose}
      >
        <XIcon />
      </Button>
    </div>
  );
}
