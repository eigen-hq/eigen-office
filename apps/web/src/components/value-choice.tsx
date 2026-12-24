import type { JSX } from 'react';
import { WordFold } from '@/components/motion';
import type { Segment } from '@/components/segmented-control';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface ValueChoiceProps<T extends string> {
  segments: readonly Pick<Segment<T>, 'value' | 'label' | 'icon' | 'lead' | 'title' | 'shortcut'>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Animationsdauer". */
  label: string;
  /**
   * Which ones show their word: `all`; `picked` – the others only their icon, the word unfolding as
   * one is picked (a page's tools, the user, 2026-12-24); `none` – only icons. Without its word one
   * is named by it on hover and for screen readers.
   */
  words?: 'all' | 'picked' | 'none';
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
  words = 'all',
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
      <TabsList
        variant="button"
        aria-label={label}
        // In a bar of tools: that one scrolls, its groups keep their width.
        className={words === 'all' ? undefined : 'shrink-0'}
      >
        {segments.map((segment) => (
          <TabsTrigger
            key={segment.value}
            id={segment.value}
            // As wide as what it shows, not all alike.
            className={words === 'all' ? undefined : 'flex-none'}
            render={(props) => (
              <div
                {...(props as JSX.IntrinsicElements['div'])}
                title={segment.title ?? (words === 'all' ? undefined : segment.label)}
                aria-keyshortcuts={segment.shortcut}
              />
            )}
          >
            {segment.lead ?? (segment.icon && <segment.icon data-icon="inline-start" />)}
            {words === 'all' ? (
              segment.label
            ) : words === 'picked' ? (
              <WordFold open={segment.value === value}>{segment.label}</WordFold>
            ) : (
              <span className="sr-only">{segment.label}</span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
