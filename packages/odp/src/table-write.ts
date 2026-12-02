import {
  newTableCellLook,
  TABLE_CELL_PADDING_CM,
  TABLE_LINE_AS_DRAWN,
  tableCellId,
  lookRow,
  type AddTableOperation,
  type DeleteTableLineOperation,
  type InsertTableLineOperation,
  type RichParagraph,
  type SetTableCellsOperation,
  type SetTableHeaderOperation,
  type TableLine,
  type TextAlign,
} from '@slider/shared';
import { OdpError } from './errors';
import { fieldsIn } from './fields';
import type { CmBox } from './geometry';
import {
  ALIGN,
  derivedStyle,
  fillParagraph,
  setProperties,
  textAttributes,
  type StyleSink,
} from './live-write';
import { rewriteParagraphs } from './text';
import { cm, lengthToCm } from './units';
import {
  attr,
  childrenOf,
  element,
  firstChild,
  removeAttr,
  setAttr,
  tagOf,
  type XmlNode,
} from './xml';

/*
 * Writing Slider's tables (`table:table` in a `draw:frame`): new ones and what the editor changes
 * in them – a cell's text, area, lines and alignment, rows and columns added or deleted, the
 * header row. Every cell's look is its own automatic style spelling out area, lines, padding and
 * alignment, the text's in its paragraphs' and spans' styles: a table of no template takes
 * Impress's default drawing style („standard“) for all a cell style leaves out, and in the first
 * column below the first row a cell style's text properties count for nothing (agent-notes R6).
 * Probed against Impress's re-save (job t1).
 */

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

/** A line of Slider's as the file says it: Impress draws it `TABLE_LINE_AS_DRAWN` wider. */
const lineValue = (line: TableLine | null): string =>
  line
    ? `${Number(((line.width * 2.54) / 72 / TABLE_LINE_AS_DRAWN).toFixed(4))}cm solid ${line.color.toLowerCase()}`
    : 'none';

const PADDING = Object.fromEntries(
  SIDES.map((side) => [`fo:padding-${side}`, cm(TABLE_CELL_PADDING_CM)]),
);

const VERTICAL = { top: 'top', middle: 'middle', bottom: 'bottom' } as const;

/** A cell style of its own: area, lines, padding and alignment spelt out. */
function cellStyle(sink: StyleSink, fill: string | null, line: TableLine | null): string {
  const style = element('style:style', { 'style:family': 'table-cell' });
  setProperties(style, 'style:graphic-properties', {
    'draw:fill': fill ? 'solid' : 'none',
    ...(fill ? { 'draw:fill-color': fill.toLowerCase() } : {}),
    'draw:textarea-horizontal-align': 'justify',
    'draw:textarea-vertical-align': 'top',
    ...PADDING,
  });
  setProperties(style, 'style:paragraph-properties', {
    ...Object.fromEntries(SIDES.map((side) => [`fo:border-${side}`, lineValue(line)])),
  });
  return sink.add(style);
}

const sizeStyle = (sink: StyleSink, family: 'table-column' | 'table-row', size: number) => {
  const style = element('style:style', { 'style:family': family });
  const tag = `style:${family}-properties`;
  childrenOf(style).push(
    element(tag, {
      [family === 'table-row' ? 'style:row-height' : 'style:column-width']: cm(size),
    }),
  );
  return sink.add(style);
};

/** An empty paragraph of `paragraph`'s look. */
function emptyParagraph(sink: StyleSink, rich: RichParagraph): XmlNode {
  const node = element('text:p');
  fillParagraph(sink, node, rich, new Map());
  return node;
}

