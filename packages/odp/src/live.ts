import {
  FIELD_CHAR,
  linkKey,
  listNumberSchema,
  SYMBOL_FONTS,
  symbolText,
  type ElementEffects,
  type ElementLook,
  type LiveElement,
  type LiveParagraph,
  type LiveTextStyle,
  type PaintedElement,
  type PaintedLetters,
  type PaintedParagraph,
  type PaintedRun,
  type StrokeDash,
  type TextAlign,
  type TextAreaInset,
  type TextLink,
  type VerticalAlign,
  textAreaInset,
  textLinkSchema,
} from '@slider/shared';
import { darkColor } from '@slider/shared/live-text';
import { fieldOf, type FieldPage } from './fields';
import { readFills } from './fills';
import { frameOf } from './geometry';
import { propertiesOf as propsOf, type Properties, type StyleIndex, unquote } from './styles';
import { NOT_DRAWN_CHILDREN } from './not-drawn';
import { isFontwork } from './fontwork';
import { lengthToCm } from './units';
import {
  attr,
  attributeNames,
  spaceRun,
  childrenOf,
  element,
  elementChildren,
  firstChild,
  tagOf,
  textOf,
  type XmlNode,
} from './xml';

/*
 * Which texts of a slide can be typed on it (the live editor), and how they look: a text frame
 * or a shape, upright, its text in runs of font, size, colour, bold, italic, underline, strike,
 * capitals and letter spacing, with bullets and numbers. The browser types only the text, over
 * the shape drawn without it (by the browser, else a stand-in). Text the browser could not draw
 * like Impress does (numbering of several levels, symbol fonts, rotated text, …) is not typed on
 * the slide.
 */

export const PT_PER_CM = 72 / 2.54;

/** An ODF length in points, to 1/1000 – sizes written in points read back exactly. */
const pt = (value: string | undefined): number | null => {
  const points = value && /^\s*(-?(?:\d+\.?\d*|\.\d+))\s*pt\s*$/.exec(value);
  if (points) return Number(points[1]);
  const cm = lengthToCm(value);
  return cm === null ? null : Number((cm * PT_PER_CM).toFixed(3));
};

/** Thrown inside the reader: the element is not drawn live. */
class NotLive extends Error {}
/**
 * While set (`paintedText`, `cellParagraphs` with `approximate`): what is not live is read as
 * near as drawing can come to Impress (`PaintedElement`) and its reason kept here instead of
 * thrown.
 */
let passedOver: string[] | null = null;
const notLive = (why: string): void => {
  if (passedOver) passedOver.push(why);
  else throw new NotLive(why);
};

/**
 * A master's header, footer, date or page number filled for a slide: its copy no longer names its
 * `presentation:class` (`markFieldFrame`). Unlike any other shape's, its text takes its automatic
 * `draw:text-style-name` – alignment, size, colour (probed on Blue Curve's page number: honoured
 * with the class, ignored without).
 */
const FIELD_FRAMES = new WeakSet<XmlNode>();
export function markFieldFrame(node: XmlNode): void {
  FIELD_FRAMES.add(node);
}

/** Placeholders whose text Impress fills in or that are no slide content. */
const NOT_LIVE_CLASSES = new Set([
  'page-number',
  'footer',
  'header',
  'date-time',
  'notes',
  'page',
  'handout',
  'chart',
  'table',
  'object',
  'graphic',
  'orgchart',
]);

/** Shapes whose text lies in their box as a rectangle's does (no wrap, the box's padding). */
const BOX_TEXT_SHAPES = new Set([
  'draw:rect',
  'draw:polygon',
  'draw:regular-polygon',
  'draw:caption',
]);

/**
 * A shape whose text can be typed: a rectangle, a polygon, a regular polygon or a caption (its
 * text in its box, like a rectangle's – Impress's caption is a rectangle with a tail) or a
 * custom shape of any outline (its text laid out in its geometry's text area,
 * {@link shapeTextArea}), unless its text is turned.
 */
function isTextShape(node: XmlNode): boolean {
  const tag = tagOf(node);
  if (tag && BOX_TEXT_SHAPES.has(tag)) return true;
  if (tag !== 'draw:custom-shape') return false;
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  return (geometry ? (attr(geometry, 'draw:text-rotate-angle') ?? '0') : '0') === '0';
}

const ONLY_TEXT_BOX = (node: XmlNode) =>
  elementChildren(node).every((child) => {
    const tag = tagOf(child) ?? '';
    return tag === 'draw:text-box' || NOT_DRAWN_CHILDREN.has(tag);
  }) && firstChild(node, 'draw:text-box') !== undefined;

export type LiveShape = 'text' | 'shape';

/** `text` for a text frame, `shape` for a shape with text, `null` for anything else. */
export function liveShapeOf(node: XmlNode): LiveShape | null {
  const tag = tagOf(node);
  if (tag === 'draw:frame') return ONLY_TEXT_BOX(node) ? 'text' : null;
  return isTextShape(node) ? 'shape' : null;
}

/** The shape's own style: the placeholder's presentation style, else its graphic style. */
export function shapeStyleRef(node: XmlNode): {
  family: string;
  name: string | undefined;
  attribute: string;
} {
  const presentation = attr(node, 'presentation:style-name');
  if (presentation) {
    return { family: 'presentation', name: presentation, attribute: 'presentation:style-name' };
  }
  return { family: 'graphic', name: attr(node, 'draw:style-name'), attribute: 'draw:style-name' };
}

// ── Text style ───────────────────────────────────────────────────────────

/** A text style with what only drawing knows ({@link PaintedLetters}, `paintedText`). */
type Letters = LiveTextStyle & PaintedLetters;

/** `style:text-position` („super 58%“, „-33% 100%“) as a shift and scale; `null`: on the line. */
function positionOf(value: string): Letters['position'] | null {
  const [at = '0%', size = '100%'] = value.trim().split(/\s+/);
  const shift = at === 'super' ? 0.33 : at === 'sub' ? -0.33 : Number.parseFloat(at) / 100;
  const scale = Number.parseFloat(size) / 100;
  if (!Number.isFinite(shift) || !Number.isFinite(scale)) return null;
  const position = { shift: Math.max(-1, Math.min(1, shift)), scale: Math.max(0, Math.min(1, scale)) };
  return position.shift === 0 && position.scale === 1 ? null : position;
}

/**
 * Text properties Impress would draw differently than the browser does from our runs: not live.
 * Painting (`passedOver`), drawn as near as CSS comes – kept on `next`, or taken off where a
 * style further down sets them back.
 */
