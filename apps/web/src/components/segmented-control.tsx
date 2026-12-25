import { useLayoutEffect, useState, type JSX, type ReactNode } from 'react';
import type { Key } from 'react-aria-components';
import { WordFold } from '@/components/motion';
import { cn } from '@/lib/utils';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { Spinner } from '@/components/ui/spinner';

export interface Segment<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** Shown before the label. */
  icon?: PhosphorIcon;
  /** A picture of its own before the label instead of an icon (a workspace's mark, an area's dot). */
  lead?: ReactNode;
  /** Only its icon or picture shows; the label names it for screen readers and on hover. */
  iconOnly?: boolean;
  /** Not selectable here, e.g. a feature this browser lacks; `title` says why. */
  disabled?: boolean;
  title?: string;
  /** Its key, told to screen readers (`aria-keyshortcuts`), as „V“. */
  shortcut?: string;
  /** Working on it (picked again to reload): a turning sign in its icon's place. */
  busy?: boolean;
}

interface SegmentedControlProps<T extends string> {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Kommentare filtern". */
  label: string;
  /** Full width, the segments grow to share it (the composer's kinds, flush with its field). */
  fill?: boolean;
  /** Icon and count only: the label becomes the segment's accessible name and tooltip. */
  iconOnly?: boolean;
  /**
   * Only the picked one shows its word, unfolding as it is picked; the others are named by it on
   * hover and for screen readers (a page's tools, the user, 2026-12-24).
   */
  pickedWord?: boolean;
  /** Picking the picked one does something (reloads it): it keeps the hand. */
  reselect?: boolean;
  className?: string;
  /** Hooks for styles and other code (`data-panel-tabs`, `data-view-part`). */
  [data: `data-${string}`]: string | undefined;
}

// React Aria's keys: a value may be '' (the to-dos' default project), which a key can't be.
const toKey = (value: string) => `#${value}`;
const fromKey = (key: Key) => String(key).slice(1);

/**
 * Single-select row of segments (e.g. Alle | Offen | Erledigt, or Text | Audio | Video | Bild):
 * shadcn's tabs as they come – one look for every row of choices, nothing of its own. One Tab
 * stop; the arrow keys and Home/End (React Aria's) pick and focus the next segment, disabled ones
 * skipped. Picking the picked segment again calls `onChange` again (React Aria's tabs report it,
 * pressed or ↵: the viewer's „Text“ starts typing).
 */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
  fill = false,
  iconOnly = false,
  pickedWord = false,
  reselect = false,
  className,
  ...data
}: SegmentedControlProps<T>) {
  // As state: React Aria puts the row in only after the first effects ran.
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  // Wider than its room the row scrolls: the picked one stays in sight, also when picked from
  // elsewhere (`openSettings`), and as the row or the tab changes its width (a panel opening
  // beside it, the font coming in). Only the row itself moves – `scrollIntoView` would take the
  // page along.
  useLayoutEffect(() => {
    const picked = row?.querySelector('[data-selected]');
    if (!row || !picked) return;
    const show = () => {
      const room = row.getBoundingClientRect();
      const tab = picked.getBoundingClientRect();
      if (tab.left < room.left) row.scrollBy({ left: tab.left - room.left });
      else if (tab.right > room.right) row.scrollBy({ left: tab.right - room.right });
    };
    show();
    const watch = new ResizeObserver(show);
    watch.observe(row);
    watch.observe(picked);
    return () => watch.disconnect();
  }, [row, value]);

  return (
    <Tabs
      className="contents"
      selectedKey={toKey(value)}
      onSelectionChange={(key) => onChange(fromKey(key) as T)}
      disabledKeys={segments.filter((s) => s.disabled).map((s) => toKey(s.value))}
    >
      <TabsList
        ref={setRow}
        // shadcn's line tabs: the picked one underlined (the user, 2026-12-19).
        variant="line"
        aria-label={label}
        {...data}
        // shadcn's 32px, as everything standing in one of the side bar's rows (design-system.md,
        // „Rows and edges“); wider than its room it scrolls – from its start (`safe`: centred, the
        // first ones stood out to the left where no scroll reaches). Sideways only: the underline
        // reaches out under it, and a finger moved the row up and down by that.
        className={cn(
          'no-scrollbar max-w-full min-w-0 justify-center-safe overflow-x-auto overflow-y-hidden',
          fill && 'w-full',
          className,
        )}
      >
        {segments.map((segment) => {
          const folded = iconOnly || !!segment.iconOnly;
          return (
            <TabsTrigger
              key={segment.value}
              id={toKey(segment.value)}
              data-segment={segment.value}
              className={cn(
                // The hand on a segment one can pick, as on every button (shadcn's snippet in
                // `index.css`; its tab sets the arrow) – the picked one keeps the arrow.
                'cursor-pointer',
                !reselect && 'data-selected:cursor-default',
                !fill && 'flex-none',
                // A disabled segment with a reason keeps its hover for the reason (`title`).
                segment.disabled &&
                  segment.title &&
                  'disabled:pointer-events-auto data-[disabled]:pointer-events-auto',
              )}
              render={(props) => (
                <div
                  {...(props as JSX.IntrinsicElements['div'])}
                  title={segment.title ?? (folded || pickedWord ? segment.label : undefined)}
                  aria-label={folded ? segment.label : undefined}
                  aria-keyshortcuts={segment.shortcut}
                  aria-busy={segment.busy || undefined}
                />
              )}
            >
              {segment.busy ? <Spinner /> : (segment.lead ?? (segment.icon && <segment.icon />))}
              {!folded &&
                (pickedWord ? (
                  <WordFold open={segment.value === value}>{segment.label}</WordFold>
                ) : (
                  segment.label
                ))}
              {/* In the segment's own colour: grey beside a picked label it stood out (the user). */}
              {segment.count !== undefined && (
                <span className="font-mono tabular-nums">{segment.count}</span>
              )}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