/** A new table frame (not yet on a page), as `addTable` asks, filling `box` (cm). */
export function newTable(
  sink: StyleSink,
  op: AddTableOperation,
  box: CmBox,
  name: string,
): XmlNode {
  const frameStyle = element('style:style', { 'style:family': 'graphic' });
  setProperties(frameStyle, 'style:graphic-properties', {
    'draw:stroke': 'none',
    'draw:fill': 'none',
    'draw:shadow': 'hidden',
  });
  const column = sizeStyle(sink, 'table-column', box.w / op.cols);
  const rowStyle = sizeStyle(sink, 'table-row', box.h / op.rows);
  const children: XmlNode[] = [];
  for (let c = 0; c < op.cols; c += 1)
    children.push(element('table:table-column', { 'table:style-name': column }));
  for (let r = 0; r < op.rows; r += 1) {
    const look = newTableCellLook(op, r);
    const style = cellStyle(sink, look.fill, op.line);
    const cells: XmlNode[] = [];
    for (let c = 0; c < op.cols; c += 1)
      cells.push(
        element(
          'table:table-cell',
          { 'table:style-name': style, 'xml:id': tableCellId(op.elementId, r, c) },
          [emptyParagraph(sink, { align: 'left', runs: [{ ...look.text, text: '' }] })],
        ),
      );
    children.push(element('table:table-row', { 'table:style-name': rowStyle }, cells));
  }
  const table = element(
    'table:table',
    op.header ? { 'table:use-first-row-styles': 'true' } : {},
    children,
  );
  return element(
    'draw:frame',
    {
      'draw:style-name': sink.add(frameStyle),
      'draw:layer': 'layout',
      'draw:name': name,
      'svg:width': cm(Math.max(0.01, box.w)),
      'svg:height': cm(Math.max(0.01, box.h)),
      'svg:x': cm(box.x),
      'svg:y': cm(box.y),
      'xml:id': op.elementId,
    },
    [table],
  );
}

// ── Changing a table ─────────────────────────────────────────────────────

const CELL_TAGS = new Set(['table:table-cell', 'table:covered-table-cell']);

/** A table's rows or columns: its own and those in groups (`table-rows`, `table-header-rows` …). */
function partsOf(table: XmlNode, tag: string): { node: XmlNode; parent: XmlNode }[] {
  const out: { node: XmlNode; parent: XmlNode }[] = [];
  for (const child of childrenOf(table)) {
    if (tagOf(child) === tag) out.push({ node: child, parent: table });
    else if (tagOf(child)?.startsWith('table:table-'))
      for (const inner of childrenOf(child))
        if (tagOf(inner) === tag) out.push({ node: inner, parent: child });
  }
  return out;
}

/** Repeated rows, columns and cells as one each (`number-…-repeated`): each changed alone. */
function unrepeat(parent: XmlNode, key: string, wanted: (node: XmlNode) => boolean): void {
  const tag = tagOf(parent) as string;
  const out: XmlNode[] = [];
  for (const child of childrenOf(parent)) {
    const count = Number(attr(child, key) ?? 1);
    if (!wanted(child) || !Number.isInteger(count) || count <= 1) {
      out.push(child);
      continue;
    }
    removeAttr(child, key);
    out.push(
      child,
      ...Array.from({ length: Math.min(count, 256) - 1 }, () => structuredClone(child)),
    );
  }
  parent[tag] = out;
}

interface Grid {
  table: XmlNode;
  rows: { node: XmlNode; parent: XmlNode }[];
  columns: { node: XmlNode; parent: XmlNode }[];
  /** Each row's cells, one per column. */
  cells: XmlNode[][];
}

/**
 * A table frame's table laid out to change: rows, columns and cells one each, every cell named
 * (`tableCellId` by its place where it has no id – as it was read).
 */
