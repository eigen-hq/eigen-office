import { attr, attributeNames, childrenOf, element, firstChild, tagOf, type XmlNode } from './xml';

/*
 * ODF styles resolved the way Impress reads them: a style's properties are its own over its
 * parent's (`style:parent-style-name`), down to the family's default style. Elements of a slide
 * name their styles from content.xml's automatic styles or styles.xml's common styles; those of
 * a master page from styles.xml's automatic or common styles. A parent is always a common style:
 * Impress ignores a parent named among the automatic styles (ODF allows no other).
 */

export type Properties = Record<string, string>;

/** `style:text-properties`, `style:paragraph-properties`, `style:graphic-properties`. */
export type PropertyKind = 'text' | 'paragraph' | 'graphic';

const PROPERTY_TAG: Record<PropertyKind, string> = {
  text: 'style:text-properties',
  paragraph: 'style:paragraph-properties',
  graphic: 'style:graphic-properties',
};

/** Paragraph styles may carry graphic properties under Impress's own name. */
const ALSO_TAG: Partial<Record<PropertyKind, string>> = { graphic: 'loext:graphic-properties' };

const MAX_DEPTH = 20;

/**
 * Impress's own item defaults for a drawn shape (graphic family), where neither a style nor
 * the file's default style sets one: filled in its blue, lined in its darker blue a hairline
 * wide, the text at the top of the box without distance from it – probed with a common style of
 * no properties and no parent: blue, hairline, text at the top of every kind of shape. Not
 * followed: its custom shapes growing to their text there (`draw:auto-grow-height`) – files of
 * Impress's own say whether they do.
 */
const IMPRESS_DEFAULTS: Properties = {
  'draw:fill': 'solid',
  'draw:fill-color': '#729fcf',
  'draw:stroke': 'solid',
  'svg:stroke-color': '#3465a4',
  'fo:padding-top': '0cm',
  'fo:padding-bottom': '0cm',
  'fo:padding-left': '0cm',
  'fo:padding-right': '0cm',
  'draw:textarea-vertical-align': 'top',
};

/**
 * Impress's own „standard“ graphic style (its „Default Drawing Style“), where a file has none
 * – probed (job r4, the probe without one): its default theme's green filled and lined 0.106 cm,
 * padded, the text in Liberation Sans at 18 pt. A file's „standard“ replaces it whole: what that
 * one leaves unset falls to the item defaults (probed: its padding and fill colour struck, no
 * padding and Impress's blue).
 */
const IMPRESS_STANDARD: Record<PropertyKind, Properties> = {
  graphic: {
    'draw:stroke': 'solid',
    'svg:stroke-color': '#127a02',
    'svg:stroke-width': '0.106cm',
    'draw:fill': 'solid',
    'draw:fill-color': '#18a303',
    'draw:textarea-horizontal-align': 'justify',
    'fo:padding-top': '0.125cm',
    'fo:padding-bottom': '0.125cm',
    'fo:padding-left': '0.25cm',
    'fo:padding-right': '0.25cm',
    'fo:wrap-option': 'wrap',
    'draw:shadow': 'hidden',
  },
  paragraph: {},
  text: { 'fo:font-family': 'Liberation Sans', 'fo:font-size': '18pt' },
};

/**
 * The values Impress reads of a property that takes one of a few: any other it ignores as if the
 * style did not set it – what lies under the style shows (probed, R12 probe: an area or a line
 * `weird` over a style of none draws none, over one solid the colour; tiles `weird` tiled).
 */
const KNOWN_VALUES: Readonly<Record<string, ReadonlySet<string>>> = {
  'draw:fill': new Set(['none', 'solid', 'bitmap', 'gradient', 'hatch']),
  'draw:stroke': new Set(['none', 'solid', 'dash']),
  'style:repeat': new Set(['no-repeat', 'repeat', 'stretch']),
};

