import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { cn } from './cn';
import { Icon } from './Icon';
import { MenuItem } from './MenuItem';
import { FloatingPanel } from './Popover';
import { usePopover } from './hooks/usePopover';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'value' | 'onChange' | 'type' | 'children'
> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** `toolbar` matches a page's row of choices (`SegmentedControl` md, 36px). */
  size?: 'sm' | 'md' | 'toolbar';
  /** What the button shows instead of the option's label: a compact field (an icon, a number). */
  shown?: ReactNode;
  /**
   * No glass, no chevron, no box around it: the button is only what `triggerClassName` and
   * `style` make it – a field drawn by its place (the editor's `PickField`, a PDF's own field).
   */
  bare?: boolean;
  /** Of the button (`className` is the box around it). */
  triggerClassName?: string;
}

/** Letters typed within this long find an option together („Ma“ → „März“). */
const TYPEAHEAD_MS = 700;

/** A key that types a letter, not a shortcut. */
const isLetter = (event: KeyboardEvent) =>
  event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;

/**
 * Glass dropdown: the current choice on a button, the options in our own glass list below it –
 * never the system's menu. A select-only combobox (WAI-ARIA): the focus stays on the button,
 * ↑/↓/Home/End mark, ↵/Space pick, Esc/Tab close, typed letters jump. As wide as its widest
 * option, as a native select. Needs an accessible name via `aria-label` or a `<label htmlFor>`.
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
  onKeyDown,
  onBlur,
  ...props
}: SelectProps<T>) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const { open, setOpen, close, triggerRef, panelId } = usePopover({
    extraRefs: [boxRef],
    loopFocus: false,
    returnFocus: false,
  });
  const [active, setActive] = useState(-1);
  const [width, setWidth] = useState(0);
  // Inside a modal dialog the rest of the page is inert: the list opens in it.
  const [dialog, setDialog] = useState<Element | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const current = options.findIndex((option) => option.value === value);
  const optionId = (index: number) => `${panelId}-${index}`;

  const show = () => {
    const trigger = triggerRef.current;
    if (disabled || !trigger) return;
    // Safari doesn't focus a clicked button: the keys and the close on blur need it.
    trigger.focus();
    setDialog(trigger.closest('dialog[open]'));
    setWidth(trigger.offsetWidth);
    setActive(Math.max(current, 0));
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    close();
    if (option && option.value !== value) onChange(option.value);
  };

  /** The option the letters typed so far start; the same letter again steps to the next one. */
  const find = (key: string, from: number) => {
    const now = Date.now();
    const state = typed.current;
    state.text = (now - state.at < TYPEAHEAD_MS ? state.text : '') + key.toLowerCase();
    state.at = now;
    const repeated = [...state.text].every((letter) => letter === state.text[0]);
    const needle = repeated ? state.text[0]! : state.text;
    const count = options.length;
    for (let step = repeated ? 1 : 0; step <= count; step++) {
      const index = (((from + step) % count) + count) % count;
      if (options[index]?.label.toLowerCase().startsWith(needle)) return index;
    }
    return -1;
  };

  // The marked option stays in view in a long list.
  useEffect(() => {
    if (!open || active < 0) return;
    const row = document.getElementById(`${panelId}-${active}`);
    const list = row?.parentElement;
    if (!row || !list) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop - 4;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + 4;
  }, [open, active, panelId]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    ownKey(event);
    // The caller's keys only where the list took none: Esc in it closes the list, not the row.
    if (!event.isPropagationStopped()) onKeyDown?.(event);
  };

  /** The keys the list takes for itself. */
  const ownKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const last = options.length - 1;
    // Ours alone: no editor shortcut (arrows nudge, Esc deselects) and no dialog (Esc) sees it.
    const own = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        own();
        show();
      } else if (isLetter(event) && event.key !== ' ') {
        // As a native select: a letter picks without opening.
        own();
        const index = find(event.key, current);
        if (index >= 0) pick(index);
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        own();
        setActive((index) => Math.min(index + 1, last));
        break;
      case 'ArrowUp':
        own();
        setActive((index) => Math.max(index - 1, 0));
        break;
      case 'Home':
      case 'PageUp':
        own();
        setActive(0);
        break;
      case 'End':
      case 'PageDown':
        own();
        setActive(last);
        break;
      case 'Enter':
        own();
        pick(active);
        break;
      case 'Escape':
        own();
        close();
        break;
      case 'Tab':
        close();
        break;
      default:
        if (!isLetter(event)) break;
        own();
        // Space picks, unless it is part of what is being typed („Mein Workspace“).
        if (event.key === ' ' && Date.now() - typed.current.at >= TYPEAHEAD_MS) pick(active);
        else {
          const index = find(event.key, active);
          if (index >= 0) setActive(index);
        }
    }
  };

  return (
    <span ref={boxRef} className={cn(!bare && 'relative inline-flex', className)}>
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        disabled={disabled}
        {...props}
        ref={triggerRef}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          props.onClick?.(event);
          if (open) close();
          else show();
        }}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          onBlur?.(event);
          close();
        }}
        className={cn(
          bare
            ? 'cursor-pointer disabled:cursor-default'
            : [
                'glass w-full min-w-0 cursor-pointer pr-8 text-left text-fg-muted transition-colors hover:text-fg aria-expanded:text-fg',
                'disabled:cursor-default disabled:opacity-40 disabled:hover:text-fg-muted',
                size === 'sm'
                  ? 'h-7 rounded-chip pl-2.5 text-xs'
                  : size === 'toolbar'
                    ? 'h-9 rounded-control pl-3.5 text-body'
                    : 'h-9 rounded-control pl-3.5 text-body',
              ],
          triggerClassName,
        )}
      >
        {shown ?? (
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
        )}
      </button>
      {!bare && (
        <Icon
          name="expandMore"
          size={size === 'sm' ? 16 : 18}
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-fg-subtle"
        />
      )}
      {open && (
        <FloatingPanel
          anchor={triggerRef}
          container={dialog}
          id={panelId}
          role="listbox"
          aria-label={props['aria-label']}
          aria-labelledby={props['aria-labelledby']}
          offset="sm"
          padding="sm"
          className="max-h-80 max-w-[calc(100vw-32px)] overflow-y-auto overscroll-contain"
          style={{ minWidth: width }}
          // The focus stays on the button: a press in the list must not take it away.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <MenuItem
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === current}
              tabIndex={-1}
              inset={4}
              truncate
              className={cn(index === active && 'bg-hover')}
              trailing={
                index === current ? (
                  <Icon name="check" size={16} className="shrink-0 text-fg-subtle" />
                ) : undefined
              }
              // Move, not enter: a list scrolled by the keys under a still pointer keeps its mark.
              onMouseMove={() => setActive(index)}
              onClick={() => pick(index)}
            >
              {option.label}
            </MenuItem>
          ))}
        </FloatingPanel>
      )}
    </span>
  );
}
