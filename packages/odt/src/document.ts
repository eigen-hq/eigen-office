import {
  attr,
  attributeNames,
  buildPart,
  childrenOf,
  cloneNode,
  element,
  parsePart,
  removeAttr,
  setAttr,
  spaceRun,
  tagOf,
  textNode,
  textOf,
  type XmlNode,
  type XmlPart,
} from '@slider/odp/xml';
import {
  isWriterLink,
  WRITER_LIST_STEP_PT,
  type WriterAlign,
  type WriterBlock,
  type WriterKind,
  type WriterList,
  type WriterLook,
  type WriterOperation,
  type WriterPage,
  type WriterParagraph,
  type WriterParagraphBlock,
  WRITER_PICTURE_CHAR,
  type WriterPicture,
  type WriterRun,
  type WriterTableBlock,
} from '@slider/shared';
import { readCredit } from '@slider/odp';
import { OdtArchive } from './archive';
import { LINK_STYLE, NAMED_STYLES } from './blank';
import { OdtError } from './errors';

/*
 * A text document (.odt) as it is read and changed here: its paragraphs in reading order, each with
 * an id (`xml:id`), what it is (text, title, heading, quote; in a list or not) and its runs of
 * text – and tables with paragraphs in their cells. Everything else in the file (frames, fields,
 * notes, sections, indexes, the styles) stays as it is: an operation rewrites one paragraph, the
 * rest of the XML is written back byte for byte.
 */

type Props = Record<string, string>;

const PT_PER: Record<string, number> = {
  pt: 1,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
  in: 72,
  pc: 12,
  px: 0.75,
};

/** A length of the file in points; `undefined` for none or one in another measure (`%`). */
function points(value: string | undefined): number | undefined {
  const match = /^(-?[\d.]+)(pt|cm|mm|in|pc|px)$/.exec(value?.trim() ?? '');
  if (!match) return undefined;
  const number = Number(match[1]);
  return Number.isFinite(number) ? number * (PT_PER[match[2] ?? 'pt'] ?? 1) : undefined;
}

const cm = (pt: number) => `${Number(((pt * 2.54) / 72).toFixed(3))}cm`;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The step of a list level: the marker hangs in it. The browser draws with the same. */
const LIST_STEP_PT = WRITER_LIST_STEP_PT;
const BULLETS = ['•', '◦', '▪'];
const LIST_STYLES = { bullet: 'WL_Bullet', number: 'WL_Number' } as const;

const listStyleXml = (kind: 'bullet' | 'number') =>
  `<text:list-style style:name="${LIST_STYLES[kind]}">${Array.from({ length: 9 }, (_, index) => {
    const tag = `text:list-level-style-${kind}`;
    const own =
      kind === 'bullet'
        ? `text:bullet-char="${BULLETS[index % BULLETS.length]}"`
        : `style:num-suffix="." style:num-format="1"`;
    const left = cm(LIST_STEP_PT * (index + 1));
    return `<${tag} text:level="${index + 1}" ${own}><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${left}" fo:text-indent="-0.75cm" fo:margin-left="${left}"/></style:list-level-properties></${tag}>`;
  }).join('')}</text:list-style>`;

function snippet(xml: string): XmlNode[] {
  const [root] = parsePart(`<w>${xml}</w>`, 'style').nodes;
  return root ? childrenOf(root).filter((node) => tagOf(node) !== null) : [];
}

const isSpace = (node: XmlNode) => tagOf(node) === null && (textOf(node) ?? '').trim() === '';

/** A copy of an element without what is in it and without its id. */
function shellOf(node: XmlNode): XmlNode {
  const tag = tagOf(node) ?? 'text:list';
  const shell = element(tag);
  for (const name of attributeNames(node)) {
    if (name !== 'xml:id') setAttr(shell, name, attr(node, name) ?? '');
  }
  return shell;
}

/** A table's columns, the cells others reach over counted – a row of merged cells holds fewer. */
function columnCount(rows: readonly (readonly { colSpan?: number; rowSpan?: number }[])[]): number {
  const taken: true[][] = rows.map(() => []);
  rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const { colSpan = 1, rowSpan = 1 } of row) {
      while (taken[rowIndex]?.[column]) column += 1;
      for (const line of taken.slice(rowIndex, rowIndex + rowSpan)) {
        for (let x = column; x < column + colSpan; x += 1) line[x] = true;
      }
      column += colSpan;
    }
  });
  return taken.reduce((most, line) => Math.max(most, line.length), 0);
}

/** How far a cell reaches over its neighbours, where it does. */
function spansOf(cell: XmlNode): { colSpan?: number; rowSpan?: number } {
  const span = (name: string) => {
    const value = Math.floor(Number(attr(cell, name) ?? 1));
    return Number.isFinite(value) && value > 1 ? Math.min(value, 1000) : undefined;
  };
  const colSpan = span('table:number-columns-spanned');
  const rowSpan = span('table:number-rows-spanned');
  return { ...(colSpan ? { colSpan } : {}), ...(rowSpan ? { rowSpan } : {}) };
}

const hasElements = (node: XmlNode) => childrenOf(node).some((child) => tagOf(child) !== null);

function rename(node: XmlNode, tag: string): void {
  const current = tagOf(node);
  if (!current || current === tag) return;
  const children = childrenOf(node);
  const attributes = node[':@'];
  delete node[current];
  delete node[':@'];
  node[tag] = children;
  if (attributes) node[':@'] = attributes;
}

// ── Styles ──────────────────────────────────────────────────────────────────

type Family = 'paragraph' | 'text';
const PROPERTIES = {
  text: 'style:text-properties',
  paragraph: 'style:paragraph-properties',
} as const;

function rawProps(style: XmlNode | undefined, kind: keyof typeof PROPERTIES): Props {
  const props: Props = {};
  if (!style) return props;
  const holder = childrenOf(style).find((child) => tagOf(child) === PROPERTIES[kind]);
  if (holder) for (const name of attributeNames(holder)) props[name] = attr(holder, name) ?? '';
  return props;
}

class Styles {
  private readonly byName = new Map<string, XmlNode>();
  private readonly automatic = new Set<XmlNode>();
  private readonly defaults = new Map<string, XmlNode>();
  private readonly lists = new Map<string, XmlNode>();
  private readonly fonts = new Map<string, string>();

  constructor(
    readonly contentAutomatic: XmlNode,
    readonly common: XmlNode,
    fontDecls: readonly XmlNode[],
    /** The roots of the text and of the styles: where a font not yet named there is declared. */
    private readonly contentRoot: XmlNode,
    readonly stylesRoot: XmlNode,
  ) {
    for (const style of childrenOf(common)) this.add(style, false);
    for (const style of childrenOf(contentAutomatic)) this.add(style, true);
    for (const decls of fontDecls) {
      for (const face of childrenOf(decls)) {
        const name = attr(face, 'style:name');
        const family = attr(face, 'svg:font-family');
        if (name && family) this.fonts.set(name, family.replace(/^['"]|['"]$/g, ''));
      }
    }
  }

  add(style: XmlNode, automatic: boolean): void {
    const tag = tagOf(style);
    const family = attr(style, 'style:family');
    if (tag === 'style:default-style' && family) this.defaults.set(family, style);
    if (tag === 'text:list-style') {
      const name = attr(style, 'style:name');
      if (name) this.lists.set(name, style);
    }
    if (tag !== 'style:style') return;
    const name = attr(style, 'style:name');
    if (!name || !family) return;
    this.byName.set(`${family}:${name}`, style);
    if (automatic) this.automatic.add(style);
  }

  get(family: Family, name: string | undefined): XmlNode | undefined {
    return name ? this.byName.get(`${family}:${name}`) : undefined;
  }

  isAutomatic(style: XmlNode | undefined): boolean {
    return style !== undefined && this.automatic.has(style);
  }

  automaticOf(family: Family): XmlNode[] {
    return [...this.automatic].filter((style) => attr(style, 'style:family') === family);
  }

  listStyle(name: string | undefined): XmlNode | undefined {
    return name ? this.lists.get(name) : undefined;
  }

  /** The style and the ones it builds on, itself first. */
  chain(family: Family, name: string | undefined): XmlNode[] {
    const chain: XmlNode[] = [];
    let current = this.get(family, name);
    while (current && !chain.includes(current) && chain.length < 30) {
      chain.push(current);
      current = this.get(family, attr(current, 'style:parent-style-name'));
    }
    return chain;
  }

  /** The names of a paragraph style's line, itself first. */
  names(name: string | undefined): string[] {
    return this.chain('paragraph', name).map((style) => attr(style, 'style:name') ?? '');
  }

  /** What a style says in the end: the family's default, then its line from the root down. */
  props(family: Family, name: string | undefined, kind: keyof typeof PROPERTIES): Props {
    const merged: Props = {};
    const sources = [this.defaults.get(family), ...this.chain(family, name).reverse()];
    for (const style of sources) {
      for (const [key, value] of Object.entries(rawProps(style, kind))) {
        if (key === 'fo:font-size' && value.endsWith('%')) {
          const base = points(merged[key]);
          const factor = Number.parseFloat(value) / 100;
          if (base !== undefined && Number.isFinite(factor)) merged[key] = `${base * factor}pt`;
        } else merged[key] = value;
      }
    }
    return merged;
  }

  fontOf(text: Props): string | undefined {
    const named = text['style:font-name'];
    return (named && (this.fonts.get(named) ?? named)) || text['fo:font-family'] || undefined;
  }

  /**
   * The name a style says a family by (`style:font-name`): the one its part of the file
   * declares for it, else one declared there now – a style of the text names fonts of
   * content.xml, a named style those of styles.xml. Read back, `fontOf` answers the same family.
   */
  fontName(family: string, part: 'content' | 'styles' = 'content'): string {
    const root = part === 'styles' ? this.stylesRoot : this.contentRoot;
    const kids = childrenOf(root);
    let decls = kids.find((each) => tagOf(each) === 'office:font-face-decls');
    for (const face of decls ? childrenOf(decls) : []) {
      const name = attr(face, 'style:name');
      if (name && attr(face, 'svg:font-family')?.replace(/^['"]|['"]$/g, '') === family) {
        return name;
      }
    }
    // As the other part calls it, where it does; never a name that means another family.
    let name = [...this.fonts].find(([, known]) => known === family)?.[0] ?? family;
    while (
      (this.fonts.has(name) && this.fonts.get(name) !== family) ||
      (decls && childrenOf(decls).some((face) => attr(face, 'style:name') === name))
    ) {
      name += '1';
    }
    if (!decls) {
      decls = element('office:font-face-decls');
      // Its place in the file: before the styles.
      const at = kids.findIndex((each) =>
        [
          'office:styles',
          'office:automatic-styles',
          'office:master-styles',
          'office:body',
        ].includes(tagOf(each) ?? ''),
      );
      kids.splice(at < 0 ? kids.length : at, 0, decls);
    }
    childrenOf(decls).push(
      element('style:font-face', {
        'style:name': name,
        'svg:font-family': /^[A-Za-z0-9-]+$/.test(family)
          ? family
          : `'${family.replace(/'/g, '')}'`,
      }),
    );
    this.fonts.set(name, family);
    return name;
  }
}

interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: string;
  highlight: string | undefined;
}

function marksOf(text: Props): Marks {
  const weight = text['fo:font-weight'];
  const style = text['fo:font-style'];
  const underline = text['style:text-underline-style'];
  const strike = text['style:text-line-through-style'];
  const color = text['fo:color'];
  const back = text['fo:background-color'];
  return {
    bold: weight === 'bold' || Number(weight) >= 600,
    italic: style === 'italic' || style === 'oblique',
    underline: underline !== undefined && underline !== 'none',
    strike: strike !== undefined && strike !== 'none',
    color: color && HEX.test(color) ? color.toLowerCase() : '#000000',
    highlight: back && HEX.test(back) ? back.toLowerCase() : undefined,
  };
}

const ALIGNS: Record<string, WriterAlign> = {
  start: 'left',
  left: 'left',
  end: 'right',
  right: 'right',
  center: 'center',
  justify: 'justify',
};
const ALIGN_OUT: Record<WriterAlign, string> = {
  left: 'start',
  right: 'end',
  center: 'center',
  justify: 'justify',
};

function lookOf(styles: Styles, text: Props, paragraph: Props): WriterLook {
  const size = points(text['fo:font-size']) ?? 12;
  const marks = marksOf(text);
  const line = paragraph['fo:line-height'];
  let lineHeight = 1;
  if (line?.endsWith('%')) lineHeight = Number.parseFloat(line) / 100 || 1;
  else if (points(line) !== undefined) lineHeight = (points(line) ?? size) / (size * 1.2);
  return {
    font: styles.fontOf(text) ?? 'Liberation Serif',
    size,
    color: marks.color,
    bold: marks.bold,
    italic: marks.italic,
    lineHeight: Math.min(4, Math.max(0.5, lineHeight)),
    spaceBefore: Math.max(0, points(paragraph['fo:margin-top']) ?? 0),
    spaceAfter: Math.max(0, points(paragraph['fo:margin-bottom']) ?? 0),
    indentLeft: points(paragraph['fo:margin-left']) ?? 0,
    indentRight: points(paragraph['fo:margin-right']) ?? 0,
    indentFirst: points(paragraph['fo:text-indent']) ?? 0,
    align: ALIGNS[paragraph['fo:text-align'] ?? ''] ?? 'left',
  };
}

// ── Reading order ───────────────────────────────────────────────────────────