function gridOf(frame: XmlNode): Grid {
  const table = firstChild(frame, 'table:table');
  const tableId = attr(frame, 'xml:id');
  if (!table || !tableId) throw new OdpError('operation', 'Diese Tabelle gibt es nicht mehr.');
  const groups = [
    table,
    ...childrenOf(table).filter((child) => tagOf(child)?.startsWith('table:table-')),
  ];
  for (const group of groups) {
    unrepeat(group, 'table:number-rows-repeated', (node) => tagOf(node) === 'table:table-row');
    unrepeat(
      group,
      'table:number-columns-repeated',
      (node) => tagOf(node) === 'table:table-column',
    );
  }
  const rows = partsOf(table, 'table:table-row');
  const columns = partsOf(table, 'table:table-column');
  const cells = rows.map(({ node }, r) => {
    unrepeat(node, 'table:number-columns-repeated', (cell) => CELL_TAGS.has(tagOf(cell) ?? ''));
    const own = childrenOf(node).filter((cell) => CELL_TAGS.has(tagOf(cell) ?? ''));
    own.forEach((cell, c) => {
      if (tagOf(cell) === 'table:table-cell' && !attr(cell, 'xml:id'))
        setAttr(cell, 'xml:id', tableCellId(tableId, r, c));
    });
    return own;
  });
  return { table, rows, columns, cells };
}

function placeOf(grid: Grid, cellId: string): { row: number; col: number } {
  for (const [row, cells] of grid.cells.entries()) {
    const col = cells.findIndex((cell) => attr(cell, 'xml:id') === cellId);
    if (col >= 0) return { row, col };
  }
  throw new OdpError('operation', 'Diese Zelle gibt es nicht mehr.');
}

/** A table of merged cells: Slider adds and deletes none of its rows and columns. */
function assertUnmerged(grid: Grid): void {
  const merged = grid.cells.some((cells) =>
    cells.some(
      (cell) =>
        tagOf(cell) === 'table:covered-table-cell' ||
        Number(attr(cell, 'table:number-columns-spanned') ?? 1) > 1 ||
        Number(attr(cell, 'table:number-rows-spanned') ?? 1) > 1,
    ),
  );
  if (merged)
    throw new OdpError('operation', 'In Tabellen mit verbundenen Zellen geht das noch nicht.');
}

/** A cell's text replaced by formatted paragraphs (lists as they are). */
export function writeCellText(
  sink: StyleSink,
  frame: XmlNode,
  cellId: string,
  paragraphs: readonly RichParagraph[],
): void {
  const grid = gridOf(frame);
  const { row, col } = placeOf(grid, cellId);
  const cell = grid.cells[row]![col]!;
  const known = fieldsIn(cell);
  rewriteParagraphs(cell, paragraphs.length, (paragraph, index) =>
    fillParagraph(sink, paragraph, paragraphs[index] ?? { align: 'left', runs: [] }, known),
  );
}

/** The cell's own style, derived anew (automatic): `change` sets its properties. */
function restyleCell(sink: StyleSink, cell: XmlNode, change: (style: XmlNode) => void): void {
  const style = derivedStyle(sink, 'table-cell', attr(cell, 'table:style-name'));
  change(style);
  setAttr(cell, 'table:style-name', sink.add(style));
}

/** A cell style's line on `side`: the shorthand on any of its properties spelt out, this side set. */
function setLine(style: XmlNode, side: Side, value: string): void {
  for (const props of childrenOf(style)) {
    const shorthand = attr(props, 'fo:border');
    if (shorthand !== undefined) {
      for (const each of SIDES)
        if (attr(props, `fo:border-${each}`) === undefined)
          setAttr(props, `fo:border-${each}`, shorthand);
      removeAttr(props, 'fo:border');
    }
    removeAttr(props, `fo:border-${side}`);
  }
  setProperties(style, 'style:paragraph-properties', { [`fo:border-${side}`]: value });
}

function setFill(style: XmlNode, fill: string | null): void {
  setProperties(style, 'style:graphic-properties', {
    'draw:fill': fill ? 'solid' : 'none',
    ...(fill ? { 'draw:fill-color': fill.toLowerCase() } : {}),
  });
}

/** Every paragraph in a cell (in lists too). */
function* paragraphsOf(node: XmlNode): Generator<XmlNode> {
  for (const child of childrenOf(node)) {
    const tag = tagOf(child);
    if (tag === 'text:p' || tag === 'text:h') yield child;
    else if (tag === 'text:list' || tag === 'text:list-item' || tag === 'text:list-header')
      yield* paragraphsOf(child);
  }
}

