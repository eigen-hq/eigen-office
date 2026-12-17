import {
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button as ButtonPrimitive, type Key } from 'react-aria-components';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import {
  Select as SelectRoot,
  SelectItem,
  SelectList,
  SelectPopover,
  SelectTrigger,
  SelectValue,
} from './shadcn/select';
import { cn } from './shadcn/utils';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> extends Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'id' | 'title' | 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'className' | 'disabled'
> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** `toolbar` matches a page's row of choices (`SegmentedControl`'s pill, 36px). */
  size?: 'sm' | 'md' | 'toolbar';
  /** What the button shows instead of the option's label: a compact field (an icon, a number). */
  shown?: ReactNode;
  /**
   * No look of its own, no chevron: the button is only what `triggerClassName` and `style` make
   * it – a field drawn by its place (the editor's `PickField`, a PDF's own field).
   */
  bare?: boolean;
  /** Of the button (`className` is the box around it). */
  triggerClassName?: string;
  /** Of the button. */
  style?: CSSProperties;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<Element>) => void;
  /** Data attributes land on the button (`data-filled`). */
  [data: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * An option's key in React Aria: never empty – `''` is a real choice here („Alle Bereiche“,
 * „Standard“).
 */
const keyOf = (value: string) => `v:${value}`;

/**
 * shadcn's select (React Aria `Select`): the current choice on a button, the options in a list
 * below it. React Aria gives the keys – ↑/↓ open and step, ↵/Space pick, Esc closes, typed letters
 * jump (also closed, as a native select), ←/→ step a closed one. As wide as its widest option, so
 * a pick never jumps. Needs an accessible name via `aria-label`, `aria-labelledby` or a
 * `<label htmlFor>`. Opened in a modal `<dialog>` (the rest of the page inert), the list opens in
 * it.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  shown,
  bare = false,
  className,
  triggerClassName,
  disabled,
  id,
  title,
  style,
  onKeyDown,
  onBlur,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  ...data
}: SelectProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Inside a modal dialog the rest of the page is inert: the list opens in it. In fullscreen only
  // the fullscreen element shows: there.
  const [container, setContainer] = useState<Element | null>(null);
  useOpenOverlay(open, 'menu');
  const current = options.findIndex((option) => option.value === value);

  // React Aria's button passes no `title` on.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    if (title) trigger.title = title;
    else trigger.removeAttribute('title');
  }, [title]);

  const label = shown ?? (
    // Every label in one cell, unseen: as wide as the widest, so a pick never jumps.
    <span className="grid grid-cols-[minmax(0,auto)]">
      {options.map((option) => (
        <span
          key={option.value}
          aria-hidden
          className="invisible col-start-1 row-start-1 h-0 overflow-hidden whitespace-nowrap"
        >
          {option.label}
        </span>
      ))}
      <span className="col-start-1 row-start-1 truncate">{options[current]?.label}</span>
    </span>
  );
  // Not React Aria's placeholder („Element auswählen“) where the value is none of the options.
  const valueShown = <SelectValue className={cn(bare && 'contents')}>{() => label}</SelectValue>;

  const triggerProps = {
    ref: triggerRef,
    id,
    style,
    ...data,
    // Named by a `<label htmlFor>`: React Aria's own `aria-labelledby` (the value) would hide it.
    ...(!ariaLabel && !ariaLabelledBy && { 'aria-labelledby': '' }),
    ...(onKeyDown && { onKeyDown }),
    ...(onBlur && { onBlur }),
  };

  return (
    <SelectRoot
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      selectedKey={current >= 0 ? keyOf(value) : null}
      onSelectionChange={(key: Key | null) => {
        const option = options.find((each) => keyOf(each.value) === key);
        if (option && option.value !== value) onChange(option.value);
      }}
      isDisabled={disabled}
      isOpen={open}
      onOpenChange={(next) => {
        if (next) {
          setContainer(
            triggerRef.current?.closest('dialog[open]') ?? document.fullscreenElement ?? null,
          );
        }
        setOpen(next);
      }}
      className={bare ? (className ?? 'contents') : cn('inline-flex min-w-0', className)}
    >
      {bare ? (
        <ButtonPrimitive {...triggerProps} className={triggerClassName}>
          {valueShown}
        </ButtonPrimitive>
      ) : (
        <SelectTrigger
          {...triggerProps}
          size={size === 'sm' ? 'sm' : 'default'}
          className={cn('min-w-0 data-[size=default]:h-9', triggerClassName)}
        >
          {valueShown}
        </SelectTrigger>
      )}
      <SelectPopover
        {...{ [OVERLAY_ATTR]: '', 'data-popover-panel': '', 'data-floating-menu': '' }}
        UNSTABLE_portalContainer={container ?? undefined}
        maxHeight={320}
        className="w-auto max-w-[calc(100vw-32px)] min-w-(--trigger-width)"
      >
        <SelectList className="p-1">
          {options.map((option) => (
            <SelectItem key={option.value} id={keyOf(option.value)} textValue={option.label}>
              {option.label}
            </SelectItem>
          ))}
        </SelectList>
      </SelectPopover>
    </SelectRoot>
  );
}
