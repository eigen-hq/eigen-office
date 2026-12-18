import { Checkbox as ShadcnCheckbox } from '@/components/ui/checkbox';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** For a `<label htmlFor>` beside it (shadcn's way: the box, then its label). */
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  className?: string;
}

/** UI kit "Checkbox": shadcn's `checkbox` (React Aria's Checkbox), labelled from beside it. */
export function Checkbox({ checked, onChange, disabled, ...props }: CheckboxProps) {
  return (
    <ShadcnCheckbox isSelected={checked} onChange={onChange} isDisabled={disabled} {...props} />
  );
}
