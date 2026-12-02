import type { TableLinesWhich } from './editing';

/*
 * A table's cells as places in its grid (`TableSpan`: a cell's first row and column and how far
 * it spans) – the one reckoning of rows and columns added, deleted and split, cells merged and
 * split, and which lines a pick of cells sets, shared by the odp package's writer (its
 * `table:table-cell`s and covered cells) and the editor's drawing (`TablePaint`), so both come
 * out alike with merged cells as without.
 */

export interface TableSpan {
  id: string;
  row: number;
  col: number;
  rows: number;
  cols: number;
}

export type TableAxis = 'row' | 'column';
type Side = 'top' | 'right' | 'bottom' | 'left';

const startOf = (span: TableSpan, axis: TableAxis) => (axis === 'row' ? span.row : span.col);
const sizeOf = (span: TableSpan, axis: TableAxis) => (axis === 'row' ? span.rows : span.cols);
const across = (axis: TableAxis): TableAxis => (axis === 'row' ? 'column' : 'row');

function moved(span: TableSpan, axis: TableAxis, start: number, size: number): TableSpan {
  return axis === 'row' ? { ...span, row: start, rows: size } : { ...span, col: start, cols: size };
}

/** Which cell lies over each place: `[row][col]`, `undefined` where none does. */
export function tableOwners(
  spans: readonly TableSpan[],
  rows: number,
  cols: number,
): (TableSpan | undefined)[][] {
  const owners = Array.from({ length: rows }, () => Array<TableSpan | undefined>(cols));
  for (const span of spans)
    for (let r = span.row; r < Math.min(rows, span.row + span.rows); r += 1)
      for (let c = span.col; c < Math.min(cols, span.col + span.cols); c += 1) owners[r]![c] = span;
  return owners;
}

/** A new cell of an operation: where it lies and the cell it looks like. */
export interface FreshCell {
  span: TableSpan;
  like: string;
}

/** A new cell of a new line: like cell `like`, from place `at` across, `size` places wide (high). */
export interface GridLineCell {
  like: string;
  at: number;
  size: number;
}

/**
 * A new row (column) beside line `line` (`side`), as `insertTableLine` adds it: cells spanning
 * over the place it goes span it too; beside the others a new cell each, as wide (high) as the
 * cell of line `look` it looks like. `count`: the lines across.
 */
export function tableWithGridLine(
  spans: readonly TableSpan[],
  axis: TableAxis,
  line: number,
  side: 'before' | 'after',
  look: number,
  count: number,
  lines: number,
): { spans: TableSpan[]; fresh: GridLineCell[]; at: number } {
  const at = side === 'before' ? line : line + 1;
  const other = across(axis);
  const crossing = (span: TableSpan) =>
    startOf(span, axis) < at && startOf(span, axis) + sizeOf(span, axis) > at;
  const out = spans.map((span) =>
    crossing(span)
      ? moved(span, axis, startOf(span, axis), sizeOf(span, axis) + 1)
      : startOf(span, axis) >= at
        ? moved(span, axis, startOf(span, axis) + 1, sizeOf(span, axis))
        : span,
  );
  // Places of the new line a crossing cell covers.
  const covered = new Set<number>();
  for (const span of spans)
    if (crossing(span))
      for (let i = startOf(span, other); i < startOf(span, other) + sizeOf(span, other); i += 1)
        covered.add(i);
  const sources = new Map<string, TableSpan>();
  const owners = axis === 'row' ? tableOwners(spans, lines, count) : null;
  const ownersT = axis === 'column' ? tableOwners(spans, count, lines) : null;
  for (let i = 0; i < count; i += 1) {
    if (covered.has(i)) continue;
    const source = owners ? owners[look]?.[i] : ownersT?.[i]?.[look];
    if (source && !sources.has(source.id)) sources.set(source.id, source);
  }
  const fresh = [...sources.values()]
    .sort((a, b) => startOf(a, other) - startOf(b, other))
    .map((source) => ({
      like: source.id,
      at: startOf(source, other),
      size: sizeOf(source, other),
    }));
  return { spans: out, fresh, at };
}

