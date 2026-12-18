'use client';

import { cn } from '@/lib/utils';
import {
  composeRenderProps,
  RadioGroup as RadioGroupPrimitive,
  Radio as RadioPrimitive,
  type RadioGroupProps,
  type RadioProps,
} from 'react-aria-components';

function RadioGroup({ className, ...props }: RadioGroupProps) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn('grid w-full gap-2', className)}
      {...props}
    />
  );
}

function RadioGroupItem({ className, children, ...props }: RadioProps) {
  return (
    <RadioPrimitive
      data-slot="radio-group-item"
      className={cn(
        'group/radio-group-item peer relative flex aspect-square size-4 shrink-0 rounded-full border border-input outline-none group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary data-focus-visible:border-ring data-focus-visible:ring-3 data-focus-visible:ring-ring/50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:data-invalid:border-destructive/50 dark:data-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary data-selected:border-primary data-selected:bg-primary data-selected:text-primary-foreground data-invalid:data-selected:border-primary dark:data-selected:bg-primary',
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          <span
            data-slot="radio-group-indicator"
            className="flex size-4 items-center justify-center"
          >
            {isSelected && (
              <span className="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground" />
            )}
          </span>
          {children}
        </>
      ))}
    </RadioPrimitive>
  );
}

/**
 * A choice card (shadcn's `FieldLabel` around a `Field` with a `RadioGroupItem`, as its "choice
 * card" example): the whole card is the radio, its dot at the end. React Aria's `Radio`.
 */
function RadioGroupCard({ className, children, ...props }: RadioProps) {
  return (
    <RadioPrimitive
      data-slot="radio-group-card"
      className={cn(
        'group/radio-group-card flex w-full cursor-default items-start gap-2 rounded-lg border p-2.5 text-sm leading-snug outline-none not-data-[disabled]:not-data-[readonly]:hover:bg-muted/50 data-focus-visible:border-ring data-focus-visible:ring-3 data-focus-visible:ring-ring/50 data-[disabled]:opacity-50 data-selected:border-primary/30 data-selected:bg-primary/5 dark:data-selected:border-primary/20 dark:data-selected:bg-primary/10',
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          <span className="flex min-w-0 flex-1 flex-col gap-2">{children}</span>
          <span
            data-slot="radio-group-indicator"
            className={cn(
              'relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-input dark:bg-input/30',
              isSelected && 'border-primary bg-primary dark:bg-primary',
            )}
          >
            {isSelected && <span className="size-2 rounded-full bg-primary-foreground" />}
          </span>
        </>
      ))}
    </RadioPrimitive>
  );
}

export { RadioGroup, RadioGroupCard, RadioGroupItem };
