import * as React from 'react';
import {
  composeRenderProps,
  DatePicker as DatePickerPrimitive,
  Dialog,
  type DatePickerProps,
  type DateValue,
} from 'react-aria-components';
import { CalendarBlankIcon } from '@phosphor-icons/react';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/*
 * No upstream file: React Aria's DatePicker with shadcn's parts – a `Button` (ghost, icon-xs as in
 * `InputGroupButton`) and `Calendar` in a `Popover`. Usage:
 *   <DatePicker value onChange><DateFieldGroup><DateInput /><DatePickerButton /></DateFieldGroup>
 *   <DatePickerContent /></DatePicker>
 */

function DatePicker<T extends DateValue>({ className, ...props }: DatePickerProps<T>) {
  return (
    <DatePickerPrimitive
      data-slot="date-picker"
      className={composeRenderProps(className, (className) =>
        cn('flex flex-col gap-1.5', className),
      )}
      {...props}
    />
  );
}

/** The calendar button at the end of the field group. */
function DatePickerButton(props: React.ComponentProps<typeof Button>) {
  return (
    <Button variant="ghost" size="icon-xs" {...props}>
      <CalendarBlankIcon />
    </Button>
  );
}

/** The month to pick from, in a popover under the field's end. */
function DatePickerContent() {
  return (
    <Popover placement="bottom end" className="w-auto">
      <Dialog className="outline-hidden">
        <Calendar />
      </Dialog>
    </Popover>
  );
}

export { DatePicker, DatePickerButton, DatePickerContent };
