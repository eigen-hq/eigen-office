import type { ElementPaint, ElementTilt, LiveElement, TableCell } from '@slider/shared';
import { cellParagraphs, darkColor } from './live';
import { refuse, type PaintRefusal } from './paint';
import type { Properties, StyleIndex } from './styles';
import { lengthToCm } from './units';
import { attr, attributeNames, childrenOf, firstChild, tagOf, type XmlNode } from './xml';

/*
 * A table (`table:table` in a `draw:frame`) as LibreOffice draws it: its columns and rows, each
 * cell in the look its table's template gives it by its place (`table:template-name`), under its
 * own style – its area, line per side, padding, vertical alignment and its text, read as a text
 * frame's. Drawn by the browser (`ElementPaint.table`); what it cannot draw so stays LibreOffice's.
 */

const PT_PER_CM = 72 / 2.54;
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];
type Border = TableCell['border'][Side];

/**
 * How much wider LibreOffice draws a cell's line than the file says: its width read in 1/100 mm
 * and drawn as twips (a 0.48 pt line drawn 0.85 pt wide in its PDF).
 */
const LINE_AS_DRAWN = 2540 / 1440;

/** LibreOffice's own cell padding, where no style sets one (its „default“ cell style). */
const DEFAULT_PADDING = { top: 0.13, right: 0.25, bottom: 0.13, left: 0.25 };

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

const ptOf = (value: string | undefined): number | null => {
  const cm = lengthToCm(value);
  return cm === null ? null : cm * PT_PER_CM;
};

/** `0.48pt solid #000000`: its width and colour; `null` none; `undefined` one not drawn so. */
function borderOf(value: string): Border | undefined {
  const parts = value.trim().toLowerCase().split(/\s+/);
  if (parts.includes('none') || parts.includes('hidden')) return null;
  const width = parts.map((part) => ptOf(part)).find((pt) => pt !== null);
  const color = parts.find((part) => /^#[0-9a-f]{6}$/.test(part));
  const style = parts.find((part) => /^[a-z]+$/.test(part));
  if (style !== 'solid' || width === undefined || width === null || !color) return undefined;
  return width > 0 ? { width: Math.min(width * LINE_AS_DRAWN, 100), color } : null;
}

/** The rows and columns of a table, looking into its row and column groups. */
function partsOf(table: XmlNode, tag: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of childrenOf(table)) {
    const name = tagOf(child);
    if (name === tag) out.push(child);
    else if (name && /^table:table-(header-)?(rows|columns)$/.test(name))
      out.push(...childrenOf(child).filter((inner) => tagOf(inner) === tag));
  }
  return out;
}

const repeated = (node: XmlNode, key: string): number => {
  const count = Number(attr(node, key) ?? 1);
  return Number.isInteger(count) && count > 0 ? Math.min(count, 256) : 1;
};

/** The template's style for a cell at its place, as LibreOffice picks it (`ApplyCellStyles`). */
function templateStyle(
  table: XmlNode,
  template: XmlNode | undefined,
  row: number,
  col: number,
  lastRow: number,
  lastCol: number,
): string | undefined {
  if (!template) return undefined;
  const use = (key: string) => attr(table, `table:use-${key}-styles`) === 'true';
  const named = (tag: string) => {
    const node = firstChild(template, `table:${tag}`);
    return (node && attr(node, 'table:style-name')) || undefined;
  };
  let style: string | undefined;
  if (row === 0 && use('first-row')) style = named('first-row');
  else if (row === lastRow && use('last-row')) style = named('last-row');
  if (!style) {
    if (col === 0 && use('first-column')) style = named('first-column');
    else if (col === lastCol && use('last-column')) style = named('last-column');
  }
  if (!style && use('banding-rows')) {
    const band = row - (use('first-row') ? 1 : 0);
    style = named(band % 2 === 0 ? 'odd-rows' : 'even-rows');
  }
  if (!style && use('banding-columns')) {
    const band = col - (use('first-column') ? 1 : 0);
    style = named(band % 2 === 0 ? 'odd-columns' : 'even-columns');
  }
  return style ?? named('body');
}

/**
 * The browser's drawing of a table frame (`ElementPaint.table`), or `undefined` with why not:
 * turned or tilted, a cell's text not live, an area or line LibreOffice draws otherwise.
 */
