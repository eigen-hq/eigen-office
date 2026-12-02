import {
  collapseTableBorders,
  MAX_SLIDE_TABLE_COLUMNS,
  TABLE_DESIGN_PLACES,
  tableCellId,
  tableDesignSchema,
  tableOptionFlags,
  tablePlaceOf,
  tableShares,
  type ElementPaint,
  type LiveElement,
  type LiveParagraph,
  type TableCell,
  type TableDesign,
  type TableLook,
  type TableOptions,
  type TablePlace,
} from '@slider/shared';
import { readFills } from './fills';
import { cellParagraphs, darkColor } from './live';
import { fadeOf, hatchOf, pictureFillOf, refuse, type PaintRefusal } from './paint';
import type { Properties, StyleIndex } from './styles';
import { lengthToCm } from './units';
import { attr, attributeNames, childrenOf, firstChild, tagOf, type XmlNode } from './xml';

/*
 * A table (`table:table` in a `draw:frame`) as Impress draws it, always by the browser
 * (`ElementPaint.table`): its columns and rows as Impress reads them (`XMLTableImport`), each
 * cell in the look its table's template gives it by its place (`table:template-name`), under its
 * own style – its area (a colour, see-through, a gradient, a hatch, a picture), line per side
 * (solid, dashed, dotted, double), padding, vertical alignment, its text turned or not, read as a
 * text frame's. Turned, slanted and tilted with its frame (Impress turns its lines but leaves its
 * text upright beside them – drawn turned whole instead). Probed against Impress (job r6).
 */

const PT_PER_CM = 72 / 2.54;
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];
type Border = TableCell['border'][Side];

/** Most rows a table is drawn with (`ElementPaint.table`); the rest is left out. */
const MAX_ROWS = 256;

/**
 * How much wider Impress draws a cell's line than the file says: its width read in 1/100 mm
 * and drawn as twips (a 0.48 pt line drawn 0.85 pt wide in its PDF).
 */
const LINE_AS_DRAWN = 2540 / 1440;

/** How much wider than its padding Impress keeps a column at least (`Cell::getMinimumWidth`). */
const MIN_COLUMN_CM = 0.1;

/** A line of Liberation Sans as high as its size says (its ascent and descent, 1.117 em). */
const LINE_EM = 1.117;

/** A cell style's properties a cell's area, line, padding and alignment come from. */
const CELL_TAGS = [
  'style:graphic-properties',
  'loext:graphic-properties',
  'style:table-cell-properties',
  'style:paragraph-properties',
];

/** The attributes of each of `tags` on `style` there is, in that order. */
function ownProps(style: XmlNode, tags: readonly string[]): Properties[] {
  return tags.flatMap((tag) => {
    const node = firstChild(style, tag);
    return node ? [propsOfNode(node)] : [];
  });
}

function propsOfNode(node: XmlNode): Properties {
  return Object.fromEntries(attributeNames(node).map((name) => [name, attr(node, name) ?? '']));
}

/** Layers merged in order, a shorthand (`fo:border`, `fo:padding`) first and its sides over it. */
function merged(layers: readonly Properties[]): Properties {
  const props: Properties = {};
  for (const layer of layers) {
    for (const key of ['fo:border', 'fo:padding']) {
      if (layer[key] === undefined) continue;
      for (const side of SIDES) props[`${key}-${side}`] = layer[key];
    }
    for (const [key, value] of Object.entries(layer))
      if (key !== 'fo:border' && key !== 'fo:padding') props[key] = value;
  }
  return props;
}

const ptOf = (value: string | undefined): number | null => {
  const cm = lengthToCm(value);
  return cm === null ? null : cm * PT_PER_CM;
};

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Border styles Impress draws as two lines: inner, gap and outer as shares of the width. */
const SHARES: Record<string, { three: number[]; shade?: 'inner' | 'outer' }> = {
  'double-thin': { three: [0.13, 0.74, 0.13] },
  groove: { three: [0.5, 0, 0.5], shade: 'outer' },
  ridge: { three: [0.5, 0, 0.5], shade: 'inner' },
  inset: { three: [0.17, 0.39, 0.44], shade: 'inner' },
  outset: { three: [0.17, 0.39, 0.44], shade: 'outer' },
};

/**
 * `0.48pt solid #000000` as Impress draws it: its width and colour, dashed, dotted or both, or
 * double (`style:border-line-width`: inner, gap and outer; else thirds) – grooves, ridges, inset
 * and outset as two lines (`SHARES`) – `null` none.
 */
