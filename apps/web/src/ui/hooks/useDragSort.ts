import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { motionMs, prefersReducedMotion } from '@/lib/motion';

/** Travel (px) before a press becomes a drag – below it, it stays a click (as `HomeBoard`). */
const DRAG_PX = 4;
/** How long the others take to make room, and the dropped one to settle into its slot. */
const SLIDE_MS = 200;

type Axis = 'x' | 'y';

/** Where each one stood when the drag began, along the axis. */
interface Geometry {
  start: Map<string, number>;
  size: Map<string, number>;
  /** Where the first stands, and the space between two. */
  base: number;
  gap: number;
}

interface Drag {
  id: string;
  geometry: Geometry;
  /** How far the pointer moved along the axis. */
  delta: number;
  order: string[];
  /** The order when it began – the page shows it until the new one is kept. */
  from: string[];
  /** Let go: gliding into its slot. */
  settling: boolean;
  /** In its slot – the transforms hold until the new order is on the page. */
  done: boolean;
}

/** Where each one starts when they stand in `order`. */
function slots(order: readonly string[], geometry: Geometry) {
  const at = new Map<string, number>();
  let next = geometry.base;
  for (const id of order) {
    at.set(id, next);
    next += (geometry.size.get(id) ?? 0) + geometry.gap;
  }
  return at;
}

/** Where the dragged one stands now: under the pointer, kept inside the row. */
function draggedAt(drag: Drag, ids: readonly string[]) {
  const { geometry, id } = drag;
  const size = geometry.size.get(id) ?? 0;
  const total = ids.reduce((sum, each) => sum + (geometry.size.get(each) ?? 0), 0);
  const end = geometry.base + total + geometry.gap * (ids.length - 1);
  const at = (geometry.start.get(id) ?? 0) + drag.delta;
  return Math.min(Math.max(at, geometry.base), end - size);
}

/** The order whose slot for the dragged one lies nearest to where it is – it swaps at midpoints. */
function nearestOrder(drag: Drag, ids: readonly string[]) {
  const others = ids.filter((each) => each !== drag.id);
  const at = draggedAt(drag, ids);
  let best = ids as readonly string[];
  let bestDistance = Infinity;
  for (let index = 0; index <= others.length; index += 1) {
    const order = [...others.slice(0, index), drag.id, ...others.slice(index)];
    const distance = Math.abs((slots(order, drag.geometry).get(drag.id) ?? 0) - at);
    if (distance < bestDistance) {
      best = order;
      bestDistance = distance;
    }
  }
  return [...best];
}

const same = (a: readonly string[], b: readonly string[]) => a.join('\n') === b.join('\n');

/**
 * A row (`x`) or list (`y`) one puts in order by dragging, as tabs in a browser: past a few
 * pixels the one pressed follows the pointer, the others slide aside to make room, and let go it
 * settles into its slot – only then is `onSort` asked to keep the order. A press that never moved
 * stays a click; one that dragged opens nothing. Esc puts it back. Mouse and pen only – on touch a
 * long press opens the row's menu (`useRowMenu`), which moves it there.
 *
 * Spread `item(id)` on each one, in `ids`' order.
 */
