import { useId, type ReactNode } from 'react';
import { Radio as RadioPrimitive, type RadioRenderProps } from 'react-aria-components';
import { Icon, type IconName } from './Icon';
import { Label } from './shadcn/label';
import { RadioGroup as ShadcnRadioGroup, RadioGroupItem } from './shadcn/radio-group';
import { cn } from './shadcn/utils';

interface RadioGroupProps {
  value: string;
  onChange: (value: string) => void;
  /** Its name, shown above the choices (`labelClassName="sr-only"`: read out only). */
  label: string;
  labelClassName?: string;
  /** The form name of its radios. */
  name?: string;
  'aria-describedby'?: string;
  className?: string;
  children: ReactNode;
}

/**
 * UI kit "RadioGroup": shadcn's `radio-group` (React Aria's RadioGroup) – one picked, arrows move
 * the pick, Tab leaves. Its choices: `RadioCard` (shadcn's choice card) or `RadioTile` (a picture).
 */
export function RadioGroup({
  label,
  labelClassName,
  className,
  children,
  ...props
}: RadioGroupProps) {
  return (
    <ShadcnRadioGroup className={cn('flex flex-col gap-2', className)} {...props}>
      <Label className={labelClassName}>{label}</Label>
      {children}
    </ShadcnRadioGroup>
  );
}

/**
 * One choice of a `RadioGroup` as shadcn's choice card: its title (and what it means) beside
 * shadcn's radio; a click anywhere on the card picks it.
 */
export function RadioCard({
  value,
  title,
  description,
  icon,
  tooltip,
  autoFocus,
  className,
}: {
  value: string;
  title: string;
  description?: string;
  icon?: IconName;
  /** The card's `title` attribute. */
  tooltip?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      title={tooltip}
      className={cn(
        'relative flex rounded-lg border border-border',
        'has-data-selected:border-primary/30 has-data-selected:bg-primary/5 dark:has-data-selected:border-primary/20 dark:has-data-selected:bg-primary/10',
        'has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
        className,
      )}
    >
      <Label
        htmlFor={id}
        className="w-full min-w-0 cursor-pointer gap-3 p-2.5 pr-9 leading-snug font-normal"
      >
        {icon && <Icon name={icon} size={16} className="shrink-0 text-muted-foreground" />}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span id={`${id}-title`} className="truncate font-medium">
            {title}
          </span>
          {description && (
            <span id={`${id}-description`} className="leading-normal text-muted-foreground">
              {description}
            </span>
          )}
        </span>
      </Label>
      <RadioGroupItem
        id={id}
        value={value}
        autoFocus={autoFocus}
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        className="absolute top-1/2 right-3 -translate-y-1/2"
      />
    </div>
  );
}

/**
 * One choice of a `RadioGroup` drawn as its own picture (a template's first slide): React Aria's
 * Radio, the whole tile picks it; its children see whether it is picked and keyboard-focused.
 */
export function RadioTile({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: (state: RadioRenderProps) => ReactNode;
}) {
  return (
    <RadioPrimitive value={value} className={className}>
      {children}
    </RadioPrimitive>
  );
}
