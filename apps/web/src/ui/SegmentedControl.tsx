import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type ReactNode } from 'react';
import type { Key } from 'react-aria-components';
import { Icon, type IconName } from '@/components/icon';
import { cn } from '@/lib/utils';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  tabsListVariants,
  tabsTriggerClasses,
} from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export interface Segment<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** Shown before the label. */
  icon?: IconName;
  /** A picture of its own before the label instead of an icon (a workspace's mark, an area's dot). */
  lead?: ReactNode;
  /** Only its icon or picture shows; the label names it for screen readers and on hover. */
  iconOnly?: boolean;
  /** Not selectable here, e.g. a feature this browser lacks; `title` says why. */
  disabled?: boolean;
  title?: string;
  /** Its key, told to screen readers (`aria-keyshortcuts`), as „V“. */
  shortcut?: string;
}

/** Kept for the call sites; both sizes are shadcn's one size for now. */
export type SegmentSize = 'sm' | 'md';

interface SegmentedControlProps<T extends string> {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Kommentare filtern". */
  label: string;
  size?: SegmentSize;
  /**
   * It already stands in a pill that holds more, so it draws none: `true` a `Toolbar` or a
   * floating bar (32px segments, as the bar's buttons); `pill` a page's pill (the mail's folders
   * with „Weitere“, the to-dos' projects – 28px segments). Never for a look of its own.
   */
  bare?: boolean | 'pill';
  /**
   * `radio` (default): shadcn's toggle group, single select (a radio group). `tabs`: shadcn's tabs
   * (a tab list). Both: one Tab stop, the arrow keys and Home/End select and focus the next
   * segment (disabled ones are skipped), so the arrows never reach page shortcuts behind it.
   */
  mode?: 'radio' | 'tabs';
  /** Full width, the segments grow to share it (the composer's kinds, flush with its field). */
  fill?: boolean;
  /** Icon and count only: the label becomes the segment's accessible name and tooltip. */
  iconOnly?: boolean;
  className?: string;
  /** Hooks for styles and other code (`data-panel-tabs`, `data-view-part`). */
  [data: `data-${string}`]: string | undefined;
}

// React Aria's keys: a value may be '' (the to-dos' default project), which a key can't be.
const toKey = (value: string) => `#${value}`;
const fromKey = (key: Key) => String(key).slice(1);

/** The row: shadcn's tab list (muted pill), or none where it stands in a pill already. */
function listClasses(bare: boolean | 'pill', fill: boolean, className: string | undefined) {
  return cn(
    tabsListVariants(),
    'group/tabs-list',
    bare
      ? 'h-auto justify-start gap-1 rounded-none bg-transparent p-0'
      : 'scrollbar-none h-8 max-w-full min-w-0 justify-start overflow-x-auto',
    fill ? 'w-full' : 'w-fit',
    className,
  );
}

/** One segment: shadcn's tab trigger, at the bar's height where it has no pill of its own. */
function itemClasses({
  bare,
  fill,
  square,
  animate,
  hint,
}: {
  bare: boolean | 'pill';
  fill: boolean;
  square: boolean;
  animate: boolean;
  hint: boolean;
}) {
  return cn(
    tabsTriggerClasses,
    // Margins (below), not a gap: a folded label takes its space along.
    'min-w-0 gap-0 hover:bg-transparent',
    bare === true ? 'h-8' : bare === 'pill' && 'h-7',
    square ? 'justify-center px-1.5' : 'px-2',
    fill ? 'flex-1' : 'flex-none',
    // „Seite weicht“: as long as its column moves beside a panel; elsewhere nothing moves.
    animate && 'motion-morph',
    // A disabled segment with a reason keeps its hover for the reason (`title`).
    hint &&
      'disabled:pointer-events-auto disabled:cursor-not-allowed data-[disabled]:pointer-events-auto',
  );
}

