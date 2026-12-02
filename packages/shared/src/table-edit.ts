import type {
  AddTableOperation,
  DeleteTableLineOperation,
  ElementPaint,
  InsertTableLineOperation,
  LiveTextStyle,
  PaintedParagraph,
  SetTableCellsOperation,
  SetTableHeaderOperation,
  TableCell,
  TableLine,
} from './editing';

/*
 * Tables as Slider makes and changes them (`addTable`, `setTableCells`, `insertTableLine`,
 * `deleteTableLine`, `setTableHeader`): the drawing the editor shows at once, the same the odp
 * package reads back from what it writes (`tablePaintOf`) – its columns' and rows' shares, the
 * cells' areas and lines collapsed as Impress collapses them.
 */

export type TablePaint = NonNullable<ElementPaint['table']>;
type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
type Border = TableCell['border'][Side];

/**
 * How much wider Impress draws a cell's line than the file says (its width read in 1/100 mm and
 * drawn as twips): a line of 1 pt as drawn is 0.02 cm in the file.
 */
export const TABLE_LINE_AS_DRAWN = 2540 / 1440;

/** The padding of a cell of Slider's tables, cm (Impress's own tables' too). */
export const TABLE_CELL_PADDING_CM = 0.1;

/** The id a cell has by its place: a new table's cells, and those of a file that has none. */
export const tableCellId = (tableId: string, row: number, col: number): string =>
  `${tableId}-c${row}-${col}`;

/** A cell of a table drawn by its id, with its row. */
export function tableCellOf(
  table: TablePaint,
  cellId: string,
): { cell: TableCell; row: number } | null {
  for (const [row, line] of table.rows.entries())
    for (const cell of line.cells) if (cell.id === cellId) return { cell, row };
  return null;
}

/** A table drawn with merged cells: its rows and columns are not added or deleted by Slider. */
export const tableHasMerged = (table: TablePaint): boolean =>
  table.rows.some((row) => row.cells.some((cell) => cell.cols > 1 || cell.rows > 1));

/** Shares of the box: as Impress stretches its columns and rows over its frame. */
export function tableShares(values: readonly (number | null)[]): number[] {
  const known = values.filter((value): value is number => value !== null && value > 0);
  const fill = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const sizes = values.map((value) =>
    value !== null && value > 0 ? value : value === 0 ? 0 : fill,
  );
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  return sizes.map((size) => Number((size / sum).toFixed(6)));
}

/** A line as drawn (`TableCell.border`), of a line Slider writes. */
export const tableBorderOf = (line: TableLine | null): Border =>
  line ? { width: Math.round(line.width * 1000) / 1000, color: line.color.toLowerCase() } : null;

/**
 * Where two cells' lines meet, one alone, as Impress collapses them (`TableLayouter::SetBorder`,
 * probed: a dotted line drawn whole over its neighbour's thin solid one): the wider, of two as
 * wide a double one, else the later cell's – the one right of or below it, Impress setting each
 * cell's lines in turn. A side that gives way to every neighbour across it is left out.
 */
export function collapseTableBorders(rows: TablePaint['rows']): void {
  const at = new Map<string, TableCell>();
  for (const [r, row] of rows.entries())
    for (const cell of row.cells)
      for (let rr = r; rr < r + cell.rows; rr += 1)
        for (let cc = cell.col; cc < cell.col + cell.cols; cc += 1) at.set(`${rr}:${cc}`, cell);
  const across = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  type Line = NonNullable<Border>;
  // Whether `own` gives way to `other` across `side` (`HasPriority`).
  const yields = (own: Line, other: Line | null | undefined, side: Side) => {
    if (!other) return false;
    if (Math.abs(other.width - own.width) > 1e-6) return other.width > own.width;
    if (!!other.double !== !!own.double) return !!other.double;
    return side === 'right' || side === 'bottom';
  };
  const gone: [TableCell, Side][] = [];
  for (const [r, row] of rows.entries())
    for (const cell of row.cells) {
      const places: Record<Side, [number, number][]> = { top: [], right: [], bottom: [], left: [] };
      for (let cc = cell.col; cc < cell.col + cell.cols; cc += 1) {
        places.top.push([r - 1, cc]);
        places.bottom.push([r + cell.rows, cc]);
      }
      for (let rr = r; rr < r + cell.rows; rr += 1) {
        places.left.push([rr, cell.col - 1]);
        places.right.push([rr, cell.col + cell.cols]);
      }
      for (const side of SIDES) {
        const own = cell.border[side];
        if (
          own &&
          places[side].every(([rr, cc]) =>
            yields(own, at.get(`${rr}:${cc}`)?.border[across[side]], side),
          )
        )
          gone.push([cell, side]);
      }
    }
  for (const [cell, side] of gone) cell.border = { ...cell.border, [side]: null };
}

