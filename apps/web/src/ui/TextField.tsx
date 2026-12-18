import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { FieldError, Text, TextField as TextFieldPrimitive } from 'react-aria-components';
import { Icon, type IconName } from '@/components/icon';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Visible label. Use `aria-label` instead when the context already labels the field. */
  label?: string;
  icon?: IconName;
  error?: string | null;
  hint?: string;
  trailing?: ReactNode;
  size?: 'md' | 'lg';
  /** Classes for the field itself (around icon, input and `trailing`). */
  fieldClassName?: string;
  /** Classes for the input itself (a page's folded search lays it over the whole field). */
  inputClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

/**
 * UI kit "Input": shadcn's `input` (with an icon or something after it: `input-group`) in React
 * Aria's TextField – label, hint and error wired to the input. Value and events stay the
 * input's own (`onChange(event)`, `onKeyDown`), as on a plain `<input>`.
 */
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
  value,
  defaultValue,
  disabled,
  readOnly,
  required,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  'aria-describedby': ariaDescribedby,
  ref,
  ...props
}: TextFieldProps) {
  const height = size === 'lg' ? 'h-9' : undefined;
  const input = {
    ref,
    // React's own autoFocus misses a field in a <Dialog> that isn't open yet; the dialog
    // focuses it once it is (`Dialog`).
    'data-autofocus': props.autoFocus || undefined,
    ...props,
  };
  return (
    <TextFieldPrimitive
      id={id}
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      isDisabled={disabled}
      isReadOnly={readOnly}
      isRequired={required}
      isInvalid={error ? true : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-describedby={ariaDescribedby}
      className={cn('flex flex-col gap-2', className)}
    >
      {label && <Label>{label}</Label>}
      {icon || trailing ? (
        <InputGroup className={cn(height, fieldClassName)}>
          {icon && (
            <InputGroupAddon>
              <Icon name={icon} size={16} />
            </InputGroupAddon>
          )}
          <InputGroupInput {...input} className={inputClassName} />
          {trailing && <InputGroupAddon align="inline-end">{trailing}</InputGroupAddon>}
        </InputGroup>
      ) : (
        <Input {...input} className={cn(height, fieldClassName, inputClassName)} />
      )}
      {hint && !error && (
        <Text slot="description" className="text-sm text-muted-foreground">
          {hint}
        </Text>
      )}
      {/* Our `error`, else the browser's own check (`required`, `type="email"`) once it ran. */}
      <FieldError className="text-sm text-destructive">{error || undefined}</FieldError>
    </TextFieldPrimitive>
  );
}