/**
 * What Impress draws for an area whose gradient or hatch the file does not define (none named, or
 * a name it lacks): its own defaults (svx `xpool.cxx`: `aNullGrad`, `aNullHatch`), in the default
 * line colour – a gradient from it to white, top to bottom, and its lines across 0.2 mm apart
 * (probed, R12 probe: the gradient's colours to the pixel).
 */
export const IMPRESS_GRADIENT: XmlNode = element('draw:gradient', {
  'draw:style': 'linear',
  'draw:start-color': '#3465a4',
  'draw:end-color': '#ffffff',
  'draw:angle': '0',
  'draw:border': '0%',
});
export const IMPRESS_HATCH: XmlNode = element('draw:hatch', {
  'draw:style': 'single',
  'draw:color': '#3465a4',
  'draw:distance': '0.02cm',
  'draw:rotation': '0',
});

export const propertiesOf = (style: XmlNode, kind: PropertyKind): Properties => {
  const out: Properties = {};
  for (const tag of [PROPERTY_TAG[kind], ALSO_TAG[kind]]) {
    const node = tag && firstChild(style, tag);
    if (!node) continue;
    for (const name of attributeNames(node)) {
      const value = attr(node, name) ?? '';
      if (KNOWN_VALUES[name]?.has(value) === false) continue;
      out[name] = value;
    }
  }
  return out;
};

export class StyleIndex {
  private readonly byKey = new Map<string, XmlNode>();
  /** styles.xml's common styles: the only ones a style can have as its parent. */
  private readonly commonByKey = new Map<string, XmlNode>();
  /** The same, as nodes (`isCommon`). */
  private readonly commonStyles = new Set<XmlNode>();
  /** content.xml's automatic styles and the faces content.xml declares (`content`). */
  private readonly contentStyles = new Set<XmlNode>();
  private readonly contentFonts: Set<string> | null = null;
  private readonly defaults = new Map<string, XmlNode>();
  private readonly lists = new Map<string, XmlNode>();
  private readonly dashes = new Map<string, XmlNode>();
  private readonly markers = new Map<string, XmlNode>();
  private readonly gradients = new Map<string, XmlNode>();
  private readonly fillImages = new Map<string, XmlNode>();
  private readonly opacities = new Map<string, XmlNode>();
  private readonly hatches = new Map<string, XmlNode>();
  private readonly tableTemplates = new Map<string, XmlNode>();
  private readonly dataStyles = new Map<string, XmlNode>();
  private readonly fonts = new Map<string, string>();
  /**
   * A picture's own size (cm) as Impress takes it (`pictureCmSize`), read ahead when the file
   * opened: what a picture fill without a size of its own is laid at. `null`: not known.
   */
  pictureSize: (path: string) => { w: number; h: number } | null = () => null;