interface ParagraphItem {
  type: 'paragraph';
  node: XmlNode;
  parent: XmlNode;
  /** The lists and items around it, outermost first: list, item, list, item, … */
  chain: XmlNode[];
  list: WriterList | undefined;
  /** In an index the program writes itself: shown, never typed in. */
  generated: boolean;
  /** The write-protected section it lies in. */
  protect?: XmlNode | undefined;
  /** The text or cell it belongs to. */
  scope: XmlNode;
}
/** What is around the blocks being read. */
interface ScanContext {
  generated: boolean;
  flat: boolean;
  /** The write-protected section around them, if any. */
  protect?: XmlNode | undefined;
}
interface TableItem {
  type: 'table';
  node: XmlNode;
  parent: XmlNode;
  scope: XmlNode;
  protect?: XmlNode | undefined;
  rows: { node: XmlNode; parent: XmlNode; cells: { node: XmlNode; items: ParagraphItem[] }[] }[];
}
type Item = ParagraphItem | TableItem;

const INLINE = new Set([
  'text:span',
  'text:s',
  'text:tab',
  'text:line-break',
  'text:a',
  'text:soft-page-break',
  'text:bookmark',
  'text:bookmark-start',
  'text:bookmark-end',
]);

const PICTURE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

const missing = () => new OdtError('Diesen Absatz gibt es nicht mehr.');
/** Thrown for an operation whose target is gone: dropped, the rest of the step still goes in. */
class Dropped extends Error {}

/** The picture a frame shows, where it is one of the file's own in a known format. */
function pictureOf(frame: XmlNode): WriterPicture | undefined {
  const image = childrenOf(frame).find((each) => tagOf(each) === 'draw:image');
  const href = image ? attr(image, 'xlink:href') : undefined;
  if (!href || !PICTURE_EXTENSIONS.has(href.split('.').pop()?.toLowerCase() ?? ''))
    return undefined;
  if (!/^(\.\/)?Pictures\/[^/]+$/.test(href)) return undefined;
  const credit = readCredit(frame);
  return {
    path: href.replace(/^\.\//, ''),
    width: points(attr(frame, 'svg:width')) ?? 200,
    height: points(attr(frame, 'svg:height')) ?? 150,
    ...(credit && { credit }),
  };
}

/** The file's named style of each format that is no heading – Writer's own names. */
const NAMED_STYLE_OF = {
  text: 'Text_20_body',
  title: 'Title',
  subtitle: 'Subtitle',
  quote: 'Quotations',
  preformatted: 'Preformatted_20_Text',
  caption: 'Caption',
} as const;

/** The words of a head's or foot's lines, one line of them – its page numbers left out. */
function wordsIn(node: XmlNode): string {
  const tag = tagOf(node);
  if (tag === null) return textOf(node) ?? '';
  if (tag === 'text:page-number' || tag === 'text:page-count') return '';
  if (tag === 'text:s' || tag === 'text:tab' || tag === 'text:line-break') return ' ';
  const inner = childrenOf(node).map(wordsIn).join('');
  return tag === 'text:p' || tag === 'text:h' ? ` ${inner} ` : inner;
}
const lineOfWords = (node: XmlNode | undefined) =>
  node ? wordsIn(node).replace(/\s+/g, ' ').trim().slice(0, 500) : '';

/** A line spacing as the file says it: a share of the font's own line. */
const percent = (factor: number) => `${Math.round(factor * 100)}%`;

function sameRun(a: WriterRun, b: WriterRun): boolean {
  return (
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.italic) === Boolean(b.italic) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    Boolean(a.strike) === Boolean(b.strike) &&
    a.color === b.color &&
    a.highlight === b.highlight &&
    a.link === b.link &&
    a.font === b.font &&
    a.size === b.size &&
    a.style === b.style
  );
}

export class OdtDocument {
  private items: Item[] | null = null;
  private dirty = false;
  private stylesDirty = false;
  private signatures: Record<Family, Map<string, string> | null> = { paragraph: null, text: null };

  private constructor(
    private readonly archive: OdtArchive,
    private readonly content: XmlPart,
    private readonly stylesPart: XmlPart,
    private readonly body: XmlNode,
    private readonly styles: Styles,
  ) {
    this.assignIds();
  }

  static async open(bytes: Uint8Array): Promise<OdtDocument> {
    const archive = await OdtArchive.open(bytes);
    const read = async (path: string) => {
      try {
        return parsePart(await archive.readText(path), path);
      } catch (error) {
        if (error instanceof OdtError) throw error;
        throw new OdtError(error instanceof Error ? error.message : String(error));
      }
    };
    const content = await read('content.xml');
    const stylesPart = archive.has('styles.xml')
      ? await read('styles.xml')
      : parsePart('<office:document-styles><office:styles/></office:document-styles>', 'styles');
    const root = content.nodes.find((node) => tagOf(node) === 'office:document-content');
    const child = (node: XmlNode | undefined, tag: string) =>
      node ? childrenOf(node).find((each) => tagOf(each) === tag) : undefined;
    const body = child(child(root, 'office:body'), 'office:text');
    if (!root || !body) throw new OdtError('The file holds no text.');
    let automatic = child(root, 'office:automatic-styles');
    if (!automatic) {
      automatic = element('office:automatic-styles');
      const kids = childrenOf(root);
      kids.splice(Math.max(0, kids.indexOf(child(root, 'office:body') ?? body)), 0, automatic);
    }
    const stylesRoot = stylesPart.nodes.find((node) => tagOf(node) === 'office:document-styles');
    if (!stylesRoot) throw new OdtError('styles.xml has no styles.');
    let common = child(stylesRoot, 'office:styles');
    if (!common) {
      common = element('office:styles');
      childrenOf(stylesRoot).unshift(common);
    }
    const fontDecls = [
      child(stylesRoot, 'office:font-face-decls'),
      child(root, 'office:font-face-decls'),
    ];
    const styles = new Styles(
      automatic,
      common,
      fontDecls.filter((each): each is XmlNode => each !== undefined),
      root,
      stylesRoot,
    );
    return new OdtDocument(archive, content, stylesPart, body, styles);
  }

  /** Whether an operation changed the file. */
  get changed(): boolean {
    return this.dirty;
  }

  // ── Reading ───────────────────────────────────────────────────────────────

  private scan(container: XmlNode, scope: XmlNode, out: Item[], context: ScanContext): void {
    for (const node of childrenOf(container)) {
      const tag = tagOf(node);
      if (tag === 'text:p' || tag === 'text:h') {
        out.push({
          type: 'paragraph',
          node,
          parent: container,
          chain: [],
          list: undefined,
          generated: context.generated,
          protect: context.protect,
          scope,
        });
      } else if (tag === 'text:list') {
        this.scanList(node, [], attr(node, 'text:style-name'), scope, out, context);
      } else if (tag === 'text:section') {
        const protect = attr(node, 'text:protected') === 'true' ? node : context.protect;
        this.scan(node, scope, out, { ...context, protect });
      } else if (tag === 'table:table') {
        if (context.flat) {
          for (const row of this.rowsOf(node)) {
            for (const cell of row.cells) this.scan(cell, scope, out, context);
          }
        } else out.push(this.scanTable(node, container, scope, context));
      } else if (tag?.startsWith('text:') && tag.endsWith('-index')) {
        // „Inhaltsverzeichnis“ and its kin: the program's own text.
        for (const part of childrenOf(node)) {
          if (tagOf(part) === 'text:index-body') {
            this.scan(part, scope, out, { ...context, generated: true });
          }
        }
      } else if (tag === 'text:table-of-content') {
        for (const part of childrenOf(node)) {
          if (tagOf(part) === 'text:index-body') {
            this.scan(part, scope, out, { ...context, generated: true });
          }
        }
      } else if (tag === 'text:index-title') {
        this.scan(node, scope, out, context);
      }
    }
  }

