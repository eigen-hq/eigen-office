import type { EditableElement, Rect, TablePaint } from '@slider/shared';
import {
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { Icon } from '@/ui';
import { LINE_SNAP_PX } from '../../stage/lib/rect-edit';
import { useEditing } from '../editing-context';
import { newEditId } from '../new-id';
import { placedCells } from './table-cells';
import { useTableGrid, type TableGrid } from './useTableGrid';

/*
 * A picked table's handles on the slide, as Figma's: a bar over its columns and beside its rows –
 * a click there picks the column (row), a „+“ on it at a line adds one there – and its inner lines
 * dragged to share the two columns (rows) beside anew, caught where both are as wide or one is as
 * wide as another column; the others see it as it goes.
 */

/** How far the bars stand off the table, and how thick they are (px). */
const BAR_GAP = 6;
const BAR = 12;
/** The narrowest a column (row) gets by a drag, of the table's width (height). */
const LEAST = 0.03;

type Axis = 'column' | 'row';

/** The grid by the shares, where the slide is not composed (its picture shows). */
function gridByShares(bbox: Rect, table: TablePaint): TableGrid {
  const lines = (from: number, size: number, shares: readonly number[]) => {
    const out = [from];
    for (const share of shares) out.push(out.at(-1)! + share * size);
    return out;
  };
  return {
    cols: lines(bbox.x, bbox.w, table.columns),
    rows: lines(
      bbox.y,
      bbox.h,
      table.rows.map((row) => row.height),
    ),
    cells: new Map(),
  };
}

/** The cells of a column (row), each once – those spanning over it too. */
function cellsOn(table: TablePaint, axis: Axis, at: number): string[] {
  return placedCells(table)
    .filter(({ cell, row }) =>
      axis === 'column'
        ? cell.col <= at && cell.col + cell.cols > at
        : row <= at && row + cell.rows > at,
    )
    .flatMap(({ cell }) => (cell.id ? [cell.id] : []));
}

/** A cell beside line `line` (0 … count) to add a column (row) there by: before or after it. */
function besideLine(
  table: TablePaint,
  axis: Axis,
  line: number,
): { cellId: string; side: 'before' | 'after' } | null {
  const placed = placedCells(table);
  const start = (p: (typeof placed)[number]) => (axis === 'column' ? p.cell.col : p.row);
  const size = (p: (typeof placed)[number]) => (axis === 'column' ? p.cell.cols : p.cell.rows);
  const before = placed.find((p) => p.cell.id && start(p) === line);
  if (before?.cell.id) return { cellId: before.cell.id, side: 'before' };
  const after = placed.find((p) => p.cell.id && start(p) + size(p) === line);
  return after?.cell.id ? { cellId: after.cell.id, side: 'after' } : null;
}

const pct = (n: number) => `${n * 100}%`;

export function TableHandles({
  slideId,
  element,
  table,
  layerRef,
}: {
  slideId: string;
  /** The table as it shows (its box as dragged). */
  element: EditableElement;
  table: TablePaint;
  layerRef: RefObject<HTMLElement | null>;
}) {
  const editing = useEditing();
  const measured = useTableGrid(layerRef, element.id, table, element.bbox);
  const grid = measured ?? gridByShares(element.bbox, table);
  const [dragging, setDragging] = useState<{ axis: Axis; line: number; at: number } | null>(null);
  const drag = useRef<{
    axis: Axis;
    line: number;
    shares: number[];
    /** Where the two columns (rows) beside the line start, and how far both reach together. */
    from: number;
    pair: number;
    pxPerShare: number;
    moved: boolean;
  } | null>(null);
  const { cols, rows } = grid;
  const top = rows[0]!;
  const bottom = rows.at(-1)!;
  const left = cols[0]!;
  const right = cols.at(-1)!;
  const colCount = table.columns.length;
  const rowCount = table.rows.length;

  const pickLine = (axis: Axis, at: number) => {
    editing.select({ slideId, elementId: element.id });
    editing.pickCell({ elementId: element.id, cellIds: cellsOn(table, axis, at) });
  };
  const insert = (axis: Axis, line: number) => {
    const beside = besideLine(table, axis, line);
    if (!beside) return;
    const count = axis === 'row' ? colCount : rowCount;
    void editing.apply([
      {
        type: 'insertTableLine',
        elementId: element.id,
        axis,
        ...beside,
        cellIds: Array.from({ length: count }, () => newEditId()),
      },
    ]);
  };

  const onDown = (axis: Axis, line: number) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const layer = layerRef.current?.getBoundingClientRect();
    if (!layer) return;
    const shares = axis === 'column' ? [...table.columns] : table.rows.map((row) => row.height);
    const lines = axis === 'column' ? cols : rows;
    const pagePx = axis === 'column' ? layer.width : layer.height;
    const box = axis === 'column' ? element.bbox.w : element.bbox.h;
    drag.current = {
      axis,
      line,
      shares,
      from: lines[line - 1]!,
      pair: shares[line - 1]! + shares[line]!,
      pxPerShare: box * pagePx,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const sharesAt = (event: ReactPointerEvent<HTMLElement>): number[] | null => {
    const state = drag.current;
    const layer = layerRef.current?.getBoundingClientRect();
    if (!state || !layer) return null;
    const { axis, line, shares, from, pair, pxPerShare } = state;
    const page =
      axis === 'column'
        ? (event.clientX - layer.left) / layer.width
        : (event.clientY - layer.top) / layer.height;
    const box = axis === 'column' ? element.bbox.w : element.bbox.h;
    let first = (page - from) / Math.max(1e-9, box);
    // Caught: both as wide, or the first as wide as another one (⌥ held: not caught).
    if (!event.altKey) {
      const others = shares.filter((_, i) => i !== line - 1 && i !== line);
      const near = [pair / 2, ...others, ...others.map((one) => pair - one)]
        .map((one) => ({ one, px: Math.abs(one - first) * pxPerShare }))
        .filter(({ px }) => px <= LINE_SNAP_PX)
        .sort((a, b) => a.px - b.px)[0];
      if (near) first = near.one;
    }
    first = Math.min(pair - LEAST, Math.max(LEAST, first));
    const next = [...shares];
    next[line - 1] = first;
    next[line] = pair - first;
    return next;
  };
  const onMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    const next = sharesAt(event);
    if (!state || !next) return;
    state.moved = true;
    const box = state.axis === 'column' ? element.bbox.w : element.bbox.h;
    setDragging({
      axis: state.axis,
      line: state.line,
      at: state.from + next[state.line - 1]! * box,
    });
    editing.setPreview({
      elementId: element.id,
      rect: element.bbox,
      table: state.axis === 'column' ? { columns: next } : { rows: next },
    });
  };
  const onUp = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    const next = state?.moved ? sharesAt(event) : null;
    drag.current = null;
    setDragging(null);
    if (!state || !next) return;
    void editing
      .apply([
        {
          type: 'setTableSizes',
          elementId: element.id,
          ...(state.axis === 'column' ? { columns: next } : { rows: next }),
        },
      ])
      .finally(() => editing.setPreview(null));
  };
  const onCancel = () => {
    drag.current = null;
    setDragging(null);
    editing.setPreview(null);
  };

  const stop = {
    onClick: (event: ReactMouseEvent) => event.stopPropagation(),
    onDoubleClick: (event: ReactMouseEvent) => event.stopPropagation(),
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
  };

  return (
    <div
      data-table-handles={element.id}
      className="pointer-events-none absolute inset-0"
      style={{ zIndex: 'var(--z-typing-frame)' }}
    >
      {/* The bar over the columns: a click picks one, „+“ at a line adds one there. */}
      <div
        className="group/cols pointer-events-auto absolute"
        style={{
          left: pct(left),
          width: pct(right - left),
          top: `calc(${pct(top)} - ${BAR_GAP + BAR}px)`,
          height: BAR,
        }}
      >
        {table.columns.map((_, c) => (
          <button
            key={c}
            type="button"
            data-table-column={c}
            aria-label={`Spalte ${c + 1} wählen`}
            title={`Spalte ${c + 1} wählen`}
            className="absolute inset-y-0 cursor-pointer rounded-xs bg-(--edit-tint) opacity-60 hover:opacity-100"
            style={{
              left: `calc(${pct((cols[c]! - left) / Math.max(1e-9, right - left))} + 1px)`,
              width: `calc(${pct((cols[c + 1]! - cols[c]!) / Math.max(1e-9, right - left))} - 2px)`,
            }}
            {...stop}
            onClick={(event) => {
              event.stopPropagation();
              pickLine('column', c);
            }}
          />
        ))}
        {cols.map((x, line) => (
          <button
            key={`add-${line}`}
            type="button"
            data-table-add-column={line}
            aria-label="Spalte hier einfügen"
            title="Spalte hier einfügen"
            className="absolute top-1/2 flex size-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-(--edit-color) text-white opacity-0 group-hover/cols:opacity-100 focus-visible:opacity-100"
            style={{ left: pct((x - left) / Math.max(1e-9, right - left)) }}
            {...stop}
            onClick={(event) => {
              event.stopPropagation();
              insert('column', line);
            }}
          >
            <Icon name="add" size={12} />
          </button>
        ))}
      </div>
      {/* The bar beside the rows. */}
      <div
        className="group/rows pointer-events-auto absolute"
        style={{
          top: pct(top),
          height: pct(bottom - top),
          left: `calc(${pct(left)} - ${BAR_GAP + BAR}px)`,
          width: BAR,
        }}
      >
        {table.rows.map((_, r) => (
          <button
            key={r}
            type="button"
            data-table-row={r}
            aria-label={`Zeile ${r + 1} wählen`}
            title={`Zeile ${r + 1} wählen`}
            className="absolute inset-x-0 cursor-pointer rounded-xs bg-(--edit-tint) opacity-60 hover:opacity-100"
            style={{
              top: `calc(${pct((rows[r]! - top) / Math.max(1e-9, bottom - top))} + 1px)`,
              height: `calc(${pct((rows[r + 1]! - rows[r]!) / Math.max(1e-9, bottom - top))} - 2px)`,
            }}
            {...stop}
            onClick={(event) => {
              event.stopPropagation();
              pickLine('row', r);
            }}
          />
        ))}
        {rows.map((y, line) => (
          <button
            key={`add-${line}`}
            type="button"
            data-table-add-row={line}
            aria-label="Zeile hier einfügen"
            title="Zeile hier einfügen"
            className="absolute left-1/2 flex size-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-(--edit-color) text-white opacity-0 group-hover/rows:opacity-100 focus-visible:opacity-100"
            style={{ top: pct((y - top) / Math.max(1e-9, bottom - top)) }}
            {...stop}
            onClick={(event) => {
              event.stopPropagation();
              insert('row', line);
            }}
          >
            <Icon name="add" size={12} />
          </button>
        ))}
      </div>
      {/* The inner lines, dragged. */}
      {cols.slice(1, -1).map((x, i) => (
        <div
          key={`col-line-${i + 1}`}
          data-table-column-line={i + 1}
          aria-hidden
          className="pointer-events-auto absolute w-2 -translate-x-1/2 cursor-col-resize"
          style={{ left: pct(x), top: pct(top), height: pct(bottom - top) }}
          {...stop}
          onPointerDown={onDown('column', i + 1)}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
        />
      ))}
      {rows.slice(1, -1).map((y, i) => (
        <div
          key={`row-line-${i + 1}`}
          data-table-row-line={i + 1}
          aria-hidden
          className="pointer-events-auto absolute h-2 -translate-y-1/2 cursor-row-resize"
          style={{ top: pct(y), left: pct(left), width: pct(right - left) }}
          {...stop}
          onPointerDown={onDown('row', i + 1)}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
        />
      ))}
      {dragging && (
        <span
          aria-hidden
          className="absolute bg-(--edit-color)"
          style={
            dragging.axis === 'column'
              ? { left: pct(dragging.at), top: pct(top), height: pct(bottom - top), width: 1 }
              : { top: pct(dragging.at), left: pct(left), width: pct(right - left), height: 1 }
          }
        />
      )}
    </div>
  );
}