  /**
   * `containers` in lookup order: the first that has a name wins (content.xml's automatic
   * styles before the common ones). `fontDecls` are the `office:font-face-decls` of both parts.
   * `common`: styles.xml's `office:styles`, where parents are looked up. `content`: content.xml's
   * automatic styles and font declarations – Impress resolves a `style:font-name` there
   * only among content.xml's faces.
   */
  constructor(
    containers: readonly XmlNode[],
    fontDecls: readonly XmlNode[],
    common?: XmlNode,
    content?: { styles?: XmlNode; fonts?: XmlNode },
  ) {
    if (content) {
      for (const node of content.styles ? childrenOf(content.styles) : []) {
        this.contentStyles.add(node);
      }
      this.contentFonts = new Set(
        (content.fonts ? childrenOf(content.fonts) : [])
          .filter((face) => tagOf(face) === 'style:font-face')
          .map((face) => attr(face, 'style:name'))
          .filter((name): name is string => !!name),
      );
    }
    for (const node of common ? childrenOf(common) : []) {
      const name = attr(node, 'style:name');
      if (tagOf(node) === 'style:style' && name) {
        this.commonByKey.set(`${attr(node, 'style:family')}:${name}`, node);
        this.commonStyles.add(node);
      }
    }
    for (const container of containers) {
      for (const node of childrenOf(container)) {
        const tag = tagOf(node);
        const name = attr(node, 'style:name');
        if (tag === 'style:default-style') {
          const family = attr(node, 'style:family') ?? '';
          if (!this.defaults.has(family)) this.defaults.set(family, node);
        } else if (tag === 'style:style' && name) {
          const key = `${attr(node, 'style:family')}:${name}`;
          if (!this.byKey.has(key)) this.byKey.set(key, node);
        } else if (tag === 'table:table-template') {
          const template = attr(node, 'table:name') ?? attr(node, 'text:style-name');
          if (template && !this.tableTemplates.has(template))
            this.tableTemplates.set(template, node);
        } else if (
          (tag === 'number:date-style' || tag === 'number:time-style') &&
          name &&
          !this.dataStyles.has(name)
        ) {
          this.dataStyles.set(name, node);
        } else if (tag === 'text:list-style' && name && !this.lists.has(name)) {
          this.lists.set(name, node);
        } else if (tag === 'draw:stroke-dash') {
          const dash = attr(node, 'draw:name');
          if (dash && !this.dashes.has(dash)) this.dashes.set(dash, node);
        } else if (tag === 'draw:marker') {
          const marker = attr(node, 'draw:name');
          if (marker && !this.markers.has(marker)) this.markers.set(marker, node);
        } else if (
          tag === 'draw:gradient' ||
          tag === 'draw:fill-image' ||
          tag === 'draw:opacity' ||
          tag === 'draw:hatch'
        ) {
          const named =
            tag === 'draw:gradient'
              ? this.gradients
              : tag === 'draw:opacity'
                ? this.opacities
                : tag === 'draw:hatch'
                  ? this.hatches
                  : this.fillImages;
          const fill = attr(node, 'draw:name');
          if (fill && !named.has(fill)) named.set(fill, node);
        }
      }
    }
    for (const decls of fontDecls) {
      for (const face of childrenOf(decls)) {
        const name = attr(face, 'style:name');
        const family = attr(face, 'svg:font-family');
        if (tagOf(face) === 'style:font-face' && name && family && !this.fonts.has(name)) {
          this.fonts.set(name, unquote(family));
        }
      }
    }
  }

  style(family: string, name: string | undefined): XmlNode | undefined {
    return name ? this.byKey.get(`${family}:${name}`) : undefined;
  }

  has(family: string, name: string): boolean {
    return this.byKey.has(`${family}:${name}`);
  }

  /**
   * Whether `style` is a common one (styles.xml's `office:styles`), not an automatic one. A
   * shape's text takes only those: Impress never gives it the text or paragraph properties of
   * the shape's automatic style (content.xml's or, for a master's shape, styles.xml's), nor of an
   * automatic `draw:text-style-name` – only their area and line (`textContext`).
   */
  isCommon(style: XmlNode): boolean {
    return this.commonStyles.has(style);
  }

  /** The style and its parents (common styles only, as Impress reads them), root first. */
  chain(family: string, name: string | undefined): XmlNode[] {
    const chain: XmlNode[] = [];
    let current = this.style(family, name);
    while (current && chain.length < MAX_DEPTH && !chain.includes(current)) {
      chain.unshift(current);
      const parent = attr(current, 'style:parent-style-name');
      current = parent ? this.commonByKey.get(`${family}:${parent}`) : undefined;
    }
    return chain;
  }

  /**
   * What Impress lays under a graphic style chain that holds no common style – a shape of no
   * style, or of an automatic one whose parent is none or unknown: such a shape keeps the
   * document's default drawing style, the file's common „standard“, else Impress's own
   * ({@link IMPRESS_STANDARD}). A chain reaching a common style lies on the family's default
   * style alone, even when that common style has no parent (probed, job r4 probe: unstyled
   * frames, rects, custom shapes, ellipses filled and padded as „standard“; under a common style
   * of no parent Impress's blue, no padding, the default style's text).
   */
  standardUnder(family: string, chain: readonly XmlNode[]): XmlNode | 'builtin' | null {
    if (family !== 'graphic' || chain.some((style) => this.commonStyles.has(style))) return null;
    return this.commonByKey.get('graphic:standard') ?? 'builtin';
  }

