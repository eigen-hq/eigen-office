import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  OverlayArrow,
  Provider,
  Tooltip as TooltipPrimitive,
  TooltipContext,
  TooltipTriggerStateContext,
  type TooltipTriggerState,
} from 'react-aria-components';

/*
 * Ours: React Aria's tooltip state (`useTooltipTriggerState`, not exported by
 * react-aria-components) with shadcn's delay of 0: one bubble at a time; while one was open in the
 * last half second („warm“) the next swaps in and the last goes without animating, as React Aria
 * does.
 */
let current: ((instant: boolean) => void) | null = null;
let warm = false;
let cooldown: ReturnType<typeof setTimeout> | undefined;
const COOLDOWN_MS = 500;

function useTooltipState() {
  const [isOpen, setOpen] = React.useState(false);
  const [instant, setInstant] = React.useState(false);
  const [hide] = React.useState(() => (skip = false) => {
    setInstant(skip);
    setOpen(false);
    clearTimeout(cooldown);
    cooldown = setTimeout(() => (warm = false), COOLDOWN_MS);
  });
  React.useEffect(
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

/** Ours: where the bubble goes (the fullscreen element its trigger stands in) and whether it is only visual. */
const TooltipLayerContext = React.createContext<{
  id: string | undefined;
  portal: HTMLElement | undefined;
  decorative: boolean;
}>({ id: undefined, portal: undefined, decorative: false });

/**
 * shadcn's `<TooltipTrigger>{trigger}<Tooltip>…</Tooltip></TooltipTrigger>`. Ours: the trigger is
 * wrapped in an anchor that listens for what happens inside it, so any child works – a button, a
 * link, an icon, an avatar – without a ref or focus of its own. Hover and keyboard focus show the
 * bubble (touch has no hover); Esc, a press or a key hide it – Esc without taking the key from the
 * page (deselect, closing a panel still work). While open, the child is `aria-describedby` it,
 * unless `decorative` (the trigger already carries the text: the bubble is only visual).
 */
function TooltipTrigger({
  children,
  isDisabled = false,
  showOnFocus = true,
  decorative = false,
  className,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> & {
  /** The trigger, then the `Tooltip`. */
  children: React.ReactNode;
  /** Hides the bubble, e.g. while a popover of the same trigger is open. */
  isDisabled?: boolean;
  /** Also shows while something inside has keyboard focus (default). */
  showOnFocus?: boolean;
  /** The trigger already carries the text (`aria-label`): the bubble is `aria-hidden`. */
  decorative?: boolean;
}) {
  // The `Tooltip` comes last; everything before it is the trigger.
  const parts = React.Children.toArray(children);
  const tooltip = parts.at(-1);
  const trigger = parts.length === 2 ? parts[0] : parts.slice(0, -1);
  const id = React.useId();
  const ref = React.useRef<HTMLSpanElement>(null);
  const state = useTooltipState();
  const hovered = React.useRef(false);
  const focused = React.useRef(false);
  const [portal, setPortal] = React.useState<HTMLElement | undefined>();
  const open = state.isOpen && !isDisabled;

  const show = () => {
    if (isDisabled || !(hovered.current || focused.current)) return;
    const full = document.fullscreenElement;
    setPortal(
      full instanceof HTMLElement && ref.current && full.contains(ref.current) ? full : undefined,
    );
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

  React.useEffect(() => {
    if (!open) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onEsc, true);
    return () => document.removeEventListener('keydown', onEsc, true);
  });

  // A popover of the same trigger opened: the bubble goes and does not come back by itself.
  React.useEffect(() => {
    if (isDisabled && state.isOpen) state.close();
  });

  const child =
    open && !decorative && React.isValidElement<{ 'aria-describedby'?: string }>(trigger)
      ? React.cloneElement(trigger, {
          'aria-describedby': [trigger.props['aria-describedby'], id].filter(Boolean).join(' '),
        })
      : trigger;

  return (
    <>
      <span
        ref={ref}
        data-slot="tooltip-trigger"
        className={cn('inline-flex', className)}
        {...props}
        onPointerEnter={(event) => {
          onPointerEnter?.(event);
          if (event.pointerType === 'touch') return;
          hovered.current = true;
          show();
        }}
        onPointerLeave={(event) => {
          onPointerLeave?.(event);
          hovered.current = false;
          hide();
        }}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          close();
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (state.isOpen) close();
        }}
        onFocus={(event) => {
          onFocus?.(event);
          if (!showOnFocus || !(event.target as Element).matches(':focus-visible')) return;
          focused.current = true;
          show();
        }}
        onBlur={(event) => {
          onBlur?.(event);
          focused.current = false;
          hide();
        }}
      >
        {child}
      </span>
      {/* Beside the anchor, not in it: React would bubble the bubble's own pointer events there. */}
      {!isDisabled && (
        <Provider
          values={[
            // React Aria's tooltip reads its state here (and closes it when the page scrolls).
            [TooltipTriggerStateContext, { ...state, isOpen: open, close }],
            [TooltipContext, { triggerRef: ref }],
          ]}
        >
          <TooltipLayerContext value={{ id, portal, decorative }}>{tooltip}</TooltipLayerContext>
        </Provider>
      )}
    </>
  );
}

function Tooltip({
  className,
  placement = 'top',
  offset = 4,
  crossOffset = 0,
  children,
  ...props
}: Omit<React.ComponentProps<typeof TooltipPrimitive>, 'children' | 'className'> & {
  className?: string;
  children?: React.ReactNode;
}) {
  const { id, portal, decorative } = React.useContext(TooltipLayerContext);
  return (
    <TooltipPrimitive
      data-slot="tooltip-content"
      // The trigger is `aria-describedby` it (React Aria takes the id; its type leaves it out).
      {...{ id }}
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      // Ours: into the fullscreen element its trigger stands in; only visual when decorative.
      UNSTABLE_portalContainer={portal}
      ref={(element: HTMLDivElement | null) => {
        if (decorative) element?.setAttribute('aria-hidden', 'true');
      }}
      className={cn(
        'z-50 inline-flex w-fit max-w-xs origin-(--trigger-anchor-point) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm',
        // Ours: never in the way of a click, also while it fades out; lines (`<span>`s) stack; 12rem
        // wide unless the caller widens it (`max-w-64`, `max-w-none whitespace-nowrap`).
        'pointer-events-none max-w-48 flex-col items-start gap-0',
        className,
      )}
      {...props}
    >
      {children}
      <OverlayArrow
        className="z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground"
        style={({ placement, defaultStyle }) => ({
          ...defaultStyle,
          rotate: '0deg',
          translate: '0 0',
          transform:
            placement === 'bottom'
              ? 'translate(-50%, calc(50% + 2px)) rotate(45deg)'
              : placement === 'top'
                ? 'translate(-50%, calc(-50% - 2px)) rotate(45deg)'
                : placement === 'left'
                  ? 'translate(calc(-50% - 2px), -50%) rotate(45deg)'
                  : 'translate(calc(50% + 2px), -50%) rotate(45deg)',
        })}
      />
    </TooltipPrimitive>
  );
}

export { Tooltip, TooltipTrigger };
