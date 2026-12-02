import {
  freshSpans,
  lookRow,
  newTableCellLook,
  TABLE_CELL_PADDING_CM,
  TABLE_DESIGN_PLACES,
  TABLE_LINE_AS_DRAWN,
  tableCellId,
  tableLineOf,
  tableLineSides,
  tableLookAt,
  tableOwners,
  tablePlaces,
  tableReplaced,
  tableWithGridLine,
  tableWithMerged,
  tableWithoutGridLine,
  tableWithSplitCell,
  type AddTableOperation,
  type DeleteTableLineOperation,
  type InsertTableLineOperation,
  type MergeTableCellsOperation,
  type RichParagraph,
  type SetTableCellsOperation,
  type SetTableHeaderOperation,
  type SetTableSizesOperation,
  type SetTableStyleOperation,
  type SplitTableCellOperation,
  type TableDesign,
  type TableLine,
  type TableLook,
  type TableSpan,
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
import { tableDesignOf, tableOptionsOfNode } from './table';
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
  textOf,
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

const DASHES = { solid: 'solid', dash: 'dashed', dot: 'dotted' } as const;

/** A line of Slider's as the file says it: Impress draws it `TABLE_LINE_AS_DRAWN` wider. */
const lineValue = (line: TableLine | null): string =>
  line
    ? `${Number(((line.width * 2.54) / 72 / TABLE_LINE_AS_DRAWN).toFixed(4))}cm ${DASHES[line.dash ?? 'solid']} ${line.color.toLowerCase()}`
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
  /** Each row's cells, one per column (covered ones too). */
  cells: XmlNode[][];
  /** The cells as places (`TableSpan`), each named. */
  spans: TableSpan[];
  /** Each cell (not covered) by its id. */
  byId: Map<string, XmlNode>;
}

const spanOf = (cell: XmlNode, key: string): number => {
  const count = Number(attr(cell, key) ?? 1);
  return Number.isInteger(count) && count > 0 ? count : 1;
};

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
  const spans: TableSpan[] = [];
  const byId = new Map<string, XmlNode>();
  const cells = rows.map(({ node }, r) => {
    unrepeat(node, 'table:number-columns-repeated', (cell) => CELL_TAGS.has(tagOf(cell) ?? ''));
    const own = childrenOf(node).filter((cell) => CELL_TAGS.has(tagOf(cell) ?? ''));
    own.forEach((cell, c) => {
      if (tagOf(cell) !== 'table:table-cell') return;
      if (!attr(cell, 'xml:id')) setAttr(cell, 'xml:id', tableCellId(tableId, r, c));
      const id = attr(cell, 'xml:id')!;
      byId.set(id, cell);
      spans.push({
        id,
        row: r,
        col: c,
        rows: Math.min(spanOf(cell, 'table:number-rows-spanned'), rows.length - r),
        cols: spanOf(cell, 'table:number-columns-spanned'),
      });
    });
    return own;
  });
  return { table, rows, columns, cells, spans, byId };
}

function spanIn(grid: Grid, cellId: string): TableSpan {
  const span = grid.spans.find((one) => one.id === cellId);
  if (!span) throw new OdpError('operation', 'Diese Zelle gibt es nicht mehr.');
  return span;
}

/** How many columns a table's rows have (its widest). */
const widthOf = (grid: Grid): number =>
  Math.max(grid.columns.length, ...grid.cells.map((cells) => cells.length), 1);

/**
 * Rows' cells laid anew where `spans` place them (`rows`, each cell by id in `byId`): a covered
 * cell over each place a merged one spans.
 */
function layOut(
  rows: readonly { node: XmlNode }[],
  spans: readonly TableSpan[],
  byId: ReadonlyMap<string, XmlNode>,
  width: number,
): void {
  const owners = tableOwners(spans, rows.length, width);
  rows.forEach(({ node }, r) => {
    const others = childrenOf(node).filter((child) => !CELL_TAGS.has(tagOf(child) ?? ''));
    const cells: XmlNode[] = [];
    for (let c = 0; c < width; c += 1) {
      const owner = owners[r]![c];
      if (!owner) continue;
      if (owner.row !== r || owner.col !== c) {
        cells.push(element('table:covered-table-cell'));
        continue;
      }
      const cell = byId.get(owner.id)!;
      for (const [key, count] of [
        ['table:number-columns-spanned', owner.cols],
        ['table:number-rows-spanned', owner.rows],
      ] as const)
        if (count > 1) setAttr(cell, key, String(count));
        else removeAttr(cell, key);
      cells.push(cell);
    }
    node[tagOf(node) as string] = [...others, ...cells];
  });
}