  private scanList(
    list: XmlNode,
    above: XmlNode[],
    styleName: string | undefined,
    scope: XmlNode,
    out: Item[],
    context: ScanContext,
  ): void {
    const level = above.length / 2;
    for (const item of childrenOf(list)) {
      const tag = tagOf(item);
      if (tag !== 'text:list-item' && tag !== 'text:list-header') continue;
      const chain = [...above, list, item];
      for (const node of childrenOf(item)) {
        const inner = tagOf(node);
        if (inner === 'text:p' || inner === 'text:h') {
          out.push({
            type: 'paragraph',
            node,
            parent: item,
            chain,
            list: { kind: this.listKind(styleName, level), level: Math.min(8, level) },
            generated: context.generated,
            protect: context.protect,
            scope,
          });
        } else if (inner === 'text:list') {
          this.scanList(
            node,
            chain,
            attr(node, 'text:style-name') ?? styleName,
            scope,
            out,
            context,
          );
        }
      }
    }
  }

  private listKind(styleName: string | undefined, level: number): 'bullet' | 'number' {
    const style = this.styles.listStyle(styleName);
    const entry = style
      ? childrenOf(style).find((each) => attr(each, 'text:level') === String(level + 1))
      : undefined;
    return entry && tagOf(entry) === 'text:list-level-style-number' ? 'number' : 'bullet';
  }

  private rowsOf(table: XmlNode): { node: XmlNode; parent: XmlNode; cells: XmlNode[] }[] {
    const rows: { node: XmlNode; parent: XmlNode; cells: XmlNode[] }[] = [];
    const walk = (parent: XmlNode) => {
      for (const node of childrenOf(parent)) {
        const tag = tagOf(node);
        if (tag === 'table:table-row') {
          rows.push({
            node,
            parent,
            cells: childrenOf(node).filter((cell) => tagOf(cell) === 'table:table-cell'),
          });
        } else if (
          tag === 'table:table-header-rows' ||
          tag === 'table:table-rows' ||
          tag === 'table:table-row-group'
        ) {
          walk(node);
        }
      }
    };
    walk(table);
    return rows;
  }

  private scanTable(
    node: XmlNode,
    parent: XmlNode,
    scope: XmlNode,
    { generated, protect }: ScanContext,
  ): TableItem {
    return {
      type: 'table',
      node,
      parent,
      scope,
      protect,
      rows: this.rowsOf(node).map((row) => ({
        node: row.node,
        parent: row.parent,
        cells: row.cells.map((cell) => {
          const items: Item[] = [];
          this.scan(cell, cell, items, { generated, flat: true, protect });
          return { node: cell, items: items as ParagraphItem[] };
        }),
      })),
    };
  }

  private all(): Item[] {
    if (!this.items) {
      const items: Item[] = [];
      this.scan(this.body, this.body, items, { generated: false, flat: false });
      this.items = items;
    }
    return this.items;
  }

  private *paragraphs(): Generator<ParagraphItem> {
    for (const item of this.all()) {
      if (item.type === 'paragraph') yield item;
      else for (const row of item.rows) for (const cell of row.cells) yield* cell.items;
    }
  }

  /**
   * Every paragraph and table gets an id – the ones a file came without count up from the
   * first free `w…`, so reading the same file twice names them alike. Kept in the file with the
   * first step written.
   */
  private assignIds(): void {
    const seen = new Set<string>();
    const pending: { node: XmlNode; name: string }[] = [];
    const take = (node: XmlNode, name: string) => {
      const id = attr(node, name);
      if (id && /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(id) && !seen.has(id)) seen.add(id);
      else pending.push({ node, name });
    };
    for (const item of this.all()) {
      if (item.type === 'table') take(item.node, 'table:name');
    }
    for (const paragraph of this.paragraphs()) take(paragraph.node, 'xml:id');
    let next = 0;
    for (const { node, name } of pending) {
      let id: string;
      do {
        next += 1;
        id = `w${next}`;
      } while (seen.has(id));
      seen.add(id);
      setAttr(node, name, id);
    }
  }

  private kindOf(item: ParagraphItem): { kind: WriterKind; level?: number } {
    if (tagOf(item.node) === 'text:h') {
      const level = Number(attr(item.node, 'text:outline-level') ?? 1);
      return { kind: 'heading', level: Math.min(6, Math.max(1, Math.floor(level) || 1)) };
    }
    const names = this.styles.names(attr(item.node, 'text:style-name'));
    if (names.includes('Title')) return { kind: 'title' };
    if (names.includes('Subtitle')) return { kind: 'subtitle' };
    if (names.includes('Quotations')) return { kind: 'quote' };
    if (names.includes('Preformatted_20_Text')) return { kind: 'preformatted' };
    if (names.includes('Caption')) return { kind: 'caption' };
    return { kind: 'text' };
  }

