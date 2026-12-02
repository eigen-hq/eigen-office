import {
  namedTableDesign,
  type AddTableOperation,
  type LiveTextStyle,
  type TableDesign,
  type TableLine,
  type TableLook,
  type TablePaint,
  type TemplateColor,
} from '@slider/shared';

/**
 * A new table's header when the deck's template names no colours (the general ones offered
 * then, `GENERAL_COLORS`: their blue) or none of a hue.
 */
const HEADER_FALLBACK = '#2563eb';
/** Its text never larger than this (pt): a table's cells hold more than a text box. */
const MOST_TEXT_SIZE = 18;

const channels = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);

/** Dark enough for white letters on it (relative luminance, WCAG). */
export function isDark(color: string): boolean {
  const [r, g, b] = channels(color).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.4;
}

/** A colour of a hue (not white, black or grey). */
const hued = (color: string) => {
  const values = channels(color);
  return Math.max(...values) - Math.min(...values) > 0.25;
};

/**
 * The deck's accent: its template's first accent colour („Akzent 1“), else its first colour of a
 * hue – as Impress's own table designs take the theme's accent for their header. Without a
 * template's colours (`fromTemplate` false): blue.
 */
export function accentOf(colors: readonly TemplateColor[], fromTemplate = true): string {
  if (!fromTemplate) return HEADER_FALLBACK;
  const named = colors.find((item) => /akzent|accent/i.test(item.name) && hued(item.color));
  return (named ?? colors.find((item) => hued(item.color)))?.color ?? HEADER_FALLBACK;
}