/** A cell's text replaced by formatted paragraphs (lists as they are). */
export function writeCellText(
  sink: StyleSink,
  frame: XmlNode,
  cellId: string,
  paragraphs: readonly RichParagraph[],
): void {
  const grid = gridOf(frame);
  const cell = grid.byId.get(cellId);
  if (!cell) throw new OdpError('operation', 'Diese Zelle gibt es nicht mehr.');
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

/** `setTableCells`: the cells' area, lines (a neighbour's along the same edge with them), alignment. */
export function writeTableCells(sink: StyleSink, frame: XmlNode, op: SetTableCellsOperation): void {
  const grid = gridOf(frame);
  for (const id of op.cellIds) {
    const cell = grid.byId.get(id);
    if (!cell) throw new OdpError('operation', 'Diese Zelle gibt es nicht mehr.');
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
  const value = lineValue(op.lines.which === 'none' ? null : op.lines.line);
  const sides = tableLineSides(
    grid.spans,
    new Set(op.cellIds),
    op.lines.which,
    grid.rows.length,
    widthOf(grid),
  );
  for (const [id, each] of sides)
    restyleCell(sink, grid.byId.get(id)!, (style) => {
      for (const side of each) setLine(style, side, value);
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
    const size = `${Number((((sizes[i] ?? 0) / sum) * total).toFixed(4))}cm`;
    if (family === 'table-row') {
      removeAttr(props, 'style:min-row-height');
      setAttr(props, 'style:row-height', size);
    } else setAttr(props, 'style:column-width', size);
    setAttr(node, 'table:style-name', sink.add(style));
  });
}

/** An empty cell like `cell` – its style, its first paragraph's look – named `id`. */
function emptyLike(cell: XmlNode, id: string): XmlNode {
  const style = attr(cell, 'table:style-name');
  const copy = element('table:table-cell', style ? { 'table:style-name': style } : {});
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

/** A new row like `row` (its style), empty, put before (`after` 0) or after it. */
function rowLike(row: { node: XmlNode; parent: XmlNode }, after: 0 | 1) {
  const style = attr(row.node, 'table:style-name');
  const node = element('table:table-row', style ? { 'table:style-name': style } : {});
  const siblings = childrenOf(row.parent);
  siblings.splice(siblings.indexOf(row.node) + after, 0, node);
  return { node, parent: row.parent };
}

/** A new column like `column`, put before (`after` 0) or after it. */
function columnLike(column: { node: XmlNode; parent: XmlNode }, after: 0 | 1) {
  const node = structuredClone(column.node);
  const siblings = childrenOf(column.parent);
  siblings.splice(siblings.indexOf(column.node) + after, 0, node);
  return { node, parent: column.parent };
}

/** The letters of a cell (its paragraphs and spans) in a colour and weight. */
function recolor(sink: StyleSink, cell: XmlNode, color: string, bold: boolean): void {
  const letters = textAttributes(sink.index, {
    font: 'Liberation Sans',
    size: 18,
    color,
    bold,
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
  for (const paragraph of paragraphsOf(cell)) {
    restyle(paragraph, 'paragraph');
    for (const span of spans(paragraph)) restyle(span, 'text');
  }
}

/** A cell in a look of a design: its area, its letters, its line on every side. */
function bake(sink: StyleSink, cell: XmlNode, look: TableLook, line: TableLine | null): void {
  restyleCell(sink, cell, (style) => {
    setFill(style, look.fill);
    for (const side of SIDES) setLine(style, side, lineValue(line));
  });
  recolor(sink, cell, look.color, look.bold);
}

/**
 * After rows or cells changed in a table of a design (`before`: its cells as they were, and its
 * rows and columns): the cells whose place changed take its look.
 */
function restyleAfter(
  sink: StyleSink,
  frame: XmlNode,
  before: { spans: readonly TableSpan[]; rows: number; cols: number },
  like?: ReadonlyMap<string, string>,
): void {
  const grid = gridOf(frame);
  const design = tableDesignOf(sink.index, grid.table);
  if (!design) return;
  const options = tableOptionsOfNode(grid.table);
  const was = tablePlaces(before.spans, before.rows, before.cols, options);
  const now = tablePlaces(grid.spans, grid.rows.length, widthOf(grid), options);
  for (const id of tableReplaced(was, now, like))
    bake(sink, grid.byId.get(id)!, tableLookAt(design, now.get(id)!), design.line);
}

/** `insertTableLine`: a row or column beside the cell's, the table keeping its size. */
export function insertTableLine(
  sink: StyleSink,
  frame: XmlNode,
  op: InsertTableLineOperation,
): void {
  const grid = gridOf(frame);
  const span = spanIn(grid, op.cellId);
  const size = frameSize(frame);
  const width = widthOf(grid);
  const byRow = op.axis === 'row';
  const line = tableLineOf(span, op.axis, op.side);
  const header = attr(grid.table, 'table:use-first-row-styles') === 'true';
  const look = byRow ? lookRow(line, op, header, grid.rows.length) : line;
  const [count, lines] = byRow ? [width, grid.rows.length] : [grid.rows.length, width];
  const laid = tableWithGridLine(grid.spans, op.axis, line, op.side, look, count, lines);
  if (op.cellIds.length < laid.fresh.length)
    throw new OdpError(
      'operation',
      byRow
        ? 'Die Tabelle hat inzwischen andere Spalten.'
        : 'Die Tabelle hat inzwischen andere Zeilen.',
    );
  const fresh = freshSpans(op.axis, laid.at, laid.fresh, op.cellIds);
  const byId = new Map(grid.byId);
  for (const one of fresh) byId.set(one.span.id, emptyLike(grid.byId.get(one.like)!, one.span.id));
  const spans = [...laid.spans, ...fresh.map((one) => one.span)];
  const after = op.side === 'after' ? 1 : 0;
  const before = { spans: grid.spans, rows: grid.rows.length, cols: width };
  if (byRow) {
    const heights = sizesOf(sink, grid.rows, 'table-row', size.h / grid.rows.length);
    const rows = [...grid.rows];
    rows.splice(laid.at, 0, rowLike(grid.rows[line]!, after));
    const sizes = [...heights];
    sizes.splice(laid.at, 0, heights[line]!);
    layOut(rows, spans, byId, width);
    resize(sink, rows, 'table-row', sizes, size.h);
  } else {
    layOut(grid.rows, spans, byId, width + 1);
    const source = grid.columns[line];
    if (source) {
      const widths = sizesOf(sink, grid.columns, 'table-column', size.w / width);
      const columns = [...grid.columns];
      columns.splice(laid.at, 0, columnLike(source, after));
      const sizes = [...widths];
      sizes.splice(laid.at, 0, widths[line]!);
      resize(sink, columns, 'table-column', sizes, size.w);
    }
  }
  restyleAfter(sink, frame, before, new Map(fresh.map((one) => [one.span.id, one.like])));
}

/**
 * `deleteTableLine`: the row (column) the cell starts in gone (never the last), merged cells
 * over it one shorter, the table keeping its size. The header row deleted from a table of no
 * design takes the header away.
 */
export function deleteTableLine(
  sink: StyleSink,
  frame: XmlNode,
  op: DeleteTableLineOperation,
): void {
  const grid = gridOf(frame);
  const span = spanIn(grid, op.cellId);
  const size = frameSize(frame);
  const width = widthOf(grid);
  const byRow = op.axis === 'row';
  if (byRow ? grid.rows.length < 2 : width < 2)
    throw new OdpError(
      'operation',
      byRow ? 'Die letzte Zeile bleibt.' : 'Die letzte Spalte bleibt.',
    );
  const line = byRow ? span.row : span.col;
  const { spans } = tableWithoutGridLine(grid.spans, op.axis, line);
  const before = { spans: grid.spans, rows: grid.rows.length, cols: width };
  if (byRow) {
    const heights = sizesOf(sink, grid.rows, 'table-row', size.h / grid.rows.length);
    const gone = grid.rows[line]!;
    const siblings = childrenOf(gone.parent);
    siblings.splice(siblings.indexOf(gone.node), 1);
    const rows = grid.rows.filter((_, r) => r !== line);
    layOut(rows, spans, grid.byId, width);
    resize(
      sink,
      rows,
      'table-row',
      heights.filter((_, r) => r !== line),
      size.h,
    );
    if (line === 0 && !tableDesignOf(sink.index, grid.table))
      removeAttr(grid.table, 'table:use-first-row-styles');
  } else {
    layOut(grid.rows, spans, grid.byId, width - 1);
    const column = grid.columns[line];
    if (column) {
      const widths = sizesOf(sink, grid.columns, 'table-column', size.w / width);
      const siblings = childrenOf(column.parent);
      siblings.splice(siblings.indexOf(column.node), 1);
      resize(
        sink,
        grid.columns.filter((_, c) => c !== line),
        'table-column',
        widths.filter((_, c) => c !== line),
        size.w,
      );
    }
  }
  restyleAfter(sink, frame, before);
}

/** A cell holds text: more than one paragraph, or one not empty (Impress's `Cell::hasText`). */
function hasText(cell: XmlNode): boolean {
  const paragraphs = [...paragraphsOf(cell)];
  if (paragraphs.length > 1) return true;
  const texts = function* (node: XmlNode): Generator<string> {
    const own = textOf(node);
    if (own !== null) yield own;
    for (const child of childrenOf(node)) yield* texts(child);
  };
  return paragraphs.length === 1 && [...texts(paragraphs[0]!)].some((text) => text.length > 0);
}

/** A cell's own line on `side` as its style says it, `undefined` where it says none. */
function ownLine(sink: StyleSink, cell: XmlNode, side: Side): string | undefined {
  const name = attr(cell, 'table:style-name');
  const style = name
    ? (sink.automatic('table-cell', name) ?? sink.index.style('table-cell', name))
    : undefined;
  let value: string | undefined;
  for (const props of style ? childrenOf(style) : [])
    value = attr(props, `fo:border-${side}`) ?? attr(props, 'fo:border') ?? value;
  return value;
}

/**
 * `mergeTableCells`: the others' text after the cell's, they covered; its right and bottom line
 * those of the cells that had its right and bottom edge.
 */
export function mergeTableCells(
  sink: StyleSink,
  frame: XmlNode,
  op: MergeTableCellsOperation,
): void {
  const grid = gridOf(frame);
  const span = spanIn(grid, op.cellId);
  const merged = tableWithMerged(grid.spans, op.cellId, op.rows, op.cols);
  if (!merged) throw new OdpError('operation', 'Diese Zellen lassen sich nicht verbinden.');
  const owner = grid.byId.get(op.cellId)!;
  const owners = tableOwners(grid.spans, grid.rows.length, widthOf(grid));
  const edges = {
    right: owners[span.row]?.[span.col + op.cols - 1],
    bottom: owners[span.row + op.rows - 1]?.[span.col],
  };
  const lines = Object.entries(edges).flatMap(([side, edge]) => {
    const value =
      edge && edge.id !== op.cellId && ownLine(sink, grid.byId.get(edge.id)!, side as Side);
    return value ? [[side as Side, value] as const] : [];
  });
  if (lines.length > 0)
    restyleCell(sink, owner, (style) => {
      for (const [side, value] of lines) setLine(style, side, value);
    });
  const tag = tagOf(owner) as string;
  for (const one of merged.gone) {
    const cell = grid.byId.get(one.id)!;
    if (!hasText(cell)) continue;
    const moved = childrenOf(cell).filter((child) => tagOf(child)?.startsWith('text:'));
    const kept = hasText(owner)
      ? childrenOf(owner)
      : childrenOf(owner).filter((child) => !tagOf(child)?.startsWith('text:'));
    owner[tag] = [...kept, ...moved];
  }
  layOut(grid.rows, merged.spans, grid.byId, widthOf(grid));
}

/** `splitTableCell`: the cell's places shared out, rows or columns added where it spans too few. */
export function splitTableCell(sink: StyleSink, frame: XmlNode, op: SplitTableCellOperation): void {
  const grid = gridOf(frame);
  spanIn(grid, op.cellId);
  const split = tableWithSplitCell(grid.spans, op.cellId, op.rows, op.cols, op.cellIds);
  if (!split) throw new OdpError('operation', 'Diese Zelle lässt sich so nicht teilen.');
  const size = frameSize(frame);
  const width = widthOf(grid);
  const byId = new Map(grid.byId);
  for (const one of split.fresh)
    byId.set(one.span.id, emptyLike(grid.byId.get(one.like)!, one.span.id));
  const rows = [...grid.rows];
  const columns = [...grid.columns];
  const heights = sizesOf(sink, grid.rows, 'table-row', size.h / grid.rows.length);
  const widths = sizesOf(sink, grid.columns, 'table-column', size.w / width);
  let cols = width;
  for (const { axis, line, pieces } of split.splits) {
    const [parts, sizes] = axis === 'row' ? [rows, heights] : [columns, widths];
    if (axis === 'column') cols += pieces - 1;
    const source = parts[line];
    if (!source) continue;
    const added = Array.from({ length: pieces - 1 }, () =>
      axis === 'row' ? rowLike(source, 1) : columnLike(source, 1),
    );
    parts.splice(line + 1, 0, ...added.reverse());
    sizes.splice(line, 1, ...Array<number>(pieces).fill(sizes[line]! / pieces));
  }
  layOut(rows, split.spans, byId, cols);
  if (rows.length !== grid.rows.length) resize(sink, rows, 'table-row', heights, size.h);
  if (columns.length !== grid.columns.length) resize(sink, columns, 'table-column', widths, size.w);
  restyleAfter(
    sink,
    frame,
    { spans: grid.spans, rows: grid.rows.length, cols: width },
    new Map(split.fresh.map((one) => [one.span.id, one.like])),
  );
}

/** `setTableSizes`: columns' widths and rows' heights shared out anew, the frame as it is. */
export function writeTableSizes(sink: StyleSink, frame: XmlNode, op: SetTableSizesOperation): void {
  const grid = gridOf(frame);
  const size = frameSize(frame);
  if (
    (op.rows && op.rows.length !== grid.rows.length) ||
    (op.columns && op.columns.length !== grid.columns.length)
  )
    throw new OdpError('operation', 'Die Tabelle hat inzwischen andere Zeilen oder Spalten.');
  if (op.rows) resize(sink, grid.rows, 'table-row', op.rows, size.h);
  if (op.columns) resize(sink, grid.columns, 'table-column', op.columns, size.w);
}

/**
 * A design as Impress writes a table template (`table:table-template` and its places' cell
 * styles, for styles.xml's common styles), named as the design is.
 */
export function tableTemplateNodes(design: TableDesign): XmlNode[] {
  const styles: XmlNode[] = [];
  const places: XmlNode[] = [];
  for (const [place, key] of Object.entries(TABLE_DESIGN_PLACES)) {
    const look = design[key!];
    const name = `${design.name}-${place}`;
    styles.push(
      element('style:style', { 'style:name': name, 'style:family': 'table-cell' }, [
        element('loext:graphic-properties', {
          'draw:fill': look.fill ? 'solid' : 'none',
          ...(look.fill ? { 'draw:fill-color': look.fill.toLowerCase() } : {}),
        }),
        element('style:paragraph-properties', { 'fo:border': lineValue(design.line) }),
        element('style:text-properties', {
          'fo:color': look.color.toLowerCase(),
          'fo:font-weight': look.bold ? 'bold' : 'normal',
        }),
      ]),
    );
    places.push(element(`table:${place}`, { 'table:style-name': name }));
  }
  return [...styles, element('table:table-template', { 'table:name': design.name }, places)];
}

/**
 * `setTableStyle`: the options set; with a design the table's template named as it (written to
 * styles.xml before) and its cells – all, or those whose place changes – in its looks; without
 * one the cells whose place changes in the table's design's.
 */
export function writeTableStyle(sink: StyleSink, frame: XmlNode, op: SetTableStyleOperation): void {
  const grid = gridOf(frame);
  const width = widthOf(grid);
  const beforeOptions = tableOptionsOfNode(grid.table);
  const design = op.design ?? tableDesignOf(sink.index, grid.table);
  const keys = {
    header: 'first-row',
    lastRow: 'last-row',
    bandRows: 'banding-rows',
    firstColumn: 'first-column',
    lastColumn: 'last-column',
    bandColumns: 'banding-columns',
  } as const;
  for (const [option, key] of Object.entries(keys))
    if (op.options[option as keyof typeof keys])
      setAttr(grid.table, `table:use-${key}-styles`, 'true');
    else removeAttr(grid.table, `table:use-${key}-styles`);
  if (!design) return;
  if (op.design) setAttr(grid.table, 'table:template-name', op.design.name);
  const before = tablePlaces(grid.spans, grid.rows.length, width, beforeOptions);
  const after = tablePlaces(grid.spans, grid.rows.length, width, op.options);
  for (const [id, place] of after)
    if ((op.design && !op.changedOnly) || before.get(id) !== place)
      bake(sink, grid.byId.get(id)!, tableLookAt(design, place), design.line);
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
  for (const cell of grid.cells[0] ?? []) {
    if (tagOf(cell) !== 'table:table-cell') continue;
    restyleCell(sink, cell, (style) => setFill(style, op.fill));
    recolor(sink, cell, op.color, op.bold);
  }
}
