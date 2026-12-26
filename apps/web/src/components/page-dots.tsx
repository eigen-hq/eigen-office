import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { rowSizes } from '@/lib/page-row';
import { cn } from '@/lib/utils';

/** Between two dots, each way. */
const GAP = 16;
/** A dot's radius where it stands in full. */
const RADIUS = 1;
/** How strongly a dot in full shows its colour (`--muted-foreground`). */
const ALPHA = 0.3;
/**
 * How far in from an edge the dots grow to full: the gap between the bar and the page's content,
 * between its head and its content – one row of dots between, at half, the content's own in full.
 */
const FADE = 16;
/**
 * Where they start below the page's top (`--page-top`): under its head and its row of tabs (as
 * Post's), four rows of the grid.
 */
const headHeight = () => {
  const { line, gap } = rowSizes();
  return 4 * line - 2 * gap;
};

/** Where the dots end before the page's right edge: an open mail beside its list (`useDotsEnd`). */
let dotsEnd: HTMLElement | null = null;
const redraws = new Set<() => void>();
const redrawAll = () => redraws.forEach((redraw) => redraw());

/**
 * The dots stop where this element starts, fading out in the gap before it as at the page's other
 * edges – none behind it (the open mail beside Post's list, the user, 2026-12-19). `on`: while it
 * is there.
 */
export function useDotsEnd(ref: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!on || !element) return;
    dotsEnd = element;
    redrawAll();
    // Pulled by the handle, the mail changes its width and its start.
    const resize = new ResizeObserver(redrawAll);
    resize.observe(element);
    return () => {
      resize.disconnect();
      if (dotsEnd === element) dotsEnd = null;
      redrawAll();
    };
  }, [ref, on]);
}

/**
 * Where the dots start after the page's left edge: the columns of names before it (`useDotsStart`),
 * the one furthest right counts – an area's timeline stands beside the list of „Bereiche“.
 */
const dotsStarts = new Set<HTMLElement>();

/**
 * The dots start where this element ends, fading in after it as at the page's other edges – none
 * behind it (the list of „Bereiche“, the names of the to-dos' timeline). `on`: while it is there.
 */
export function useDotsStart(ref: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!on || !element) return;
    dotsStarts.add(element);
    redrawAll();
    // Pulled by the handle, the column changes its width.
    const resize = new ResizeObserver(redrawAll);
    resize.observe(element);
    return () => {
      resize.disconnect();
      dotsStarts.delete(element);
      redrawAll();
    };
  }, [ref, on]);
}

let noDots = 0;

/** No dots behind the page while this is there: a page's sheet has a ground of its own (`page-ground`). */
export function useNoDots() {
  useLayoutEffect(() => {
    noDots += 1;
    redrawAll();
    return () => {
      noDots -= 1;
      redrawAll();
    };
  }, []);
}

/**
 * Dots behind the page beside the side bar (the user, 2026-12-19). Towards every edge – the bar,
 * the window, the page's end, its head – they grow smaller and fainter, none at the edge itself.
 * A canvas: CSS's mask can fade a dot but not shrink it, and no library draws this. It covers only
 * the window (sticky), drawn again on scroll, resize and a change of theme – a long page would
 * outgrow a canvas's largest size.
 */
export function PageDots({
  className,
  field = false,
}: {
  className?: string;
  /**
   * Behind a field one writes in (a mail's words, the user 2026-12-20): its own box from its top,
   * not stopped by the open mail.
   */
  field?: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!layer || !canvas || !context) return;
    let frame = 0;
    // The window as high as it was at this width: an iPhone counts it without its keyboard for a
    // moment longer than anything is heard of its going, and the dots ended where that had stood.
    let seen = { width: 0, height: 0 };

    const draw = () => {
      frame = 0;
      const box = layer.getBoundingClientRect();
      const width = box.width;
      // Up to an open mail's start (`useDotsEnd`), else the page's right edge.
      // Where it stands, not where it slides in from (its `transform`).
      const at =
        !field && dotsEnd?.offsetParent
          ? dotsEnd.offsetParent.getBoundingClientRect().left + dotsEnd.offsetLeft
          : null;
      const end = at === null ? width : Math.max(0, Math.min(width, at - box.left));
      // After a column of names (`useDotsStart`), else the page's left edge.
      const starts = field
        ? []
        : [...dotsStarts].map((column) => column.getBoundingClientRect().right - box.left);
      const start = Math.max(0, Math.min(end, Math.max(0, ...starts)));
      const { innerWidth, innerHeight } = window;
      seen = {
        width: innerWidth,
        height: seen.width === innerWidth ? Math.max(seen.height, innerHeight) : innerHeight,
      };
      const height = Math.min(box.height, seen.height);
      // How far down the layer the window's top stands: the part the canvas shows.
      const offset = Math.max(0, Math.min(-box.top, box.height - height));
      const ratio = window.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        canvas.style.height = `${height}px`;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      if (!field && noDots > 0) return;
      context.fillStyle = getComputedStyle(canvas).color;
      // The page's top is the room over it in the layer's parent (`pt-(--page-top)`, `CloudLayout`).
      const top =
        field || !layer.parentElement
          ? 0
          : parseFloat(getComputedStyle(layer.parentElement).paddingTop) + headHeight();

      for (let y = Math.floor(offset / GAP) * GAP + GAP / 2; y < offset + height + GAP; y += GAP) {
        const vertical = Math.min((y - top) / FADE, (box.height - y) / FADE);
        if (vertical <= 0) continue;
        for (let x = GAP / 2; x < end; x += GAP) {
          // 1 in full, smaller and fainter towards the nearest edge.
          const share = Math.min(1, vertical, (x - start) / FADE, (end - x) / FADE);
          if (share <= 0) continue;
          // Smaller and fainter by the share's root: by the share itself a dot at the edge was gone
          // (the user: „man sieht quasi gar nix“).
          const step = Math.sqrt(share);
          context.globalAlpha = ALPHA * step;
          context.beginPath();
          context.arc(x, y - offset, RADIUS * step, 0, Math.PI * 2);
          context.fill();
        }
      }
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(draw);
    };

    schedule();
    redraws.add(schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(layer);
    // `.dark` on <html> (`lib/theme.ts`): the colour changes.
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      redraws.delete(schedule);
      resize.disconnect();
      theme.disconnect();
      document.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [field]);

  return (
    <div ref={layerRef} aria-hidden className={cn('pointer-events-none', className)}>
      <canvas ref={canvasRef} className="sticky top-0 block w-full text-muted-foreground" />
    </div>
  );
}