  private readParagraph(item: ParagraphItem): WriterParagraphBlock {
    const styleName = attr(item.node, 'text:style-name');
    const text = this.styles.props('paragraph', styleName, 'text');
    const paragraph = this.styles.props('paragraph', styleName, 'paragraph');
    const leaf = this.styles.get('paragraph', styleName);
    const own = this.styles.isAutomatic(leaf) ? rawProps(leaf, 'paragraph') : {};
    // Its own line spacing is the paragraph's word, not its format's look.
    const ownLine = own['fo:line-height']?.endsWith('%')
      ? Number.parseFloat(own['fo:line-height']) / 100
      : Number.NaN;
    const spaced = Number.isFinite(ownLine) && ownLine > 0;
    const { 'fo:line-height': _line, ...unspaced } = paragraph;
    const inherited = spaced
      ? this.styles.props(
          'paragraph',
          attr(leaf as XmlNode, 'style:parent-style-name'),
          'paragraph',
        )['fo:line-height']
      : undefined;
    const look = lookOf(
      this.styles,
      text,
      spaced ? { ...unspaced, ...(inherited && { 'fo:line-height': inherited }) } : paragraph,
    );
    const runs: WriterRun[] = [];
    const pictures: WriterPicture[] = [];
    let locked = item.generated;

    const push = (value: string, marks: Marks, extra: Partial<WriterRun>, props: Props) => {
      if (value === '') return;
      const font = this.styles.fontOf(props);
      const size = points(props['fo:font-size']);
      const run: WriterRun = { text: value, ...extra };
      if (marks.bold) run.bold = true;
      if (marks.italic) run.italic = true;
      if (marks.underline) run.underline = true;
      if (marks.strike) run.strike = true;
      if (marks.color !== look.color) run.color = marks.color;
      if (marks.highlight) run.highlight = marks.highlight;
      if (font && font !== look.font) run.font = font;
      if (size !== undefined && Math.abs(size - look.size) > 0.01) run.size = size;
      const last = runs.at(-1);
      if (last && !last.picture && sameRun(last, run)) last.text += value;
      else runs.push(run);
    };
    const frame = (node: XmlNode, top: boolean, extra: Partial<WriterRun>) => {
      const picture = pictureOf(node);
      const inLine = attr(node, 'text:anchor-type') === 'as-char';
      if (picture && inLine) {
        // Standing in the line it is part of the text: one character of it.
        runs.push({
          text: WRITER_PICTURE_CHAR,
          picture,
          ...(extra.link && { link: extra.link }),
        });
        return;
      }
      if (picture) pictures.push(picture);
      // Another thing in the line, or one lying deeper: the paragraph is left alone.
      if (!top || inLine) locked = true;
    };
    const walk = (nodes: XmlNode[], props: Props, extra: Partial<WriterRun>, top: boolean) => {
      for (const node of nodes) {
        const tag = tagOf(node);
        const marks = marksOf(props);
        if (tag === null) push(textOf(node) ?? '', marks, extra, props);
        else if (tag === 'text:s') push(spaceRun(attr(node, 'text:c')), marks, extra, props);
        else if (tag === 'text:tab') push('\t', marks, extra, props);
        else if (tag === 'text:line-break') push('\n', marks, extra, props);
        else if (tag === 'text:span') {
          const name = attr(node, 'text:style-name');
          const inner = { ...props, ...this.styles.props('text', name, 'text') };
          walk(childrenOf(node), inner, name ? { ...extra, style: name } : extra, false);
        } else if (tag === 'text:a') {
          const href = attr(node, 'xlink:href') ?? '';
          const name = attr(node, 'text:style-name') ?? 'Internet_20_link';
          const inner = { ...props, ...this.styles.props('text', name, 'text') };
          if (isWriterLink(href)) walk(childrenOf(node), inner, { ...extra, link: href }, false);
          else {
            // A jump inside the document: its text shows, it is not rewritten.
            locked = true;
            walk(childrenOf(node), inner, extra, false);
          }
        } else if (tag === 'draw:frame') frame(node, top, extra);
        else if (tag === 'text:note') {
          locked = true;
          const citation = childrenOf(node).find((each) => tagOf(each) === 'text:note-citation');
          if (citation) walk(childrenOf(citation), props, extra, false);
        } else if (tag === 'office:annotation' || tag === 'office:annotation-end') {
          locked = true;
        } else if (!INLINE.has(tag)) {
          // A field, a tracked change, something drawn: its text shows as the file has it.
          locked = true;
          if (!tag.startsWith('draw:') && !tag.startsWith('text:change')) {
            walk(childrenOf(node), props, extra, false);
          }
        }
      }
    };
    walk(childrenOf(item.node), text, {}, true);
    // Pictures and not a word beside them: they stand alone.
    if (runs.length > 0 && runs.every((run) => run.picture)) {
      pictures.push(...runs.flatMap((run) => run.picture ?? []));
      runs.length = 0;
      locked = true;
    }

    const block: WriterParagraphBlock = {
      type: 'paragraph',
      id: attr(item.node, 'xml:id') ?? '',
      ...this.kindOf(item),
      runs,
      look,
    };
    const align = ALIGNS[own['fo:text-align'] ?? ''];
    if (align) block.align = align;
    if (item.list) block.list = item.list;
    if (paragraph['fo:break-before'] === 'page') block.breakBefore = true;
    if (spaced) block.lineHeight = Math.min(4, Math.max(0.5, ownLine));
    if (locked) block.locked = true;
    if (item.protect && item.scope === this.body) block.protect = true;
    if (pictures.length > 0) block.pictures = pictures;
    return block;
  }

  private readTable(item: TableItem): WriterTableBlock {
    const widths: number[] = [];
    for (const column of childrenOf(item.node)) {
      if (tagOf(column) !== 'table:table-column') continue;
      const repeat = Math.min(
        64,
        Math.max(1, Number(attr(column, 'table:number-columns-repeated') ?? 1) || 1),
      );
      const style = childrenOf(this.styles.contentAutomatic).find(
        (each) =>
          attr(each, 'style:family') === 'table-column' &&
          attr(each, 'style:name') === attr(column, 'table:style-name'),
      );
      const props = style ? childrenOf(style).find((each) => tagOf(each) !== null) : undefined;
      const width =
        points(props ? attr(props, 'style:column-width') : undefined) ??
        (Number.parseFloat((props && attr(props, 'style:rel-column-width')) || '') || 1);
      for (let index = 0; index < repeat; index += 1) widths.push(Math.max(0.01, width));
    }
    const rows = item.rows.map((row) =>
      row.cells.map((cell) => ({
        blocks: cell.items.map((each) => this.readParagraph(each)),
        ...spansOf(cell.node),
      })),
    );
    const count = Math.max(1, columnCount(rows));
    const columns = widths.length >= count ? widths.slice(0, count) : Array(count).fill(1);
    const total = columns.reduce((sum: number, width: number) => sum + width, 0);
    return {
      type: 'table',
      id: attr(item.node, 'table:name') ?? '',
      columns: columns.map((width: number) => width / total),
      rows,
      ...(item.protect && { protect: true }),
    };
  }

  /** The document's paragraphs and tables in reading order. */
  blocks(): WriterBlock[] {
    return this.all().map((item) =>
      item.type === 'paragraph' ? this.readParagraph(item) : this.readTable(item),
    );
  }

  /** All its words, a paragraph a line – for the search. */
  text(): string {
    const lines: string[] = [];
    for (const paragraph of this.paragraphs()) {
      lines.push(
        this.readParagraph(paragraph)
          .runs.map((run) => run.text)
          .join(''),
      );
    }
    return lines.join('\n');
  }

  // ── The page ──────────────────────────────────────────────────────────────

  /** The page the text is on: its master (head and foot) and its layout's sizes. */
  private pageParts(): { master: XmlNode | undefined; props: XmlNode | undefined } {
    const section = (tag: string) => {
      const found = childrenOf(this.styles.stylesRoot).find((each) => tagOf(each) === tag);
      return found ? childrenOf(found) : [];
    };
    const masters = section('office:master-styles').filter(
      (each) => tagOf(each) === 'style:master-page',
    );
    const master = masters.find((each) => attr(each, 'style:name') === 'Standard') ?? masters[0];
    const layoutName = master ? attr(master, 'style:page-layout-name') : undefined;
    const layout = section('office:automatic-styles').find(
      (each) => tagOf(each) === 'style:page-layout' && attr(each, 'style:name') === layoutName,
    );
    const props = layout
      ? childrenOf(layout).find((each) => tagOf(each) === 'style:page-layout-properties')
      : undefined;
    return { master, props };
  }

  private footerOf(master: XmlNode | undefined): XmlNode | undefined {
    return master ? childrenOf(master).find((each) => tagOf(each) === 'style:footer') : undefined;
  }

  private headerOf(master: XmlNode | undefined): XmlNode | undefined {
    return master ? childrenOf(master).find((each) => tagOf(each) === 'style:header') : undefined;
  }