function borderOf(value: string, lineWidths: string | undefined): Border {
  const parts = value.trim().toLowerCase().split(/\s+/);
  if (parts.includes('none') || parts.includes('hidden')) return null;
  const width = parts.map((part) => ptOf(part)).find((pt) => pt !== null) ?? null;
  const color = parts.find((part) => /^#[0-9a-f]{6}$/.test(part)) ?? '#000000';
  const style = parts.find((part) => /^[a-z-]+$/.test(part));
  if (!width || width <= 0) return null;
  const drawn = (pt: number) => round3(Math.min(pt * LINE_AS_DRAWN, 100));
  const two = (three: number[], shade?: 'inner' | 'outer'): Border => {
    const double = three.map(drawn) as [number, number, number];
    const sum = round3(Math.min(double[0] + double[1] + double[2], 100));
    return { width: sum, color, double, ...(shade && { shade }) };
  };
  if (style === 'double') {
    const read = (lineWidths ?? '').trim().split(/\s+/).map(ptOf);
    return two(
      read.length === 3 && read.every((pt): pt is number => pt !== null && pt > 0)
        ? read
        : [width / 3, width / 3, width / 3],
    );
  }
  // Drawn by Impress as two lines (probed R9): thin ones far apart; a 3D one's halves, or a
  // thin line inside a wide one, the inner or the outer darker.
  const share = SHARES[style ?? ''];
  if (share)
    return two(
      share.three.map((part) => part * width),
      share.shade,
    );
  const dash =
    style === 'dashed'
      ? 'dash'
      : style === 'dotted' || style === 'fine-dashed'
        ? 'dot'
        : style === 'dash-dot'
          ? 'dashDot'
          : style === 'dash-dot-dot'
            ? 'dashDotDot'
            : undefined;
  return { width: drawn(width), color, ...(dash && { dash }) };
}

/**
 * The rows or columns of a table as Impress reads them: its own and those in a `table-rows` /
 * `table-columns` group – header rows and columns and row groups it leaves out (probed).
 */
function partsOf(table: XmlNode, tag: string, group: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of childrenOf(table)) {
    const name = tagOf(child);
    if (name === tag) out.push(child);
    else if (name === group) out.push(...childrenOf(child).filter((inner) => tagOf(inner) === tag));
  }
  return out;
}

const repeated = (node: XmlNode, key: string, most = MAX_ROWS): number => {
  const count = Number(attr(node, key) ?? 1);
  return Number.isInteger(count) && count > 0 ? Math.min(count, most) : 1;
};

/** A table's options (`table:use-…-styles`). */
export function tableOptionsOfNode(table: XmlNode): TableOptions {
  const use = (key: string) => attr(table, `table:use-${key}-styles`) === 'true';
  return {
    header: use('first-row'),
    lastRow: use('last-row'),
    bandRows: use('banding-rows'),
    firstColumn: use('first-column'),
    lastColumn: use('last-column'),
    bandColumns: use('banding-columns'),
  };
}

/** A template's style of a place, `undefined` where it has none. */
const templatePlace = (template: XmlNode, place: TablePlace): string | undefined => {
  const node = firstChild(template, `table:${place}`);
  return (node && attr(node, 'table:style-name')) || undefined;
};

/** The template's style for a cell at its place, as Impress picks it (`ApplyCellStyles`). */
function templateStyle(
  table: XmlNode,
  template: XmlNode | undefined,
  row: number,
  col: number,
  lastRow: number,
  lastCol: number,
): string | undefined {
  if (!template) return undefined;
  const place = tablePlaceOf(
    row,
    col,
    lastRow,
    lastCol,
    tableOptionsOfNode(table),
    (one) => templatePlace(template, one) !== undefined,
  );
  return templatePlace(template, place);
}

/**
 * A table's design as its template holds it (`TableDesign`), where it is one of Slider's kind:
 * each place's area one colour or none, its letters' colour and weight, every place's line the
 * body's; no even rows or columns of their own. `undefined` otherwise.
 */
