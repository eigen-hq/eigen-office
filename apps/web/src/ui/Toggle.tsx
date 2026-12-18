import { useId } from 'react';
import { Icon, type IconName } from '@/components/icon';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

/** shadcn's switch sizes: md 32×18.4 | sm 24×14. */
export type SwitchSize = 'sm' | 'md';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  /** Settings rows: what the switch is about at a glance – the viewer's icon for the same thing. */
  icon?: IconName;
  disabled?: boolean;
  size?: SwitchSize;
  className?: string;
}

/**
 * UI kit "Toggle": shadcn's `switch` (React Aria's Switch) after its label row, as shadcn's
 * field with a description; a click on the row switches it too.
 */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  icon,
  disabled,
  size = 'md',
  className,
}: ToggleProps) {
  const id = useId();
  return (
    <div
      data-disabled={disabled || undefined}
      className={cn('group flex items-center justify-between gap-4', className)}
    >
      <Label htmlFor={id} className="min-w-0 gap-3">
        {icon && <Icon name={icon} size={20} className="shrink-0 text-muted-foreground" />}
        <span className="flex min-w-0 flex-col gap-1">
          <span id={`${id}-label`}>{label}</span>
          {description && (
            <span
              id={`${id}-description`}
              className="leading-normal font-normal text-muted-foreground"
            >
              {description}
            </span>
          )}
        </span>
      </Label>
      <Switch
        id={id}
        size={size === 'sm' ? 'sm' : 'default'}
        isSelected={checked}
        onChange={onChange}
        isDisabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-description` : undefined}
      />
    </div>
  );
}
