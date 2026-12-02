import type { Point, Rect, TablePaint } from '@slider/shared';

type Cell = TablePaint['rows'][number]['cells'][number];

/** A cell where it lies in the table's grid: its first row and column, and how far it spans. */
export interface PlacedCell {
  cell: Cell;
  row: number;
}

/** Every cell with its row, row by row – the order ⇥ steps them in. */
export const placedCells = (table: TablePaint): PlacedCell[] =>
  table.rows.flatMap((one, row) => one.cells.map((cell) => ({ cell, row })));

const sum = (shares: readonly number[], from: number, count: number) =>
  shares.slice(from, from + count).reduce((a, b) => a + b, 0);

/**
 * A cell's box on the slide (fractions of the page, as `bbox`): the table's box shared out by
 * its columns' and rows' shares – as `TableView` lays it out while no row's text outgrows it.
 */
export function cellBox(bbox: Rect, table: TablePaint, placed: PlacedCell): Rect {
  const rows = table.rows.map((row) => row.height);
  const { cell, row } = placed;
  return {
    x: bbox.x + bbox.w * sum(table.columns, 0, cell.col),
    y: bbox.y + bbox.h * sum(rows, 0, row),
    w: bbox.w * sum(table.columns, cell.col, cell.cols),
    h: bbox.h * sum(rows, row, cell.rows),
  };
}

/** The cell at a row and column, the one spanning over it when merged. */
export function cellOver(table: TablePaint, row: number, col: number): PlacedCell | null {
  return (
    placedCells(table).find(
      ({ cell, row: from }) =>
        row >= from && row < from + cell.rows && col >= cell.col && col < cell.col + cell.cols,
    ) ?? null
  );
}

/** The cell under a point of the slide (fractions of the page), if the point is on the table. */
export function cellAt(bbox: Rect, table: TablePaint, point: Point): PlacedCell | null {
  const across = (point.x - bbox.x) / Math.max(1e-9, bbox.w);
  const down = (point.y - bbox.y) / Math.max(1e-9, bbox.h);
  if (across < 0 || across > 1 || down < 0 || down > 1) return null;
  const indexOf = (shares: readonly number[], at: number) => {
    let reached = 0;
    for (const [index, share] of shares.entries()) {
      reached += share;
      if (at <= reached) return index;
    }
    return shares.length - 1;
  };
  return cellOver(
    table,
    indexOf(
      table.rows.map((row) => row.height),
      down,
    ),
    indexOf(table.columns, across),
  );
}

export const placedCellOf = (table: TablePaint, cellId: string): PlacedCell | null =>
  placedCells(table).find(({ cell }) => cell.id === cellId) ?? null;

/**
 * Where typing goes from a cell: ⇥ / ⇧⇥ (next, previous), or an arrow off its text's edge (← and
 * → step as ⇧⇥ and ⇥ do).
 */
export type CellWay = 'next' | 'previous' | 'up' | 'down' | 'left' | 'right';

/**
 * The typable cell typing goes on in, from a cell a way: the next or previous one row by row,
 * the one above or below in its column. `null`: none there (⇥ in the last cell adds a row).
 */
export function cellToward(table: TablePaint, cellId: string, way: CellWay): PlacedCell | null {
  const placed = placedCellOf(table, cellId);
  if (!placed) return null;
  if (way === 'up' || way === 'down') {
    const row = way === 'up' ? placed.row - 1 : placed.row + placed.cell.rows;
    const over = row >= 0 && row < table.rows.length ? cellOver(table, row, placed.cell.col) : null;
    return over?.cell.typable ? over : null;
  }
  const typable = placedCells(table).filter(({ cell }) => cell.typable && cell.id);
  const at = typable.findIndex(({ cell }) => cell.id === cellId);
  return typable[way === 'next' || way === 'right' ? at + 1 : at - 1] ?? null;
}

/** The cells of the rectangle two cells span (⇧-click), row by row. */
export function cellsBetween(table: TablePaint, from: string, to: string): string[] {
  const a = placedCellOf(table, from);
  const b = placedCellOf(table, to);
  if (!a || !b) return [from];
  const top = Math.min(a.row, b.row);
  const bottom = Math.max(a.row + a.cell.rows, b.row + b.cell.rows);
  const left = Math.min(a.cell.col, b.cell.col);
  const right = Math.max(a.cell.col + a.cell.cols, b.cell.col + b.cell.cols);
  return placedCells(table)
    .filter(
      ({ cell, row }) =>
        row < bottom && row + cell.rows > top && cell.col < right && cell.col + cell.cols > left,
    )
    .flatMap(({ cell }) => (cell.id ? [cell.id] : []));
}

/** The first cell typing can go in. */
export const firstTypable = (table: TablePaint): string | null =>
  placedCells(table).find(({ cell }) => cell.typable && cell.id)?.cell.id ?? null;

type Border = Cell['border']['top'];

/**
 * The lines the picked cells show, each edge once drawn by either cell beside it (one of two
 * meeting lines is left out, `collapseTableBorders`): `none` drawn, `all` of them, else `outer`
 * – and the look of the first one drawn.
 */
export function cellLines(
  table: TablePaint,
  cells: readonly PlacedCell[],
): { lines: 'all' | 'outer' | 'none'; first: NonNullable<Border> | null } {
  const across = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  const edges: Border[] = [];
  for (const { cell, row } of cells) {
    const beside = {
      top: row > 0 ? cellOver(table, row - 1, cell.col) : null,
      bottom: cellOver(table, row + cell.rows, cell.col),
      left: cell.col > 0 ? cellOver(table, row, cell.col - 1) : null,
      right: cellOver(table, row, cell.col + cell.cols),
    };
    for (const side of ['top', 'right', 'bottom', 'left'] as const)
      edges.push(cell.border[side] ?? beside[side]?.cell.border[across[side]] ?? null);
  }
  const first = edges.find((edge) => edge !== null) ?? null;
  const lines = !first ? 'none' : edges.every((edge) => edge !== null) ? 'all' : 'outer';
  return { lines, first };
}