export function tableDesignOf(styles: StyleIndex, table: XmlNode): TableDesign | undefined {
  const name = attr(table, 'table:template-name');
  const template = styles.tableTemplate(name);
  if (!template || templatePlace(template, 'even-rows') || templatePlace(template, 'even-columns'))
    return undefined;
  const looks: Partial<Record<string, TableLook>> = {};
  let line: TableDesign['line'] | undefined;
  for (const [place, key] of Object.entries(TABLE_DESIGN_PLACES)) {
    const style = styles.style('table-cell', templatePlace(template, place as TablePlace));
    if (!style) return undefined;
    const props = merged(ownProps(style, CELL_TAGS));
    const text = styles.propertiesOf(style, 'text');
    const fill = props['draw:fill'];
    const color = text['fo:color']?.toLowerCase();
    if ((fill !== 'none' && fill !== 'solid') || !color || !/^#[0-9a-f]{6}$/.test(color))
      return undefined;
    const area = props['draw:fill-color']?.toLowerCase();
    if (fill === 'solid' && !area) return undefined;
    looks[key!] = {
      fill: fill === 'solid' ? area! : null,
      color,
      bold: text['fo:font-weight'] === 'bold' || Number(text['fo:font-weight']) >= 600,
    };
    if (key === 'body') {
      const border = props['fo:border-top'] ? borderOf(props['fo:border-top'], undefined) : null;
      if (border?.double || (border?.dash && border.dash !== 'dash' && border.dash !== 'dot'))
        return undefined;
      line = border
        ? {
            color: border.color,
            width: border.width,
            ...(border.dash && { dash: border.dash as 'dash' | 'dot' }),
          }
        : null;
    }
  }
  const read = tableDesignSchema.safeParse({ name, line, ...looks });
  return read.success ? read.data : undefined;
}

/** A cell as the file places it: its element, `null` where the row has none (missing). */
type Slot = XmlNode | null;

/** The paragraphs hold text: more than one, or one not empty (Impress's `Cell::hasText`). */
const hasText = (paragraphs: readonly LiveParagraph[]) =>
  paragraphs.length > 1 || (paragraphs[0]?.runs.some((run) => run.text.length > 0) ?? false);

/**
 * How high a cell's text stands, in pt, by a rough count of its lines at `widthPt` (letters half
 * their size wide) – or, turned, how long its longest paragraph runs: what Impress shares a frame's
 * height by among rows of no height of their own.
 */
function textHeight(paragraphs: readonly LiveParagraph[], widthPt: number, turned: boolean) {
  let height = 0;
  for (const paragraph of paragraphs) {
    const size = Math.max(paragraph.mark.size, ...paragraph.runs.map((run) => run.size));
    const text = paragraph.runs.map((run) => run.text).join('');
    if (turned) {
      height = Math.max(height, text.length * size * 0.5);
      continue;
    }
    let lines = 1;
    let line = 0;
    for (const word of text.split(/\s+/)) {
      const w = (word.length + 1) * size * 0.5;
      if (line > 0 && line + w > widthPt) {
        lines += 1;
        line = 0;
      }
      line += w;
    }
    const factor = paragraph.lineSpacing.type === 'proportional' ? paragraph.lineSpacing.value : 1;
    const lineHeight = size * (paragraph.fontIndependent ? 1.2 : LINE_EM) * factor;
    height += lines * lineHeight + paragraph.spaceBefore + paragraph.spaceAfter;
  }
  return height;
}

/** A colour laid over white at `opacity`. */
function overWhite(color: string, opacity: number): string {
  const channel = (at: number) =>
    Math.round(Number.parseInt(color.slice(at, at + 2), 16) * opacity + 255 * (1 - opacity))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** The average of a gradient's first and last colour: what Impress picks an automatic text colour by. */
function gradientMiddle(stops: readonly { color: string }[]): string {
  const ends = [stops[0]?.color ?? '#000000', stops.at(-1)?.color ?? '#000000'];
  const channel = (at: number) =>
    Math.round(
      ends.reduce((sum, color) => sum + Number.parseInt(color.slice(at, at + 2), 16), 0) / 2,
    )
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/**
 * The browser's drawing of a table frame (`ElementPaint.table`), or `undefined` with why not: a
 * frame of no place `drawnFrameOf` reads (mirrored, a transform it does not know) or holding no
 * table – nothing to draw. Text the editor cannot set is drawn as near as it can.
 */
export function tablePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  frame: { rotation: number; skew?: number; box: { w: number; h: number } } | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const table = firstChild(node, 'table:table');
  if (!frame || !table) return refuse(why, 'Tabelle ohne Rahmen');
  const tableId = attr(node, 'xml:id');
  const template = styles.tableTemplate(attr(table, 'table:template-name'));
  const design = tableDesignOf(styles, table);

  const columns: { width: number | null; cellStyle: string | undefined }[] = [];
  for (const column of partsOf(table, 'table:table-column', 'table:table-columns')) {
    const style = styles.style('table-column', attr(column, 'table:style-name'));
    const own = style && firstChild(style, 'style:table-column-properties');
    const width = own ? lengthToCm(propsOfNode(own)['style:column-width']) : null;
    for (let i = repeated(column, 'table:number-columns-repeated'); i > 0; i -= 1)
      if (columns.length < MAX_SLIDE_TABLE_COLUMNS)
        columns.push({
          width,
          cellStyle: attr(column, 'table:default-cell-style-name') || undefined,
        });
  }
  const rowNodes: XmlNode[] = [];
  for (const row of partsOf(table, 'table:table-row', 'table:table-rows'))
    for (let i = repeated(row, 'table:number-rows-repeated'); i > 0; i -= 1)
      if (rowNodes.length < MAX_ROWS) rowNodes.push(row);

  // Each row's cells one column each, a covered one as any other: Impress places them in turn
  // and merges spanned ones afterwards. One repeated holds its text in the first column only.
  // A cell past the columns adds one (as narrow as its padding lets it).
  const slots: Slot[][] = rowNodes.map((row) => {
    const placed: Slot[] = [];
    for (const cell of childrenOf(row)) {
      const tag = tagOf(cell);
      if (tag !== 'table:table-cell' && tag !== 'table:covered-table-cell') continue;
      const count = repeated(cell, 'table:number-columns-repeated', MAX_SLIDE_TABLE_COLUMNS);
      placed.push(cell, ...Array<Slot>(count - 1).fill(null));
    }
    return placed.slice(0, MAX_SLIDE_TABLE_COLUMNS);
  });
  const width = Math.max(columns.length, ...slots.map((row) => row.length), 1);
  while (columns.length < width) columns.push({ width: 0, cellStyle: undefined });
  const lastRow = rowNodes.length - 1;
  const lastCol = width - 1;

  // Under a cell: its template's style by its place (Impress's cell style sheet) over the
  // document's default style – a table without one the default drawing style („standard“: its
  // area, padding and text), kerned in pairs. The frame's own drawing style never reaches its
  // cells (probed: a template's cells serif over the file's default style, the others sans and
  // green; R11: a frame style's 16 pt and 0.1 cm padding not in its cells, 18 pt and 0.25 cm).
  const fallback = styles.defaultStyle('graphic');
  const underOf = (kind: 'graphic' | 'text', templated: boolean): Properties[] => [
    ...(fallback ? [styles.propertiesOf(fallback, kind)] : []),
    ...(templated ? [] : [styles.defaultDrawingProps(kind)]),
  ];
  const cellDefault = styles.defaultStyle('table-cell');

  type Read = {
    cell: Omit<TableCell, 'col' | 'cols' | 'rows'>;
    turned: boolean;
  };
  const readCell = (slot: Slot, r: number, c: number): Read => {
    const row = rowNodes[r]!;
    const placedStyle = templateStyle(table, template, r, c, lastRow, lastCol);
    // The template's look by its place, under the cell's own style (Impress: its style sheet,
    // the automatic style's properties set on it); a missing cell the template's alone.
    const own = slot
      ? attr(slot, 'table:style-name') ||
        attr(row, 'table:default-cell-style-name') ||
        columns[c]?.cellStyle
      : undefined;
    const placed = [
      ...(cellDefault ? [cellDefault] : []),
      ...styles.chain('table-cell', placedStyle),
    ];
    const chain = [...placed, ...styles.chain('table-cell', own)];
    const templated = placedStyle !== undefined;
    const props = merged([
      ...underOf('graphic', templated),
      ...chain.flatMap((style) => ownProps(style, CELL_TAGS)),
    ]);
    // Its area: the drawing's (`draw:fill`) – a converter's `fo:background-color` Impress
    // leaves out (probed: the frame's green under it).
    const type = props['draw:fill'] ?? 'none';
    const opacity = (() => {
      const percent = Number.parseFloat(props['draw:opacity'] ?? '100');
      return Number.isFinite(percent) ? Math.min(1, Math.max(0, percent / 100)) : 1;
    })();
    const layer = readFills(styles, {}, props, 'none').fills[0];
    let fill: string | null = null;
    let auto = '#000000';
    const area: NonNullable<TableCell['area']> = {};
    if (type === 'solid' && layer?.type === 'solid') {
      fill = layer.color;
      // See-through, by its colour over white (probed: black over red at 50 %).
      if (darkColor(overWhite(fill, opacity))) auto = '#ffffff';
    } else if (type === 'gradient' && layer?.type === 'gradient') {
      // Its transparency gradient lies in its stops (`readFills`).
      area.gradient = { ...layer, opacity: 1 };
      if (darkColor(gradientMiddle(layer.stops))) auto = '#ffffff';
    } else if (type === 'hatch') {
      const hatch = hatchOf(styles, props);
      if (hatch) {
        area.hatch = hatch;
        if (darkColor(hatch.color)) auto = '#ffffff';
      }
    } else if (type === 'bitmap' && layer?.type === 'image') {
      // Tiled as the file says – at the picture's own size without one –, else stretched over
      // the cell.
      const tiled = pictureFillOf(props, { fills: [layer] }, { rotation: 0 }, {}, styles);
      area.picture = { picture: layer.src, ...(tiled?.tile && { tile: tiled.tile }) };
    }
    if (type !== 'none' && type !== 'gradient') {
      const fade = fadeOf(styles, props, type);
      if (fade) area.fade = fade;
    }
    if (opacity < 1 && type !== 'none') area.opacity = opacity;

    const border = {} as TableCell['border'];
    for (const side of SIDES) {
      const value = props[`fo:border-${side}`];
      border[side] =
        value === undefined
          ? null
          : borderOf(
              value,
              props[`style:border-line-width-${side}`] ?? props['style:border-line-width'],
            );
    }
    const padding = Object.fromEntries(
      SIDES.map((side) => [
        side,
        // None where no style sets one (probed: a template's cells of no padding).
        ptOf(props[`fo:padding-${side}`]) ?? 0,
      ]),
    ) as LiveElement['padding'];
    const vertical = props['draw:textarea-vertical-align'] ?? props['style:vertical-align'];
    const verticalAlign =
      vertical === 'middle' || vertical === 'center'
        ? 'middle'
        : vertical === 'bottom'
          ? 'bottom'
          : 'top';
    // Turned a quarter only (Impress's `SvxTextRotateItem`); a writing mode it leaves out.
    const angle = ((Math.round(Number(props['style:rotation-angle'] ?? 0)) % 360) + 360) % 360;
    const rotate = angle === 90 || angle === 270 ? angle : undefined;
    // Impress gives the first column below the first row nothing of the cell's own style's
    // text and paragraphs (Freshes 9, probed: black over a cell style's grey, its own sizes,
    // fonts and line spacing left out) – its area, lines and padding it keeps, and the font-
    // independent line spacing (a property of the cell's text area, not of its paragraphs: the
    // demo's first column lies as the others).
    const bare = c === 0 && r > 0;
    const text = [
      { 'style:letter-kerning': 'true' },
      ...underOf('text', templated),
      ...(bare ? placed : chain).map((style) => styles.propertiesOf(style, 'text')),
    ];
    // The cell's line, padding and background are its own, not its paragraphs' (Impress keeps
    // them there – the background left out).
    const paragraph = chain.map((style) =>
      Object.fromEntries(
        Object.entries(styles.propertiesOf(style, 'paragraph')).filter(
          ([key]) =>
            !/^fo:(border|padding|background-color)/.test(key) &&
            key !== 'style:writing-mode' &&
            (!bare || placed.includes(style) || key === 'style:font-independent-line-spacing'),
        ),
      ),
    );
    // Text the editor cannot set (small caps, ruby …) drawn as near as it can – a cell's text is
    // not typed into on a slide, so nothing of it is lost.
    const read = slot ? cellParagraphs(styles, slot, text, paragraph, auto, true) : null;
    const paragraphs = read?.paragraphs ?? [];
    // Named by its id – one of no id by its place (`tableCellId`), stamped on its first change.
    const id = slot && (attr(slot, 'xml:id') ?? (tableId && tableCellId(tableId, r, c)));
    return {
      turned: rotate !== undefined,
      cell: {
        ...(id && { id }),
        // Typed into where its text reads exactly (`cellParagraphs`), upright.
        ...(read && read.why === null && rotate === undefined && { typable: true as const }),
        border,
        ...(rotate && { rotate }),
        ...(Object.keys(area).length > 0 && { area }),
        live: {
          fill,
          stroke: null,
          padding,
          verticalAlign,
          autoGrow: false,
          placeholder: false,
          paragraphs: paragraphs ?? [],
        },
      },
    };
  };

  // Every place read; merged ones (`table:number-columns-spanned`, `-rows-spanned`) laid over
  // the places they cover, which go – their text, where they hold some, after the merged
  // cell's (Impress's `Cell::mergeContent`, in rows).
  const reads: Read[][] = [];
  for (let r = 0; r <= lastRow; r += 1) {
    const row: Read[] = [];
    for (let c = 0; c <= lastCol; c += 1) {
      row.push(readCell(slots[r]?.[c] ?? null, r, c));
    }
    reads.push(row);
  }
  const covered = new Set<string>();
  const rows: NonNullable<ElementPaint['table']>['rows'] = [];
  const need: number[] = Array<number>(rowNodes.length).fill(0);
  const minWidths: number[] = Array<number>(width).fill(0);
  const frameW = frame.box.w * PT_PER_CM;
  const shares = tableShares(columns.map((column) => column.width));
  for (let r = 0; r <= lastRow; r += 1) {
    const cells: TableCell[] = [];
    for (let c = 0; c <= lastCol; c += 1) {
      if (covered.has(`${r}:${c}`)) continue;
      const slot = slots[r]?.[c] ?? null;
      const read = reads[r]![c]!;
      const cols = slot
        ? Math.min(
            repeated(slot, 'table:number-columns-spanned', MAX_SLIDE_TABLE_COLUMNS),
            width - c,
          )
        : 1;
      const spanned = slot
        ? Math.min(repeated(slot, 'table:number-rows-spanned'), lastRow - r + 1)
        : 1;
      let paragraphs = read.cell.live.paragraphs;
      let merged = false;
      for (let rr = r; rr < r + spanned; rr += 1)
        for (let cc = c; cc < c + cols; cc += 1) {
          if (rr === r && cc === c) continue;
          covered.add(`${rr}:${cc}`);
          const more = reads[rr]?.[cc]?.cell.live.paragraphs ?? [];
          if (hasText(more)) {
            paragraphs = hasText(paragraphs) ? [...paragraphs, ...more] : more;
            merged = true;
          }
        }
      const { padding } = read.cell.live;
      if (cols === 1)
        minWidths[c] = Math.max(
          minWidths[c]!,
          padding.left + padding.right + MIN_COLUMN_CM * PT_PER_CM,
        );
      if (spanned === 1) {
        const across = shares.slice(c, c + cols).reduce((a, b) => a + b, 0) * frameW;
        need[r] = Math.max(
          need[r]!,
          textHeight(paragraphs, across - padding.left - padding.right, read.turned) +
            padding.top +
            padding.bottom,
        );
      }
      const { typable, ...own } = read.cell;
      cells.push({
        ...own,
        // Text of cells merged into it: not typed into (saved, it would be one cell's).
        ...(typable && !merged && { typable }),
        col: c,
        cols,
        rows: spanned,
        live: { ...read.cell.live, paragraphs },
      });
    }
    rows.push({ height: 0, cells });
  }

  collapseTableBorders(rows);

  // Rows as high as the file says; one without a height as high as its text (Impress shares
  // the frame's height among them by these, probed).
  const heights = rowNodes.map((row, r) => {
    const rowStyle = styles.style('table-row', attr(row, 'table:style-name'));
    const rowProps = rowStyle && firstChild(rowStyle, 'style:table-row-properties');
    const own = rowProps ? propsOfNode(rowProps) : {};
    const height = lengthToCm(own['style:row-height'] ?? own['style:min-row-height']);
    return height && height > 0 ? height : need[r]! > 0 ? need[r]! / PT_PER_CM : null;
  });
  const rowShares = tableShares(heights);
  // Columns no narrower than their padding (Impress widens them, the table running out of its
  // frame): said only where one is.
  const narrow = shares.some((part, c) => part * frameW < minWidths[c]! - 0.01);
  return {
    outline: 'table',
    radius: 0,
    ...(frame.skew && { skew: frame.skew }),
    table: {
      ...tableOptionFlags(tableOptionsOfNode(table)),
      ...(design && { design }),
      columns: shares,
      ...(narrow && { minWidths: minWidths.map(round3) }),
      rows:
        rows.length > 0
          ? rows.map((row, i) => ({ ...row, height: rowShares[i] ?? 0 }))
          : [{ height: 1, cells: [] }],
    },
  };
}