  page(): WriterPage {
    const { master, props } = this.pageParts();
    const length = (name: string, fallback: number) =>
      points(props ? attr(props, name) : undefined) ?? fallback;
    const all = points(props ? attr(props, 'fo:margin') : undefined) ?? (2 * 72) / 2.54;
    const footer = this.footerOf(master);
    const header = lineOfWords(this.headerOf(master));
    const footerWords = lineOfWords(footer);
    return {
      width: length('fo:page-width', (21 * 72) / 2.54),
      height: length('fo:page-height', (29.7 * 72) / 2.54),
      marginTop: length('fo:margin-top', all),
      marginRight: length('fo:margin-right', all),
      marginBottom: length('fo:margin-bottom', all),
      marginLeft: length('fo:margin-left', all),
      numbers: footer !== undefined && JSON.stringify(footer).includes('text:page-number'),
      ...(header && { header }),
      ...(footerWords && { footer: footerWords }),
    };
  }

  // ── Styles written ────────────────────────────────────────────────────────

  /** The named style of a kind of paragraph – added to the file on demand. */
  private namedStyle(kind: WriterKind, level = 1): string {
    const name = kind === 'heading' ? `Heading_20_${level}` : NAMED_STYLE_OF[kind];
    this.ensureNamed(name);
    return name;
  }

  private ensureNamed(name: string): void {
    if (this.styles.get('paragraph', name)) return;
    const [style] = snippet(NAMED_STYLES[name] ?? '');
    if (!style) return;
    const parent = attr(style, 'style:parent-style-name');
    if (parent) this.ensureNamed(parent);
    // A family of its own (Preformatted Text's mono) needs its font face in this file too.
    const text = childrenOf(style).find((each) => tagOf(each) === 'style:text-properties');
    const family = text && attr(text, 'style:font-name');
    if (text && family) {
      const face = this.styles.fontName(family, 'styles');
      for (const key of ['style:font-name', 'style:font-name-asian', 'style:font-name-complex']) {
        setAttr(text, key, face);
      }
    }
    childrenOf(this.styles.common).push(style);
    this.styles.add(style, false);
    this.stylesDirty = true;
  }

  private ensureLinkStyle(): void {
    if (this.styles.get('text', 'Internet_20_link')) return;
    const [style] = snippet(LINK_STYLE);
    if (!style) return;
    childrenOf(this.styles.common).push(style);
    this.styles.add(style, false);
    this.stylesDirty = true;
  }

  private ensureAutomatic(marker: string, xml: string): void {
    const automatic = this.styles.contentAutomatic;
    if (childrenOf(automatic).some((each) => attr(each, 'style:name') === marker)) return;
    for (const style of snippet(xml)) {
      childrenOf(automatic).push(style);
      this.styles.add(style, true);
    }
  }

  /**
   * An automatic style: `base` (one of the file's own, copied with all it says) or a new one on
   * `parent`, changed by `change`. One that says the same exists: that one. One that says
   * nothing: its parent's name.
   */
  private derive(
    family: Family,
    base: XmlNode | undefined,
    parent: string | undefined,
    change: (text: XmlNode, paragraph: XmlNode) => void,
  ): string | undefined {
    const style = base ? cloneNode(base) : element('style:style', { 'style:family': family });
    setAttr(style, 'style:name', '');
    if (!base && parent) setAttr(style, 'style:parent-style-name', parent);
    const kids = childrenOf(style);
    const holder = (tag: string, first: boolean) => {
      let found = kids.find((each) => tagOf(each) === tag);
      if (!found) {
        found = element(tag);
        if (first) kids.unshift(found);
        else kids.push(found);
      }
      return found;
    };
    const paragraph = holder(PROPERTIES.paragraph, true);
    const text = holder(PROPERTIES.text, false);
    change(text, paragraph);
    for (const each of [paragraph, text]) {
      if (attributeNames(each).length === 0 && !hasElements(each))
        kids.splice(kids.indexOf(each), 1);
    }
    if (!hasElements(style) && !attr(style, 'style:master-page-name')) {
      return attr(style, 'style:parent-style-name');
    }
    let known = this.signatures[family];
    if (!known) {
      known = new Map();
      for (const each of this.styles.automaticOf(family)) {
        const copy = cloneNode(each);
        const name = attr(each, 'style:name') ?? '';
        setAttr(copy, 'style:name', '');
        if (!known.has(JSON.stringify(copy))) known.set(JSON.stringify(copy), name);
      }
      this.signatures[family] = known;
    }
    const signature = JSON.stringify(style);
    const existing = known.get(signature);
    if (existing) return existing;
    const prefix = family === 'text' ? 'Wt' : 'Wp';
    let number = known.size + 1;
    while (this.styles.get(family, `${prefix}${number}`)) number += 1;
    const name = `${prefix}${number}`;
    setAttr(style, 'style:name', name);
    childrenOf(this.styles.contentAutomatic).push(style);
    this.styles.add(style, true);
    known.set(signature, name);
    return name;
  }

  // ── Writing a paragraph ───────────────────────────────────────────────────

  private find(id: string): Item | undefined {
    for (const item of this.all()) {
      if (item.type === 'table') {
        if (attr(item.node, 'table:name') === id) return item;
        for (const row of item.rows) {
          for (const cell of row.cells) {
            const found = cell.items.find((each) => attr(each.node, 'xml:id') === id);
            if (found) return found;
          }
        }
      } else if (attr(item.node, 'xml:id') === id) return item;
    }
    return undefined;
  }

  private paragraph(id: string): ParagraphItem {
    const item = this.find(id);
    if (!item || item.type !== 'paragraph') throw new Dropped();
    return item;
  }

