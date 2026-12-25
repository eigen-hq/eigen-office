import type { JSX } from 'react';
import type { Segment } from '@/components/segmented-control';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface ValueChoiceProps<T extends string> {
  segments: readonly Pick<Segment<T>, 'value' | 'label' | 'icon' | 'lead' | 'title' | 'shortcut'>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Animationsdauer". */
  label: string;
}

/**
 * Sets a value – a setting, a form's choice (the user, 2026-12-22): shadcn's tabs looking like
 * its buttons, the picked one filled, the others only text (`button`, `ui/tabs.tsx`). What switches
 * the view, filters or changes folder is `SegmentedControl` (the line tabs). One is always picked;
 * the arrow keys pick the next.
 */
export function ValueChoice<T extends string>({
  segments,
  value,
  onChange,
  label,
}: ValueChoiceProps<T>) {
  return (
    <Tabs
      className="contents"
      selectedKey={value}
      onSelectionChange={(key) => {
        const next = segments.find((segment) => segment.value === key);
        if (next && next.value !== value) onChange(next.value);
      }}
    >
      <TabsList variant="button" aria-label={label}>
        {segments.map((segment) => (
          <TabsTrigger
            key={segment.value}
            id={segment.value}
            render={(props) => (
              <div
                {...(props as JSX.IntrinsicElements['div'])}
                title={segment.title}
                aria-keyshortcuts={segment.shortcut}
              />
            )}
          >
            {segment.lead ?? (segment.icon && <segment.icon data-icon="inline-start" />)}
            {segment.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
