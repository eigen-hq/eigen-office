import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type HTMLAttributes,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { TooltipTriggerStateContext, type TooltipTriggerState } from 'react-aria-components';
import { cn } from './shadcn/utils';
import { Tooltip as ShadcnTooltip } from './shadcn/tooltip';

export interface TooltipProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** The bubble's content; several lines go in as block children (`<span>`s stack). */
  label: ReactNode;
  children: ReactNode;
  /** Above the trigger (default) or below it – where a scrolling page's top edge would cut it. */
  side?: 'top' | 'bottom';
  /** Horizontal anchor above the trigger: centred (default), left edge or right edge. */
  align?: 'center' | 'start' | 'end';
  /** Wraps at 12rem (default) or 16rem; `none` keeps it on one line. */
  maxWidth?: 48 | 64 | 'none';
  /** Also shows while something inside has keyboard focus (default). */
  showOnFocus?: boolean;
  /**
   * The trigger already carries the text (`aria-label`): the bubble is then only visual
   * (`aria-hidden`, not the trigger's `aria-describedby`).
   */
  decorative?: boolean;
  /** Hides the bubble, e.g. while a popover of the same trigger is open. */
  disabled?: boolean;
  /** Display of the wrapper (which can itself be the chip/avatar box via `className`). */
  display?: 'inline-flex' | 'flex';
}

const maxWidthClasses = { 48: 'max-w-48', 64: 'max-w-64', none: 'max-w-none whitespace-nowrap' };

/**
 * React Aria's tooltip state (`useTooltipTriggerState`, not exported by react-aria-components)
 * with shadcn's delay of 0: one bubble at a time; while one was open in the last half second
 * („warm“) the next swaps in and the last goes without animating, as React Aria does.
 */
let current: ((instant: boolean) => void) | null = null;
let warm = false;
let cooldown: ReturnType<typeof setTimeout> | undefined;
const COOLDOWN_MS = 500;

function useTooltipState() {
  const [isOpen, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [hide] = useState(() => (skip = false) => {
    setInstant(skip);
    setOpen(false);
    clearTimeout(cooldown);
    cooldown = setTimeout(() => (warm = false), COOLDOWN_MS);
  });
  useEffect(
    () => () => {
      if (current === hide) current = null;
    },
    [hide],
  );
  const state: TooltipTriggerState = {
    isOpen,
    shouldSkipAnimation: instant,
    open: () => {
      if (current && current !== hide) current(true);
      current = hide;
      setInstant(warm);
      warm = true;
      clearTimeout(cooldown);
      setOpen(true);
    },
    close: () => hide(),
  };
  return state;
}

/** Where the bubble goes: into an open modal `<dialog>` or the fullscreen element it stands in. */
function portalFor(trigger: HTMLElement | null) {
  if (!trigger) return undefined;
  const dialog = trigger.closest('dialog[open]');
  if (dialog instanceof HTMLElement) return dialog;
  const full = document.fullscreenElement;
  return full instanceof HTMLElement && full.contains(trigger) ? full : undefined;
}

/**
 * Hover (and keyboard focus) bubble beside its trigger: shadcn's tooltip on React Aria (state,
 * placement, `role="tooltip"`). The wrapper is the anchor and listens for what happens inside it,
 * so any child works – a button, a link, an icon, an avatar – without a ref of its own. Esc,
 * a press or a key hides it; while open, the child is `aria-describedby` it (unless decorative).
 */
export function Tooltip({
  label,
  children,
  align = 'center',
  side = 'top',
  maxWidth = 48,
  showOnFocus = true,
  decorative = false,
  disabled = false,
  display = 'inline-flex',
  className,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: TooltipProps) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const state = useTooltipState();
  const hovered = useRef(false);
  const focused = useRef(false);
  const [portal, setPortal] = useState<HTMLElement | undefined>();
  const open = state.isOpen && !disabled;

  const show = () => {
    if (disabled || !(hovered.current || focused.current)) return;
    setPortal(portalFor(ref.current));
    state.open();
  };
  const hide = () => {
    if (!hovered.current && !focused.current) state.close();
  };
  const close = () => {
    hovered.current = false;
    focused.current = false;
    state.close();
  };

  useEffect(() => {
    if (!open) return;
    // Esc hides it – without taking the key from the page (deselect, closing a panel still work).
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onEsc, true);
    return () => document.removeEventListener('keydown', onEsc, true);
  });

  // A popover of the same trigger opened: the bubble goes and does not come back by itself.
  useEffect(() => {
    if (disabled && state.isOpen) state.close();
  });

  const child =
    open && !decorative && isValidElement<{ 'aria-describedby'?: string }>(children)
      ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
          'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
        })
      : children;

  return (
    <>
      <span
        ref={ref}
        className={cn(display, className)}
        {...props}
        onPointerEnter={(event: PointerEvent<HTMLSpanElement>) => {
          onPointerEnter?.(event);
          // Touch has no hover: a tap is a press, not a look.
          if (event.pointerType === 'touch') return;
          hovered.current = true;
          show();
        }}
        onPointerLeave={(event: PointerEvent<HTMLSpanElement>) => {
          onPointerLeave?.(event);
          hovered.current = false;
          hide();
        }}
        onPointerDown={(event: PointerEvent<HTMLSpanElement>) => {
          onPointerDown?.(event);
          close();
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (state.isOpen) close();
        }}
        onFocus={(event: FocusEvent<HTMLSpanElement>) => {
          onFocus?.(event);
          if (!showOnFocus || !(event.target as Element).matches(':focus-visible')) return;
          focused.current = true;
          show();
        }}
        onBlur={(event: FocusEvent<HTMLSpanElement>) => {
          onBlur?.(event);
          focused.current = false;
          hide();
        }}
      >
        {child}
      </span>
      {/* Beside the wrapper, not in it: React would bubble the bubble's own pointer events there. */}
      {!disabled && (
        // React Aria's tooltip reads its state here (and closes it when the page scrolls).
        <TooltipTriggerStateContext.Provider value={{ ...state, isOpen: open, close }}>
          <ShadcnTooltip
            {...{ id }}
            triggerRef={ref}
            placement={align === 'center' ? side : `${side} ${align}`}
            UNSTABLE_portalContainer={portal}
            ref={(element: HTMLDivElement | null) => {
              if (decorative) element?.setAttribute('aria-hidden', 'true');
            }}
            // Lines stack (`<span>`s in `label`); a width as the caller sets it. Never in the way of a
            // click, also while it fades out.
            className={cn(
              'pointer-events-none flex-col items-start gap-0',
              maxWidthClasses[maxWidth],
            )}
          >
            {label}
          </ShadcnTooltip>
        </TooltipTriggerStateContext.Provider>
      )}
    </>
  );
}
