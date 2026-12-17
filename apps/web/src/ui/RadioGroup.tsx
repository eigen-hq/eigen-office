import type { RadioGroupProps, RadioProps } from 'react-aria-components';
import { RadioGroup as ShadcnRadioGroup, RadioGroupCard } from './shadcn/radio-group';

/**
 * UI kit "RadioGroup": shadcn's `radio-group` (React Aria's RadioGroup) – one picked, ↑/↓/←/→ move
 * the pick, Tab leaves. Named by `aria-label`; its choices are `RadioCard`s.
 */
export function RadioGroup(props: RadioGroupProps) {
  return <ShadcnRadioGroup {...props} />;
}

/** One choice of a `RadioGroup` as shadcn's choice card: the whole card picks it, its dot at the end. */
export function RadioCard(props: RadioProps) {
  return <RadioGroupCard {...props} />;
}