  private inline(runs: readonly WriterRun[], paragraphText: Props): XmlNode[] {
    const out: XmlNode[] = [];
    const textNodes = (value: string): XmlNode[] => {
      const nodes: XmlNode[] = [];
      // A space at the start, at the end or after a space would be dropped by a reader.
      const parts = value.split(/(\t|\n| {2,}|^ | $)/);
      for (const part of parts) {
        if (part === '') continue;
        if (part === '\t') nodes.push(element('text:tab'));
        else if (part === '\n') nodes.push(element('text:line-break'));
        else if (/^ +$/.test(part) && (part.length > 1 || parts.length > 1)) {
          if (part.length > 1 && nodes.length > 0) {
            nodes.push(textNode(' '));
            nodes.push(
              element('text:s', part.length > 2 ? { 'text:c': String(part.length - 1) } : {}),
            );
          } else
            nodes.push(element('text:s', part.length > 1 ? { 'text:c': String(part.length) } : {}));
        } else nodes.push(textNode(part));
      }
      return nodes;
    };
    const linkProps = () => this.styles.props('text', 'Internet_20_link', 'text');
    let link = null as { href: string; node: XmlNode } | null;
    const place = (piece: XmlNode[], href: string | undefined) => {
      if (!href) {
        link = null;
        out.push(...piece);
        return;
      }
      if (link?.href !== href) {
        link = {
          href,
          node: element('text:a', {
            'xlink:type': 'simple',
            'xlink:href': href,
            'text:style-name': 'Internet_20_link',
            'text:visited-style-name': 'Internet_20_link',
          }),
        };
        out.push(link.node);
      }
      childrenOf(link.node).push(...piece);
    };
    for (const run of runs) {
      if (run.text === '') continue;
      const known = this.styles.get('text', run.style);
      const automatic = this.styles.isAutomatic(known);
      if (run.link) this.ensureLinkStyle();
      const basis = {
        ...paragraphText,
        ...(run.link ? linkProps() : {}),
        ...this.styles.props('text', known ? run.style : undefined, 'text'),
      };
      const base = marksOf(basis);
      const paragraphColor = marksOf(paragraphText).color;
      const wanted = {
        bold: Boolean(run.bold),
        italic: Boolean(run.italic),
        // A link looks like one: its format's line stays under it.
        underline: Boolean(run.underline) || (run.link !== undefined && base.underline),
        strike: Boolean(run.strike),
        color: (run.color ?? (run.link ? base.color : paragraphColor)).toLowerCase(),
        highlight: run.highlight?.toLowerCase(),
        // Its own font and size, else the paragraph's – whatever the stretch's style says.
        font: run.font ?? this.styles.fontOf(paragraphText),
        size: run.size ?? points(paragraphText['fo:font-size']) ?? 12,
      };
      const baseFont = this.styles.fontOf(basis);
      const baseSize = points(basis['fo:font-size']) ?? 12;
      const name = this.derive(
        'text',
        automatic ? known : undefined,
        known && !automatic ? run.style : undefined,
        (text) => {
          const set = (names: string[], value: string) => {
            for (const each of names) setAttr(text, each, value);
          };
          if (wanted.bold !== base.bold) {
            set(
              ['fo:font-weight', 'style:font-weight-asian', 'style:font-weight-complex'],
              wanted.bold ? 'bold' : 'normal',
            );
          }
          if (wanted.italic !== base.italic) {
            set(
              ['fo:font-style', 'style:font-style-asian', 'style:font-style-complex'],
              wanted.italic ? 'italic' : 'normal',
            );
          }
          if (wanted.underline !== base.underline) {
            if (wanted.underline) {
              setAttr(text, 'style:text-underline-style', 'solid');
              setAttr(text, 'style:text-underline-width', 'auto');
              setAttr(text, 'style:text-underline-color', 'font-color');
            } else setAttr(text, 'style:text-underline-style', 'none');
          }
          if (wanted.strike !== base.strike) {
            setAttr(text, 'style:text-line-through-style', wanted.strike ? 'solid' : 'none');
            if (wanted.strike) setAttr(text, 'style:text-line-through-type', 'single');
          }
          if (wanted.color !== base.color) setAttr(text, 'fo:color', wanted.color);
          if (wanted.highlight !== base.highlight) {
            setAttr(text, 'fo:background-color', wanted.highlight ?? 'transparent');
          }
          if (wanted.font !== undefined && wanted.font !== baseFont) {
            set(
              ['style:font-name', 'style:font-name-asian', 'style:font-name-complex'],
              this.styles.fontName(wanted.font),
            );
            // A family said outright would win over the name in some readers.
            removeAttr(text, 'fo:font-family');
          }
          if (Math.abs(wanted.size - baseSize) > 0.01) {
            set(
              ['fo:font-size', 'style:font-size-asian', 'style:font-size-complex'],
              `${Number(wanted.size.toFixed(2))}pt`,
            );
          }
        },
      );
      const nodes = textNodes(run.text);
      const piece = name ? [element('text:span', { 'text:style-name': name }, nodes)] : nodes;
      place(piece, run.link);
    }
    return out;
  }

  private setParagraph(id: string, next: WriterParagraph): void {
    let item = this.paragraph(id);
    const now = this.kindOf(item);
    const level = next.kind === 'heading' ? (next.level ?? 1) : undefined;
    const sameKind = now.kind === next.kind && now.level === level;
    const currentName = attr(item.node, 'text:style-name');
    const current = this.styles.get('paragraph', currentName);
    const automatic = this.styles.isAutomatic(current);
    const named = sameKind
      ? ((automatic ? attr(current as XmlNode, 'style:parent-style-name') : currentName) ??
        'Standard')
      : this.namedStyle(next.kind, level);
    const inherited = this.styles.props('paragraph', named, 'paragraph');
    const styleName = this.derive(
      'paragraph',
      sameKind && automatic ? current : undefined,
      named,
      (_text, paragraph) => {
        if (next.align) setAttr(paragraph, 'fo:text-align', ALIGN_OUT[next.align]);
        else removeAttr(paragraph, 'fo:text-align');
        const breaks = inherited['fo:break-before'] === 'page';
        if (Boolean(next.breakBefore) === breaks) removeAttr(paragraph, 'fo:break-before');
        else setAttr(paragraph, 'fo:break-before', next.breakBefore ? 'page' : 'auto');
        if (next.lineHeight) {
          setAttr(paragraph, 'fo:line-height', percent(next.lineHeight));
          removeAttr(paragraph, 'style:line-height-at-least');
          removeAttr(paragraph, 'style:line-spacing');
        } else if (attr(paragraph, 'fo:line-height')?.endsWith('%')) {
          // As its format says; a spacing the file gave in another way stays.
          removeAttr(paragraph, 'fo:line-height');
        }
      },
    );
    rename(item.node, next.kind === 'heading' ? 'text:h' : 'text:p');
    if (next.kind === 'heading') setAttr(item.node, 'text:outline-level', String(level ?? 1));
    else removeAttr(item.node, 'text:outline-level');
    if (styleName) setAttr(item.node, 'text:style-name', styleName);
    else removeAttr(item.node, 'text:style-name');

    // What floats beside the text (a picture anchored to the paragraph) stays with it.
    const kids = childrenOf(item.node);
    const floating = kids.filter(
      (each) => tagOf(each)?.startsWith('draw:') && attr(each, 'text:anchor-type') !== 'as-char',
    );
    const text = this.styles.props('paragraph', styleName, 'text');
    kids.splice(0, kids.length, ...floating, ...this.inline(next.runs, text));

    const sameList = item.list?.kind === next.list?.kind && item.list?.level === next.list?.level;
    if (!sameList) {
      if (item.chain.length > 0) this.liftOut(item);
      this.items = null;
      if (next.list) {
        item = this.paragraph(id);
        this.wrapInList(item, next.list);
      }
    }
    this.items = null;
    this.dirty = true;
  }