/** The look of a new table's cell (`addTable`), by its row. */
export function newTableCellLook(op: AddTableOperation, row: number) {
  const head = op.header && row === 0;
  const text: LiveTextStyle = head ? { ...op.text, bold: true, color: op.headerColor } : op.text;
  return { fill: head ? op.headerFill : op.fill, text };
}

/**
 * A new table's drawing (`addTable`): its cells' empty paragraph each made by `paragraph` of the
 * text it starts with.
 */
export function newTablePaint(
  op: AddTableOperation,
  paragraph: (style: LiveTextStyle) => PaintedParagraph,
): TablePaint {
  const padding = TABLE_CELL_PADDING_CM * (72 / 2.54);
  const border = tableBorderOf(op.line);
  const rows: TablePaint['rows'] = [];
  const height = tableShares(Array<number>(op.rows).fill(1));
  for (let r = 0; r < op.rows; r += 1) {
    const look = newTableCellLook(op, r);
    const cells: TableCell[] = [];
    for (let c = 0; c < op.cols; c += 1)
      cells.push({
        id: tableCellId(op.elementId, r, c),
        typable: true,
        col: c,
        cols: 1,
        rows: 1,
        live: {
          fill: look.fill,
          stroke: null,
          padding: { top: padding, right: padding, bottom: padding, left: padding },
          verticalAlign: 'top',
          autoGrow: false,
          placeholder: false,
          paragraphs: [paragraph(look.text)],
        },
        border: { top: border, right: border, bottom: border, left: border },
      });
    rows.push({ height: height[r]!, cells });
  }
  collapseTableBorders(rows);
  return {
    ...(op.header && { header: true as const }),
    columns: tableShares(Array<number>(op.cols).fill(1)),
    rows,
  };
}

const copyRows = (table: TablePaint): TablePaint['rows'] =>
  table.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({ ...cell, border: { ...cell.border } })),
  }));

/** The cell at a place of a table without merged cells. */
const cellAt = (rows: TablePaint['rows'], r: number, c: number): TableCell | undefined =>
  rows[r]?.cells.find((cell) => cell.col === c);

const NEIGHBOUR: Record<Side, [number, number, Side]> = {
  top: [-1, 0, 'bottom'],
  bottom: [1, 0, 'top'],
  left: [0, -1, 'right'],
  right: [0, 1, 'left'],
};

/** `setTableCells` on a drawing: what it changes, as the file reads back. */
export function tableWithCells(table: TablePaint, op: SetTableCellsOperation): TablePaint {
  const rows = copyRows(table);
  const picked = new Set(op.cellIds);
  const places: [number, TableCell][] = [];
  for (const [r, row] of rows.entries())
    for (const cell of row.cells) if (cell.id && picked.has(cell.id)) places.push([r, cell]);
  for (const [, cell] of places) {
    const live = { ...cell.live };
    if (op.fill !== undefined) {
      live.fill = op.fill;
      delete cell.area;
    }
    if (op.verticalAlign) live.verticalAlign = op.verticalAlign;
    if (op.align) {
      const align = op.align;
      live.paragraphs = live.paragraphs.map((paragraph) => ({ ...paragraph, align }));
    }
    cell.live = live;
  }
  if (op.lines && !tableHasMerged(table)) {
    const { which } = op.lines;
    const border = which === 'none' ? null : tableBorderOf(op.lines.line);
    const top = Math.min(...places.map(([r]) => r));
    const bottom = Math.max(...places.map(([r]) => r));
    const left = Math.min(...places.map(([, cell]) => cell.col));
    const right = Math.max(...places.map(([, cell]) => cell.col));
    for (const [r, cell] of places)
      for (const side of SIDES) {
        const outer =
          (side === 'top' && r === top) ||
          (side === 'bottom' && r === bottom) ||
          (side === 'left' && cell.col === left) ||
          (side === 'right' && cell.col === right);
        if (which === 'outer' && !outer) continue;
        cell.border[side] = border;
        const [dr, dc, facing] = NEIGHBOUR[side];
        const next = cellAt(rows, r + dr, cell.col + dc);
        if (next) next.border[facing] = border;
      }
    collapseTableBorders(rows);
  }
  return { ...table, rows };
}

/** A run's look and the paragraph's mark set to `style` – the text as it is. */
const restyled = (
  paragraph: PaintedParagraph,
  change: Partial<Pick<LiveTextStyle, 'bold' | 'color'>>,
): PaintedParagraph => ({
  ...paragraph,
  mark: { ...paragraph.mark, ...change },
  runs: paragraph.runs.map((run) => ({ ...run, ...change })),
});

/** `setTableHeader` on a drawing (a table without a template – Slider's own). */
export function tableWithHeader(table: TablePaint, op: SetTableHeaderOperation): TablePaint {
  const rows = copyRows(table);
  const head = rows[0];
  if (head)
    head.cells = head.cells.map((cell) => {
      const { area: _area, ...rest } = cell;
      return {
        ...rest,
        live: {
          ...cell.live,
          fill: op.fill,
          paragraphs: cell.live.paragraphs.map((paragraph) =>
            restyled(paragraph, { bold: op.bold, color: op.color }),
          ),
        },
      };
    });
  const { header: _header, ...rest } = table;
  return { ...rest, ...(op.header && { header: true as const }), rows };
}

