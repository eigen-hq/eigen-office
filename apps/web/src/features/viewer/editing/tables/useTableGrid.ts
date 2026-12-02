import type { Rect, TablePaint } from '@slider/shared';
import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Where a table's lines and cells are drawn on the slide (fractions of the page): read from its
 * drawing (`TableView` on the composed slide), so a row its text made higher than its share is
 * where it shows. `cols`: the x of each column's line, left edge to right edge (`columns + 1`);
 * `rows`: the y of each row's line (`rows + 1`); `cells`: each cell's box by its id.
 */
export interface TableGrid {
  cols: number[];
  rows: number[];
  cells: ReadonlyMap<string, Rect>;
}

const same = (a: TableGrid | null, b: TableGrid | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.cols.length === b.cols.length &&
    a.rows.length === b.rows.length &&
    a.cols.every((x, i) => Math.abs(x - b.cols[i]!) < 1e-5) &&
    a.rows.every((y, i) => Math.abs(y - b.rows[i]!) < 1e-5) &&
    a.cells.size === b.cells.size &&
    [...a.cells].every(([id, box]) => {
      const other = b.cells.get(id);
      return (
        !!other &&
        Math.abs(box.x - other.x) < 1e-5 &&
        Math.abs(box.y - other.y) < 1e-5 &&
        Math.abs(box.w - other.w) < 1e-5 &&
        Math.abs(box.h - other.h) < 1e-5
      );
    }));

/** The table's drawing on the slide the edit layer `layerRef` lies over. */
export const tableDrawing = (layer: HTMLElement | null, elementId: string): HTMLElement | null =>
  layer
    ?.closest('[data-slide-box]')
    ?.querySelector<HTMLElement>(
      `[data-compose-layer] [data-live-table][data-live-element="${CSS.escape(elementId)}"]`,
    ) ?? null;

/** {@link TableGrid} as drawn now – `null` while the slide is not composed (its picture shows). */
function measure(layer: HTMLElement, elementId: string, table: TablePaint): TableGrid | null {
  const drawing = tableDrawing(layer, elementId);
  if (!drawing) return null;
  const page = layer.getBoundingClientRect();
  if (page.width <= 0 || page.height <= 0) return null;
  const fx = (x: number) => (x - page.left) / page.width;
  const fy = (y: number) => (y - page.top) / page.height;
  const cols: (number | undefined)[] = Array(table.columns.length + 1);
  const rows: (number | undefined)[] = Array(table.rows.length + 1);
  const cells = new Map<string, Rect>();
  for (const [row, one] of table.rows.entries())
    for (const cell of one.cells) {
      const node = cell.id
        ? drawing.querySelector<HTMLElement>(`[data-cell="${CSS.escape(cell.id)}"]`)
        : null;
      if (!node || !cell.id) continue;
      const box = node.getBoundingClientRect();
      cells.set(cell.id, {
        x: fx(box.left),
        y: fy(box.top),
        w: box.width / page.width,
        h: box.height / page.height,
      });
      cols[cell.col] ??= fx(box.left);
      cols[cell.col + cell.cols] ??= fx(box.right);
      rows[row] ??= fy(box.top);
      rows[row + cell.rows] ??= fy(box.bottom);
    }
  // A line no cell starts or ends at (all merged over it): between its neighbours by the shares.
  const fill = (lines: (number | undefined)[], shares: readonly number[]) => {
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i] !== undefined) continue;
      const before = lines.findLastIndex((x, at) => at < i && x !== undefined);
      const after = lines.findIndex((x, at) => at > i && x !== undefined);
      if (before < 0 || after < 0) return null;
      const all = shares.slice(before, after).reduce((a, b) => a + b, 0);
      const part = shares.slice(before, i).reduce((a, b) => a + b, 0);
      lines[i] = lines[before]! + ((lines[after]! - lines[before]!) * part) / Math.max(1e-9, all);
    }
    return lines as number[];
  };
  const xs = fill(cols, table.columns);
  const ys = fill(
    rows,
    table.rows.map((row) => row.height),
  );
  return xs && ys ? { cols: xs, rows: ys, cells } : null;
}

/**
 * {@link TableGrid} of the table `elementId`, kept as its drawing changes (its cells resize: text
 * typed, a line dragged, the slide zoomed). `layerRef`: the edit layer over the slide.
 */
export function useTableGrid(
  layerRef: RefObject<HTMLElement | null>,
  elementId: string,
  table: TablePaint,
  bbox: Rect,
): TableGrid | null {
  const [grid, setGrid] = useState<TableGrid | null>(null);
  // Looked for again a frame later while the slide is not composed yet (a few seconds at most).
  const [tries, setTries] = useState(0);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const update = () => {
      const next = measure(layer, elementId, table);
      setGrid((now) => (same(now, next) ? now : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(layer);
    const drawing = tableDrawing(layer, elementId);
    for (const cell of drawing?.querySelectorAll('[data-cell]') ?? []) observer.observe(cell);
    const frame = drawing || tries > 180 ? 0 : requestAnimationFrame(() => setTries((n) => n + 1));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [layerRef, elementId, table, bbox.x, bbox.y, bbox.w, bbox.h, tries]);
  return grid;
}
