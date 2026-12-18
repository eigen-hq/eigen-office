import {
  useLayoutEffect,
  useRef,
  useState,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { FocusScope, useOverlay } from 'react-aria';
import type { Placement } from 'react-aria-components';
import { Popover as ShadcnPopover } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type PopoverSide = 'top' | 'bottom';
export type PopoverAlign = 'start' | 'end';

/**
 * What a popover's panel needs of its trigger (`usePopover` hands it out as `popover`): open or
 * not, how it closes, what it opens at and what else counts as inside. Escape, a press outside,
 * the focus going in, round and back are React Aria's.
 */
export interface PopoverControl {
  isOpen: boolean;
  onClose: () => void;
  /** What it opens at – and a press on it doesn't close it (the trigger toggles). */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Further elements a press in doesn't close it (the trigger, its wrapper). */
  insideRefs?: readonly (RefObject<HTMLElement | null> | null | undefined)[];
  /** Closing hands the focus back to where it was (the trigger) – default. */
  returnFocus?: boolean;
  /** Tab goes round in the panel (default); off: Tab leaves it (a list that takes on Tab). */
  containFocus?: boolean;
  /** The focus goes into the panel as it opens (default); off: it stays (a field typed into). */
  autoFocus?: boolean;
}

export interface PopoverPanelProps extends Omit<HTMLAttributes<HTMLElement>, 'popover'> {
  /** `section` for a labelled panel (`aria-labelledby`), `div` otherwise. */
  as?: 'div' | 'section';
  /** Opens below (`bottom`, default) or above (`top`) the trigger. */
  side?: PopoverSide;
  /** Lines up with the trigger's left (`start`, default) or right (`end`) edge. */
  align?: PopoverAlign;
  /** React Aria's placement instead of `side`/`align` (`left`, `right` …). */
  placement?: Placement;
  /**
   * `anchored` (default): a React Aria popover at its trigger (shadcn's `Popover`), in `<body>`;
   * `none`: in place, positioned by `className` (rows of a side bar, a panel in a card).
   */
  position?: 'anchored' | 'none';
  /** Distance to the trigger: `sm` 4px (menus), `md` 8px (popovers, default), `lg` 12px. */
  offset?: 'sm' | 'md' | 'lg';
  /**
   * `elevated` (default) and `default`: shadcn's popover (`components/ui/popover.tsx`) – its ground,
   * ring, radius and shadow; `bare`: the page's own ground, opaque, no border or blur – rows of a
   * side bar opened over it (its head, its foot), as if they stood in the bar with nothing behind
   * (the user, 2026-12-16).
   */
  tone?: 'elevated' | 'default' | 'bare';
  /**
   * Inner padding: `none`; `sm` 4px (menus, items get `inset={4}`); `md` 6px (header popovers,
   * `inset={6}`); `lg` 12px (free content such as a colour picker).
   */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** As wide as what it opens at (`--trigger-width`) – a dropdown's list. */
  matchWidth?: boolean;
  /** Open state and closing (`usePopover`'s `popover`); without it a plain panel in place. */
  popover?: PopoverControl;
  ref?: Ref<HTMLElement>;
}

const paddingClasses = { none: 'p-0', sm: 'p-1', md: 'p-1.5', lg: 'p-3' } as const;
const offsetPx = { sm: 4, md: 8, lg: 12 } as const;

/**
 * shadcn's popover look as it ships (`components/ui/popover.tsx`, the user 2026-12-17): its ground and
 * text, radius, ring and shadow. Size, padding and gaps are the panel's own.
 */
const shadcnLook =
  'gap-0 bg-popover text-sm text-popover-foreground rounded-lg shadow-md ring-1 ring-foreground/10 outline-hidden';
const bareLook = 'gap-0.5 rounded-chip bg-canvas outline-hidden';

/**
 * What lies over the page but is not of it, so a press there keeps a popover open: the toasts
 * (their „Rückgängig“), a menu or panel floating from inside it.
 */
const keepsOpen = (element: Element) =>
  !element.closest('[data-react-aria-top-layer], [data-floating-menu], [data-popover-panel]');

const insideOf = (control: PopoverControl, element: Element) =>
  [control.anchorRef, ...(control.insideRefs ?? [])].some((ref) => ref?.current?.contains(element));

/** A press outside closes – not one on the trigger (it toggles) nor on a layer over the page. */
const closesOn = (control: PopoverControl) => (element: Element) =>
  !insideOf(control, element) && keepsOpen(element);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/**
 * A popover's behaviour around what sits in place (rows of a side bar, a card's panel, a field
 * and its suggestions): React Aria's overlay – Escape and a press outside close it, the topmost of
 * several first – and its focus scope: the focus goes in, Tab goes round, and back on closing.
 * Wraps without a box of its own (`display: contents`).
 */
export function PopoverScope({
  popover,
  children,
}: {
  popover: PopoverControl;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { overlayProps } = useOverlay(
    {
      isOpen: popover.isOpen,
      onClose: popover.onClose,
      isDismissable: true,
      shouldCloseOnInteractOutside: closesOn(popover),
    },
    ref,
  );
  return (
    // Its Escape only while open: shut, the key is the page's (a dialog's around it).
    <div ref={ref} className="contents" {...(popover.isOpen && overlayProps)}>
      <FocusScope
        contain={popover.containFocus !== false}
        restoreFocus={popover.returnFocus !== false}
        autoFocus={popover.autoFocus !== false}
      >
        {children}
      </FocusScope>
    </div>
  );
}

/**
 * The floating panel of a popover: shadcn's `Popover` on React Aria at its trigger (`popover` from
 * `usePopover`) – placed beside it on the side with room, Escape and a press outside close it,
 * the focus goes in, round and back. `position="none"`: in place, placed by `className`, with
 * the same behaviour (`PopoverScope`). Without `popover`: only the look, in place.
 */
export function PopoverPanel({
  as = 'div',
  side = 'bottom',
  align = 'start',
  placement,
  position = 'anchored',
  offset = 'md',
  tone = 'elevated',
  padding = 'none',
  matchWidth = false,
  popover,
  className,
  ref,
  children,
  ...props
}: PopoverPanelProps) {
  const look = cn(
    tone === 'bare' ? bareLook : shadcnLook,
    'z-(--z-popover) flex flex-col',
    paddingClasses[padding],
  );
  if (popover && position === 'anchored') {
    return (
      <AnchoredPanel
        popover={popover}
        placement={placement ?? `${side} ${align}`}
        offset={offsetPx[offset]}
        className={cn(
          look,
          // shadcn's way in and out: fades and grows from the trigger's side.
          tone !== 'bare' &&
            'origin-(--trigger-anchor-point) duration-100 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2 motion-reduce:animate-none',
          // Taller than the room: it scrolls (React Aria caps its height).
          'w-auto overflow-y-auto',
          matchWidth && 'w-(--trigger-width)',
          className,
        )}
        ref={ref}
        {...props}
      >
        {children}
      </AnchoredPanel>
    );
  }
  // `div` and `section` share HTMLElement's props; the union only trips over `ref`'s element type.
  const Component = as as ElementType;
  const panel = (
    <Component
      // Outside clicks, a glass it opens in (index.css) and the page's keys know it by this.
      data-popover-panel=""
      className={cn(
        look,
        tone !== 'bare' &&
          'animate-in fade-in-0 zoom-in-95 duration-100 motion-reduce:animate-none',
        position === 'anchored' && [
          'absolute',
          side === 'bottom' ? 'top-full' : 'bottom-full',
          side === 'bottom'
            ? offset === 'sm'
              ? 'mt-1'
              : 'mt-2'
            : offset === 'sm'
              ? 'mb-1'
              : 'mb-2',
          align === 'start' ? 'left-0' : 'right-0',
          matchWidth && 'w-full',
        ],
        className,
      )}
      ref={ref}
      {...props}
    >
      {children}
    </Component>
  );
  return popover ? <PopoverScope popover={popover}>{panel}</PopoverScope> : panel;
}

/**
 * shadcn's `Popover` (React Aria) at `popover.anchorRef`, in `<body>` – or in the element shown
 * fullscreen. Opened from inside a React Aria modal (`Dialog`) it nests as React Aria's overlays
 * do: no top-layer mark (React Aria ignores presses there, its underlay would no longer close it).
 */
function AnchoredPanel({
  popover,
  placement,
  offset,
  className,
  ref,
  children,
  ...props
}: Omit<PopoverPanelProps, 'placement' | 'offset' | 'popover'> & {
  popover: PopoverControl;
  placement: Placement;
  offset: number;
}) {
  // Fixed once open, so it can play its way out where it came in.
  const [container] = useState(() => document.fullscreenElement ?? undefined);
  if (!popover.anchorRef) return null;
  return (
    <ShadcnPopover
      {...(props as Record<string, unknown>)}
      data-popover-panel=""
      triggerRef={popover.anchorRef}
      isOpen={popover.isOpen}
      onOpenChange={(open) => {
        if (!open) popover.onClose();
      }}
      shouldCloseOnInteractOutside={closesOn(popover)}
      placement={placement}
      offset={offset}
      containerPadding={8}
      UNSTABLE_portalContainer={container}
      className={className}
      // shadcn's wrapper passes it on to React Aria's popover (its type leaves it out).
      {...{ ref: (element: HTMLElement | null) => assignRef(ref, element) }}
    >
      {children}
    </ShadcnPopover>
  );
}

/** Room a panel keeps to the screen's edges. */
const VIEWPORT_MARGIN_PX = 16;
const SIDE_MARGIN_PX = 8;
/** The least a fixed panel shows of itself, however little room there is. */
const FLOATING_MIN_PX = 160;

/**
 * Places a fixed panel at `anchor`: on its `side` – the other one when it doesn't fit there and
 * there is more room – lined up with its `align` edge, inside the screen; fitting nowhere whole,
 * it takes the larger room and scrolls. Written to its style, not state: what is inside (a
 * recording) never renders again for a scroll.
 */
function placeFixed(
  panel: HTMLElement,
  anchor: HTMLElement,
  side: PopoverSide,
  align: PopoverAlign,
  gap: number,
) {
  const { style } = panel;
  const scrolled = panel.scrollTop;
  style.maxHeight = style.overflowY = '';
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  const box = anchor.getBoundingClientRect();
  const screen = { width: document.documentElement.clientWidth, height: window.innerHeight };
  const room = {
    bottom: screen.height - box.bottom - gap - VIEWPORT_MARGIN_PX,
    top: box.top - gap - VIEWPORT_MARGIN_PX,
  };
  const other = side === 'bottom' ? 'top' : 'bottom';
  const opens = height > room[side] && room[other] > room[side] ? other : side;
  const shown = Math.min(height, Math.max(room[opens], FLOATING_MIN_PX));
  const left = align === 'end' ? box.right - width : box.left;
  const top = opens === 'bottom' ? box.bottom + gap : box.top - gap - shown;
  style.left = `${Math.max(SIDE_MARGIN_PX, Math.min(left, screen.width - width - SIDE_MARGIN_PX))}px`;
  style.top = `${Math.max(VIEWPORT_MARGIN_PX, Math.min(top, screen.height - shown - VIEWPORT_MARGIN_PX))}px`;
  style.transformOrigin = `${align === 'end' ? '100%' : '0'} ${opens === 'top' ? '100%' : '0'}`;
  if (height > shown) {
    style.maxHeight = `${shown}px`;
    style.overflowY = 'auto';
    panel.scrollTop = scrolled;
  }
  style.opacity = style.pointerEvents = '';
}

export interface FloatingPanelProps extends Omit<
  PopoverPanelProps,
  'position' | 'popover' | 'placement' | 'matchWidth'
> {
  /** What it floats at – the field it belongs to. */
  anchor: RefObject<HTMLElement | null>;
}

/**
 * A panel that floats at `anchor` without being a popover: no trigger, nothing outside closes it
 * (the composer's recorder – a press beside it would lose a take). Portalled into `<body>` (the
 * fullscreen element while there is one), fixed at the anchor and following it on scroll and as
 * it grows. Over an open React Aria modal it stays reachable (`data-react-aria-top-layer`).
 */
export function FloatingPanel({
  anchor,
  side = 'bottom',
  align = 'start',
  offset = 'md',
  className,
  ref,
  ...props
}: FloatingPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const gap = offsetPx[offset];
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const at = anchor.current;
    if (!panel || !at) return;
    const place = () => placeFixed(panel, at, side, align, gap);
    place();
    // As it changes inside (pick, record, edit) and the anchor grows with text and files.
    const observer = new ResizeObserver(place);
    observer.observe(at);
    observer.observe(panel);
    for (const child of panel.children) observer.observe(child);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor, side, align, gap]);
  return createPortal(
    <PopoverPanel
      {...props}
      ref={(panel: HTMLElement | null) => {
        panelRef.current = panel;
        assignRef(ref, panel);
      }}
      data-floating-menu=""
      data-react-aria-top-layer="true"
      position="none"
      offset={offset}
      // Unseen until placed, so it never flashes at the top left corner – transparent, not
      // `visibility: hidden`: what is inside may take the focus before it is placed.
      style={{ opacity: 0, pointerEvents: 'none', ...props.style }}
      className={cn('fixed top-0 left-0', className)}
    />,
    document.fullscreenElement ?? document.body,
  );
}