function alignCell(sink: StyleSink, cell: XmlNode, align: TextAlign): void {
  const value = ALIGN[align];
  for (const paragraph of paragraphsOf(cell)) {
    const style = derivedStyle(sink, 'paragraph', attr(paragraph, 'text:style-name'));
    setProperties(style, 'style:paragraph-properties', { 'fo:text-align': value });
    setAttr(paragraph, 'text:style-name', sink.add(style));
  }
}

const NEIGHBOUR: Record<Side, [number, number, Side]> = {
  top: [-1, 0, 'bottom'],
  bottom: [1, 0, 'top'],
  left: [0, -1, 'right'],
  right: [0, 1, 'left'],
};

/** `setTableCells`: the cells' area, lines (a neighbour's along the same edge with them), alignment. */
export function writeTableCells(sink: StyleSink, frame: XmlNode, op: SetTableCellsOperation): void {
  const grid = gridOf(frame);
  const places = op.cellIds.map((id) => placeOf(grid, id));
  for (const { row, col } of places) {
    const cell = grid.cells[row]![col]!;
    if (op.fill !== undefined || op.verticalAlign)
      restyleCell(sink, cell, (style) => {
        if (op.fill !== undefined) setFill(style, op.fill);
        if (op.verticalAlign)
          setProperties(style, 'style:graphic-properties', {
            'draw:textarea-vertical-align': VERTICAL[op.verticalAlign],
          });
      });
    if (op.align) alignCell(sink, cell, op.align);
  }
  if (!op.lines) return;
  assertUnmerged(grid);
  const { which } = op.lines;
  const value = lineValue(which === 'none' ? null : op.lines.line);
  const rowsOf = places.map((place) => place.row);
  const colsOf = places.map((place) => place.col);
  const [top, bottom] = [Math.min(...rowsOf), Math.max(...rowsOf)];
  const [left, right] = [Math.min(...colsOf), Math.max(...colsOf)];
  const edges = new Map<XmlNode, Side[]>();
  const add = (cell: XmlNode | undefined, side: Side) => {
    if (cell) edges.set(cell, [...(edges.get(cell) ?? []), side]);
  };
  for (const { row, col } of places)
    for (const side of SIDES) {
      const outer =
        (side === 'top' && row === top) ||
        (side === 'bottom' && row === bottom) ||
        (side === 'left' && col === left) ||
        (side === 'right' && col === right);
      if (which === 'outer' && !outer) continue;
      add(grid.cells[row]![col], side);
      const [dr, dc, facing] = NEIGHBOUR[side];
      add(grid.cells[row + dr]?.[col + dc], facing);
    }
  for (const [cell, sides] of edges)
    restyleCell(sink, cell, (style) => {
      for (const side of new Set(sides)) setLine(style, side, value);
    });
}

/** Sizes (cm) of a table's rows or columns as their styles say – one of none `fallback`. */
function sizesOf(
  sink: StyleSink,
  parts: readonly { node: XmlNode }[],
  family: 'table-row' | 'table-column',
  fallback: number,
): number[] {
  const tag = `style:${family}-properties`;
  return parts.map(({ node }) => {
    const name = attr(node, 'table:style-name');
    const style = name
      ? (sink.automatic(family, name) ?? sink.index.style(family, name))
      : undefined;
    const props = style ? firstChild(style, tag) : undefined;
    const size = lengthToCm(
      props &&
        (family === 'table-row'
          ? (attr(props, 'style:row-height') ?? attr(props, 'style:min-row-height'))
          : attr(props, 'style:column-width')),
    );
    return size && size > 0 ? size : fallback;
  });
}

