import { Spinner as ShadcnSpinner } from '@/components/ui/spinner';
import { iconPx, type IconSize } from '@/components/icon';

/** shadcn's spinner (`components/ui/spinner.tsx`) at a step of our icon scale. */
export function Spinner({
  size = 20,
  label = 'Lädt',
  className,
}: {
  /** A step of the icon scale (`'md'`) or px. */
  size?: IconSize;
  /** Accessible name of the status. */
  label?: string;
  className?: string;
}) {
  const px = iconPx(size);
  return (
    <ShadcnSpinner aria-label={label} className={className} style={{ width: px, height: px }} />
  );
}
