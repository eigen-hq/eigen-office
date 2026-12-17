import { useId } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type SwitchSize = 'sm' | 'md';

/** shadcn's switch (`ui/shadcn/switch.tsx`): md 32×18.4 | sm 24×14. */
const trackSize: Record<SwitchSize, string> = { md: 'h-[18.4px] w-8', sm: 'h-3.5 w-6' };
const knobSize: Record<SwitchSize, { box: string; on: string }> = {
  md: { box: 'size-4', on: 'translate-x-[calc(100%-2px)]' },
  sm: { box: 'size-3', on: 'translate-x-[calc(100%-2px)]' },
};

function trackClasses(checked: boolean, size: SwitchSize) {
  return cn(
    'relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-all outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
    trackSize[size],
    checked ? 'bg-primary' : 'bg-input dark:bg-input/80',
  );
}

function Knob({ checked, size }: { checked: boolean; size: SwitchSize }) {
  return (
    <span
      className={cn(
        'pointer-events-none block rounded-full transition-transform',
        knobSize[size].box,
        checked
          ? cn(knobSize[size].on, 'bg-background dark:bg-primary-foreground')
          : 'bg-background dark:bg-foreground',
      )}
    />
  );
}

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

/** UI kit "Toggle": switch with a label row, as used in the share dialog (C1). */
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
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <label htmlFor={id} className="flex min-w-0 items-center gap-3">
        {icon && <Icon name={icon} size={20} className="shrink-0 text-fg-muted" />}
        <span className="flex min-w-0 flex-col">
          <span className="text-sm text-fg">{label}</span>
          {description && <span className="text-xs text-fg-subtle">{description}</span>}
        </span>
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          trackClasses(checked, size),
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      >
        <Knob checked={checked} size={size} />
      </button>
    </div>
  );
}
