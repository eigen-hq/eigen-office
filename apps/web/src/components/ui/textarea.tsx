import * as React from 'react';
import { cn } from '@/lib/utils';
import { FIELD_FOCUSED, FIELD_GROUND, FIELD_IN_PANEL } from '@/lib/field-ground';
import { composeRenderProps, TextArea as TextareaPrimitive } from 'react-aria-components';

function Textarea({ className, ...props }: React.ComponentProps<typeof TextareaPrimitive>) {
  return (
    <TextareaPrimitive
      data-slot="textarea"
      className={composeRenderProps(className, (className) =>
        cn(
          FIELD_GROUND,
          FIELD_FOCUSED,
          FIELD_IN_PANEL,
          // A row in a panel, higher with its words: 20px a line, the row's 32 (36) in all.
          'in-data-side-panel:min-h-(--row-height) in-data-side-panel:resize-none in-data-side-panel:py-[calc((var(--row-height)-1.25rem)/2-1px)]',
          'flex field-sizing-content min-h-16 w-full rounded-lg border px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
          className,
        ),
      )}
      {...props}
    />
  );
}

export { Textarea };
