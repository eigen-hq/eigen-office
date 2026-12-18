import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { composeRenderProps, TextArea as TextareaPrimitive } from 'react-aria-components';
import { useAutoResize } from '@/hooks/use-auto-resize';

const textareaVariants = cva(
  'flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
  {
    variants: {
      variant: {
        default: '',
        // No box, size or font of its own: what a composer's field holds (the composer draws it).
        bare: 'min-h-0 rounded-none border-0 bg-transparent p-0 text-[length:inherit] shadow-none focus-visible:ring-0 disabled:bg-transparent aria-invalid:ring-0 md:text-[length:inherit] dark:bg-transparent dark:disabled:bg-transparent',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

function Textarea({
  className,
  variant,
  autoResize = false,
  maxHeight = 200,
  ref: forwardedRef,
  ...props
}: React.ComponentProps<typeof TextareaPrimitive> &
  VariantProps<typeof textareaVariants> & {
    /** Grows with its content up to `maxHeight` (px), then scrolls. */
    autoResize?: boolean;
    maxHeight?: number;
  }) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useImperativeHandle(forwardedRef, () => ref.current!, []);
  useAutoResize(ref, props.value, maxHeight, autoResize);
  return (
    <TextareaPrimitive
      ref={ref}
      data-slot="textarea"
      className={composeRenderProps(className, (className) =>
        cn(
          textareaVariants({ variant }),
          autoResize && 'field-sizing-fixed resize-none',
          className,
        ),
      )}
      {...props}
    />
  );
}

export { Textarea, textareaVariants };