/**
 * Single-select row of segments (e.g. Alle | Offen | Erledigt, or Text | Audio | Video | Bild):
 * shadcn's toggle group (a radio group) or tabs (a tab list), both in shadcn's tab list look –
 * one look for every row of choices. Labels fold away and back (`iconOnly`) at once – only
 * beside a panel coming or going they fold as long as the column moves (`--morph-duration`).
 * Picking the picked segment again calls `onChange` again (the viewer's „Text“ starts typing).
 */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
  size = 'md',
  bare = false,
  mode = 'radio',
  fill = false,
  iconOnly = false,
  className,
  ...data
}: SegmentedControlProps<T>) {
  // Labels fold only from the first frame on: what a toolbar fits them to before it (`ViewToolbar`
  // measures in a layout effect) is how the page opens, not a change to watch.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // The tab under the pointer was the picked one: its press picks it again (React Aria's tabs
  // don't report a pick of the picked).
  const repick = useRef<string | null>(null);
  const enabled = segments.filter((segment) => !segment.disabled);
  // Roving focus: the selected segment takes Tab; the first enabled one if none is selected.
  const focusable = enabled.some((segment) => segment.value === value) ? value : enabled[0]?.value;

  const item = (segment: Segment<T>) => {
    const folded = iconOnly || !!segment.iconOnly;
    return {
      folded,
      className: itemClasses({
        bare,
        fill,
        square: folded && segment.count === undefined && !fill,
        animate: settled,
        hint: !!segment.disabled && !!segment.title,
      }),
      // What React Aria doesn't pass on to the element.
      attributes: {
        title: folded ? (segment.title ?? segment.label) : segment.title,
        'aria-label': folded ? segment.label : undefined,
        'aria-keyshortcuts': segment.shortcut,
      },
      content: (
        <SegmentContent
          icon={segment.icon}
          lead={segment.lead}
          count={segment.count}
          folded={folded}
          animate={settled}
          size={size}
        >
          {segment.label}
        </SegmentContent>
      ),
    };
  };

  if (mode === 'tabs') {
    return (
      <Tabs
        className="contents"
        selectedKey={toKey(value)}
        onSelectionChange={(key) => onChange(fromKey(key) as T)}
        disabledKeys={segments.filter((s) => s.disabled).map((s) => toKey(s.value))}
      >
        <TabsList aria-label={label} {...data} className={listClasses(bare, fill, className)}>
          {segments.map((segment) => {
            const { className: itemClass, attributes, content } = item(segment);
            return (
              <TabsTrigger
                key={segment.value}
                id={toKey(segment.value)}
                data-segment={segment.value}
                className={itemClass}
                onPointerDown={() => {
                  repick.current = segment.value === value ? segment.value : null;
                }}
                onPointerUp={() => {
                  if (repick.current === segment.value && !segment.disabled)
                    onChange(segment.value);
                  repick.current = null;
                }}
                render={(props) => (
                  <div {...(props as JSX.IntrinsicElements['div'])} {...attributes} />
                )}
              >
                {content}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
    );
  }

  // React Aria's toggle group only moves the focus with ←/→ (and not at all inside a toolbar):
  // a radio group's arrows (and Home/End) pick, here before it sees them.
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (enabled.length === 0) return;
    if (!(event.target instanceof Element) || !event.target.closest('[data-segment]')) return;
    const index = enabled.findIndex((segment) => segment.value === value);
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    let next: number;
    switch (true) {
      case forward:
        next = (index + 1) % enabled.length;
        break;
      case backward:
        next = index <= 0 ? enabled.length - 1 : index - 1;
        break;
      case event.key === 'Home':
        next = 0;
        break;
      case event.key === 'End':
        next = enabled.length - 1;
        break;
      default:
        return;
    }
    // Handled: page shortcuts (e.g. the viewer's ←/→ slide navigation) skip prevented keys.
    event.preventDefault();
    event.stopPropagation();
    const target = enabled[next]!;
    onChange(target.value);
    const chips = event.currentTarget.querySelectorAll<HTMLElement>('[data-segment]');
    [...chips].find((chip) => chip.dataset.segment === target.value)?.focus();
  };

  return (
    <div className="contents" onKeyDownCapture={onKeyDownCapture}>
      <ToggleGroup
        aria-label={label}
        {...data}
        variant="default"
        spacing={1}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[toKey(value)]}
        className={listClasses(bare, fill, className)}
      >
        {segments.map((segment) => {
          const { className: itemClass, attributes, content } = item(segment);
          return (
            <ToggleGroupItem
              key={segment.value}
              id={toKey(segment.value)}
              data-segment={segment.value}
              isDisabled={segment.disabled}
              // Every press, the picked one's too (a pick again).
              onPress={() => onChange(segment.value)}
              className={itemClass}
              render={(props) => (
                <button
                  {...props}
                  {...attributes}
                  tabIndex={segment.value === focusable ? 0 : -1}
                />
              )}
            >
              {content}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}

const ICON_PX = 16;

/** Icon or picture, label (folding away when `folded`) and count – a segment's or a chip's. */
function SegmentContent({
  icon,
  lead,
  count,
  folded,
  animate,
  size,
  children,
}: {
  icon?: IconName | undefined;
  lead?: ReactNode | undefined;
  count?: number | undefined;
  folded: boolean;
  animate: boolean;
  size: SegmentSize;
  children: string;
}) {
  // Between icon, label and count; the label's folds away with it.
  const spaced = size === 'sm' ? 'ml-1 first:ml-0' : 'ml-1.5 first:ml-0';
  return (
    <>
      {lead ?? (icon && <Icon name={icon} size={ICON_PX} />)}
      {/* Always there, folded to nothing when only the icon shows: it folds away and back. */}
      <span
        aria-hidden={folded || undefined}
        className={cn(
          'grid',
          animate && 'motion-morph',
          folded ? 'ml-0 grid-cols-[0fr]' : cn('grid-cols-[1fr]', spaced),
        )}
      >
        <span className="min-w-0 overflow-hidden">{children}</span>
      </span>
      {count !== undefined && (
        <span className={cn('text-xs font-medium text-muted-foreground', spaced)}>{count}</span>
      )}
    </>
  );
}

interface FilterChipProps {
  selected: boolean;
  icon?: IconName | undefined;
  lead?: ReactNode | undefined;
  count?: number | undefined;
  disabled?: boolean | undefined;
  title?: string | undefined;
  shortcut?: string | undefined;
  onClick: () => void;
  children: string;
  size?: SegmentSize | undefined;
  /** Hides the label: it names the chip (`aria-label`) and is its tooltip unless `title` is set. */
  iconOnly?: boolean | undefined;
}

/**
 * A filter that is on or off (a status in the comments, a kind of symbol): shadcn's toggle – a
 * button with `aria-pressed`, backed while on. Several stand in a `role="group"`.
 */
export function FilterChip({
  selected,
  icon,
  lead,
  count,
  disabled = false,
  title,
  shortcut,
  onClick,
  children,
  size = 'md',
  iconOnly = false,
}: FilterChipProps) {
  return (
    <Toggle
      isSelected={selected}
      onChange={() => onClick()}
      isDisabled={disabled}
      size={size === 'sm' ? 'sm' : 'default'}
      className="gap-0"
      render={(props) => (
        <button
          {...props}
          title={iconOnly ? (title ?? children) : title}
          aria-label={iconOnly ? children : undefined}
          aria-keyshortcuts={shortcut}
        />
      )}
    >
      <SegmentContent
        icon={icon}
        lead={lead}
        count={count}
        folded={iconOnly}
        animate={false}
        size={size}
      >
        {children}
      </SegmentContent>
    </Toggle>
  );
}