function checkText(props: Properties, next: Letters): void {
  const position = props['style:text-position'];
  if (position !== undefined) {
    const at = positionOf(position);
    if (at) {
      notLive('super-/subscript');
      next.position = at;
    } else delete next.position;
  }
  const variant = props['fo:font-variant'];
  if (variant === 'small-caps') {
    notLive('small caps');
    next.smallCaps = true;
  } else if (variant) delete next.smallCaps;
  // One plain line through is drawn like the browser draws it; double, bold or of letters not.
  const through = props['style:text-line-through-style'];
  if ((through ?? 'none') !== 'none') {
    const type = props['style:text-line-through-type'];
    const width = props['style:text-line-through-width'];
    // Of letters: slashes for a „/“, else X's – the two Impress knows (xmloff).
    const letters = props['style:text-line-through-text'];
    const kind: Letters['strikeKind'] = letters
      ? letters.startsWith('/')
        ? 'slash'
        : 'letters'
      : type && type !== 'single' && type !== 'none'
        ? 'double'
        : width && !['auto', 'normal'].includes(width)
          ? 'bold'
          : undefined;
    if (kind) {
      notLive('strike-through');
      next.strikeKind = kind;
    } else delete next.strikeKind;
  } else if (through) delete next.strikeKind;
  const outline = props['style:text-outline'];
  if (outline === 'true') {
    notLive('outline');
    next.outline = true;
  } else if (outline) delete next.outline;
  const scale = props['style:text-scale'];
  const share = scale ? Number.parseFloat(scale) / 100 : 1;
  if (scale && share !== 1 && share > 0 && share <= 10) {
    notLive('text scale');
    next.scale = share;
  } else if (scale) delete next.scale;
  const relief = props['style:font-relief'];
  if (relief === 'embossed' || relief === 'engraved') {
    notLive('relief');
    next.relief = relief;
  } else if (relief) delete next.relief;
}

export function applyText<Style extends Letters>(
  index: StyleIndex,
  base: Style,
  props: Properties,
  { check = true, auto = '#000000' }: { check?: boolean; auto?: string } = {},
): Style {
  const next = { ...base };
  if (check) checkText(props, next);
  const name = props['style:font-name'];
  const family = props['fo:font-family'];
  if (name) next.font = index.font(name);
  if (family) next.font = unquote(family);
  if (check && SYMBOL_FONTS.includes(next.font.toLowerCase())) notLive('symbol font');
  const size = props['fo:font-size'];
  if (size?.endsWith('%')) next.size = (base.size * Number.parseFloat(size)) / 100;
  else if (size) next.size = pt(size) ?? next.size;
  if (props['fo:color'] && /^#[0-9a-f]{6}$/i.test(props['fo:color'])) {
    next.color = props['fo:color'].toLowerCase();
    delete next.auto;
  } else if (props['style:use-window-font-color'] === 'true') {
    next.color = auto;
    if (passedOver) next.auto = true;
  }
  const weight = props['fo:font-weight'];
  if (weight) next.bold = weight === 'bold' || Number(weight) >= 600;
  const style = props['fo:font-style'];
  if (style) next.italic = style === 'italic' || style === 'oblique';
  const underline = props['style:text-underline-style'];
  if (underline) next.underline = underline !== 'none';
  const strike = props['style:text-line-through-style'];
  if (strike && strike !== 'none') next.strike = true;
  else if (strike) delete next.strike;
  // Absent when plain: `none` and no extra spacing are what the editor's text has by default.
  const transform = props['fo:text-transform'];
  if (transform === 'uppercase' || transform === 'lowercase' || transform === 'capitalize')
    next.caps = transform;
  else if (transform) delete next.caps;
  const spacing = props['fo:letter-spacing'];
  const letterSpacing = spacing && spacing !== 'normal' ? (pt(spacing) ?? 0) : spacing ? 0 : null;
  if (letterSpacing) next.letterSpacing = letterSpacing;
  const shadow = props['fo:text-shadow'];
  if (shadow && shadow !== 'none') next.shadow = true;
  else if (shadow) delete next.shadow;
  const kerning = props['style:letter-kerning'];
  if (kerning === 'true') delete next.kerning;
  else if (kerning === 'false') next.kerning = false;
  // Impress writes 0% for „not set“ in default styles; only a real transparency counts.
  const opacity = props['loext:opacity'];
  if (opacity && opacity !== '0%') {
    const share = Number.parseFloat(opacity) / 100;
    if (Number.isFinite(share) && share > 0 && share < 1)
      next.opacity = Math.round(share * 1000) / 1000;
    else if (Number.isFinite(share)) delete next.opacity;
  } else if (letterSpacing === 0) delete next.letterSpacing;
  return next;
}

// ── Paragraph style ──────────────────────────────────────────────────────

interface ParagraphLook {
  align: TextAlign;
  lineSpacing: LiveParagraph['lineSpacing'];
  spaceBefore: number;
  spaceAfter: number;
  marginLeft: number;
  indent: number;
  /** Painted (`passedOver`): `style:line-spacing`, points between its lines. */
  leading?: number;
}

const ALIGN: Record<string, TextAlign> = {
  start: 'left',
  left: 'left',
  end: 'right',
  right: 'right',
  center: 'center',
  justify: 'justify',
};

function applyParagraph(base: ParagraphLook, props: Properties): ParagraphLook {
  const next = { ...base };
  const align = props['fo:text-align'];
  if (align) next.align = ALIGN[align] ?? next.align;
  const lineHeight = props['fo:line-height'];
  if (lineHeight === 'normal') next.lineSpacing = { type: 'proportional', value: 1 };
  else if (lineHeight?.endsWith('%')) {
    next.lineSpacing = { type: 'proportional', value: Number.parseFloat(lineHeight) / 100 };
  } else if (lineHeight) {
    next.lineSpacing = { type: 'fixed', value: pt(lineHeight) ?? 0 };
  }
  const atLeast = props['style:line-height-at-least'];
  if (atLeast) next.lineSpacing = { type: 'minimum', value: pt(atLeast) ?? 0 };
  const leading = props['style:line-spacing'];
  if (leading && pt(leading)) {
    notLive('leading');
    next.leading = pt(leading) ?? 0;
  } else if (leading) delete next.leading;
  for (const [key, name] of [
    ['spaceBefore', 'fo:margin-top'],
    ['spaceAfter', 'fo:margin-bottom'],
    ['marginLeft', 'fo:margin-left'],
    ['indent', 'fo:text-indent'],
  ] as const) {
    const value = props[name];
    if (value === undefined) continue;
    // Painted: left as it was – Impress draws a share of the box as none (probed R9).
    if (value.endsWith('%')) {
      notLive('relative margin');
      continue;
    }
    next[key] = pt(value) ?? next[key];
  }
  // Painted as none of these: Impress draws a paragraph's own writing mode, border and
  // background in a shape not at all (probed R9).
  const mode = props['style:writing-mode'];
  if (mode && !['lr-tb', 'page', 'lr'].includes(mode)) notLive('writing mode');
  if (props['fo:border'] && props['fo:border'] !== 'none') notLive('paragraph border');
  const background = props['fo:background-color'];
  if (background && background !== 'transparent') notLive('paragraph background');
  return next;
}

// ── Element ──────────────────────────────────────────────────────────────

