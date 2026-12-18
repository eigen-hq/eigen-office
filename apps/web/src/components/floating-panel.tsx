import { useLayoutEffect, useRef, type ComponentProps, type Ref, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { PopoverInline } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type PopoverSide = 'top' | 'bottom';
type PopoverAlign = 'start' | 'end';

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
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

export interface FloatingPanelProps extends Omit<ComponentProps<'div'>, 'ref'> {
  ref?: Ref<HTMLElement>;
  /** What it floats at – the field it belongs to. */
  anchor: RefObject<HTMLElement | null>;
  /** Opens below (`bottom`, default) or above (`top`) the anchor – the other side with more room. */
  side?: PopoverSide;
  /** Lines up with the anchor's left (`start`, default) or right (`end`) edge. */
  align?: PopoverAlign;
  /** Distance to the anchor in px (8). */
  offset?: number;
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
  offset: gap = 8,
  className,
  ref,
  ...props
}: FloatingPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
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
    <PopoverInline
      {...props}
      ref={(panel: HTMLDivElement | null) => {
        panelRef.current = panel;
        assignRef(ref, panel);
      }}
      data-floating-menu=""
      data-react-aria-top-layer="true"
      // Unseen until placed, so it never flashes at the top left corner – transparent, not
      // `visibility: hidden`: what is inside may take the focus before it is placed.
      style={{ opacity: 0, pointerEvents: 'none', ...props.style }}
      className={cn('fixed top-0 left-0', className)}
    />,
    document.fullscreenElement ?? document.body,
  );
}