export function useDragSort({
  ids,
  axis = 'x',
  onSort,
}: {
  ids: readonly string[];
  axis?: Axis;
  onSort: (order: string[]) => void;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<Drag | null>(null);
  // The same, for the pointer's handlers between renders.
  const dragRef = useRef<Drag | null>(null);
  const put = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
  };
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  // Dropped: the transforms hold while the page still has the old order, and go in the render
  // that brings any other – the kept one, never the old for a frame, nor stale ones over a change
  // made right after (the menu).
  const active = drag && (!drag.done || same(ids, drag.from)) ? drag : null;
  // What is left of it goes after a while – then too where the order was kept nowhere (refused).
  useEffect(() => {
    if (!drag?.done) return;
    const timer = window.setTimeout(() => {
      dragRef.current = null;
      setDrag(null);
    }, 1000);
    return () => clearTimeout(timer);
  }, [drag?.done]);

  const measure = (): Geometry | null => {
    const start = new Map<string, number>();
    const size = new Map<string, number>();
    for (const id of ids) {
      const node = nodes.current.get(id);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      start.set(id, axis === 'x' ? box.left : box.top);
      size.set(id, axis === 'x' ? box.width : box.height);
    }
    const first = start.get(ids[0]!) ?? 0;
    const gap = ids.length > 1 ? (start.get(ids[1]!) ?? 0) - first - (size.get(ids[0]!) ?? 0) : 0;
    return { start, size, base: first, gap };
  };

  const onPointerDown = (id: string) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (dragRef.current && !dragRef.current.done) return;
    if (ids.length < 2) return;
    const from = { x: event.clientX, y: event.clientY };
    const root = document.documentElement;
    let started = false;

    const settle = (order: string[]) => {
      const current = dragRef.current;
      if (!current) return;
      const slot = slots(order, current.geometry).get(current.id) ?? 0;
      const settling = {
        ...current,
        order,
        delta: slot - (current.geometry.start.get(current.id) ?? 0),
        settling: true,
      };
      put(settling);
      window.setTimeout(() => {
        if (same(order, ids)) return put(null);
        put({ ...settling, done: true });
        onSort(order);
      }, motionMs(SLIDE_MS));
    };

    const move = (moveEvent: globalThis.PointerEvent) => {
      const dx = moveEvent.clientX - from.x;
      const dy = moveEvent.clientY - from.y;
      if (!started) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        const geometry = measure();
        if (!geometry) return end();
        started = true;
        root.style.cursor = 'grabbing';
        root.style.userSelect = 'none';
        window.getSelection()?.removeAllRanges();
        const begun: Drag = {
          id,
          geometry,
          delta: 0,
          order: [...ids],
          from: [...ids],
          settling: false,
          done: false,
        };
        dragRef.current = begun;
      }
      const current = dragRef.current;
      if (!current || current.settling) return;
      const next = { ...current, delta: axis === 'x' ? dx : dy };
      next.order = nearestOrder(next, ids);
      put(next);
    };

    const up = () => {
      const current = dragRef.current;
      end();
      if (!started || !current) return;
      // The click that follows a drag opens nothing (a link's view, a switch).
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
      settle(current.order);
    };

    const key = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || !started) return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      end();
      settle([...ids]);
    };

    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, { capture: true });
      root.style.cursor = '';
      root.style.userSelect = '';
      stop.current = () => undefined;
    };

    const cancel = () => {
      end();
      if (started) settle([...ids]);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, { capture: true });
    stop.current = end;
  };

  const style = (id: string): CSSProperties | undefined => {
    if (!active) return undefined;
    const { geometry } = active;
    const dragged = active.id === id;
    const offset = dragged
      ? active.settling || active.done
        ? active.delta
        : draggedAt(active, ids) - (geometry.start.get(id) ?? 0)
      : (slots(active.order, geometry).get(id) ?? 0) - (geometry.start.get(id) ?? 0);
    const still = active.done || (dragged && !active.settling) || prefersReducedMotion();
    return {
      transform: axis === 'x' ? `translateX(${offset}px)` : `translateY(${offset}px)`,
      transition: still ? 'none' : `transform ${SLIDE_MS}ms var(--ease-settle)`,
      position: 'relative',
      zIndex: dragged ? 1 : undefined,
    };
  };

  return {
    /** The one being dragged, from the first pixel to its slot. */
    dragging: active?.id ?? null,
    item: (id: string) => ({
      ref: (node: HTMLElement | null) => {
        if (node) nodes.current.set(id, node);
        else nodes.current.delete(id);
      },
      // The browser's own drag (a link's, a picture's) would take over.
      draggable: false,
      onPointerDown: onPointerDown(id),
      style: style(id),
    }),
  };
}