/** The place of a cell in a table without merged cells, `null` where it is not. */
function placeOf(table: TablePaint, cellId: string): { row: number; col: number } | null {
  if (tableHasMerged(table)) return null;
  const found = tableCellOf(table, cellId);
  return found ? { row: found.row, col: found.cell.col } : null;
}

/** An empty cell looking like `cell` (its first paragraph's look, no text). */
const emptyLike = (cell: TableCell, id: string, col: number): TableCell => ({
  ...cell,
  id,
  col,
  border: { ...cell.border },
  live: {
    ...cell.live,
    paragraphs: cell.live.paragraphs.slice(0, 1).map((paragraph) => ({ ...paragraph, runs: [] })),
  },
});

/**
 * The row a new row takes its look from (`insertTableLine`): the cell's – one added under the
 * header row looks like the row below it, not like the header.
 */
export const lookRow = (
  row: number,
  op: Pick<InsertTableLineOperation, 'side'>,
  header: boolean,
  rows: number,
): number => (header && row === 0 && op.side === 'after' && rows > 1 ? 1 : row);

/** `insertTableLine` on a drawing; `null` where it does not apply (merged cells, no such cell). */
export function tableWithLine(table: TablePaint, op: InsertTableLineOperation): TablePaint | null {
  const at = placeOf(table, op.cellId);
  if (!at) return null;
  const rows = copyRows(table);
  if (op.axis === 'row') {
    const source = rows[lookRow(at.row, op, !!table.header, rows.length)]!;
    if (op.cellIds.length !== source.cells.length) return null;
    const cells = source.cells.map((cell, i) => emptyLike(cell, op.cellIds[i]!, cell.col));
    const index = op.side === 'before' ? at.row : at.row + 1;
    rows.splice(index, 0, { height: source.height, cells });
    const shares = tableShares(rows.map((row) => row.height));
    collapseTableBorders(rows);
    return { ...table, rows: rows.map((row, r) => ({ ...row, height: shares[r]! })) };
  }
  if (op.cellIds.length !== rows.length || table.columns.length >= 256) return null;
  const index = op.side === 'before' ? at.col : at.col + 1;
  for (const [r, row] of rows.entries()) {
    const source = cellAt(rows, r, at.col)!;
    const cells = row.cells.map((cell) =>
      cell.col >= index ? { ...cell, col: cell.col + 1 } : cell,
    );
    cells.splice(index, 0, emptyLike(source, op.cellIds[r]!, index));
    row.cells = cells;
  }
  const columns = [...table.columns];
  columns.splice(index, 0, table.columns[at.col]!);
  collapseTableBorders(rows);
  const { minWidths: _minWidths, ...rest } = table;
  return { ...rest, columns: tableShares(columns), rows };
}

/** `deleteTableLine` on a drawing; `null` where it does not apply (the last one, merged cells). */
export function tableWithoutLine(
  table: TablePaint,
  op: DeleteTableLineOperation,
): TablePaint | null {
  const at = placeOf(table, op.cellId);
  if (!at) return null;
  const rows = copyRows(table);
  if (op.axis === 'row') {
    if (rows.length < 2) return null;
    const [gone] = rows.splice(at.row, 1);
    // A line along the edge the row gave way to: its neighbour's now.
    const next = rows[at.row] ?? rows[at.row - 1];
    const side: Side = rows[at.row] ? 'top' : 'bottom';
    for (const cell of next?.cells ?? []) {
      const was = cellAt([gone!], 0, cell.col)?.border[side];
      if (!cell.border[side] && was) cell.border[side] = was;
    }
    const shares = tableShares(rows.map((row) => row.height));
    return { ...table, rows: rows.map((row, r) => ({ ...row, height: shares[r]! })) };
  }
  if (table.columns.length < 2) return null;
  const last = at.col === table.columns.length - 1;
  for (const row of rows) {
    const gone = row.cells.find((cell) => cell.col === at.col);
    row.cells = row.cells
      .filter((cell) => cell.col !== at.col)
      .map((cell) => (cell.col > at.col ? { ...cell, col: cell.col - 1 } : cell));
    const next = row.cells.find((cell) => cell.col === (last ? at.col - 1 : at.col));
    const side: Side = last ? 'right' : 'left';
    if (next && gone && !next.border[side] && gone.border[side])
      next.border = { ...next.border, [side]: gone.border[side] };
  }
  const columns = table.columns.filter((_, c) => c !== at.col);
  const { minWidths: _minWidths, ...rest } = table;
  return { ...rest, columns: tableShares(columns), rows };
}
