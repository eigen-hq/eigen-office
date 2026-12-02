import type {
  AddTableOperation,
  DeleteTableLineOperation,
  ElementPaint,
  InsertTableLineOperation,
  LiveTextStyle,
  MergeTableCellsOperation,
  PaintedParagraph,
  SetTableCellsOperation,
  SetTableHeaderOperation,
  SetTableSizesOperation,
  SetTableStyleOperation,
  SplitTableCellOperation,
  TableCell,
  TableLine,
  TableLook,
  TableOptions,
} from './editing';
import {
  NO_TABLE_OPTIONS,
  tableLookAt,
  tableOptionFlags,
  tableOptionsOf,
  tablePlaceOf,
  type TablePlace,
} from './table-design';
import {
  freshSpans,
  tableLineSides,
  tableOwners,
  tableWithGridLine,
  tableWithMerged,
  tableWithoutGridLine,
  tableWithSplitCell,
  type TableAxis,
  type TableSpan,
} from './table-grid';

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

/** A table drawn with merged cells. */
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
  line
    ? {
        width: Math.round(line.width * 1000) / 1000,
        color: line.color.toLowerCase(),
        ...(line.dash && { dash: line.dash }),
      }
    : null;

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
  const table: TablePaint = {
    ...(op.header && { header: true as const }),
    columns: tableShares(Array<number>(op.cols).fill(1)),
    rows,
  };
  return op.design
    ? tableWithStyle(table, {
        type: 'setTableStyle',
        elementId: op.elementId,
        options: { ...NO_TABLE_OPTIONS, header: op.header },
        design: op.design,
      })
    : table;
}

const copyRows = (table: TablePaint): TablePaint['rows'] =>
  table.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({ ...cell, border: { ...cell.border } })),
  }));

const cellsById = (rows: TablePaint['rows']): Map<string, TableCell> =>
  new Map(rows.flatMap((row) => row.cells.flatMap((cell) => (cell.id ? [[cell.id, cell]] : []))));

