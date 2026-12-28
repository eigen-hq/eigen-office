import type { ReactNode } from 'react';
import { usePickedInSight } from '@/hooks/use-picked-in-sight';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface ValueChoiceProps<T extends string> {
  /** `icon`: a picture of it before its name. */
  segments: readonly { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** The value as it comes, its name bold (the user, 2026-12-28). */
  standard?: T | undefined;
  /** Accessible name of the group, e.g. "Animationsdauer". */
  label: string;
}

/**
 * Sets a value – a setting, a form's choice: shadcn's tabs in their default look, on one ground
 * (the user, 2026-12-28). What switches the view, filters or changes folder is `SegmentedControl`
 * (the line tabs). One is always picked; the arrow keys pick the next.
 */
export function ValueChoice<T extends string>({
  segments,
  value,
  onChange,
  standard,
  label,
}: ValueChoiceProps<T>) {
  const row = usePickedInSight(value);
  return (
    <Tabs
      className="contents"
      selectedKey={value}
      onSelectionChange={(key) => {
        const next = segments.find((segment) => segment.value === key);
        if (next && next.value !== value) onChange(next.value);
      }}
    >
      <TabsList
        ref={row}
        aria-label={label}
        // Wider than its room (a phone) it scrolls sideways, from its start (`safe`), as `SegmentedControl`.
        className="no-scrollbar max-w-full min-w-0 justify-center-safe overflow-x-auto overflow-y-hidden"
      >
        {segments.map((segment) => (
          <TabsTrigger key={segment.value} id={segment.value} className="flex-none">
            {segment.icon}
            {segment.value === standard ? (
              <strong className="font-bold">{segment.label}</strong>
            ) : (
              segment.label
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
