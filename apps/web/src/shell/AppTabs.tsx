import { SegmentedControl } from '@/components/segmented-control';
import { type TablerIcon } from '@tabler/icons-react';

/**
 * The button group at the top of the pages that speak for every app (settings, usage, the
 * instance): the whole, or one app's part.
 */
export function AppTabs<T extends string>({
  label,
  value,
  onChange,
  segments,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  segments: readonly { value: T; label: string; icon?: TablerIcon }[];
}) {
  return (
    <SegmentedControl<T>
      label={label}
      value={value}
      onChange={onChange}
      segments={segments}
      className="self-start"
    />
  );
}
