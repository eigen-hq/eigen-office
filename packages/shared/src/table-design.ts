import type { TableDesign, TableLook, TableOptions } from './editing';

/*
 * A table's design („Formatvorlage“) and options („Tabellenoptionen“): which place of its
 * template each cell takes – Impress's pick, the one the odp package reads files by – and how a
 * design of Slider's looks there.
 */

/** A place of a table template (`table:first-row` …). */
export type TablePlace =
  | 'first-row'
  | 'last-row'
  | 'first-column'
  | 'last-column'
  | 'even-rows'
  | 'odd-rows'
  | 'even-columns'
  | 'odd-columns'
  | 'body';

/**
 * The places a design of Slider's has, by the key of its look: no even rows and columns – those
 * fall through to the banded columns, then the body, so banded rows and columns both show.
 */
export const TABLE_DESIGN_PLACES: Partial<
  Record<TablePlace, Exclude<keyof TableDesign, 'name' | 'line'>>
> = {
  'first-row': 'firstRow',
  'last-row': 'lastRow',
  'first-column': 'firstColumn',
  'last-column': 'lastColumn',
  'odd-rows': 'bandRows',
  'odd-columns': 'bandColumns',
  body: 'body',
};

export const NO_TABLE_OPTIONS: TableOptions = {
  header: false,
  lastRow: false,
  bandRows: false,
  firstColumn: false,
  lastColumn: false,
  bandColumns: false,
};

/**
 * The place of the cell at row `row`, column `col` (its first, of a merged cell), as Impress
 * picks it (`ApplyCellStyles`): the first or last row, else the first or last column, else the
 * banded rows, then columns (the first row or column even), else the body – each only where the
 * template `has` it.
 */
export function tablePlaceOf(
  row: number,
  col: number,
  lastRow: number,
  lastCol: number,
  options: TableOptions,
  has: (place: TablePlace) => boolean = (place) => TABLE_DESIGN_PLACES[place] !== undefined,
): TablePlace {
  const pick = (place: TablePlace) => (has(place) ? place : undefined);
  let place: TablePlace | undefined;
  if (row === 0 && options.header) place = pick('first-row');
  else if (row === lastRow && options.lastRow) place = pick('last-row');
  if (!place) {
    if (col === 0 && options.firstColumn) place = pick('first-column');
    else if (col === lastCol && options.lastColumn) place = pick('last-column');
  }
  if (!place && options.bandRows) place = pick(row % 2 === 0 ? 'even-rows' : 'odd-rows');
  if (!place && options.bandColumns) place = pick(col % 2 === 0 ? 'even-columns' : 'odd-columns');
  return place ?? 'body';
}

/** How a design of Slider's looks at a place. */
export const tableLookAt = (design: TableDesign, place: TablePlace): TableLook =>
  design[TABLE_DESIGN_PLACES[place] ?? 'body'];

/** A table drawing's options (`header` … on `ElementPaint.table`). */
export const tableOptionsOf = (table: Partial<Record<keyof TableOptions, true>>): TableOptions => ({
  header: !!table.header,
  lastRow: !!table.lastRow,
  bandRows: !!table.bandRows,
  firstColumn: !!table.firstColumn,
  lastColumn: !!table.lastColumn,
  bandColumns: !!table.bandColumns,
});

/** Options as a table drawing says them: only those on. */
export const tableOptionFlags = (
  options: TableOptions,
): Partial<Record<keyof TableOptions, true>> =>
  Object.fromEntries(
    Object.entries(options)
      .filter(([, on]) => on)
      .map(([key]) => [key, true]),
  );

/**
 * A design named by what it is (`Slider-` and a hash of its looks): an equal one is written
 * once, a template of that name never other than this.
 */
export function namedTableDesign(design: Omit<TableDesign, 'name'>): TableDesign {
  // Colours as the file reads them back: lower case.
  const look = (one: TableLook): TableLook => ({
    fill: one.fill?.toLowerCase() ?? null,
    color: one.color.toLowerCase(),
    bold: one.bold,
  });
  const rest = {
    line: design.line && { ...design.line, color: design.line.color.toLowerCase() },
    body: look(design.body),
    bandRows: look(design.bandRows),
    bandColumns: look(design.bandColumns),
    firstRow: look(design.firstRow),
    lastRow: look(design.lastRow),
    firstColumn: look(design.firstColumn),
    lastColumn: look(design.lastColumn),
  };
  const text = JSON.stringify(rest);
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return { name: `Slider-${hash.toString(16).padStart(8, '0')}`, ...rest };
}
