import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Visible label. Use `aria-label` instead when the context already labels the field. */
  label?: string;
  icon?: IconName;
  error?: string | null;
  hint?: string;
  trailing?: ReactNode;
  size?: 'md' | 'lg';
  /** Classes for the glass field itself (around icon, input and `trailing`). */
  fieldClassName?: string;
  /** Classes for the input itself (a page's folded search lays it over the whole field). */
  inputClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

/** UI kit "Input": glass field with optional leading icon, error state and message. */
export function TextField({
  label,
  icon,
  error,
  hint,
  trailing,
  size = 'md',
  className,
  fieldClassName,
  inputClassName,
  id,
  ref,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
        </label>
      )}
      <div
        className={cn(
          // shadcn's input (`ui/shadcn/input.tsx`), round the icon and the trailing part too.
          'flex items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 transition-colors dark:bg-input/30',
          'has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50',
          'has-[input:disabled]:opacity-50',
          size === 'lg' ? 'h-11' : 'h-9',
          error && 'border-destructive ring-3 ring-destructive/20 dark:ring-destructive/40',
          fieldClassName,
        )}
      >
        {icon && <Icon name={icon} size={16} className="shrink-0 text-muted-foreground" />}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          // React's own autoFocus misses a field in a <Dialog> that isn't open yet; the dialog
          // focuses it once it is (`Dialog`).
          data-autofocus={props.autoFocus || undefined}
          className={cn(
            'h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground',
            inputClassName,
          )}
          {...props}
        />
        {trailing}
      </div>
      {message && (
        <p
          id={messageId}
          className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {message}
        </p>
      )}
    </div>
  );
}