/** Where an element's text gets its look, outermost first (see {@link explainLive}). */
export interface TextContext {
  index: StyleIndex;
  /** The family default's and shape style's text and paragraph properties. */
  shapeText: (level: number) => Properties[];
  shapeParagraph: (level: number) => Properties[];
  /** What automatic text colour (`style:use-window-font-color`) draws in: `#000000` or `#ffffff`. */
  auto: string;
  /** The list style of the shape (presentation outline styles carry one). */
  shapeList: XmlNode | undefined;
  /** Drawn for a list whose own style is empty (`cellParagraphs`); left out: that empty one. */
  emptyList?: XmlNode;
  /** The slide the text is read on: what its fields show (`fieldOf`); without, their stored text. */
  page?: FieldPage;
}

/** The shape style chain for a list level: outline placeholders have a style per level. */
function levelChain(
  index: StyleIndex,
  family: string,
  name: string | undefined,
  level: number,
): XmlNode[] {
  const chain = index.chain(family, name);
  const root = chain[0];
  const rootName = root && attr(root, 'style:name');
  if (level <= 1 || !rootName?.endsWith('outline1')) return chain;
  const levelChainOf = index.chain(family, `${rootName.slice(0, -1)}${Math.min(level, 9)}`);
  return levelChainOf.length > 0 ? [...levelChainOf, ...chain.slice(1)] : chain;
}

/** sRGB's share of light for one channel (0–1). */
/** Whether Impress counts a colour dark (`darkColor`, shared with the browser's drawing). */
export { darkColor };

/**
 * `typing`: for an empty placeholder – what typing starts from takes the automatic styles' text
 * too (a layout's own look for it, `OdpMasterPage.look`): Impress draws nothing there, and
 * the text typed carries that look in styles of its own, which it draws.
 */
/**
 * `ground`: the colour Impress takes the background under the shape for (`textGround`), which
 * texts of automatic colour over no fill of their own are drawn against – `null`: light.
 */
export function textContext(
  index: StyleIndex,
  node: XmlNode,
  typing = false,
  ground: string | null = null,
): TextContext {
  const { family, name } = shapeStyleRef(node);
  const fallback = index.defaultStyle('graphic');
  const of = (kind: 'text' | 'paragraph') => (level: number) => {
    // Of an automatic style Impress gives the text only its font-independent line spacing
    // (probed: colour, size and alignment there are not drawn, its fill is; the spacing is, the
    // goldens show) – the common ones' all (`StyleIndex.isCommon`).
    const honoured = (style: XmlNode): Properties => {
      const props = index.propertiesOf(style, kind);
      if (typing || index.isCommon(style)) return props;
      const spacing = props['style:font-independent-line-spacing'];
      return spacing === undefined ? {} : { 'style:font-independent-line-spacing': spacing };
    };
    const own = levelChain(index, family, name, level);
    // Under a chain of no common style the file's „standard“ or Impress's (`standardUnder`),
    // its text decks started blank name Inter in (the family default only in older ones).
    const standard = index.standardProps(family, own, kind);
    const props: Properties[] = [
      ...(fallback ? [index.propertiesOf(fallback, kind)] : []),
      ...(standard ? [standard] : []),
      ...own.map(honoured),
    ];
    // The frame's default paragraph style (`draw:text-style-name`), alike – a master's field
    // frame's all of it.
    const field = FIELD_FRAMES.has(node);
    props.push(
      ...index
        .chain('paragraph', attr(node, 'draw:text-style-name'))
        .map((style) => (field ? index.propertiesOf(style, kind) : honoured(style))),
    );
    return props;
  };
  // Automatic text over its own solid area: white over a dark one, as Impress; over none, the
  // background's colour decides (`ground`).
  const graphic = graphicPropsOf(index, node);
  // A placeholder's style may say nothing of it: its frame unfilled.
  const fill = graphic['draw:fill'] ?? (tagOf(node) === 'draw:frame' ? 'none' : 'solid');
  const area = fill === 'solid' ? (graphic['draw:fill-color'] ?? '#729fcf') : null;
  const under = fill === 'none' ? ground : area;
  const auto = under && /^#[0-9a-f]{6}$/i.test(under) && darkColor(under) ? '#ffffff' : '#000000';
  return {
    index,
    auto,
    shapeText: of('text'),
    shapeParagraph: of('paragraph'),
    shapeList: index.listStyleOf(family, name),
  };
}

const DEFAULT_TEXT: LiveTextStyle = {
  font: 'Liberation Serif',
  size: 18,
  color: '#000000',
  bold: false,
  italic: false,
  underline: false,
  // Impress kerns only where a style says so.
  kerning: false,
};

const DEFAULT_PARAGRAPH: ParagraphLook = {
  align: 'left',
  lineSpacing: { type: 'proportional', value: 1 },
  spaceBefore: 0,
  spaceAfter: 0,
  marginLeft: 0,
  indent: 0,
};

/** Marks in the text that draw nothing and are no field: not kept where a paragraph is typed. */
const INLINE_IGNORED = new Set([
  'text:bookmark',
  'text:bookmark-start',
  'text:bookmark-end',
  'office:annotation',
  'office:annotation-end',
  'text:reference-mark',
  'text:reference-mark-start',
  'text:reference-mark-end',
]);

/** What only drawing knows of a style ({@link PaintedLetters}), to compare. */
const lettersKey = (style: Letters) =>
  JSON.stringify([
    style.smallCaps,
    style.position,
    style.strikeKind,
    style.outline,
    style.relief,
    style.scale,
    style.auto,
  ]);

const sameStyle = (a: Letters, b: Letters) =>
  a.font === b.font &&
  a.size === b.size &&
  a.color === b.color &&
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.underline === b.underline &&
  !!a.strike === !!b.strike &&
  (a.caps ?? 'none') === (b.caps ?? 'none') &&
  (a.letterSpacing ?? 0) === (b.letterSpacing ?? 0) &&
  a.kerning === b.kerning &&
  (a.opacity ?? 1) === (b.opacity ?? 1) &&
  !!a.shadow === !!b.shadow &&
  lettersKey(a) === lettersKey(b);

/** The text in `node`, plain. */
const plainTextOf = (node: XmlNode): string =>
  childrenOf(node)
    .map((child) => textOf(child) ?? plainTextOf(child))
    .join('');

