import {
  useLayoutEffect,
  useRef,
  type ElementType,
  type HTMLAttributes,
  type Ref,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from './shadcn/utils';

export type PopoverSide = 'top' | 'bottom';
export type PopoverAlign = 'start' | 'end';

export interface PopoverPanelProps extends HTMLAttributes<HTMLElement> {
  /** `section` for a labelled panel (`aria-labelledby`), `div` otherwise. */
  as?: 'div' | 'section';
  /** Opens below (`bottom`, default) or above (`top`) the trigger. */
  side?: PopoverSide;
  /** Lines up with the trigger's left (`start`, default) or right (`end`) edge. */
  align?: PopoverAlign;
  /**
   * `anchored` (default): absolute next to the trigger; `none`: position it via `className`;
   * `around`: as `none`, laid around its trigger (`HeaderPopover`'s `unfold`) – never moved off
   * the screen's edge, or the trigger no longer sits in its corner.
   */
  position?: 'anchored' | 'none' | 'around';
  /** Distance to the trigger: `sm` 4px (menus), `md` 8px (popovers, default). */
  offset?: 'sm' | 'md';
  /**
   * `elevated` (default) and `default`: shadcn's popover (`ui/shadcn/popover.tsx`) – its ground,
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
  ref?: Ref<HTMLElement>;
}

const paddingClasses = { none: '', sm: 'p-1', md: 'p-1.5', lg: 'p-3' } as const;

/** Room a panel keeps to the top and bottom of the screen. */
const VIEWPORT_MARGIN_PX = 16;

/**
 * The room a panel keeps to the screen's left and right: the side bar's to the window's edge
 * (8px), so a panel lined up with the bar's rows stays lined up with them instead of shifting
 * inward (the user, 2026-12-16: „das alignment passt noch nicht“).
 */
const SIDE_MARGIN_PX = 8;

/**
 * Moves an absolutely placed panel sideways back onto the screen – on a narrow phone a panel
 * lined up with its trigger may reach past the edge and make the whole page scroll sideways.
 * From the layout box (`offsetLeft`), so the pop-in's scale doesn't skew it.
 */
function keepOnScreen(panel: HTMLElement) {
  const parent = panel.offsetParent;
  if (!(parent instanceof HTMLElement) || getComputedStyle(panel).position !== 'absolute') return;
  const left = parent.getBoundingClientRect().left + panel.offsetLeft;
  const right = left + panel.offsetWidth;
  const max = document.documentElement.clientWidth - SIDE_MARGIN_PX;
  const shift =
    right > max ? Math.max(max - right, SIDE_MARGIN_PX - left) : Math.max(0, SIDE_MARGIN_PX - left);
  panel.style.translate = shift === 0 ? '' : `${shift}px 0`;
}

/** The part of the screen a panel inside `from` shows in: cut by every box above that clips. */
function visibleSpan(from: HTMLElement) {
  let top = 0;
  let bottom = window.innerHeight;
  for (let box = from.parentElement; box && box !== document.body; box = box.parentElement) {
    const style = getComputedStyle(box);
    if (style.overflowY !== 'visible') {
      const rect = box.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
    // A fixed box (a floating bar) is cut by no box around it.
    if (style.position === 'fixed') break;
  }
  return { top, bottom };
}

/**
 * Turns an anchored panel to the trigger's other side when it doesn't fit where it opens and
 * there is more room there – a menu low on a phone opens upwards; fitting nowhere whole, it
 * takes the larger room and scrolls. Room: what is visible, a scrolling side panel cuts it too. From the layout box, so the pop-in's scale doesn't skew it.
 */
function keepInView(panel: HTMLElement, side: PopoverSide) {
  const parent = panel.offsetParent;
  if (!(parent instanceof HTMLElement) || getComputedStyle(panel).position !== 'absolute') return;
  const { style } = panel;
  // Measured afresh on each render: a list scrolled inside keeps its place.
  const scrolled = panel.scrollTop;
  style.top = style.bottom = style.marginTop = style.marginBottom = '';
  style.maxHeight = style.overflowY = style.transformOrigin = '';
  const computed = getComputedStyle(panel);
  const gap = parseFloat(computed.marginTop) + parseFloat(computed.marginBottom);
  const box = parent.getBoundingClientRect();
  const span = visibleSpan(parent);
  const room = {
    bottom: span.bottom - box.bottom - gap - VIEWPORT_MARGIN_PX,
    top: box.top - span.top - gap - VIEWPORT_MARGIN_PX,
  };
  const height = panel.offsetHeight;
  const other = side === 'bottom' ? 'top' : 'bottom';
  const opens = height > room[side] && room[other] > room[side] ? other : side;
  if (opens !== side) {
    style.top = opens === 'bottom' ? '100%' : 'auto';
    style.bottom = opens === 'top' ? '100%' : 'auto';
    style.marginTop = opens === 'bottom' ? `${gap}px` : '0';
    style.marginBottom = opens === 'top' ? `${gap}px` : '0';
    // Pops out of the corner it now touches: its side as before, the other end.
    style.transformOrigin = `${computed.transformOrigin.split(' ')[0]} ${opens === 'top' ? '100%' : '0'}`;
  }
  if (height > room[opens]) {
    style.maxHeight = `${Math.max(room[opens], 0)}px`;
    style.overflowY = 'auto';
    panel.scrollTop = scrolled;
  }
}

/**
 * shadcn's popover look as it ships (`ui/shadcn/popover.tsx`, the user 2026-12-17): its ground and
 * text, radius, ring, shadow and the way it comes in. No way out: the panels leave the tree as
 * they close.
 */
const shadcnPopover =
  'bg-popover text-sm text-popover-foreground rounded-lg shadow-md ring-1 ring-foreground/10 outline-hidden';

/** shadcn's way in: fades and grows from the trigger's side. */
const enter = {
  bottom:
    'animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-100 motion-reduce:animate-none',
  top: 'animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 duration-100 motion-reduce:animate-none',
} as const;

/**
 * The floating panel of a popover or menu: shadcn's popover look, the popover layer and – by
 * default – anchored to the `relative` wrapper of its trigger (`usePopover`). Placement, dismissal
 * and focus stay ours (see `usePopover`, `FloatingPanel`).
 */
export function PopoverPanel({
  as = 'div',
  side = 'bottom',
  align = 'start',
  position = 'anchored',
  offset = 'md',
  tone = 'elevated',
  padding = 'none',
  className,
  ref,
  ...props
}: PopoverPanelProps) {
  const anchored = position === 'anchored';
  // `div` and `section` share HTMLElement's props; the union only trips over `ref`'s element type.
  const Component = as as ElementType;
  return (
    <Component
      // Outside clicks, a glass it opens in (index.css) and the page's keys know it by this.
      data-popover-panel=""
      className={cn(
        tone === 'bare' ? 'gap-0.5 rounded-chip bg-canvas' : [shadcnPopover, enter[side]],
        'z-(--z-popover) flex flex-col',
        paddingClasses[padding],
        anchored && [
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
          // Pops out of the trigger's corner.
          side === 'bottom'
            ? align === 'start'
              ? 'origin-top-left'
              : 'origin-top-right'
            : align === 'start'
              ? 'origin-bottom-left'
              : 'origin-bottom-right',
        ],
        className,
      )}
      ref={(panel: HTMLElement | null) => {
        if (typeof ref === 'function') ref(panel);
        else if (ref) ref.current = panel;
        if (!panel) return;
        if (position !== 'around') keepOnScreen(panel);
        if (anchored) keepInView(panel, side);
      }}
      {...props}
    />
  );
}

/**
 * Places a fixed panel at `anchor`: on its `side` – the other one when it doesn't fit there and
 * there is more room – lined up with its `align` edge, inside the screen; fitting nowhere whole,
 * it takes the larger room and scrolls. Written to its style, not state: what is inside (a
 * recording) never renders again for a scroll. From the layout box, so the pop-in's scale doesn't
 * skew it.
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
  // The anchor scrolled (nearly) out of view: it keeps a usable height on the screen's edge.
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

/** The least a fixed panel shows of itself, however little room there is. */
const FLOATING_MIN_PX = 160;

export interface FloatingPanelProps extends Omit<PopoverPanelProps, 'position'> {
  /** What it opens at – the field or button it belongs to. */
  anchor: RefObject<HTMLElement | null>;
  /**
   * Portalled here instead of `<body>`: the open modal `<dialog>` the anchor sits in – outside it
   * the page is inert. Raised into the top layer there, so the dialog's glass and scroll don't
   * cut it.
   */
  container?: Element | null;
}

/**
 * A `PopoverPanel` portalled into `<body>` (the fullscreen element while there is one) and placed
 * fixed at `anchor`: no scrolling or clipping box around the anchor (a widget, a side panel) cuts
 * it, no glass card after it paints over it. It follows the anchor on scroll and keeps placing
 * itself as it or the anchor grows. Counts as inside for `useDismiss`.
 */
export function FloatingPanel({
  anchor,
  side = 'bottom',
  align = 'start',
  offset = 'md',
  container,
  className,
  ref,
  ...props
}: FloatingPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const gap = offset === 'sm' ? 4 : 8;
  const raised = !!container;
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const at = anchor.current;
    if (!panel || !at) return;
    // Browsers without popovers (and the tests' DOM) keep it on its z layer.
    if (raised && panel.showPopover && !panel.matches(':popover-open')) panel.showPopover();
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
  }, [anchor, side, align, gap, raised]);
  return createPortal(
    <PopoverPanel
      popover={raised ? 'manual' : undefined}
      {...props}
      ref={(panel: HTMLElement | null) => {
        panelRef.current = panel;
        if (typeof ref === 'function') ref(panel);
        else if (ref) ref.current = panel;
      }}
      data-floating-menu=""
      // Reachable over an open React Aria modal (`Dialog`), which hides what is added outside it.
      data-react-aria-top-layer="true"
      position="none"
      offset={offset}
      // Unseen until placed, so it never flashes at the top left corner – transparent, not
      // `visibility: hidden`: what is inside may take the focus before it is placed.
      style={{ opacity: 0, pointerEvents: 'none', ...props.style }}
      className={cn(
        'fixed top-0 left-0',
        // Not the top layer's own look (centred, bordered, its own colours).
        raised && 'right-auto bottom-auto m-0 border-0',
        className,
      )}
    />,
    container ?? document.fullscreenElement ?? document.body,
  );
}
