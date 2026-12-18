import { parseTime, type Time } from '@internationalized/date';
import { TimeField as TimeFieldPrimitive } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { DateInput, FieldGroup } from '@/components/ui/date-field';
import { FieldFrame, type DateFieldBaseProps } from './DateField';

const timeValue = (value: string) => {
  if (!value) return null;
  try {
    return parseTime(value);
  } catch {
    return null;
  }
};

/** `09:30` – what the fields keep (React Aria's `Time` says `09:30:00`). */
const hhmm = (time: Time) =>
  `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;

/**
 * UI kit time field (React Aria's, in shadcn's input): hours and minutes typed in their parts,
 * on the 24-hour clock, kept as `09:30`. `onChange` gets a whole time, or `''` once it is cleared.
 */
export function TimeField({
  label,
  'aria-label': ariaLabel,
  hint,
  error,
  value,
  onChange,
  required,
  disabled,
  autoFocus,
  onBlur,
  onKeyDown,
  className,
}: DateFieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <TimeFieldPrimitive
      aria-label={ariaLabel}
      value={timeValue(value)}
      onChange={(time) => onChange(time ? hhmm(time) : '')}
      hourCycle={24}
      isRequired={required}
      isDisabled={disabled}
      isInvalid={error ? true : undefined}
      autoFocus={autoFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <FieldFrame label={label} hint={hint} error={error}>
        <FieldGroup className="h-9">
          <DateInput />
        </FieldGroup>
      </FieldFrame>
    </TimeFieldPrimitive>
  );
}
