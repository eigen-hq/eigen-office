import type { RadioGroupProps, RadioProps } from 'react-aria-components';
import { RadioGroup as ShadcnRadioGroup, RadioGroupCard } from '@/components/ui/radio-group';

/**
 * UI kit "RadioGroup": shadcn's `radio-group` (React Aria's RadioGroup) – one picked, ↑/↓/←/→ move
 * the pick, Tab leaves. Named by `aria-label`; its choices are `RadioCard`s.
 */
export function RadioGroup<T extends string>({
  value,
  onChange,
  readOnly,
  ...props
}: Omit<RadioGroupProps, 'value' | 'onChange'> & {
  value: T;
  onChange: (value: T) => void;
  /** Shown, not changed (`isReadOnly`). */
  readOnly?: boolean;
}) {
  return (
    <ShadcnRadioGroup
      {...props}
      isReadOnly={readOnly}
      value={value}
      onChange={(next) => onChange(next as T)}
    />
  );
}

/** One choice of a `RadioGroup` as shadcn's choice card: the whole card picks it, its dot at the end. */
export function RadioCard(props: RadioProps) {
  return <RadioGroupCard {...props} />;
}
