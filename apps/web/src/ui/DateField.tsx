import { parseDate } from '@internationalized/date';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { DateField as DateFieldPrimitive, Label, Text } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { DateInput, FieldGroup } from '@/components/ui/date-field';

/** A day as the fields keep it (`2026-11-25`), `null` where it is none or not one. */
export function dayValue(value: string | undefined) {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

/** What the kit's date and time fields share: names, the hint or error under them, keys. */
export interface DateFieldBaseProps {
  /** Visible label. Use `aria-label` instead when the context already labels the field. */
  label?: string;
  'aria-label'?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Focus left the field (all its parts). */
  onBlur?: (event: FocusEvent<Element>) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  className?: string;
}

/** The label over a field and its hint or error under it (as `TextField` has them). */
export function FieldFrame({
  label,
  hint,
  error,
  children,
}: {
  label?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  const message = error ?? hint;
  return (
    <>
      {label && <Label className="text-sm font-medium text-foreground">{label}</Label>}
      {children}
      {message && (
        <Text
          slot={error ? 'errorMessage' : 'description'}
          className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {message}
        </Text>
      )}
    </>
  );
}

/**
 * UI kit date field (React Aria's, in shadcn's input): a day typed in its parts („TT.MM.JJJJ“),
 * kept as `2026-11-25`. `onChange` gets a whole day, or `''` once it is cleared. Without a month
 * to pick from – a birthday is typed faster (`DatePicker` has one).
 */
export function DateField({
  label,
  'aria-label': ariaLabel,
  hint,
  error,
  value,
  onChange,
  min,
  required,
  disabled,
  autoFocus,
  onBlur,
  onKeyDown,
  className,
}: DateFieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
  /** The first day that can be typed (`2026-11-25`). */
  min?: string;
}) {
  return (
    <DateFieldPrimitive
      aria-label={ariaLabel}
      value={dayValue(value)}
      onChange={(day) => onChange(day ? day.toString() : '')}
      minValue={dayValue(min)}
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
    </DateFieldPrimitive>
  );
}
