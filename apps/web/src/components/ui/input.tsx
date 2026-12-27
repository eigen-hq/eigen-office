import * as React from 'react';
import { cn } from '@/lib/utils';
import { FIELD_FOCUSED, FIELD_GROUND, FIELD_IN_PANEL } from '@/lib/field-ground';
import { composeRenderProps, Input as InputPrimitive } from 'react-aria-components';

function Input({ className, type, ...props }: React.ComponentProps<typeof InputPrimitive>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={composeRenderProps(className, (className) =>
        cn(
          FIELD_GROUND,
          FIELD_FOCUSED,
          FIELD_IN_PANEL,
          'h-(--row-height) w-full min-w-0 rounded-lg border px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
          className,
        ),
      )}
      {...props}
    />
  );
}

export { Input };