/** Rows or columns sized anew to share `total` cm as `sizes` do. */
function resize(
  sink: StyleSink,
  parts: readonly { node: XmlNode }[],
  family: 'table-row' | 'table-column',
  sizes: readonly number[],
  total: number,
): void {
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  parts.forEach(({ node }, i) => {
    const name = attr(node, 'table:style-name');
    const style = derivedStyle(
      sink,
      family,
      name && sink.automatic(family, name) ? name : undefined,
    );
    const tag = `style:${family}-properties`;
    let props = firstChild(style, tag);
    if (!props) {
      props = element(tag);
      childrenOf(style).push(props);
    }
    const size = cm(((sizes[i] ?? 0) / sum) * total);
    if (family === 'table-row') {
      removeAttr(props, 'style:min-row-height');
      setAttr(props, 'style:row-height', size);
    } else setAttr(props, 'style:column-width', size);
    setAttr(node, 'table:style-name', sink.add(style));
  });
}

/** An empty cell like `cell` – its style, its first paragraph's look – named `id`. */
function emptyLike(cell: XmlNode, id: string): XmlNode {
  const copy = element(
    'table:table-cell',
    Object.fromEntries(
      ['table:style-name'].flatMap((key) => {
        const value = attr(cell, key);
        return value ? [[key, value]] : [];
      }),
    ),
  );
  setAttr(copy, 'xml:id', id);
  const first = [...paragraphsOf(cell)][0];
  const paragraph = element(
    'text:p',
    first && attr(first, 'text:style-name')
      ? { 'text:style-name': attr(first, 'text:style-name')! }
      : {},
  );
  childrenOf(copy).push(paragraph);
  return copy;
}

const frameSize = (frame: XmlNode) => ({
  w: lengthToCm(attr(frame, 'svg:width')) ?? 1,
  h: lengthToCm(attr(frame, 'svg:height')) ?? 1,
});

/** `insertTableLine`: a row or column beside the cell's, the table keeping its size. */
export function insertTableLine(
  sink: StyleSink,
  frame: XmlNode,
  op: InsertTableLineOperation,
): void {
  const grid = gridOf(frame);
  assertUnmerged(grid);
  const at = placeOf(grid, op.cellId);
  const size = frameSize(frame);
  if (op.axis === 'row') {
    const header = attr(grid.table, 'table:use-first-row-styles') === 'true';
    const look = lookRow(at.row, op, header, grid.rows.length);
    const source = grid.rows[at.row]!;
    const cells = grid.cells[look]!;
    if (op.cellIds.length !== cells.length)
      throw new OdpError('operation', 'Die Tabelle hat inzwischen andere Spalten.');
    const heights = sizesOf(sink, grid.rows, 'table-row', size.h / grid.rows.length);
    const looks = grid.rows[look]!;
    const row = element(
      'table:table-row',
      attr(looks.node, 'table:style-name')
        ? { 'table:style-name': attr(looks.node, 'table:style-name')! }
        : {},
      cells.map((cell, i) => emptyLike(cell, op.cellIds[i]!)),
    );
    const siblings = childrenOf(source.parent);
    siblings.splice(siblings.indexOf(source.node) + (op.side === 'after' ? 1 : 0), 0, row);
    const index = at.row + (op.side === 'after' ? 1 : 0);
    const rows = [...grid.rows];
    rows.splice(index, 0, { node: row, parent: source.parent });
    const sizes = [...heights];
    sizes.splice(index, 0, heights[at.row]!);
    resize(sink, rows, 'table-row', sizes, size.h);
    return;
  }
  if (op.cellIds.length !== grid.rows.length)
    throw new OdpError('operation', 'Die Tabelle hat inzwischen andere Zeilen.');
  const widths = sizesOf(
    sink,
    grid.columns,
    'table-column',
    size.w / Math.max(1, grid.columns.length),
  );
  const after = op.side === 'after' ? 1 : 0;
  grid.cells.forEach((cells, r) => {
    const source = cells[at.col]!;
    const siblings = childrenOf(grid.rows[r]!.node);
    siblings.splice(siblings.indexOf(source) + after, 0, emptyLike(source, op.cellIds[r]!));
  });
  const columns = [...grid.columns];
  const source = grid.columns[at.col];
  if (source) {
    const column = structuredClone(source.node);
    const siblings = childrenOf(source.parent);
    siblings.splice(siblings.indexOf(source.node) + after, 0, column);
    columns.splice(at.col + after, 0, { node: column, parent: source.parent });
    const sizes = [...widths];
    sizes.splice(at.col + after, 0, widths[at.col]!);
    resize(sink, columns, 'table-column', sizes, size.w);
  }
}