  /** The properties of one kind of what lies under a chain ({@link standardUnder}). */
  standardProps(family: string, chain: readonly XmlNode[], kind: PropertyKind): Properties | null {
    const under = this.standardUnder(family, chain);
    return under === 'builtin'
      ? IMPRESS_STANDARD[kind]
      : under
        ? this.propertiesOf(under, kind)
        : null;
  }

  /**
   * The properties of one kind of the document's default drawing style: the file's common
   * „standard“, else Impress's own ({@link IMPRESS_STANDARD}).
   */
  defaultDrawingProps(kind: PropertyKind): Properties {
    const standard = this.commonByKey.get('graphic:standard');
    return standard ? this.propertiesOf(standard, kind) : IMPRESS_STANDARD[kind];
  }

  /**
   * A shape's properties of one kind as Impress resolves them, root first: for a drawn shape
   * (graphic family) its item defaults ({@link IMPRESS_DEFAULTS}), the family's default style,
   * what lies under its chain ({@link standardUnder}), its chain – a placeholder's presentation
   * style on the default style alone. Merged in order, the last wins. `own`: what the kind of
   * shape lays over all that but its chain (a picture's „no area, no line“).
   */
  shapeLayers(
    family: string,
    name: string | undefined,
    kind: PropertyKind,
    own?: Properties,
  ): Properties[] {
    const chain = this.chain(family, name);
    const fallback = this.defaultStyle('graphic');
    const standard = this.standardProps(family, chain, kind);
    return [
      ...(family === 'graphic' && kind === 'graphic' ? [IMPRESS_DEFAULTS] : []),
      ...(fallback ? [this.propertiesOf(fallback, kind)] : []),
      ...(standard ? [standard] : []),
      ...(own ? [own] : []),
      ...chain.map((style) => this.propertiesOf(style, kind)),
    ];
  }

  /**
   * A shape's properties of one kind as Impress sets them: those its own (automatic) style sets
   * on it hard (`hard`), and what it has without them (`sheet`: {@link shapeLayers} merged but
   * those). Its automatic style is the end of its chain – parents are common styles.
   */
  hardAndSheet(
    family: string,
    name: string | undefined,
    kind: PropertyKind,
  ): { hard: Properties; sheet: Properties } {
    const layers = this.shapeLayers(family, name, kind);
    const hard = this.chain(family, name).filter((style) => !this.commonStyles.has(style));
    return {
      hard: Object.assign({}, ...hard.map((style) => this.propertiesOf(style, kind))),
      sheet: Object.assign({}, ...layers.slice(0, layers.length - hard.length)),
    };
  }

  /**
   * Fontwork's letters' properties of one kind, root first: Impress draws them as a drawing of
   * their own that takes only the custom shape's own properties (its automatic style's) over the
   * document's default drawing style – the file's „standard“, else its own
   * (`CreateSdrObjectFromParagraphOutlines` copies no style's; probed, job r4: letters under a
   * common style's blue drawn in Impress's green, their automatic style's red in red).
   */
  apartLayers(family: string, name: string | undefined, kind: PropertyKind): Properties[] {
    const own = this.chain(family, name).filter((style) => !this.commonStyles.has(style));
    const fallback = this.defaultStyle('graphic');
    return [
      ...(kind === 'graphic' ? [IMPRESS_DEFAULTS] : []),
      ...(fallback ? [this.propertiesOf(fallback, kind)] : []),
      this.defaultDrawingProps(kind),
      ...own.map((style) => this.propertiesOf(style, kind)),
    ];
  }

