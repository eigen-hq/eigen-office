import type {
  AddTableOperation,
  EditableElement,
  LiveTextStyle,
  SetTableHeaderOperation,
  TablePaint,
  TemplateColor,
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

/**
 * How a new table looks (`addTable`): its text the slide's (`textStyleOn`), at most 18 pt; thin
 * lines of the text's colour; no area, the header row the deck's accent with bold letters that
 * read on it.
 */
export function newTableLook(
  style: LiveTextStyle,
  colors: readonly TemplateColor[],
  fromTemplate: boolean,
): Pick<AddTableOperation, 'headerFill' | 'headerColor' | 'fill' | 'line' | 'text'> {
  const headerFill = accentOf(colors, fromTemplate);
  return {
    headerFill,
    headerColor: isDark(headerFill) ? '#ffffff' : style.color,
    fill: null,
    line: { color: style.color, width: 1 },
    text: { ...style, size: Math.min(style.size, MOST_TEXT_SIZE), bold: false },
  };
}

/**
 * The header row switched on or off (`setTableHeader`): on, the first row the deck's accent with
 * bold letters that read on it; off, it looks like the row below.
 */
export function headerSwitched(
  element: EditableElement,
  table: TablePaint,
  header: boolean,
  colors: readonly TemplateColor[],
  fromTemplate: boolean,
): SetTableHeaderOperation {
  const below = table.rows[1]?.cells[0] ?? table.rows[0]?.cells[0];
  const text = below?.live.paragraphs[0];
  const look = text?.runs[0] ?? text?.mark;
  const plain = { color: look?.color ?? '#000000', bold: header ? true : (look?.bold ?? false) };
  const fill = header ? accentOf(colors, fromTemplate) : (below?.live.fill ?? null);
  return {
    type: 'setTableHeader',
    elementId: element.id,
    header,
    fill,
    color: header && fill && isDark(fill) ? '#ffffff' : plain.color,
    bold: plain.bold,
  };
}
