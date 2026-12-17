import type { HTMLAttributes } from 'react';
import { cn } from './shadcn/utils';

export interface ErrorTextProps extends HTMLAttributes<HTMLParagraphElement> {
  /** `body` for a failed list or card, `xs` 12px under a field or composer. */
  size?: 'body' | 'xs';
}

/**
 * Inline error message, e.g. a query's `error.message` – the text of shadcn's field error
 * (`text-sm text-destructive`); a line, not an alert box.
 */
export function ErrorText({ size = 'body', className, ...props }: ErrorTextProps) {
  return (
    <p
      className={cn(size === 'xs' ? 'text-xs' : 'text-sm', 'text-destructive', className)}
      {...props}
    />
  );
}