  /** A table's look by position (`table:table-template`) by the name a table gives. */
  tableTemplate(name: string | undefined): XmlNode | undefined {
    return name ? this.tableTemplates.get(name) : undefined;
  }

  defaultStyle(family: string): XmlNode | undefined {
    return this.defaults.get(family);
  }

  /** The style's list style: its own `style:list-style-name`, or one inside its graphic properties. */
  listStyleOf(family: string, name: string | undefined): XmlNode | undefined {
    for (const style of this.chain(family, name).reverse()) {
      const named = attr(style, 'style:list-style-name');
      if (named && this.lists.has(named)) return this.lists.get(named);
      const graphic = firstChild(style, 'style:graphic-properties');
      const inner = graphic && firstChild(graphic, 'text:list-style');
      if (inner) return inner;
    }
    return undefined;
  }

  list(name: string | undefined): XmlNode | undefined {
    return name ? this.lists.get(name) : undefined;
  }

  /** How a date or time is written (`number:date-style`, `number:time-style`) by its name. */
  dataStyle(name: string | undefined): XmlNode | undefined {
    return name ? this.dataStyles.get(name) : undefined;
  }

  /** A dash pattern (`draw:stroke-dash`) by its `draw:name`. */
  dash(name: string | undefined): XmlNode | undefined {
    return name ? this.dashes.get(name) : undefined;
  }

  /** A line end (`draw:marker`, an arrow head) by its `draw:name`. */
  marker(name: string | undefined): XmlNode | undefined {
    return name ? this.markers.get(name) : undefined;
  }

  /** A gradient (`draw:gradient`) by its `draw:name`. */
  gradient(name: string | undefined): XmlNode | undefined {
    return name ? this.gradients.get(name) : undefined;
  }

  /** The gradient an area of `draw:fill-gradient-name` `name` shows ({@link IMPRESS_GRADIENT}). */
  areaGradient(name: string | undefined): XmlNode {
    return this.gradient(name) ?? IMPRESS_GRADIENT;
  }

  /** A see-through gradient (`draw:opacity`) by its `draw:name`. */
  opacity(name: string | undefined): XmlNode | undefined {
    return name ? this.opacities.get(name) : undefined;
  }

  /** A hatch (`draw:hatch`) by its `draw:name`. */
  hatch(name: string | undefined): XmlNode | undefined {
    return name ? this.hatches.get(name) : undefined;
  }

  /** The hatch an area of `draw:fill-hatch-name` `name` shows ({@link IMPRESS_HATCH}). */
  areaHatch(name: string | undefined): XmlNode {
    return this.hatch(name) ?? IMPRESS_HATCH;
  }

  /** A fill picture (`draw:fill-image`) by its `draw:name`. */
  fillImage(name: string | undefined): XmlNode | undefined {
    return name ? this.fillImages.get(name) : undefined;
  }

  /** The family name a `style:font-name` stands for. */
  font(name: string): string {
    return this.fonts.get(name) ?? name;
  }

  /**
   * A style's properties as Impress reads them: a `style:font-name` of content.xml naming a
   * face only styles.xml declares means nothing (decks started blank declare Inter there only).
   */
  propertiesOf(style: XmlNode, kind: PropertyKind): Properties {
    const props = propertiesOf(style, kind);
    const name = props['style:font-name'];
    if (
      name &&
      this.contentFonts &&
      this.contentStyles.has(style) &&
      !this.contentFonts.has(name)
    ) {
      delete props['style:font-name'];
    }
    return props;
  }

  /**
   * The `style:font-face` name for a family, for a style of content.xml: one content.xml
   * declares (Impress looks no further), else none – the family is then named as it is.
   */
  fontFaceFor(family: string): string | undefined {
    for (const [name, value] of this.fonts) {
      if (value === family && (!this.contentFonts || this.contentFonts.has(name))) return name;
    }
    return undefined;
  }
}

export const unquote = (family: string): string =>
  family
    .split(',')[0]!
    .trim()
    .replace(/^['"]|['"]$/g, '');
