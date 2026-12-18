import { useRef, useState } from 'react';
import { DatePicker as DatePickerPrimitive, Dialog } from 'react-aria-components';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar as CalendarPrimitive } from '@/components/ui/calendar';
import { DateInput, FieldGroup } from '@/components/ui/date-field';
import { Popover } from '@/components/ui/popover';
import { dayValue, FieldFrame, type DateFieldBaseProps } from './DateField';
import { Icon } from '@/components/icon';

/**
 * UI kit date picker (React Aria's, shadcn's input and calendar): a day typed in its parts
 * („TT.MM.JJJJ“) or picked from a month the button beside opens, kept as `2026-11-25`. `onChange`
 * gets a whole day, or `''` once it is cleared.
 */
export function DatePicker({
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
  /** The first day that can be picked (`2026-11-25`). */
  min?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // In fullscreen only the fullscreen element shows: the month opens there (as `Select`'s list).
  const [container, setContainer] = useState<Element | null>(null);
  useOpenOverlay(open, 'menu');
  return (
    <DatePickerPrimitive
      ref={rootRef}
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
      isOpen={open}
      onOpenChange={(next) => {
        if (next) {
          setContainer(
            rootRef.current?.closest('dialog[open]') ?? document.fullscreenElement ?? null,
          );
        }
        setOpen(next);
      }}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <FieldFrame label={label} hint={hint} error={error}>
        <FieldGroup className="h-9 pr-1">
          <DateInput />
          {/* Its press not the field's too (that one puts the caret in the last segment). */}
          <Button
            variant="ghost"
            size="icon-xs"
            onPointerDown={(event) => event.stopPropagation()}
            className="-my-1"
          >
            <Icon name="event" size={16} />
          </Button>
        </FieldGroup>
      </FieldFrame>
      <Popover
        {...{ [OVERLAY_ATTR]: '', 'data-popover-panel': '', 'data-floating-menu': '' }}
        UNSTABLE_portalContainer={container ?? undefined}
        placement="bottom end"
        className="w-auto p-0"
      >
        <Dialog className="outline-hidden">
          <CalendarPrimitive className="bg-transparent" />
        </Dialog>
      </Popover>
    </DatePickerPrimitive>
  );
}
