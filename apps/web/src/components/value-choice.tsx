import type { Segment } from '@/components/segmented-control';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface ValueChoiceProps<T extends string> {
  segments: readonly Pick<Segment<T>, 'value' | 'label' | 'icon' | 'lead'>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Animationsdauer". */
  label: string;
}

/**
 * Sets a value – a setting, a form's choice (the user, 2026-12-22): shadcn's toggle group as it
 * comes, `outline`, joined. What switches the view, filters or changes folder is
 * `SegmentedControl` (tabs). One is always picked; the arrow keys move the focus, Space or ↵ picks.
 */
export function ValueChoice<T extends string>({
  segments,
  value,
  onChange,
  label,
}: ValueChoiceProps<T>) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      spacing={0}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = segments.find((segment) => keys.has(segment.value));
        if (next && next.value !== value) onChange(next.value);
      }}
    >
      {segments.map((segment) => (
        <ToggleGroupItem key={segment.value} id={segment.value}>
          {segment.lead ?? (segment.icon && <segment.icon data-icon="inline-start" />)}
          {segment.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