/** A colour mixed with white: `white` its share of white (0 the colour, 1 white). */
export function tint(color: string, white: number): string {
  return `#${channels(color)
    .map((c) =>
      Math.round((c + (1 - c) * white) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** A colour mixed with black: `black` its share of black. */
export function shade(color: string, black: number): string {
  return `#${channels(color)
    .map((c) =>
      Math.round(c * (1 - black) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Letters that read on `fill`: white on dark, else `text`. */
const on = (fill: string, text: string) => (isDark(fill) ? '#ffffff' : text);

/**
 * The look Slider's own tables start in („Kopfzeile Akzent“): no area, thin lines of the text's
 * colour, the header row the accent with bold letters that read on it, banded rows a light tint
 * of it.
 */
export function accentHeaderDesign(accent: string, text: string): TableDesign {
  const body: TableLook = { fill: null, color: text, bold: false };
  const band: TableLook = { fill: tint(accent, 0.88), color: text, bold: false };
  return namedTableDesign({
    line: { color: text, width: 1 },
    body,
    bandRows: band,
    bandColumns: band,
    firstRow: { fill: accent, color: on(accent, text), bold: true },
    lastRow: { ...body, bold: true },
    firstColumn: { ...body, bold: true },
    lastColumn: { ...body, bold: true },
  });
}

/** A design of the gallery: what it is called and how it looks. */
export interface TableDesignChoice {
  label: string;
  design: TableDesign;
}

/** The deck's colours of a hue, its accents first, each once (at most four). */
function accentsOf(colors: readonly TemplateColor[], fromTemplate: boolean): string[] {
  if (!fromTemplate) return [HEADER_FALLBACK];
  const named = colors.filter((item) => /akzent|accent/i.test(item.name) && hued(item.color));
  const out = [...named, ...colors.filter((item) => hued(item.color))]
    .map((item) => item.color.toLowerCase())
    .filter((color, i, all) => all.indexOf(color) === i)
    .slice(0, 4);
  return out.length > 0 ? out : [HEADER_FALLBACK];
}

/**
 * The designs offered („Formatvorlagen“), of the deck's colours: plain ones, then per accent a
 * light, a medium and a dark one – as PowerPoint's table styles, simpler. `text`: the table's
 * letters' colour.
 */
export function tableDesigns(
  colors: readonly TemplateColor[],
  fromTemplate: boolean,
  text: string,
): TableDesignChoice[] {
  const plainLine: TableLine = { color: text, width: 0.75 };
  const plain: TableLook = { fill: null, color: text, bold: false };
  const out: TableDesignChoice[] = [
    {
      label: 'Ohne Füllung',
      design: namedTableDesign({
        line: plainLine,
        body: plain,
        bandRows: { ...plain, fill: tint(text, 0.92) },
        bandColumns: { ...plain, fill: tint(text, 0.92) },
        firstRow: { ...plain, bold: true },
        lastRow: { ...plain, bold: true },
        firstColumn: { ...plain, bold: true },
        lastColumn: { ...plain, bold: true },
      }),
    },
  ];
  for (const [n, accent] of accentsOf(colors, fromTemplate).entries()) {
    const which = `Akzent ${n + 1}`;
    const light = tint(accent, 0.85);
    out.push({ label: `Kopfzeile ${which}`, design: accentHeaderDesign(accent, text) });
    out.push({
      label: `Hell ${which}`,
      design: namedTableDesign({
        line: { color: accent, width: 0.75 },
        body: plain,
        bandRows: { ...plain, fill: light },
        bandColumns: { ...plain, fill: light },
        firstRow: { fill: null, color: accent, bold: true },
        lastRow: { fill: null, color: accent, bold: true },
        firstColumn: { ...plain, bold: true },
        lastColumn: { ...plain, bold: true },
      }),
    });
    const body = tint(accent, 0.8);
    const band = tint(accent, 0.62);
    out.push({
      label: `Mittel ${which}`,
      design: namedTableDesign({
        line: { color: '#ffffff', width: 1 },
        body: { fill: body, color: on(body, text), bold: false },
        bandRows: { fill: band, color: on(band, text), bold: false },
        bandColumns: { fill: band, color: on(band, text), bold: false },
        firstRow: { fill: accent, color: on(accent, text), bold: true },
        lastRow: { fill: accent, color: on(accent, text), bold: true },
        firstColumn: { fill: accent, color: on(accent, text), bold: true },
        lastColumn: { fill: accent, color: on(accent, text), bold: true },
      }),
    });
    const dark = shade(accent, 0.45);
    const darkBand = shade(accent, 0.2);
    out.push({
      label: `Dunkel ${which}`,
      design: namedTableDesign({
        line: { color: '#ffffff', width: 1 },
        body: { fill: accent, color: on(accent, text), bold: false },
        bandRows: { fill: darkBand, color: on(darkBand, text), bold: false },
        bandColumns: { fill: darkBand, color: on(darkBand, text), bold: false },
        firstRow: { fill: dark, color: on(dark, text), bold: true },
        lastRow: { fill: dark, color: on(dark, text), bold: true },
        firstColumn: { fill: darkBand, color: on(darkBand, text), bold: true },
        lastColumn: { fill: darkBand, color: on(darkBand, text), bold: true },
      }),
    });
  }
  return out;
}

/** A table's letters' colour: its last row's first cell's (the body's, not the header's). */
export function tableTextColor(table: TablePaint): string {
  const paragraph = table.rows.at(-1)?.cells[0]?.live.paragraphs[0];
  return (paragraph?.runs[0] ?? paragraph?.mark)?.color ?? '#000000';
}

/**
 * The design a table of none takes when its options are switched (`setTableStyle` with
 * `changedOnly`): its looks as they are – the body's, the header row's – and its line; the
 * other places the body's, bold, the bands a tint of the accent.
 */
export function designOfLook(table: TablePaint, accent: string): TableDesign {
  const lookOf = (row: number): TableLook | null => {
    const cell = table.rows[row]?.cells[0];
    const paragraph = cell?.live.paragraphs[0];
    const run = paragraph?.runs[0] ?? paragraph?.mark;
    return cell && run ? { fill: cell.live.fill, color: run.color, bold: run.bold } : null;
  };
  const body = lookOf(table.rows.length - 1) ?? { fill: null, color: '#000000', bold: false };
  const head = table.header ? lookOf(0) : null;
  const firstRow = head ?? {
    fill: accent,
    color: on(accent, body.color),
    bold: true,
  };
  const drawn = table.rows
    .flatMap((row) => row.cells.flatMap((cell) => Object.values(cell.border)))
    .find((side) => side !== null);
  const band: TableLook = { ...body, fill: tint(accent, 0.88) };
  return namedTableDesign({
    line: drawn
      ? {
          color: drawn.color,
          width: Math.min(12, Math.max(0.25, drawn.width)),
          ...((drawn.dash === 'dash' || drawn.dash === 'dot') && { dash: drawn.dash }),
        }
      : null,
    body,
    bandRows: band,
    bandColumns: band,
    firstRow,
    lastRow: { ...body, bold: true },
    firstColumn: { ...body, bold: true },
    lastColumn: { ...body, bold: true },
  });
}

/**
 * How a new table looks (`addTable`): its text the slide's (`textStyleOn`), at most 18 pt; thin
 * lines of the text's colour; no area, the header row the deck's accent with bold letters that
 * read on it – its design „Kopfzeile Akzent 1“, so its options switch from the start.
 */
export function newTableLook(
  style: LiveTextStyle,
  colors: readonly TemplateColor[],
  fromTemplate: boolean,
): Pick<AddTableOperation, 'headerFill' | 'headerColor' | 'fill' | 'line' | 'text' | 'design'> {
  const headerFill = accentOf(colors, fromTemplate);
  return {
    headerFill,
    headerColor: isDark(headerFill) ? '#ffffff' : style.color,
    fill: null,
    line: { color: style.color, width: 1 },
    design: accentHeaderDesign(headerFill, style.color.toLowerCase()),
    text: { ...style, size: Math.min(style.size, MOST_TEXT_SIZE), bold: false },
  };
}
