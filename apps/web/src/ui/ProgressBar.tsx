import { Progress } from '@/components/ui/progress';

interface ProgressBarProps {
  /** 0–1; `null` renders an indeterminate bar. */
  value: number | null;
  label: string;
  /** On the whole bar (its width, `flex-1`). */
  className?: string;
}

/**
 * shadcn's progress (`components/ui/progress.tsx`) on React Aria's `ProgressBar`; indeterminate it
 * shows the full bar, as shadcn's does.
 */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const indeterminate = value === null;
  return (
    <Progress
      aria-label={label}
      value={indeterminate ? undefined : Math.min(1, Math.max(0, value)) * 100}
      isIndeterminate={indeterminate}
      className={className}
    />
  );
}
