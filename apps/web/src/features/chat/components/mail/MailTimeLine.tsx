import { useState } from 'react';
import { AlarmIcon, XIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { DateFieldGroup, DateInput, TimeField } from '@/components/ui/date-field';
import { DatePicker, DatePickerButton, DatePickerContent } from '@/components/ui/date-picker';
import { dayValue, hhmm, timeValue } from '@/lib/date-values';
import { dayInput, fromInputs, timeInput } from '../../lib/later';

/**
 * A time typed in where it is meant („Zeit wählen …“ for „Später“ and „Erinnern, wenn keine Antwort
 * kommt“): day and time in a line over the open mail, as „Später senden“ has it over its field
 * (`Composer`) – Enter or the button takes it, Esc or ✕ lets go. Starts tomorrow at 9:00.
 */
export function MailTimeLine({
  label,
  action,
  onPick,
  onClose,
}: {
  /** What it is for, as its group is named („Später“). */
  label: string;
  /** The button's word („Später“, „Erinnern“). */
  action: string;
  onPick: (at: Date) => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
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
      className="flex flex-wrap items-center gap-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        // Enter on ✕ or the button is that button's own press.
        if (event.target instanceof HTMLButtonElement) return;
        if (event.key === 'Enter' && pickedAt && late) {
          event.preventDefault();
          onPick(pickedAt);
        }
      }}
    >
      <AlarmIcon className="size-4 shrink-0 text-muted-foreground" />
      <DatePicker
        aria-label="Tag"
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
        aria-label="Uhrzeit"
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
        isDisabled={!late}
        title={pickedAt && !late ? 'Dieser Zeitpunkt ist schon vorbei.' : undefined}
        onPress={() => pickedAt && onPick(pickedAt)}
      >
        {action}
      </Button>
      <Button
        aria-label="Abbrechen"
        title="Abbrechen"
        size="icon-xs"
        variant="ghost"
        onPress={onClose}
      >
        <XIcon />
      </Button>
    </div>
  );
}