function readRuns(ctx: TextContext, paragraph: XmlNode, base: Letters): PaintedRun[] {
  const runs: PaintedRun[] = [];
  // The link the text being read is in (`text:a`), if any.
  let link: TextLink | undefined;
  // Painted: a ruby's annotation, over the next run read (its base's first).
  let ruby: string | undefined;
  const push = (text: string, style: Letters) => {
    // The character a field is in the typed text (`FIELD_CHAR`) is none of the file's.
    text = text.replaceAll(FIELD_CHAR, '');
    if (!text) return;
    // Painted: a symbol font's characters as those it shows.
    if (passedOver && SYMBOL_FONTS.includes(style.font.toLowerCase()))
      text = symbolText(style.font, text);
    const last = runs.at(-1);
    if (
      last &&
      !last.field &&
      ruby === undefined &&
      last.ruby === undefined &&
      sameStyle(last, style) &&
      linkKey(last.link) === linkKey(link)
    )
      last.text += text;
    else {
      runs.push({ ...style, text, ...(link && { link }), ...(ruby !== undefined && { ruby }) });
      ruby = undefined;
    }
  };
  const styled = (node: XmlNode, style: Letters) => {
    const name = attr(node, 'text:style-name');
    const props = ctx.index.chain('text', name).map((s) => ctx.index.propertiesOf(s, 'text'));
    return props.reduce(
      (current, p) => applyText(ctx.index, current, p, { auto: ctx.auto }),
      style,
    );
  };
  const walk = (node: XmlNode, style: Letters) => {
    for (const child of childrenOf(node)) {
      const text = textOf(child);
      if (text !== null) {
        // XML whitespace inside a paragraph is collapsed by ODF (runs of spaces are `text:s`).
        push(text.replace(/[\t\n\r ]+/g, ' '), style);
        continue;
      }
      const tag = tagOf(child) ?? '';
      if (INLINE_IGNORED.has(tag)) continue;
      const field = fieldOf(ctx.index, child, ctx.page);
      if (field) runs.push({ ...style, text: FIELD_CHAR, field, ...(link && { link }) });
      else if (tag === 'text:span') walk(child, styled(child, style));
      else if (tag === 'text:a' && !link) {
        // Its text typed like any, the link a property of its runs; one the editor could not
        // carry as it is (an attribute of another namespace, too long) leaves it a stand-in.
        const { 'xlink:href': href = '', ...rest } = Object.fromEntries(
          attributeNames(child).map((name) => [name, attr(child, name) ?? '']),
        );
        const read = textLinkSchema.safeParse({ href, attributes: rest });
        if (!read.success) notLive('inline text:a');
        link = read.data;
        walk(child, style);
        link = undefined;
      } else if (tag === 'text:s') push(spaceRun(attr(child, 'text:c')), style);
      else if (tag === 'text:tab') push('\t', style);
      else if (tag === 'text:line-break') push('\n', style);
      else {
        // Painted (`passedOver`): its text as it stands – a ruby's base with its annotation over
        // it (`ruby`), the annotation not read as text.
        notLive(`inline ${tag}`);
        if (tag === 'text:ruby') {
          const note = firstChild(child, 'text:ruby-text');
          const annotation = note ? plainTextOf(note).slice(0, 200) : '';
          if (annotation) ruby = annotation;
          const base = firstChild(child, 'text:ruby-base');
          if (base) walk(base, style);
          ruby = undefined;
        } else if (tag !== 'text:ruby-text') walk(child, style);
      }
    }
  };
  walk(paragraph, base);
  return runs;
}

export interface ParagraphPlace {
  paragraph: XmlNode;
  level: number;
  /** The list style in effect, `undefined` outside a list. */
  list: XmlNode | undefined;
  /** In a `text:list-header`: indented like the level, without a bullet. */
  header: boolean;
  /** Painted: its list item counts anew from this number (`text:start-value`). */
  restart?: number;
}

export function paragraphPlaces(ctx: TextContext, container: XmlNode): ParagraphPlace[] {
  const places: ParagraphPlace[] = [];
  const walk = (node: XmlNode, level: number, list: XmlNode | undefined, header: boolean) => {
    for (const child of childrenOf(node)) {
      const tag = tagOf(child);
      if (tag === 'text:p' || tag === 'text:h')
        places.push({ paragraph: child, level, list, header });
      else if (tag === 'text:list') {
        const own = ctx.index.list(attr(child, 'text:style-name'));
        const named =
          own && ctx.emptyList && elementChildren(own).length === 0 ? ctx.emptyList : own;
        const style = named ?? list ?? ctx.shapeList;
        for (const item of childrenOf(child)) {
          const itemTag = tagOf(item);
          if (itemTag === 'text:list-item' || itemTag === 'text:list-header') {
            // Counting anew from a number: Impress's own rules, not followed live. Painted: from
            // the item's first paragraph on.
            const restart = attr(item, 'text:start-value');
            if (restart !== undefined) notLive('numbering restart');
            const first = places.length;
            walk(item, level + 1, style, itemTag === 'text:list-header');
            const from = Number(restart);
            if (restart !== undefined && places[first] && Number.isInteger(from) && from >= 0)
              places[first].restart = Math.min(from, 9999);
          }
        }
      } else if (tag === 'text:numbered-paragraph') {
        // Painted: a paragraph numbered on its own at its level, in its list style – else the
        // shape's, else Impress's own (`IMPRESS_NUMBERED`).
        notLive(`block ${tag}`);
        const at = Number(attr(child, 'text:level') ?? 1);
        const style =
          ctx.index.list(attr(child, 'text:style-name')) ?? ctx.shapeList ?? IMPRESS_NUMBERED;
        walk(child, Number.isInteger(at) ? Math.min(Math.max(at, 1), 10) : 1, style, false);
      } else if (
        tag &&
        ![
          'svg:title',
          'svg:desc',
          'draw:enhanced-geometry',
          'office:event-listeners',
          'text:soft-page-break',
        ].includes(tag)
      ) {
        // Painted: the paragraphs in it, as they come.
        notLive(`block ${tag}`);
        walk(child, level, list, header);
      }
    }
  };
  walk(container, 0, undefined, false);
  return places;
}

export function levelStyle(list: XmlNode | undefined, level: number): XmlNode | undefined {
  if (!list || level === 0) return undefined;
  return elementChildren(list).find((node) => Number(attr(node, 'text:level') ?? 1) === level);
}