export function tablePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  frame: { rotation: number } | null,
  tilt: ElementTilt | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const table = firstChild(node, 'table:table');
  if (!frame || !table) return refuse(why, 'Tabelle ohne Rahmen');
  if (tilt) return refuse(why, 'gekippt (3D)');
  if (frame.rotation !== 0) return refuse(why, 'Tabelle gedreht');
  const template = styles.tableTemplate(attr(table, 'table:template-name'));

  const columns: { width: number | null; cellStyle: string | undefined }[] = [];
  for (const column of partsOf(table, 'table:table-column')) {
    const style = styles.style('table-column', attr(column, 'table:style-name'));
    const own = style && firstChild(style, 'style:table-column-properties');
    const width = own ? lengthToCm(propsOfNode(own)['style:column-width']) : null;
    for (let i = repeated(column, 'table:number-columns-repeated'); i > 0; i -= 1)
      columns.push({
        width,
        cellStyle: attr(column, 'table:default-cell-style-name') || undefined,
      });
    if (columns.length > 64) return refuse(why, 'Tabelle: mehr als 64 Spalten');
  }
  const rowNodes: XmlNode[] = [];
  for (const row of partsOf(table, 'table:table-row'))
    for (let i = repeated(row, 'table:number-rows-repeated'); i > 0; i -= 1) rowNodes.push(row);
  if (rowNodes.length === 0 || rowNodes.length > 256) return refuse(why, 'Tabelle: Zeilenzahl');
  const lastRow = rowNodes.length - 1;
  const lastCol = columns.length - 1;
  if (lastCol < 0) return refuse(why, 'Tabelle ohne Spalten');

  const fallback = styles.defaultStyle('graphic');
  // Under a cell's text: the frame's graphic style (LibreOffice's „standard“ where it names none,
  // its own Liberation Sans at 18 pt where the file has none either), kerned in pairs.
  const frameStyle = attr(node, 'draw:style-name');
  const standard = styles.style('graphic', 'standard');
  const baseText = [
    { 'style:letter-kerning': 'true' },
    ...(fallback ? [styles.propertiesOf(fallback, 'text')] : []),
    ...(standard ? [] : [{ 'fo:font-family': 'Liberation Sans', 'fo:font-size': '18pt' }]),
    ...styles
      .chain('graphic', frameStyle || (standard ? 'standard' : undefined))
      .map((style) => styles.propertiesOf(style, 'text')),
  ];
  const cellDefault = styles.defaultStyle('table-cell');
  const rows: NonNullable<ElementPaint['table']>['rows'] = [];
  const heights: (number | null)[] = [];
  for (const [r, row] of rowNodes.entries()) {
    const rowStyle = styles.style('table-row', attr(row, 'table:style-name'));
    const rowProps = rowStyle && firstChild(rowStyle, 'style:table-row-properties');
    const own = rowProps ? propsOfNode(rowProps) : {};
    const height = lengthToCm(own['style:row-height'] ?? own['style:min-row-height']);
    // Without one LibreOffice spreads the frame's height by a rule of its own (probed: the rows
    // above as high as a default, the last taking the rest) – files of its own and converters'
    // give every row one.
    if (!height) return refuse(why, 'Tabelle: Zeile ohne Höhe');
    heights.push(height);
    const cells: TableCell[] = [];
    let c = 0;
    for (const cell of childrenOf(row)) {
      const tag = tagOf(cell);
      if (tag !== 'table:table-cell' && tag !== 'table:covered-table-cell') continue;
      const span = repeated(cell, 'table:number-columns-repeated');
      if (tag === 'table:covered-table-cell') {
        c += span;
        continue;
      }
      if (span > 1) return refuse(why, 'Tabelle: wiederholte Zelle');
      if (c > lastCol) return refuse(why, 'Tabelle: Zelle ohne Spalte');
      const cols = Math.min(repeated(cell, 'table:number-columns-spanned'), lastCol - c + 1);
      const spannedRows = Math.min(repeated(cell, 'table:number-rows-spanned'), lastRow - r + 1);
      // The template's look by its place, under the cell's own style (LibreOffice: its style
      // sheet, the automatic style's properties set on it).
      const own =
        attr(cell, 'table:style-name') ||
        attr(row, 'table:default-cell-style-name') ||
        columns[c]?.cellStyle;
      const placed = [
        ...(cellDefault ? [cellDefault] : []),
        ...styles.chain('table-cell', templateStyle(table, template, r, c, lastRow, lastCol)),
      ];
      const chain = [...placed, ...styles.chain('table-cell', own)];
      const props: Properties = {};
      for (const style of chain)
        for (const layer of ownProps(style, CELL_TAGS)) {
          // A shorthand first, its sides over it – each layer on its own.
          for (const key of ['fo:border', 'fo:padding']) {
            if (layer[key] === undefined) continue;
            for (const side of SIDES) props[`${key}-${side}`] = layer[key];
          }
          for (const [key, value] of Object.entries(layer))
            if (key !== 'fo:border' && key !== 'fo:padding') props[key] = value;
        }
      // Its area: one colour or none (`fo:background-color` a converter's way of saying it).
      let fill: string | null = null;
      const type = props['draw:fill'];
      const background = props['fo:background-color'];
      if (type && type !== 'none' && type !== 'solid')
        return refuse(why, `Tabelle: Zellfüllung ${type}`);
      if (type === 'solid') fill = props['draw:fill-color'] ?? '#729fcf';
      else if (!type && background && background !== 'transparent') fill = background;
      if (fill && !/^#[0-9a-f]{6}$/i.test(fill)) return refuse(why, 'Tabelle: Zellfarbe');
      if (props['draw:opacity'] && props['draw:opacity'] !== '100%')
        return refuse(why, 'Tabelle: Zelle durchsichtig');
      const border = {} as TableCell['border'];
      for (const side of SIDES) {
        const value = props[`fo:border-${side}`];
        const line = value === undefined ? null : borderOf(value);
        if (line === undefined) return refuse(why, `Tabelle: Linie ${value}`);
        border[side] = line;
      }
      const padding = Object.fromEntries(
        SIDES.map((side) => [
          side,
          ptOf(props[`fo:padding-${side}`]) ?? DEFAULT_PADDING[side] * PT_PER_CM,
        ]),
      ) as LiveElement['padding'];
      const vertical = props['draw:textarea-vertical-align'] ?? props['style:vertical-align'];
      const verticalAlign =
        vertical === 'middle' || vertical === 'center'
          ? 'middle'
          : vertical === 'bottom'
            ? 'bottom'
            : 'top';
      if (props['style:writing-mode'] && !/^(lr-tb|lr|page)$/.test(props['style:writing-mode']))
        return refuse(why, 'Tabelle: senkrechter Text');
      if (props['style:rotation-angle'] && Number(props['style:rotation-angle']) !== 0)
        return refuse(why, 'Tabelle: gedrehter Text');
      // LibreOffice gives the first column below the first row nothing of the cell's own style's
      // text and paragraphs (Freshes 9, probed: black over a cell style's grey, its own sizes,
      // fonts and line spacing left out) – its area, lines and padding it keeps, and the font-
      // independent line spacing (a property of the cell's text area, not of its paragraphs: the
      // demo's first column lies as the others).
      const bare = c === 0 && r > 0;
      const text = [
        ...baseText,
        ...(bare ? placed : chain).map((style) => styles.propertiesOf(style, 'text')),
      ];
      // The cell's line and padding are its own, not its paragraphs' (LibreOffice keeps them there).
      const paragraph = chain.map((style) =>
        Object.fromEntries(
          Object.entries(styles.propertiesOf(style, 'paragraph')).filter(
            ([key]) =>
              !/^fo:(border|padding)/.test(key) &&
              key !== 'style:writing-mode' &&
              (!bare || placed.includes(style) || key === 'style:font-independent-line-spacing'),
          ),
        ),
      );
      const auto = fill && darkColor(fill) ? '#ffffff' : '#000000';
      const read = cellParagraphs(styles, cell, text, paragraph, auto);
      if (!read.paragraphs) return refuse(why, `Tabelle: Text nicht live: ${read.why ?? '?'}`);
      cells.push({
        col: c,
        cols,
        rows: spannedRows,
        border,
        live: {
          fill: fill?.toLowerCase() ?? null,
          stroke: null,
          padding,
          verticalAlign,
          autoGrow: false,
          placeholder: false,
          paragraphs: read.paragraphs,
        },
      });
      // The columns it spans follow as covered cells of their own.
      c += 1;
    }
    rows.push({ height: 0, cells });
  }
  // Shares of the box: as LibreOffice stretches its columns and rows over its frame.
  const share = (values: (number | null)[]) => {
    const known = values.filter((value): value is number => value !== null && value > 0);
    const fill = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 1;
    const sizes = values.map((value) => (value !== null && value > 0 ? value : fill));
    const sum = sizes.reduce((a, b) => a + b, 0);
    return sizes.map((size) => Number((size / sum).toFixed(6)));
  };
  const rowShares = share(heights);
  return {
    outline: 'table',
    radius: 0,
    table: {
      columns: share(columns.map((column) => column.width)),
      rows: rows.map((row, i) => ({ ...row, height: rowShares[i] ?? 0 })),
    },
  };
}
