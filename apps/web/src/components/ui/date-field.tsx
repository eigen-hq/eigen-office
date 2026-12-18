import type * as React from 'react';
import {
  composeRenderProps,
  DateField as DateFieldPrimitive,
  DateInput as DateInputPrimitive,
  DateSegment as DateSegmentPrimitive,
  Group as GroupPrimitive,
  TimeField as TimeFieldPrimitive,
  type DateFieldProps,
  type DateInputProps,
  type DateSegmentProps,
  type DateValue,
  type GroupProps,
  type TimeFieldProps,
  type TimeValue,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * shadcn has no date or time field of its own on React Aria: these are its `input.tsx` for React
 * Aria's segmented fields – the input's box round the segments (and a calendar button), each
 * segment picked as its `select`'s items are.
 */

/** A day typed in its parts („TT.MM.JJJJ“): label, group with the input, description, error. */
function DateField<T extends DateValue>({ className, ...props }: DateFieldProps<T>) {
  return (
    <DateFieldPrimitive
      data-slot="date-field"
      className={composeRenderProps(className, (className) =>
        cn('flex flex-col gap-1.5', className),
      )}
      {...props}
    />
  );
}

/** A time typed in its parts („09:30“), as `DateField`. */
function TimeField<T extends TimeValue>({ className, ...props }: TimeFieldProps<T>) {
  return (
    <TimeFieldPrimitive
      data-slot="time-field"
      className={composeRenderProps(className, (className) =>
        cn('flex flex-col gap-1.5', className),
      )}
      {...props}
    />
  );
}

/** shadcn's input box round what a date or time field holds. */
function DateFieldGroup({ className, ...props }: GroupProps) {
  return (
    <GroupPrimitive
      data-slot="date-field-group"
      className={composeRenderProps(className, (className) =>
        cn(
          'flex h-8 w-full min-w-0 items-center gap-1 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none md:text-sm dark:bg-input/30',
          'data-focus-within:border-ring data-focus-within:ring-3 data-focus-within:ring-ring/50',
          'data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:bg-input/50 data-disabled:opacity-50 dark:data-disabled:bg-input/80',
          'data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20 dark:data-invalid:border-destructive/50 dark:data-invalid:ring-destructive/40',
          className,
        ),
      )}
      {...props}
    />
  );
}

/** The segments of a date or time („17.12.2026“, „09:30“), in a field group. */
function DateInput({ className, ...props }: Omit<DateInputProps, 'children'>) {
  return (
    <DateInputPrimitive
      data-slot="date-input"
      className={composeRenderProps(className, (className) =>
        cn('flex min-w-0 flex-1 items-center tabular-nums', className),
      )}
      {...props}
    >
      {(segment) => <DateSegment segment={segment} />}
    </DateInputPrimitive>
  );
}

function DateSegment({ className, ...props }: DateSegmentProps) {
  return (
    <DateSegmentPrimitive
      data-slot="date-segment"
      className={composeRenderProps(className, (className) =>
        cn(
          'inline rounded-sm px-0.5 caret-transparent outline-hidden select-none data-[type=literal]:px-0',
          'data-placeholder:text-muted-foreground',
          'data-focused:bg-accent data-focused:text-accent-foreground data-focused:data-placeholder:text-accent-foreground',
          'data-disabled:opacity-50',
          className,
        ),
      )}
      {...props}
    />
  );
}

type DateFieldGroupProps = React.ComponentProps<typeof DateFieldGroup>;

export { DateField, DateFieldGroup, DateInput, DateSegment, TimeField, type DateFieldGroupProps };