function readBullet(
  ctx: TextContext,
  place: ParagraphPlace,
  look: ParagraphLook,
  first: LiveTextStyle,
): { bullet: PaintedParagraph['bullet']; marginLeft: number; indent: number } {
  const style = levelStyle(place.list, place.level);
  if (!style) return { bullet: null, marginLeft: look.marginLeft, indent: look.indent };
  const tag = tagOf(style);
  const properties = firstChild(style, 'style:list-level-properties');
  const alignment = properties && firstChild(properties, 'style:list-level-label-alignment');
  let at: number;
  let textAt: number;
  if (
    properties &&
    attr(properties, 'text:list-level-position-and-space-mode') === 'label-alignment' &&
    alignment
  ) {
    textAt = pt(attr(alignment, 'fo:margin-left')) ?? 0;
    at = textAt + (pt(attr(alignment, 'fo:text-indent')) ?? 0);
  } else {
    at = look.marginLeft + (pt(properties && attr(properties, 'text:space-before')) ?? 0);
    textAt = at + (pt(properties && attr(properties, 'text:min-label-width')) ?? 0);
  }
  /** The bullet's or number's look: its own text properties, else the text's. */
  const labelLook = (shown: string): NonNullable<PaintedParagraph['bullet']> => {
    let char = shown;
    const props = propsOf(style, 'text');
    const size = props['fo:font-size'];
    const relative = attr(style, 'text:bullet-relative-size');
    const font = props['style:font-name']
      ? ctx.index.font(props['style:font-name'])
      : props['fo:font-family']
        ? unquote(props['fo:font-family'])
        : null;
    if (font && SYMBOL_FONTS.includes(font.toLowerCase())) {
      notLive('symbol bullet');
      char = symbolText(font, char);
    }
    const color =
      props['fo:color'] && /^#[0-9a-f]{6}$/i.test(props['fo:color'])
        ? props['fo:color'].toLowerCase()
        : first.color;
    return {
      char,
      font,
      size: size?.endsWith('%')
        ? (first.size * Number.parseFloat(size)) / 100
        : relative
          ? (first.size * Number.parseFloat(relative)) / 100
          : (pt(size) ?? first.size),
      color,
      at,
      width: textAt - at,
    };
  };
  let bullet: PaintedParagraph['bullet'] = null;
  if (tag === 'text:list-level-style-bullet' && !place.header) {
    const char = attr(style, 'text:bullet-char') ?? '';
    if (char) bullet = labelLook(char);
  } else if (tag === 'text:list-level-style-number') {
    const format = attr(style, 'style:num-format') ?? '';
    if (format !== '' && !place.header) {
      const number = listNumberSchema.safeParse(format);
      // Painted: a way of counting the editor does not know („①“, „α“) in numbers.
      if (!number.success) notLive('numbering');
      // „1.1.“: the numbers of the levels above drawn too – painted as Impress draws them in a
      // shape: its own level's alone (probed R9).
      if (Number(attr(style, 'text:display-levels') ?? 1) > 1) notLive('numbering levels');
      const start = Number(attr(style, 'text:start-value') ?? 1);
      bullet = {
        ...labelLook(''),
        number: number.success ? number.data : '1',
        ...(place.restart !== undefined && { restart: place.restart }),
        ...(attr(style, 'style:num-prefix') ? { prefix: attr(style, 'style:num-prefix') } : {}),
        ...(attr(style, 'style:num-suffix') ? { suffix: attr(style, 'style:num-suffix') } : {}),
        ...(Number.isInteger(start) && start !== 1 ? { start } : {}),
      };
    }
  } else if (tag !== 'text:list-level-style-bullet') {
    notLive('picture bullets');
    // Painted: the file's picture, as high as the text's letters (its own size not read).
    const picture = attr(style, 'xlink:href');
    if (tag === 'text:list-level-style-image' && picture && !place.header)
      bullet = { ...labelLook('●'), picture: picture.slice(0, 500) };
  }
  return { bullet, marginLeft: textAt, indent: bullet ? 0 : look.indent };
}

function readParagraph(ctx: TextContext, place: ParagraphPlace): PaintedParagraph {
  const level = Math.max(1, place.level);
  const name = attr(place.paragraph, 'text:style-name');
  const paragraphChain = ctx.index.chain('paragraph', name);
  const textProps = [
    ...ctx.shapeText(level),
    ...paragraphChain.map((s) => ctx.index.propertiesOf(s, 'text')),
  ];
  // The defaults of the family hold „not set“ values Impress never draws (see `checkText`).
  const base = textProps.reduce<Letters>(
    (style, props, i) => applyText(ctx.index, style, props, { check: i > 0, auto: ctx.auto }),
    { ...DEFAULT_TEXT, color: ctx.auto, ...(passedOver && { auto: true as const }) },
  );
  const shapeParagraph = ctx.shapeParagraph(level);
  const paragraphProps = [...shapeParagraph, ...paragraphChain.map((s) => propsOf(s, 'paragraph'))];
  const look = paragraphProps.reduce(applyParagraph, DEFAULT_PARAGRAPH);
  // Read from the shape only: Impress ignores it in a paragraph's own style.
  const fontIndependent =
    shapeParagraph.reduce<string | undefined>(
      (value, props) => props['style:font-independent-line-spacing'] ?? value,
      undefined,
    ) === 'true';
  const runs = readRuns(ctx, place.paragraph, base);
  const first = runs.find((run) => run.text.trim()) ?? runs[0] ?? base;
  const { bullet, marginLeft, indent } = readBullet(ctx, place, look, first);
  const mark = runs.at(-1) ?? base;
  return {
    runs,
    mark: {
      font: mark.font,
      size: mark.size,
      color: mark.color,
      bold: mark.bold,
      italic: mark.italic,
      underline: mark.underline,
      ...(mark.strike ? { strike: true } : {}),
      ...(mark.caps ? { caps: mark.caps } : {}),
      ...(mark.letterSpacing ? { letterSpacing: mark.letterSpacing } : {}),
      ...(mark.kerning === false ? { kerning: false as const } : {}),
      ...(mark.shadow ? { shadow: true as const } : {}),
    },
    align: look.align,
    fontIndependent,
    lineSpacing: look.lineSpacing,
    spaceBefore: look.spaceBefore,
    spaceAfter: look.spaceAfter,
    marginLeft,
    indent,
    level: place.level,
    bullet,
    ...(look.leading && { leading: look.leading }),
  };
}

// ── Box ──────────────────────────────────────────────────────────────────

/**
 * The graphic properties a shape is drawn with, as Impress resolves them
 * (`StyleIndex.shapeLayers`): its item defaults, the default style's, the „standard“ style's
 * under a chain of no common style, its own chain's.
 */
export function graphicPropsOf(index: StyleIndex, node: XmlNode): Properties {
  const { family, name } = shapeStyleRef(node);
  const picture =
    tagOf(node) === 'draw:frame' &&
    !!firstChild(node, 'draw:image') &&
    !firstChild(node, 'draw:text-box');
  return Object.assign(
    {},
    ...index.shapeLayers(family, name, 'graphic', picture ? PICTURE_PROPS : undefined),
  );
}

/**
 * A picture's area and line before its style's: none – Impress sets them so on every picture
 * it reads (old files' pictures had neither), not from „standard“ (probed: a picture of no style
 * drawn without the line „standard“ gives shapes).
 */
const PICTURE_PROPS: Properties = { 'draw:fill': 'none', 'draw:stroke': 'none' };

/**
 * A dash pattern's look: dots when its parts are no longer than they are apart and short (at most
 * twice the line's width, or 0.1 cm), dashes otherwise.
 */
function dashOf(index: StyleIndex, name: string | undefined): StrokeDash {
  const pattern = index.dash(name);
  if (!pattern) return 'dash';
  const lengths = ['draw:dots1-length', 'draw:dots2-length']
    .map((key) => attr(pattern, key))
    .filter((value): value is string => !!value);
  const short = lengths.every((value) =>
    value.endsWith('%') ? parseFloat(value) <= 200 : (lengthToCm(value) ?? 0) <= 0.1,
  );
  return short ? 'dot' : 'dash';
}

/**
 * Fill and border of a shape or text frame as the editor offers them: the fill as one colour
 * (a gradient or picture reads as none) and as layers, the border as one colour or none. `shape`: whether it is a shape (filled and
 * outlined unless its style says otherwise) or a text frame (neither).
 */