/** The new cells of {@link tableWithGridLine} as spans, named `ids` in turn. */
export function freshSpans(
  axis: TableAxis,
  at: number,
  fresh: readonly GridLineCell[],
  ids: readonly string[],
): FreshCell[] {
  return fresh.map((one, i) => ({
    like: one.like,
    span:
      axis === 'row'
        ? { id: ids[i]!, row: at, col: one.at, rows: 1, cols: one.size }
        : { id: ids[i]!, row: one.at, col: at, rows: one.size, cols: 1 },
  }));
}

/**
 * Row (column) `line` deleted: cells only in it go (`gone`), cells spanning it span one less –
 * one starting in it now starts where the next began, keeping its text.
 */
export function tableWithoutGridLine(
  spans: readonly TableSpan[],
  axis: TableAxis,
  line: number,
): { spans: TableSpan[]; gone: TableSpan[] } {
  const gone: TableSpan[] = [];
  const out: TableSpan[] = [];
  for (const span of spans) {
    const start = startOf(span, axis);
    const size = sizeOf(span, axis);
    if (start === line && size === 1) gone.push(span);
    else if (start <= line && start + size > line) out.push(moved(span, axis, start, size - 1));
    else if (start > line) out.push(moved(span, axis, start - 1, size));
    else out.push(span);
  }
  return { spans: out, gone };
}

/** Row (column) `line` split into `pieces` lines, every cell over it spanning them all. */
export function tableWithSplitLine(
  spans: readonly TableSpan[],
  axis: TableAxis,
  line: number,
  pieces: number,
): TableSpan[] {
  const more = pieces - 1;
  return spans.map((span) => {
    const start = startOf(span, axis);
    const size = sizeOf(span, axis);
    if (start <= line && start + size > line) return moved(span, axis, start, size + more);
    if (start > line) return moved(span, axis, start + more, size);
    return span;
  });
}

/**
 * Cells merged (`mergeTableCells`): the cell `id` at the rectangle's top left spanning it, the
 * others in it (`gone`, row by row) going – `null` where the rectangle cuts a cell or does not
 * start at that cell.
 */
export function tableWithMerged(
  spans: readonly TableSpan[],
  id: string,
  rows: number,
  cols: number,
): { spans: TableSpan[]; gone: TableSpan[] } | null {
  const owner = spans.find((span) => span.id === id);
  if (!owner || (rows === owner.rows && cols === owner.cols)) return null;
  const inside = (span: TableSpan) =>
    span.row >= owner.row &&
    span.col >= owner.col &&
    span.row + span.rows <= owner.row + rows &&
    span.col + span.cols <= owner.col + cols;
  const meets = (span: TableSpan) =>
    span.row < owner.row + rows &&
    span.row + span.rows > owner.row &&
    span.col < owner.col + cols &&
    span.col + span.cols > owner.col;
  if (spans.some((span) => meets(span) && !inside(span))) return null;
  const gone = spans
    .filter((span) => span !== owner && inside(span))
    .sort((a, b) => a.row - b.row || a.col - b.col);
  return {
    spans: spans
      .filter((span) => span === owner || !inside(span))
      .map((span) => (span === owner ? { ...span, rows, cols } : span)),
    gone,
  };
}

/** `size` places shared out into `parts` runs as even as can be, the longer ones first. */
const runs = (size: number, parts: number): number[] =>
  Array.from({ length: parts }, (_, i) => Math.floor(size / parts) + (i < size % parts ? 1 : 0));

/** How a split shares a line out: line `line` (the table's, before the split) into `pieces`. */
export interface LineSplit {
  axis: TableAxis;
  line: number;
  pieces: number;
}

/**
 * Cell `id` split into `rows` × `cols` (`splitTableCell`): lines it spans fewer of than asked
 * are split first (`splits`, each into as many as it takes – every cell over them spanning them
 * all), then its places shared out, the new cells (`fresh`, row by row) named `ids`. `null`:
 * no such cell, or not as many ids as new cells.
 */