  /** Takes a paragraph out of its list: what stood before it stays a list, what came after becomes one of its own. */
  private liftOut(item: ParagraphItem): void {
    const { chain, node } = item;
    const top = chain[0];
    if (!top) return;
    const container = this.parentOf(top, item.scope);
    let after: XmlNode | null = null;
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const holder = chain[index] as XmlNode;
      const child = index === chain.length - 1 ? node : (chain[index + 1] as XmlNode);
      const kids = childrenOf(holder);
      const at = kids.indexOf(child);
      const tail = kids.splice(at + 1);
      if (index === chain.length - 1) kids.splice(at, 1);
      const rest: XmlNode[] = [...(after ? [after] : []), ...tail];
      if (rest.some((each) => tagOf(each) !== null)) {
        const shell = shellOf(holder);
        childrenOf(shell).push(...rest);
        after = shell;
      } else after = null;
    }
    const kids = childrenOf(container);
    kids.splice(kids.indexOf(top) + 1, 0, node, ...(after ? [after] : []));
    // Shells left with nothing in them go, innermost first.
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const holder = chain[index] as XmlNode;
      if (hasElements(holder)) break;
      const above = index === 0 ? container : (chain[index - 1] as XmlNode);
      const siblings = childrenOf(above);
      siblings.splice(siblings.indexOf(holder), 1);
    }
  }

  /** The element `node` is a child of, searched below `scope`. */
  private parentOf(node: XmlNode, scope: XmlNode): XmlNode {
    const search = (holder: XmlNode): XmlNode | null => {
      const kids = childrenOf(holder);
      if (kids.includes(node)) return holder;
      for (const kid of kids) {
        if (tagOf(kid) === null) continue;
        const found = search(kid);
        if (found) return found;
      }
      return null;
    };
    const found = search(scope);
    if (!found) throw missing();
    return found;
  }

  private wrapInList(item: ParagraphItem, list: WriterList): void {
    const styleName = LIST_STYLES[list.kind];
    this.ensureAutomatic(styleName, listStyleXml(list.kind));
    let inner: XmlNode = element('text:list-item', {}, [item.node]);
    for (let level = 0; level < list.level; level += 1) {
      inner = element('text:list-item', {}, [element('text:list', {}, [inner])]);
    }
    const wrapped = element('text:list', { 'text:style-name': styleName }, [inner]);
    const kids = childrenOf(item.parent);
    kids.splice(kids.indexOf(item.node), 1, wrapped);
    // Lists of the same kind standing next to each other are one list: they count on together.
    const neighbour = (from: number, step: 1 | -1): XmlNode | undefined => {
      for (let index = from + step; index >= 0 && index < kids.length; index += step) {
        const each = kids[index] as XmlNode;
        if (isSpace(each)) continue;
        return tagOf(each) === 'text:list' && attr(each, 'text:style-name') === styleName
          ? each
          : undefined;
      }
      return undefined;
    };
    let merged = wrapped;
    const before = neighbour(kids.indexOf(wrapped), -1);
    if (before) {
      childrenOf(before).push(...childrenOf(wrapped));
      kids.splice(kids.indexOf(wrapped), 1);
      merged = before;
    }
    const after = neighbour(kids.indexOf(merged), 1);
    if (after) {
      childrenOf(merged).push(...childrenOf(after));
      kids.splice(kids.indexOf(after), 1);
    }
  }

  // ── Inserting and removing ────────────────────────────────────────────────

  /** A new, plain paragraph beside another one, else at the end – out of any list around it. */
  private insertPlain(
    id: string,
    place: { afterId?: string | undefined; beforeId?: string | undefined },
  ): void {
    if (this.find(id)) throw new OdtError('Diesen Absatz gibt es schon.');
    // In the file's format for text.
    const node = element('text:p', { 'xml:id': id, 'text:style-name': this.namedStyle('text') });
    const refId = place.afterId ?? place.beforeId;
    const after = place.afterId !== undefined;
    if (!refId) {
      childrenOf(this.body).push(node);
    } else {
      const ref = this.find(refId);
      if (!ref) throw new Dropped();
      if (ref.protect && ref.scope === this.body) {
        // Beside a locked one: beside its protected section, never into it.
        const kids = childrenOf(this.parentOf(ref.protect, this.body));
        kids.splice(kids.indexOf(ref.protect) + (after ? 1 : 0), 0, node);
      } else if (ref.type === 'paragraph' && ref.chain.length > 0) {
        // Beside a list's paragraph: as an item of that list first, then lifted out of it –
        // which splits the list exactly there.
        const item = ref.chain.at(-1) as XmlNode;
        const list = ref.chain.at(-2) as XmlNode;
        const fresh = element('text:list-item', {}, [node]);
        const kids = childrenOf(list);
        kids.splice(kids.indexOf(item) + (after ? 1 : 0), 0, fresh);
        this.items = null;
        const placed = this.paragraph(id);
        this.liftOut(placed);
      } else {
        const kids = childrenOf(ref.parent);
        kids.splice(kids.indexOf(ref.node) + (after ? 1 : 0), 0, node);
      }
    }
    this.items = null;
    this.dirty = true;
  }

  private remove(id: string): void {
    const item = this.find(id);
    if (!item) throw new Dropped();
    const scope = item.scope;
    const inScope =
      scope === this.body
        ? this.all().length
        : [...this.paragraphs()].filter((each) => each.scope === scope).length;
    // A text and a cell keep one paragraph: there is always somewhere to type.
    if (inScope <= 1) throw new Dropped();
    const kids = childrenOf(item.parent);
    kids.splice(kids.indexOf(item.node), 1);
    if (item.type === 'paragraph') {
      for (let index = item.chain.length - 1; index >= 0; index -= 1) {
        const holder = item.chain[index] as XmlNode;
        if (hasElements(holder)) break;
        const above =
          index === 0 ? this.parentOf(holder, scope) : (item.chain[index - 1] as XmlNode);
        const siblings = childrenOf(above);
        siblings.splice(siblings.indexOf(holder), 1);
      }
    }
    this.items = null;
    this.dirty = true;
  }

  private applyOne(op: WriterOperation): void {
    // What lies in a write-protected section (a table's cells too) is left as it is.
    if (this.find(op.id)?.protect) throw new Dropped();
    switch (op.type) {
      case 'setParagraph': {
        const item = this.paragraph(op.id);
        if (item.generated) throw new Dropped();
        this.setParagraph(op.id, op.paragraph);
        return;
      }
      case 'insertParagraph':
        this.insertPlain(op.id, op);
        this.setParagraph(op.id, op.paragraph);
        return;
      case 'remove':
        this.remove(op.id);
        return;
      case 'moveBlock':
        // Only a Markdown file's lines are moved.
        throw new Dropped();
    }
  }

  /**
   * Writes the operations in their order. One whose paragraph is gone (someone deleted it
   * meanwhile) is left out – its index is answered – and the others still go in.
   */
  apply(operations: readonly WriterOperation[]): number[] {
    const dropped: number[] = [];
    operations.forEach((op, index) => {
      try {
        this.applyOne(op);
      } catch (error) {
        if (!(error instanceof Dropped)) throw error;
        this.items = null;
        dropped.push(index);
      }
    });
    return dropped;
  }

  async toBytes(): Promise<Uint8Array> {
    this.archive.write('content.xml', buildPart(this.content));
    if (this.stylesDirty) this.archive.write('styles.xml', buildPart(this.stylesPart));
    return this.archive.toBytes();
  }
}