/** `deleteTableLine`: the cell's row or column gone (never the last), the table keeping its size. */
export function deleteTableLine(
  sink: StyleSink,
  frame: XmlNode,
  op: DeleteTableLineOperation,
): void {
  const grid = gridOf(frame);
  assertUnmerged(grid);
  const at = placeOf(grid, op.cellId);
  const size = frameSize(frame);
  if (op.axis === 'row') {
    if (grid.rows.length < 2) throw new OdpError('operation', 'Die letzte Zeile bleibt.');
    const heights = sizesOf(sink, grid.rows, 'table-row', size.h / grid.rows.length);
    const gone = grid.rows[at.row]!;
    const siblings = childrenOf(gone.parent);
    siblings.splice(siblings.indexOf(gone.node), 1);
    resize(
      sink,
      grid.rows.filter((_, r) => r !== at.row),
      'table-row',
      heights.filter((_, r) => r !== at.row),
      size.h,
    );
    return;
  }
  if (grid.cells.every((cells) => cells.length < 2))
    throw new OdpError('operation', 'Die letzte Spalte bleibt.');
  const widths = sizesOf(
    sink,
    grid.columns,
    'table-column',
    size.w / Math.max(1, grid.columns.length),
  );
  grid.cells.forEach((cells, r) => {
    const siblings = childrenOf(grid.rows[r]!.node);
    const gone = cells[at.col];
    if (gone) siblings.splice(siblings.indexOf(gone), 1);
  });
  const column = grid.columns[at.col];
  if (column) {
    const siblings = childrenOf(column.parent);
    siblings.splice(siblings.indexOf(column.node), 1);
    resize(
      sink,
      grid.columns.filter((_, c) => c !== at.col),
      'table-column',
      widths.filter((_, c) => c !== at.col),
      size.w,
    );
  }
}

/**
 * `setTableHeader`: the first row the header or not; a table of no template shows it by its
 * first row's cells – their area, their letters' colour and weight (paragraphs' and spans' styles).
 */
export function writeTableHeader(
  sink: StyleSink,
  frame: XmlNode,
  op: SetTableHeaderOperation,
): void {
  const grid = gridOf(frame);
  if (op.header) setAttr(grid.table, 'table:use-first-row-styles', 'true');
  else removeAttr(grid.table, 'table:use-first-row-styles');
  if (attr(grid.table, 'table:template-name')) return;
  const letters = textAttributes(sink.index, {
    font: 'Liberation Sans',
    size: 18,
    color: op.color,
    bold: op.bold,
    italic: false,
    underline: false,
  });
  const wanted = Object.fromEntries(
    Object.entries(letters).filter(([key]) => key === 'fo:color' || key.includes('font-weight')),
  );
  const restyle = (node: XmlNode, family: 'paragraph' | 'text') => {
    const style = derivedStyle(sink, family, attr(node, 'text:style-name'));
    setProperties(style, 'style:text-properties', wanted);
    setAttr(node, 'text:style-name', sink.add(style));
  };
  const spans = function* (node: XmlNode): Generator<XmlNode> {
    for (const child of childrenOf(node)) {
      if (tagOf(child) === 'text:span') yield child;
      if (tagOf(child)) yield* spans(child);
    }
  };
  for (const cell of grid.cells[0] ?? []) {
    if (tagOf(cell) !== 'table:table-cell') continue;
    restyleCell(sink, cell, (style) => setFill(style, op.fill));
    for (const paragraph of paragraphsOf(cell)) {
      restyle(paragraph, 'paragraph');
      for (const span of spans(paragraph)) restyle(span, 'text');
    }
  }
}