export function tableWithSplitCell(
  spans: readonly TableSpan[],
  id: string,
  rows: number,
  cols: number,
  ids: readonly string[],
): { spans: TableSpan[]; fresh: FreshCell[]; splits: LineSplit[] } | null {
  let out = [...spans];
  const target = out.find((span) => span.id === id);
  if (!target || rows * cols - 1 !== ids.length || rows * cols < 2) return null;
  const splits: LineSplit[] = [];
  for (const axis of ['row', 'column'] as const) {
    const wanted = axis === 'row' ? rows : cols;
    const now = out.find((span) => span.id === id)!;
    const size = sizeOf(now, axis);
    if (wanted <= size) continue;
    const pieces = runs(wanted, size);
    // From the last line back: the lines before keep their places.
    for (let i = size - 1; i >= 0; i -= 1) {
      if (pieces[i]! < 2) continue;
      const line = startOf(now, axis) + i;
      splits.push({ axis, line, pieces: pieces[i]! });
      out = tableWithSplitLine(out, axis, line, pieces[i]!);
    }
  }
  const cell = out.find((span) => span.id === id)!;
  const down = runs(cell.rows, rows);
  const along = runs(cell.cols, cols);
  const fresh: FreshCell[] = [];
  let r = cell.row;
  let n = 0;
  for (const [a, high] of down.entries()) {
    let c = cell.col;
    for (const [b, wide] of along.entries()) {
      if (a > 0 || b > 0)
        fresh.push({ like: id, span: { id: ids[n++]!, row: r, col: c, rows: high, cols: wide } });
      c += wide;
    }
    r += high;
  }
  out = out.map((span) => (span.id === id ? { ...span, rows: down[0]!, cols: along[0]! } : span));
  return { spans: [...out, ...fresh.map((one) => one.span)], fresh, splits };
}

const FACING: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/**
 * The sides a line pick sets (`setTableCells` `lines`): each picked cell's sides `which` names,
 * outer ones by the rectangle round the picked cells – with the side of each cell across from
 * it, so the line between two cells is one. Cell ids with the sides of each.
 */
export function tableLineSides(
  spans: readonly TableSpan[],
  picked: ReadonlySet<string>,
  which: TableLinesWhich,
  rows: number,
  cols: number,
): Map<string, Set<Side>> {
  const mine = spans.filter((span) => picked.has(span.id));
  const out = new Map<string, Set<Side>>();
  if (mine.length === 0) return out;
  const owners = tableOwners(spans, rows, cols);
  const top = Math.min(...mine.map((span) => span.row));
  const bottom = Math.max(...mine.map((span) => span.row + span.rows));
  const left = Math.min(...mine.map((span) => span.col));
  const right = Math.max(...mine.map((span) => span.col + span.cols));
  const add = (id: string, side: Side) => {
    const sides = out.get(id) ?? new Set<Side>();
    sides.add(side);
    out.set(id, sides);
  };
  for (const span of mine) {
    const outer: Record<Side, boolean> = {
      top: span.row === top,
      bottom: span.row + span.rows === bottom,
      left: span.col === left,
      right: span.col + span.cols === right,
    };
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const vertical = side === 'left' || side === 'right';
      const wanted =
        which === 'all' ||
        which === 'none' ||
        (which === 'outer' && outer[side]) ||
        (which === 'inner' && !outer[side]) ||
        (which === 'innerH' && !vertical && !outer[side]) ||
        (which === 'innerV' && vertical && !outer[side]) ||
        (which === side && outer[side]);
      if (!wanted) continue;
      add(span.id, side);
      // The cells across that side.
      const places: [number, number][] = [];
      if (side === 'top' || side === 'bottom') {
        const r = side === 'top' ? span.row - 1 : span.row + span.rows;
        for (let c = span.col; c < span.col + span.cols; c += 1) places.push([r, c]);
      } else {
        const c = side === 'left' ? span.col - 1 : span.col + span.cols;
        for (let r = span.row; r < span.row + span.rows; r += 1) places.push([r, c]);
      }
      for (const [r, c] of places) {
        const next = owners[r]?.[c];
        if (next) add(next.id, FACING[side]);
      }
    }
  }
  return out;
}