export function readLook(index: StyleIndex, node: XmlNode, shape: boolean): ElementLook {
  const props = graphicPropsOf(index, node);
  const { fill, stroke } = lookOf(index, props, shape);
  const { fills, aspect, backdrop } = readFills(index, node, props, shape ? 'solid' : 'none');
  const effects = effectsOf(props);
  const shadow = effects.shadow;
  if (shadow && shadowCastTwice(index, node) && opaqueSharp(shadow))
    effects.shadow = { ...shadow, x: shadow.x * 2, y: shadow.y * 2 };
  if (backdrop && backdrop.radius > 0) effects.backdrop = backdrop.radius;
  return { fill, fills, fillAspect: aspect, stroke, effects };
}

/**
 * Whether Impress casts a custom shape's shadow twice – at its offset and at twice that: a
 * rectangle's (`draw:type` rectangle or ooxml-rect) when its common graphic styles already cast
 * one (probed: cast in the automatic style alone, once; a custom ellipse, rounded rectangle,
 * diamond, parallelogram, arrow or star, and a rect, ellipse, polygon or text frame, once –
 * Vivid's and Blue Curve's masters cast theirs twice). Opaque and sharp (`opaqueSharp`), that is
 * one shadow twice as far: `readLook` reads it so and `writeShapeStyle` writes half of it; else
 * two the browser draws one over the other (`paint.shadowTwice`).
 */
export function shadowCastTwice(index: StyleIndex, node: XmlNode): boolean {
  const ref = shapeStyleRef(node);
  if (tagOf(node) !== 'draw:custom-shape' || ref.family !== 'graphic') return false;
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  const type = geometry && attr(geometry, 'draw:type');
  if (type !== 'rectangle' && type !== 'ooxml-rect') return false;
  const common = index.chain('graphic', ref.name).filter((style) => index.isCommon(style));
  const props: Properties = Object.assign({}, ...common.map((style) => propsOf(style, 'graphic')));
  return props['draw:shadow'] === 'visible';
}

/** Whether a shadow is opaque and sharp – cast twice, one twice as far (`shadowCastTwice`). */
export function opaqueSharp(shadow: { opacity: number; blur: number }): boolean {
  return shadow.opacity === 1 && shadow.blur === 0;
}

/** A percentage as a share (0–1), `fallback` when there is none. */
function share(value: string | undefined, fallback: number): number {
  const number = value === undefined ? NaN : Number.parseFloat(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number / 100)) : fallback;
}

/** Shadow, soft edge and glow from the shape's graphic properties (Impress's defaults). */
export function effectsOf(props: Properties): ElementEffects {
  const color = (value: string | undefined, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(value ?? '') ? (value as string).toLowerCase() : fallback;
  const shadow =
    props['draw:shadow'] === 'visible'
      ? {
          x: pt(props['draw:shadow-offset-x']) ?? pt('0.2cm') ?? 0,
          y: pt(props['draw:shadow-offset-y']) ?? pt('0.2cm') ?? 0,
          blur: Math.max(0, pt(props['loext:shadow-blur']) ?? 0),
          color: color(props['draw:shadow-color'], '#808080'),
          opacity: share(props['draw:shadow-opacity'], 1),
        }
      : null;
  const blur = pt(props['loext:softedge-radius']) ?? 0;
  const radius = pt(props['loext:glow-radius']) ?? 0;
  const glow =
    radius > 0
      ? {
          radius,
          color: color(props['loext:glow-color'], '#000000'),
          opacity: 1 - share(props['loext:glow-transparency'], 0),
        }
      : null;
  // The backdrop blur is no property of Impress's: `readLook` takes it from Slider's mark.
  return { shadow, blur: blur > 0 ? blur : null, glow, backdrop: null };
}

/** {@link readLook}'s colours from the shape's graphic properties. */
function lookOf(
  index: StyleIndex,
  props: Properties,
  shape: boolean,
): Pick<ElementLook, 'fill' | 'stroke'> {
  const fillKind = props['draw:fill'] ?? (shape ? 'solid' : 'none');
  const fill =
    fillKind === 'solid' && props['loext:fill-use-slide-background'] !== 'true'
      ? (props['draw:fill-color'] ?? '#729fcf').toLowerCase()
      : null;
  const strokeKind = props['draw:stroke'] ?? (shape ? 'solid' : 'none');
  const stroke =
    strokeKind === 'solid' || strokeKind === 'dash'
      ? {
          color: (props['svg:stroke-color'] ?? '#3465a4').toLowerCase(),
          width: pt(props['svg:stroke-width']) ?? 0,
          ...(strokeKind === 'dash' ? { dash: dashOf(index, props['draw:stroke-dash']) } : {}),
        }
      : null;
  return { fill, stroke };
}

/**
 * Where a custom shape lays out its text, as insets of its box (`w`×`h` cm); `undefined`: in the
 * whole box. Not mirrored – the editor mirrors it with the element.
 */
function shapeTextArea(node: XmlNode, w: number, h: number): TextAreaInset | undefined {
  const geometry =
    tagOf(node) === 'draw:custom-shape' ? firstChild(node, 'draw:enhanced-geometry') : undefined;
  if (!geometry) return undefined;
  const equations: Record<string, string> = {};
  for (const child of elementChildren(geometry)) {
    const name = tagOf(child) === 'draw:equation' ? attr(child, 'draw:name') : undefined;
    const formula = name && attr(child, 'draw:formula');
    if (name && formula) equations[name] = formula;
  }
  return (
    textAreaInset(
      {
        type: attr(geometry, 'draw:type'),
        viewBox: attr(geometry, 'svg:viewBox'),
        modifiers: attr(geometry, 'draw:modifiers'),
        textAreas: attr(geometry, 'draw:text-areas'),
        stretchX: attr(geometry, 'draw:path-stretchpoint-x'),
        stretchY: attr(geometry, 'draw:path-stretchpoint-y'),
        equations,
      },
      w,
      h,
    ) ?? undefined
  );
}

/**
 * How far a shape's text moves in from a line width its own (automatic) style sets: half its
 * change from the width it has without it, on each side that style sets no padding of – while
 * its line shows (Impress: `TextProperties::ItemChange`, #i25616#, sets a hard line width so;
 * a padding hard too wins, `fo:padding` is none to it; probed R11: 0.35 and 0.6 cm lines over
 * „standard“'s 0.106 cm, in 0.12 and 0.25 cm). A width from a style sheet moves nothing (R9's
 * 3 pt rectangles). `null`: none.
 */
export function lineMoved(
  index: StyleIndex,
  node: XmlNode,
  props: Properties,
): { by: number; sides: Set<string> } | null {
  if (props['draw:stroke'] === 'none') return null;
  const { family, name } = shapeStyleRef(node);
  const { hard, sheet } = index.hardAndSheet(family, name, 'graphic');
  const width = hard['svg:stroke-width'];
  if (width === undefined) return null;
  const by = ((pt(width) ?? 0) - (pt(sheet['svg:stroke-width']) ?? 0)) / 2;
  const sides = ['top', 'bottom', 'left', 'right'].filter(
    (side) => hard[`fo:padding-${side}`] === undefined,
  );
  return by ? { by, sides: new Set(sides) } : null;
}

function readBox(index: StyleIndex, node: XmlNode, shape: LiveShape) {
  const props = graphicPropsOf(index, node);
  // The shape is not drawn from this (`paint`, else a stand-in): its fill and outline are read
  // for the editor's controls only.
  const { fill, stroke } = lookOf(index, props, shape === 'shape');
  // Painted: shrunk as autofit (`shrink-to-fit`), else stretched to fill the text area.
  const fit = props['draw:fit-to-size'];
  if (fit && fit !== 'false' && fit !== 'none') notLive('fit to size');
  const fitted =
    fit === 'shrink-to-fit'
      ? { shrink: true }
      : fit && fit !== 'false' && fit !== 'none'
        ? { stretch: true as const }
        : {};
  // Letters along the shape's paths: drawn as a drawing (`fontwork.ts`), not typed in.
  if (isFontwork(node)) notLive('Fontwork');
  const noWrap = noWrapOf(index, node, shape, props);
  // Painted across: Impress lays a shape's text top to bottom across too (probed R9).
  const writing = props['style:writing-mode'];
  if (writing && !['lr-tb', 'page', 'lr'].includes(writing)) notLive('writing mode');
  // Where no style says (a placeholder's presentation styles have none): none.
  const padding = { top: 0, bottom: 0, left: 0, right: 0 };
  const all = props['fo:padding'];
  const moved = lineMoved(index, node, props);
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    const value = props[`fo:padding-${side}`] ?? all;
    if (value !== undefined) padding[side] = pt(value) ?? padding[side];
    if (moved && moved.sides.has(side)) padding[side] = Math.max(0, padding[side] + moved.by);
  }
  const vertical = props['draw:textarea-vertical-align'];
  const verticalAlign: VerticalAlign =
    vertical === 'middle' || vertical === 'bottom'
      ? vertical
      : vertical === 'top' || shape === 'text'
        ? 'top'
        : 'middle';
  const grow = props['draw:auto-grow-height'];
  const autoGrow = grow === undefined ? shape === 'text' : grow === 'true';
  const shrink = props['style:shrink-to-fit'] === 'true';
  // A shape without wrap growing with its text grows in width too (Impress), shrunk text is
  // not measured without wrap.
  if (noWrap && shape === 'shape' && autoGrow) notLive('no wrap, grows');
  if (noWrap && shrink) notLive('no wrap, shrinks');
  // Wrapped in a box not „Blocksatz“: one block as wide as its longest line, by the anchor
  // (Impress's text decomposition: no least paper width then). Shrunk text keeps the whole
  // width (autofit scales it apart, `useShrinkToFit`).
  const across = props['draw:textarea-horizontal-align'];
  const anchored: LiveElement['anchored'] =
    !noWrap && !shrink && (across === 'left' || across === 'center' || across === 'right')
      ? across
      : undefined;
  return {
    fill,
    stroke,
    padding,
    verticalAlign,
    autoGrow,
    ...(noWrap ? { noWrap } : {}),
    ...(anchored ? { anchored } : {}),
    ...(shrink ? { shrink: true } : {}),
    ...fitted,
  };
}

