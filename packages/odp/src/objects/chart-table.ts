import { paragraphText } from '../text';
import { attr, childrenOf, tagOf, type XmlNode } from '../xml';

/*
 * A chart's own data: the `table:table` inside its `chart:chart` (LibreOffice's „local-table“),
 * read as a grid, and the cell range addresses its series point into
 * (`local-table.$B$2:.$B$5`).
 */

/** One cell: its number (a float, percentage or currency) and its text. */
export type ChartCell = { value: number | null; text: string };

/** At most this many rows and columns are read – what a chart can show, and no more. */
const MAX_ROWS = 2000;
const MAX_COLUMNS = 128;

/** The table's rows, header rows first, each cell spread over the columns it repeats into. */
export function readChartTable(table: XmlNode): ChartCell[][] {
  const rows: ChartCell[][] = [];
  const visit = (node: XmlNode) => {
    for (const child of childrenOf(node)) {
      if (rows.length >= MAX_ROWS) return;
      const tag = tagOf(child);
      if (tag === 'table:table-row') {
        const row = readRow(child);
        const repeated = count(attr(child, 'table:number-rows-repeated'));
        for (let i = 0; i < repeated && rows.length < MAX_ROWS; i++) rows.push(row);
      } else if (
        tag === 'table:table-header-rows' ||
        tag === 'table:table-rows' ||
        tag === 'table:table-row-group'
      ) {
        visit(child);
      }
    }
  };
  visit(table);
  return rows;
}

function readRow(row: XmlNode): ChartCell[] {
  const cells: ChartCell[] = [];
  for (const child of childrenOf(row)) {
    const tag = tagOf(child);
    if (tag !== 'table:table-cell' && tag !== 'table:covered-table-cell') continue;
    const cell = readCell(child);
    const repeated = count(attr(child, 'table:number-columns-repeated'));
    for (let i = 0; i < repeated && cells.length < MAX_COLUMNS; i++) cells.push(cell);
    if (cells.length >= MAX_COLUMNS) break;
  }
  return cells;
}

const NUMERIC = new Set(['float', 'percentage', 'currency']);

function readCell(cell: XmlNode): ChartCell {
  const text = childrenOf(cell)
    .filter((child) => tagOf(child) === 'text:p')
    .map(paragraphText)
    .join('\n');
  const type = attr(cell, 'office:value-type');
  const raw = attr(cell, 'office:value');
  const number = type && NUMERIC.has(type) && raw !== undefined ? Number(raw) : NaN;
  return { value: Number.isFinite(number) ? number : null, text };
}

/** A repeat count from the file: at least 1, capped. */
const count = (value: string | undefined): number =>
  Math.min(Math.max(1, Math.floor(Number(value ?? 1)) || 1), MAX_ROWS);

/** One end of a range: its 0-based column and row. */
type CellAt = { column: number; row: number };

/** `$B$2`, `b2`, … – the column letters and the 1-based row; `null` when it is none. */
function cellAt(reference: string): CellAt | null {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(reference.trim());
  if (!match) return null;
  const column = [...(match[1] as string).toUpperCase()].reduce(
    (sum, letter) => sum * 26 + (letter.charCodeAt(0) - 64),
    0,
  );
  return { column: column - 1, row: Number(match[2]) - 1 };
}

/**
 * The cells a cell range address names in the chart's table, row by row – one range or several
 * separated by spaces (`local-table.$B$2:.$B$5`, `'local-table'.$A$1`). `null` when it names
 * another table or reads as no range at all.
 */
export function cellsOf(
  rows: readonly ChartCell[][],
  tableName: string,
  address: string | undefined,
): ChartCell[] | null {
  if (!address?.trim()) return null;
  const out: ChartCell[] = [];
  for (const range of address.trim().split(/\s+/)) {
    const ends = range.split(':').map((end) => {
      const dot = end.lastIndexOf('.');
      const table =
        dot < 0
          ? ''
          : end
              .slice(0, dot)
              .replace(/^\$/, '')
              .replace(/^'(.*)'$/, '$1');
      return { table, at: cellAt(dot < 0 ? end : end.slice(dot + 1)) };
    });
    const [start, end = start] = ends;
    if (!start?.at || !end?.at || ends.length > 2) return null;
    if (start.table && start.table !== tableName) return null;
    if (end.table && end.table !== tableName) return null;
    const [top, bottom] = [Math.min(start.at.row, end.at.row), Math.max(start.at.row, end.at.row)];
    const [left, right] = [
      Math.min(start.at.column, end.at.column),
      Math.max(start.at.column, end.at.column),
    ];
    if (bottom - top > MAX_ROWS || right - left > MAX_COLUMNS) return null;
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        out.push(rows[row]?.[column] ?? { value: null, text: '' });
      }
    }
  }
  return out;
}
