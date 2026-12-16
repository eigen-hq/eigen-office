import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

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

/**
 * md (default): pages, settings, dialogs – 28px segments in a 36px pill (4px round them), beside
 * the other 36px controls (fields, `Select`, side bar rows); bare in a `Toolbar` 32px, beside its
 * 32px buttons. sm: 28px segments in a 36px pill – only in dense floating panels (the editors'
 * format panels, a menu, the side bar).
 */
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
   * floating bar (32px segments, as the bar's buttons); `pill` a page's 36px pill (the mail's
   * folders with „Weitere“, the to-dos' projects – `p-1` round 28px segments, as its own pill).
   * Never for a look of its own.
   */
  bare?: boolean | 'pill';
  /**
   * `radio` (default): a radio group of filter chips. `tabs`: a tab list. Both have roving focus
   * (one Tab stop; arrow keys, Home/End select and focus the next segment, disabled ones are
   * skipped), so the arrows never reach page shortcuts behind it. Disabled tabs stay visible.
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

/**
 * The one pill every row of choices sits in (`GlassPanel`), 36px high at either size: 4px round
 * 28px segments, concentric – md 12 + 4 = 16 (the panel's), sm 8 + 4 = 12 (docs §5). Too narrow
 * for its choices (a phone), it stays one line and scrolls sideways.
 */
const PILL = 'glass-control scrollbar-none max-w-full min-w-0 gap-1 overflow-x-auto p-1';
const pillClasses: Record<SegmentSize, string> = {
  sm: cn(PILL, 'rounded-control'),
  md: cn(PILL, 'rounded-control'),
};

/** How long a pick slides and a label folds (`--ease-emphasized`, as the views' morph). */
const MORPH_MS = 500;

/**
 * Single-select row of segments (e.g. Alle | Offen | Erledigt, or Text | Audio | Video | Bild).
 * Rendered as a radio group or a tab list, so it is keyboard and screen-reader friendly. Every one
 * moves alike: a new pick's backing slides over from the old one, labels fold away and back
 * (`iconOnly`) – the pill grows and shrinks with them.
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
  const tabs = mode === 'tabs';
  const rootRef = useRef<HTMLDivElement>(null);
  const pickedRef = useRef<HTMLElement | null>(null);
  // Labels fold only from the first frame on: what a toolbar fits them to before it (`ViewToolbar`
  // measures in a layout effect) is how the page opens, not a change to watch.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // A new pick: its backing (the chip's ::before) slides over from where the old one stood.
  useLayoutEffect(() => {
    const chip = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-segment]') ?? [])].find(
      (each) => each.dataset.segment === value,
    );
    const before = pickedRef.current;
    pickedRef.current = chip ?? null;
    if (!chip || !before || before === chip || !before.isConnected || prefersReducedMotion()) {
      return;
    }
    const from = before.getBoundingClientRect();
    const to = chip.getBoundingClientRect();
    if (from.width === 0 || to.width === 0) return;
    const easing =
      getComputedStyle(chip).getPropertyValue('--ease-emphasized').trim() || 'ease-out';
    chip.animate(
      [
        { left: `${from.left - to.left}px`, width: `${from.width}px` },
        { left: '0px', width: `${to.width}px` },
      ],
      { duration: MORPH_MS, easing, pseudoElement: '::before' },
    );
  }, [value]);
  const enabled = segments.filter((segment) => !segment.disabled);
  // Roving focus: the selected segment takes Tab; the first enabled one if none is selected.
  const focusable = enabled.some((segment) => segment.value === value) ? value : enabled[0]?.value;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (enabled.length === 0) return;
    const index = enabled.findIndex((segment) => segment.value === value);
    // A radio group also moves with ↑/↓ (WAI-ARIA radio group); a horizontal tab list doesn't.
    const forward = event.key === 'ArrowRight' || (!tabs && event.key === 'ArrowDown');
    const backward = event.key === 'ArrowLeft' || (!tabs && event.key === 'ArrowUp');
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
    const target = enabled[next]!;
    onChange(target.value);
    const chips = event.currentTarget.querySelectorAll<HTMLElement>('[data-segment]');
    [...chips].find((chip) => chip.dataset.segment === target.value)?.focus();
  };

  return (
    <div
      ref={rootRef}
      role={tabs ? 'tablist' : 'radiogroup'}
      aria-label={label}
      onKeyDown={onKeyDown}
      {...data}
      className={cn(
        'flex items-center',
        bare ? 'gap-1' : pillClasses[size],
        fill ? 'w-full' : !bare && 'w-fit',
        className,
      )}
    >
      {segments.map((segment) => (
        <FilterChip
          key={segment.value}
          value={segment.value}
          selected={segment.value === value}
          icon={segment.icon}
          lead={segment.lead}
          count={segment.count}
          disabled={segment.disabled}
          title={segment.title}
          shortcut={segment.shortcut}
          size={size}
          onClick={() => onChange(segment.value)}
          role={tabs ? 'tab' : 'radio'}
          tabIndex={segment.value === focusable ? 0 : -1}
          fill={fill}
          inPill={bare !== true}
          iconOnly={iconOnly || segment.iconOnly}
          animate={settled}
        >
          {segment.label}
        </FilterChip>
      ))}
    </div>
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
  /** `tab`: `aria-selected`, and disabled via `aria-disabled` (stays hoverable for its title). */
  role?: 'radio' | 'checkbox' | 'tab';
  size?: SegmentSize | undefined;
  tabIndex?: number | undefined;
  /** Identifies the chip for roving focus (`data-segment`). */
  value?: string | undefined;
  /** Grows into a full-width `SegmentedControl`, its content centred. */
  fill?: boolean | undefined;
  /** Hides the label: it names the chip (`aria-label`) and is its tooltip unless `title` is set. */
  iconOnly?: boolean | undefined;
  /** In a 36px pill of choices: 28px at md too (in a `Toolbar` or a `GlassPanel` `p-1`, 32). */
  inPill?: boolean | undefined;
  /** Its label folds and its padding changes smoothly (a `SegmentedControl` once it stands). */
  animate?: boolean | undefined;
}

/** Same type, weight and states at md and sm; only the height and radius differ. */
const sizeClasses: Record<SegmentSize, string> = {
  sm: 'rounded-chip text-body',
  md: 'rounded-control text-body',
};
/**
 * In its pill: the pill's radius less its 4px padding, by formula – 12 and 8 as above, and still
 * concentric where the pill is rounder or less round (8px on a page's picture, `usePageCover`).
 */
const inPillClasses: Record<SegmentSize, string> = {
  sm: 'rounded-[calc(var(--radius-control)-4px)] text-body',
  md: 'rounded-[calc(var(--radius-control)-4px)] text-body',
};

/**
 * Icon only, no count: as wide as high – the icon in the middle by its padding (not a fixed
 * width), so folding the label away and back is one smooth change of width.
 */
const SQUARE_PADDING = { sm: 'px-1.5', short: 'px-[5px]', tall: 'px-[7px]' };

/** Colours as quick as before, padding, margin and the label's fold as the pick's slide. */
// `--morph-duration`: as long as the column a toolbar stands in moves beside a panel (`index.css`).
const CHIP_TRANSITION =
  '[transition:color_150ms,background-color_150ms,padding_var(--morph-duration,500ms)_var(--ease-emphasized)]';
const FOLD_TRANSITION =
  'transition-[grid-template-columns,margin] duration-[var(--morph-duration,500ms)] ease-(--ease-emphasized)';

const ICON_PX: Record<SegmentSize, number> = { sm: 16, md: 18 };

/**
 * Filter chip with optional icon and count. Same states as the tool bar's `IconButton`:
 * selected is backed (`bg-selected`) and medium, the others stay bare until hover. Sits in a
 * `SegmentedControl`'s pill, or – as a toggle (`role="checkbox"`) – in a `GlassPanel` `p-1`.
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
  role = 'checkbox',
  size = 'md',
  tabIndex,
  value,
  fill = false,
  iconOnly = false,
  inPill = false,
  animate = false,
}: FilterChipProps) {
  const short = size === 'sm' || inPill;
  const tab = role === 'tab';
  const square = iconOnly && count === undefined && !fill;
  // Between icon, label and count; the label's folds away with it.
  const spaced = 'ml-1.5 first:ml-0';
  return (
    <button
      type="button"
      role={role}
      aria-checked={tab ? undefined : selected}
      aria-selected={tab ? selected : undefined}
      aria-disabled={tab && disabled ? true : undefined}
      disabled={tab ? undefined : disabled}
      tabIndex={tab && disabled ? -1 : tabIndex}
      aria-label={iconOnly ? children : undefined}
      title={iconOnly ? (title ?? children) : title}
      aria-keyshortcuts={shortcut}
      data-segment={value}
      onClick={() => {
        if (!disabled) onClick();
      }}
      className={cn(
        'relative isolate inline-flex shrink-0 items-center whitespace-nowrap',
        animate ? CHIP_TRANSITION : 'transition-colors',
        (inPill ? inPillClasses : sizeClasses)[size],
        short ? 'h-7' : 'h-8',
        square
          ? cn(
              size === 'sm'
                ? SQUARE_PADDING.sm
                : short
                  ? SQUARE_PADDING.short
                  : SQUARE_PADDING.tall,
              short ? 'min-w-7' : 'min-w-8',
              'justify-center',
            )
          : 'px-2.5',
        fill && 'flex-auto justify-center',
        // The pick's backing is its ::before – what slides to the next pick (`SegmentedControl`).
        selected &&
          !disabled &&
          'before:absolute before:inset-y-0 before:left-0 before:-z-1 before:w-full before:rounded-[inherit] before:bg-selected',
        disabled
          ? 'cursor-not-allowed text-fg-muted opacity-40'
          : selected
            ? 'font-medium text-fg'
            : 'text-fg-muted hover:bg-hover hover:text-fg',
      )}
    >
      {lead ?? (icon && <Icon name={icon} size={ICON_PX[size]} />)}
      {/* Always there, folded to nothing when only the icon shows: it folds away and back. */}
      <span
        aria-hidden={iconOnly || undefined}
        className={cn(
          'grid',
          animate && FOLD_TRANSITION,
          iconOnly ? 'ml-0 grid-cols-[0fr]' : cn('grid-cols-[1fr]', spaced),
        )}
      >
        <span className="min-w-0 overflow-hidden">
          {/* The selected chip is font-medium: an invisible medium copy holds that width, so
              selecting a segment never resizes it (or shifts its neighbours). */}
          <span className="inline-grid">
            <span className="col-start-1 row-start-1">{children}</span>
            <span aria-hidden className="invisible col-start-1 row-start-1 font-medium">
              {children}
            </span>
          </span>
        </span>
      </span>
      {count !== undefined && (
        <span
          className={cn(
            'text-xs font-medium',
            spaced,
            selected ? 'text-fg-muted' : 'text-fg-subtle',
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