/**
 * How a text without wrap lies in its box, as Impress lays it out (measured, `live-parity`'s
 * sample): one block as wide as its widest line, put left, centred or right by the box's
 * horizontal anchor (`draw:textarea-horizontal-align`) – „Blocksatz“ (`justify`, Impress's
 * default) fills the box and runs out of it on the side of the shape's own paragraph alignment
 * (its graphic style's, not its paragraphs': left unless centred or right). A `draw:rect` or
 * `draw:polygon` never wraps, a custom shape only without `fo:wrap-option="no-wrap"`; a text frame wraps
 * whatever `fo:wrap-option` says, unless it grows in width (`draw:auto-grow-width`): it grows
 * away from its anchor, a „Blocksatz“ one both ways – its text lies so too; only one neither
 * filled nor outlined (nothing of its box to draw grown). `undefined`: the text wraps.
 */
function noWrapOf(
  index: StyleIndex,
  node: XmlNode,
  shape: LiveShape,
  props: Properties,
): LiveElement['noWrap'] {
  const growsWide = props['draw:auto-grow-width'] === 'true';
  // A shape growing in width: not measured (none in the templates and decks).
  if (growsWide && shape === 'shape') notLive('grows in width');
  // A `draw:rect` or `draw:polygon` (no custom shape) never wraps in Impress, whatever
  // `fo:wrap-option` says.
  const wraps =
    shape === 'shape'
      ? tagOf(node) === 'draw:custom-shape' && props['fo:wrap-option'] !== 'no-wrap'
      : !growsWide;
  if (wraps) return undefined;
  // Its box drawn grown in width: not typed (a box drawn under a typed text has none to grow by).
  if (
    shape === 'text' &&
    ['draw:fill', 'draw:stroke'].some((key) => (props[key] ?? 'none') !== 'none')
  )
    notLive('grows in width, filled or outlined');
  const anchor = props['draw:textarea-horizontal-align'];
  if (anchor === 'left' || anchor === 'center' || anchor === 'right')
    return { fill: false, align: anchor };
  if (shape === 'text') return { fill: true, align: 'center' };
  const { family, name } = shapeStyleRef(node);
  const own = Object.assign({}, ...index.shapeLayers(family, name, 'paragraph'))['fo:text-align'];
  return {
    fill: true,
    align: own === 'center' ? 'center' : own === 'right' || own === 'end' ? 'right' : 'left',
  };
}

/**
 * Impress's own bullets, drawn for a list in a table cell whose style names no levels (a
 * converter's `<text:list-style style:name="…"/>`): `●` at 45 % of the text, the text 0.6 cm in.
 */
const IMPRESS_BULLETS = element(
  'text:list-style',
  {},
  Array.from({ length: 9 }, (_, i) =>
    element(
      'text:list-level-style-bullet',
      { 'text:level': String(i + 1), 'text:bullet-char': '●', 'text:bullet-relative-size': '45%' },
      [
        element('style:list-level-properties', {
          'text:space-before': `${(i * 1.2).toFixed(1)}cm`,
          'text:min-label-width': '0.6cm',
        }),
      ],
    ),
  ),
);

/**
 * Impress's own numbering of a shape's text (sd's standard style sheet, `PutNumBulletItem`):
 * `●` in OpenSymbol at 45 % of the text, level n's text (n × 0.6) cm in, its bullet 0.6 cm
 * before – for a numbered paragraph where neither it nor its shape names a list style.
 */