/** `setTableCells` on a drawing: what it changes, as the file reads back. */
export function tableWithCells(table: TablePaint, op: SetTableCellsOperation): TablePaint {
  const rows = copyRows(table);
  const picked = new Set(op.cellIds);
  for (const cell of rows.flatMap((row) => row.cells)) {
    if (!cell.id || !picked.has(cell.id)) continue;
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
  if (op.lines) {
    const spans = tableSpansOf(table);
    if (spans) {
      const border = op.lines.which === 'none' ? null : tableBorderOf(op.lines.line);
      const cells = cellsById(rows);
      const sides = tableLineSides(
        spans,
        picked,
        op.lines.which,
        rows.length,
        table.columns.length,
      );
      for (const [id, each] of sides) {
        const cell = cells.get(id)!;
        for (const side of each) cell.border[side] = border;
      }
      collapseTableBorders(rows);
    }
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

// ── Rows, columns, merged cells, designs ─────────────────────────────────

/** A drawing's cells as places of its grid; `null` where one has no id. */
export function tableSpansOf(table: TablePaint): TableSpan[] | null {
  const spans: TableSpan[] = [];
  for (const [row, line] of table.rows.entries())
    for (const cell of line.cells) {
      if (!cell.id) return null;
      spans.push({ id: cell.id, row, col: cell.col, rows: cell.rows, cols: cell.cols });
    }
  return spans;
}

/**
 * A drawing laid out anew: its cells (`cells`, by id) where `spans` place them, the rows' and
 * columns' shares given (left out: as they are).
 */
function relaid(
  table: TablePaint,
  spans: readonly TableSpan[],
  cells: ReadonlyMap<string, TableCell>,
  heights?: readonly number[],
  columns?: readonly number[],
): TablePaint {
  const rows: TablePaint['rows'] = (heights ?? table.rows.map((row) => row.height)).map(
    (height) => ({ height, cells: [] }),
  );
  for (const span of [...spans].sort((a, b) => a.row - b.row || a.col - b.col))
    rows[span.row]?.cells.push({
      ...cells.get(span.id)!,
      col: span.col,
      cols: span.cols,
      rows: span.rows,
    });
  collapseTableBorders(rows);
  if (!columns) return { ...table, rows };
  const { minWidths: _minWidths, ...rest } = table;
  return { ...rest, columns: [...columns], rows };
}

/** Each cell's place in its table's design under `options`. */
export function tablePlaces(
  spans: readonly TableSpan[],
  rows: number,
  cols: number,
  options: TableOptions,
): Map<string, TablePlace> {
  return new Map(
    spans.map((span) => [span.id, tablePlaceOf(span.row, span.col, rows - 1, cols - 1, options)]),
  );
}

/**
 * The cells whose place changed (`after` against `before`; a new cell's against the place of
 * the cell it looks like, `like`): those that take their new place's look.
 */
export function tableReplaced(
  before: ReadonlyMap<string, TablePlace>,
  after: ReadonlyMap<string, TablePlace>,
  like: ReadonlyMap<string, string> = new Map(),
): string[] {
  return [...after]
    .filter(([id, place]) => (before.get(id) ?? before.get(like.get(id) ?? '')) !== place)
    .map(([id]) => id);
}

/** A cell (a copy, changed) in a look of a design and its line on every side. */
function bake(cell: TableCell, look: TableLook, line: TableLine | null): void {
  delete cell.area;
  const border = tableBorderOf(line);
  cell.border = { top: border, right: border, bottom: border, left: border };
  cell.live = {
    ...cell.live,
    fill: look.fill,
    paragraphs: cell.live.paragraphs.map((paragraph) =>
      restyled(paragraph, { bold: look.bold, color: look.color }),
    ),
  };
}

/** `setTableStyle` on a drawing. */
export function tableWithStyle(table: TablePaint, op: SetTableStyleOperation): TablePaint {
  const rows = copyRows(table);
  const design = op.design ?? table.design;
  const spans = tableSpansOf(table);
  if (design && spans) {
    const after = tablePlaces(spans, rows.length, table.columns.length, op.options);
    const before = tablePlaces(spans, rows.length, table.columns.length, tableOptionsOf(table));
    const cells = cellsById(rows);
    for (const [id, place] of after)
      if ((op.design && !op.changedOnly) || before.get(id) !== place)
        bake(cells.get(id)!, tableLookAt(design, place), design.line);
    collapseTableBorders(rows);
  }
  const {
    header: _header,
    lastRow: _lastRow,
    bandRows: _bandRows,
    firstColumn: _firstColumn,
    lastColumn: _lastColumn,
    bandColumns: _bandColumns,
    design: _design,
    ...rest
  } = table;
  return { ...rest, ...tableOptionFlags(op.options), ...(design && { design }), rows };
}

/** After rows or cells changed in a table of a design: cells whose place changed take its look. */
function restyledAfter(
  before: TablePaint,
  after: TablePaint,
  spansBefore: readonly TableSpan[],
  spansAfter: readonly TableSpan[],
  like?: ReadonlyMap<string, string>,
): TablePaint {
  const design = before.design;
  if (!design) return after;
  const options = tableOptionsOf(before);
  const was = tablePlaces(spansBefore, before.rows.length, before.columns.length, options);
  const now = tablePlaces(spansAfter, after.rows.length, after.columns.length, options);
  const ids = tableReplaced(was, now, like);
  if (ids.length === 0) return after;
  const rows = copyRows(after);
  const cells = cellsById(rows);
  for (const id of ids) bake(cells.get(id)!, tableLookAt(design, now.get(id)!), design.line);
  collapseTableBorders(rows);
  return { ...after, rows };
}

/** An empty cell looking like `cell` (its first paragraph's look, no text). */
const emptyLike = (cell: TableCell, id: string): TableCell => ({
  ...cell,
  id,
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

/**
 * The line of a table an operation on a cell's row (column) means: a merged cell's first, or its
 * last for one added after it.
 */
export const tableLineOf = (span: TableSpan, axis: TableAxis, side: 'before' | 'after'): number =>
  axis === 'row'
    ? side === 'before'
      ? span.row
      : span.row + span.rows - 1
    : side === 'before'
      ? span.col
      : span.col + span.cols - 1;

/**
 * `insertTableLine` on a drawing (cells spanning the place it goes spanning it too); `null`
 * where it does not apply (no such cell, too few ids).
 */
export function tableWithLine(table: TablePaint, op: InsertTableLineOperation): TablePaint | null {
  const spans = tableSpansOf(table);
  const span = spans?.find((one) => one.id === op.cellId);
  if (!spans || !span) return null;
  const rows = copyRows(table);
  const cells = cellsById(rows);
  const byRow = op.axis === 'row';
  const [count, lines] = byRow
    ? [table.columns.length, rows.length]
    : [rows.length, table.columns.length];
  const line = tableLineOf(span, op.axis, op.side);
  const look = byRow ? lookRow(line, op, !!table.header, rows.length) : line;
  const grid = tableWithGridLine(spans, op.axis, line, op.side, look, count, lines);
  if (op.cellIds.length < grid.fresh.length) return null;
  const fresh = freshSpans(op.axis, grid.at, grid.fresh, op.cellIds);
  for (const one of fresh) cells.set(one.span.id, emptyLike(cells.get(one.like)!, one.span.id));
  const sizes = byRow ? table.rows.map((row) => row.height) : [...table.columns];
  sizes.splice(grid.at, 0, sizes[line]!);
  const after = [...grid.spans, ...fresh.map((one) => one.span)];
  const out = relaid(
    table,
    after,
    cells,
    byRow ? tableShares(sizes) : undefined,
    byRow ? undefined : tableShares(sizes),
  );
  return restyledAfter(
    table,
    out,
    spans,
    after,
    new Map(fresh.map((one) => [one.span.id, one.like])),
  );
}

/**
 * `deleteTableLine` on a drawing: the row (column) the cell starts in, merged cells over it one
 * shorter; `null` where it does not apply (the last one, no such cell). The header row deleted
 * from a table of no design takes the header away.
 */
export function tableWithoutLine(
  table: TablePaint,
  op: DeleteTableLineOperation,
): TablePaint | null {
  const spans = tableSpansOf(table);
  const span = spans?.find((one) => one.id === op.cellId);
  if (!spans || !span) return null;
  const byRow = op.axis === 'row';
  const lines = byRow ? table.rows.length : table.columns.length;
  if (lines < 2) return null;
  const line = byRow ? span.row : span.col;
  const { spans: kept, gone } = tableWithoutGridLine(spans, op.axis, line);
  const rows = copyRows(table);
  const cells = cellsById(rows);
  // A line along the edge the line gave way to: its neighbour's now.
  const owners = tableOwners(spans, table.rows.length, table.columns.length);
  const goneIds = new Set(gone.map((one) => one.id));
  const last = line === lines - 1;
  const side: Side = byRow ? (last ? 'bottom' : 'top') : last ? 'right' : 'left';
  for (const one of kept) {
    const start = byRow ? one.row : one.col;
    const end = start + (byRow ? one.rows : one.cols);
    if (last ? end !== line : start !== line) continue;
    const cell = cells.get(one.id)!;
    const [from, to] = byRow ? [one.col, one.col + one.cols] : [one.row, one.row + one.rows];
    for (let i = from; i < to && !cell.border[side]; i += 1) {
      const source = byRow ? owners[line]?.[i] : owners[i]?.[line];
      const was = source && goneIds.has(source.id) ? cells.get(source.id)!.border[side] : null;
      if (was) cell.border[side] = was;
    }
  }
  const sizes = byRow ? table.rows.map((row) => row.height) : [...table.columns];
  sizes.splice(line, 1);
  let out = relaid(
    table,
    kept,
    cells,
    byRow ? tableShares(sizes) : undefined,
    byRow ? undefined : tableShares(sizes),
  );
  if (byRow && line === 0 && table.header && !table.design) {
    const { header: _header, ...rest } = out;
    out = rest;
  }
  return restyledAfter(table, out, spans, kept);
}

/** The paragraphs hold text: more than one, or one not empty (Impress's `Cell::hasText`). */
export const tableCellHasText = (paragraphs: readonly PaintedParagraph[]): boolean =>
  paragraphs.length > 1 || (paragraphs[0]?.runs.some((run) => run.text.length > 0) ?? false);

/**
 * `mergeTableCells` on a drawing: the others' text after the cell's (Impress's
 * `Cell::mergeContent`); `null` where it does not apply (a cell cut, no such cell).
 */
export function tableWithMerge(table: TablePaint, op: MergeTableCellsOperation): TablePaint | null {
  const spans = tableSpansOf(table);
  const merged = spans && tableWithMerged(spans, op.cellId, op.rows, op.cols);
  if (!spans || !merged) return null;
  const rows = copyRows(table);
  const cells = cellsById(rows);
  const owner = cells.get(op.cellId)!;
  const span = spans.find((one) => one.id === op.cellId)!;
  let paragraphs = owner.live.paragraphs;
  let typable = owner.typable;
  for (const one of merged.gone) {
    const cell = cells.get(one.id)!;
    if (!tableCellHasText(cell.live.paragraphs)) continue;
    paragraphs = tableCellHasText(paragraphs)
      ? [...paragraphs, ...cell.live.paragraphs]
      : cell.live.paragraphs;
    if (!cell.typable) typable = undefined;
  }
  // Its right and bottom edge: the line of the cells that had them.
  const owners = tableOwners(spans, rows.length, table.columns.length);
  const right = owners[span.row]?.[span.col + op.cols - 1];
  const bottom = owners[span.row + op.rows - 1]?.[span.col];
  owner.border = {
    ...owner.border,
    right: right ? cells.get(right.id)!.border.right : owner.border.right,
    bottom: bottom ? cells.get(bottom.id)!.border.bottom : owner.border.bottom,
  };
  const { typable: _typable, ...rest } = owner;
  cells.set(op.cellId, {
    ...rest,
    ...(typable && { typable }),
    live: { ...owner.live, paragraphs },
  });
  return relaid(table, merged.spans, cells);
}

/** `splitTableCell` on a drawing; `null` where it does not apply (no such cell, ids amiss). */
export function tableWithSplit(table: TablePaint, op: SplitTableCellOperation): TablePaint | null {
  const spans = tableSpansOf(table);
  const split = spans && tableWithSplitCell(spans, op.cellId, op.rows, op.cols, op.cellIds);
  if (!spans || !split) return null;
  const rows = copyRows(table);
  const cells = cellsById(rows);
  for (const one of split.fresh)
    cells.set(one.span.id, emptyLike(cells.get(one.like)!, one.span.id));
  const heights = table.rows.map((row) => row.height);
  const columns = [...table.columns];
  for (const { axis, line, pieces } of split.splits) {
    const sizes = axis === 'row' ? heights : columns;
    sizes.splice(line, 1, ...Array<number>(pieces).fill(sizes[line]! / pieces));
  }
  const out = relaid(
    table,
    split.spans,
    cells,
    split.splits.some((one) => one.axis === 'row') ? tableShares(heights) : undefined,
    split.splits.some((one) => one.axis === 'column') ? tableShares(columns) : undefined,
  );
  return restyledAfter(
    table,
    out,
    spans,
    split.spans,
    new Map(split.fresh.map((one) => [one.span.id, one.like])),
  );
}

/** `setTableSizes` on a drawing; `null` where the table has other rows or columns meanwhile. */
export function tableWithSizes(table: TablePaint, op: SetTableSizesOperation): TablePaint | null {
  if (op.columns && op.columns.length !== table.columns.length) return null;
  if (op.rows && op.rows.length !== table.rows.length) return null;
  const heights = op.rows && tableShares(op.rows);
  const rows = heights ? table.rows.map((row, r) => ({ ...row, height: heights[r]! })) : table.rows;
  if (!op.columns) return { ...table, rows };
  const { minWidths: _minWidths, ...rest } = table;
  return { ...rest, columns: tableShares(op.columns), rows };
}