const IMPRESS_NUMBERED = element(
  'text:list-style',
  {},
  Array.from({ length: 10 }, (_, i) =>
    element(
      'text:list-level-style-bullet',
      {
        'text:level': String(i + 1),
        'text:bullet-char': '●',
        'text:bullet-relative-size': '45%',
      },
      [
        element(
          'style:list-level-properties',
          {
            'text:list-level-position-and-space-mode': 'label-alignment',
          },
          [
            element('style:list-level-label-alignment', {
              'fo:margin-left': `${((i + 1) * 0.6).toFixed(1)}cm`,
              'fo:text-indent': '-0.6cm',
            }),
          ],
        ),
        element('style:text-properties', { 'fo:font-family': 'OpenSymbol' }),
      ],
    ),
  ),
);

/**
 * A table cell's paragraphs (`ElementPaint.table`), read as a text frame's: their text and
 * paragraph looks over `text` and `paragraph` (the cell's styles' properties, root first), the
 * automatic colour `auto`. `why`: what keeps it from being drawn live – with `approximate` read
 * all the same, what is not live passed over (small caps as plain letters, ruby as its text …),
 * `why` naming it.
 */
export function cellParagraphs(
  index: StyleIndex,
  cell: XmlNode,
  text: readonly Properties[],
  paragraph: readonly Properties[],
  auto: string,
  approximate = false,
): { paragraphs: PaintedParagraph[] | null; why: string | null } {
  if (approximate) {
    passedOver = [];
    try {
      const paragraphs = cellParagraphs(index, cell, text, paragraph, auto);
      return { paragraphs: paragraphs.paragraphs, why: passedOver[0] ?? null };
    } finally {
      passedOver = null;
    }
  }
  const ctx: TextContext = {
    index,
    auto,
    shapeText: () => [...text],
    shapeParagraph: () => [...paragraph],
    shapeList: undefined,
    emptyList: IMPRESS_BULLETS,
  };
  try {
    return {
      paragraphs: paragraphPlaces(ctx, cell).map((place) => readParagraph(ctx, place)),
      why: null,
    };
  } catch (error) {
    if (error instanceof NotLive) return { paragraphs: null, why: error.message };
    throw error;
  }
}

/**
 * A drawn shape's own text read as a text frame's (`textContext`), from `container`'s paragraphs
 * – a dimension line's label (`measure.ts`). `null`: not drawn so.
 */
export function shapeParagraphs(
  index: StyleIndex,
  node: XmlNode,
  container: XmlNode,
): LiveParagraph[] | null {
  const ctx = textContext(index, node);
  try {
    return paragraphPlaces(ctx, container).map((place) => readParagraph(ctx, place));
  } catch (error) {
    if (error instanceof NotLive) return null;
    throw error;
  }
}

/**
 * The element's text as the browser draws it while it is typed in, or `null` (with the reason,
 * for tests) when it cannot be typed on the slide.
 */
export function explainLive(
  index: StyleIndex,
  node: XmlNode,
  ground: string | null = null,
  /** The slide it is read on: what its fields show. */
  page?: FieldPage,
): { live: LiveElement | null; why: string | null } {
  try {
    const shape = liveShapeOf(node);
    if (!shape) return { live: null, why: 'not a text frame or rectangle' };
    const frame = frameOf(node);
    if (!frame) return { live: null, why: 'transformed' };
    const role = attr(node, 'presentation:class');
    if (role && NOT_LIVE_CLASSES.has(role)) return { live: null, why: `placeholder ${role}` };
    if (attr(node, 'draw:text-rotate-angle') && attr(node, 'draw:text-rotate-angle') !== '0')
      return { live: null, why: 'rotated text' };
    return { live: readElement(index, node, shape, frame.box, ground, page), why: null };
  } catch (error) {
    if (error instanceof NotLive) return { live: null, why: error.message };
    throw error;
  }
}

/** Shapes with text of their own besides those typed ({@link liveShapeOf}): painted. */
const PAINTED_TEXT_SHAPES = new Set([
  'draw:custom-shape',
  'draw:ellipse',
  'draw:circle',
  'draw:path',
  'draw:polyline',
  'draw:rect',
  'draw:polygon',
  'draw:regular-polygon',
  'draw:caption',
]);

/**
 * Text the editor cannot type (`explainLive` gives `null`) as the browser draws it, as near as
 * it comes to Impress (`ElementPaint.text`): what is not live passed over as drawing allows
 * (`passedOver`) – small capitals, ruby, numbering of several levels, a shape's text turned, any
 * outline's and placeholder's text, read in its drawn box `box` (`drawnFrameOf`). `null`: no
 * text frame or shape with text.
 */
export function paintedText(
  index: StyleIndex,
  node: XmlNode,
  box: { w: number; h: number },
  ground: string | null = null,
  page?: FieldPage,
): PaintedElement | null {
  const tag = tagOf(node) ?? '';
  const shape: LiveShape | null =
    liveShapeOf(node) ??
    (tag === 'draw:frame'
      ? firstChild(node, 'draw:text-box')
        ? 'text'
        : null
      : PAINTED_TEXT_SHAPES.has(tag)
        ? 'shape'
        : null);
  if (!shape) return null;
  // Turned counter-clockwise: a custom shape's geometry says so, an old file the shape.
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  const angle = Number(
    (geometry && attr(geometry, 'draw:text-rotate-angle')) ??
      attr(node, 'draw:text-rotate-angle') ??
      0,
  );
  const rotate = Number.isFinite(angle) ? (((angle % 360) + 540) % 360) - 180 : 0;
  passedOver = [];
  try {
    const text = readElement(index, node, shape, box, ground, page);
    return rotate ? { ...text, rotate } : text;
  } catch (error) {
    if (error instanceof NotLive) return null;
    throw error;
  } finally {
    passedOver = null;
  }
}

/** {@link explainLive}'s and {@link paintedText}'s text: its box and paragraphs. */
function readElement(
  index: StyleIndex,
  node: XmlNode,
  shape: LiveShape,
  box: { w: number; h: number },
  ground: string | null,
  page: FieldPage | undefined,
): PaintedElement {
  const role = attr(node, 'presentation:class');
  const look = readBox(index, node, shape);
  const textArea = shapeTextArea(node, box.w, box.h);
  const container =
    shape === 'text' ? ((firstChild(node, 'draw:text-box') as XmlNode | undefined) ?? node) : node;
  let ctx: TextContext = { ...textContext(index, node, false, ground), page };
  const places = paragraphPlaces(ctx, container);
  // An empty placeholder: one empty paragraph in its layout's look, which typing starts from.
  if (places.length === 0 && role) {
    places.push({ paragraph: element('text:p'), level: 0, list: undefined, header: false });
    ctx = { ...textContext(index, node, true, ground), page };
  }
  const paragraphs = places.map((place) => readParagraph(ctx, place));
  const empty = paragraphs.every((paragraph) => paragraph.runs.every((run) => !run.text.trim()));
  const placeholder = attr(node, 'presentation:placeholder') === 'true' && empty;
  return { ...look, ...(textArea ? { textArea } : {}), placeholder, paragraphs };
}
