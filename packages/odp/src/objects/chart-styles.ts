import type { ChartLook, ChartTextStyle } from '@slider/shared';
import { lengthToCm } from '../units';
import { attr, childrenOf, firstChild, tagOf, type XmlNode, type XmlPart } from '../xml';

/*
 * A chart's styles (`style:family="chart"`): its object's automatic styles before its common ones
 * (`Object 1/content.xml`, `Object 1/styles.xml`), each over its parents.
 */

/** A style's properties, all three kinds in one map (their names do not overlap). */
export type ChartProps = Readonly<Record<string, string>>;

const PROPERTY_KINDS = [
  'style:chart-properties',
  'style:graphic-properties',
  'style:text-properties',
];
const PT_PER_CM = 72 / 2.54;
/** A style's parents followed at most this far (a loop in a file ends there). */
const MAX_DEPTH = 16;

export class ChartStyles {
  private readonly styles = new Map<string, XmlNode>();
  private readonly fonts = new Map<string, string>();

  constructor(parts: readonly XmlPart[]) {
    for (const part of parts) {
      for (const root of part.nodes) {
        for (const section of childrenOf(root)) {
          const tag = tagOf(section);
          if (tag === 'office:font-face-decls') {
            for (const face of childrenOf(section)) {
              const name = attr(face, 'style:name');
              const family = attr(face, 'svg:font-family');
              if (name && family && !this.fonts.has(name)) this.fonts.set(name, family);
            }
          }
          if (tag !== 'office:automatic-styles' && tag !== 'office:styles') continue;
          for (const style of childrenOf(section)) {
            const name = tagOf(style) === 'style:style' ? attr(style, 'style:name') : undefined;
            if (name && !this.styles.has(name)) this.styles.set(name, style);
          }
        }
      }
    }
  }

  /** A style's properties over its parents' (`{}` for none). */
  props(name: string | undefined): ChartProps {
    const chain: XmlNode[] = [];
    for (let at = name; at && chain.length < MAX_DEPTH;) {
      const style = this.styles.get(at);
      if (!style || chain.includes(style)) break;
      chain.unshift(style);
      at = attr(style, 'style:parent-style-name');
    }
    const out: Record<string, string> = {};
    for (const style of chain) {
      for (const kind of PROPERTY_KINDS) {
        const node = firstChild(style, kind);
        const attributes = node?.[':@'];
        if (attributes && typeof attributes === 'object' && !Array.isArray(attributes)) {
          for (const key of Object.keys(attributes)) {
            const value = attr(node as XmlNode, key);
            if (value !== undefined) out[key] = value;
          }
        }
      }
    }
    return out;
  }

  /** An element's style by its `chart:style-name`. */
  of(node: XmlNode | undefined): ChartProps {
    return node ? this.props(attr(node, 'chart:style-name')) : {};
  }

  /** The text a style sets, over `base`. */
  text(props: ChartProps, base: ChartTextStyle): ChartTextStyle {
    const size = lengthToCm(props['fo:font-size']);
    const family =
      props['fo:font-family'] ??
      (props['style:font-name'] && this.fonts.get(props['style:font-name']));
    const weight = props['fo:font-weight'];
    const style = props['fo:font-style'];
    const out: ChartTextStyle = {
      ...base,
      ...(size !== null && size > 0 && { size: round(size * PT_PER_CM) }),
      ...(colorOf(props['fo:color']) && { color: colorOf(props['fo:color'])! }),
    };
    const unquoted = family?.trim().replace(/^['"]|['"]$/g, '');
    if (unquoted) out.family = unquoted.slice(0, 100);
    if (weight) out.bold = weight === 'bold' || Number(weight) >= 600;
    if (style) out.italic = style === 'italic' || style === 'oblique';
    return out;
  }
}

/** An area and line as a style sets them, over the defaults of its kind of element. */
export function lookOf(
  props: ChartProps,
  defaults: { fill: string | null; stroke: string | null; strokeWidth?: number },
): ChartLook {
  const fillKind = props['draw:fill'];
  const fill =
    fillKind === 'none'
      ? null
      : fillKind !== undefined || props['draw:fill-color'] || defaults.fill
        ? (colorOf(props['draw:fill-color']) ?? defaults.fill ?? '#729fcf')
        : null;
  const strokeKind = props['draw:stroke'];
  const stroke =
    strokeKind === 'none'
      ? null
      : strokeKind !== undefined || defaults.stroke
        ? (colorOf(props['svg:stroke-color']) ?? defaults.stroke ?? '#000000')
        : null;
  const width = lengthToCm(props['svg:stroke-width']);
  const fillOpacity = share(props['draw:opacity']);
  const strokeOpacity = share(props['svg:stroke-opacity']);
  return {
    fill,
    stroke,
    strokeWidth:
      width !== null && width >= 0 ? round(width * PT_PER_CM) : (defaults.strokeWidth ?? 0),
    ...(fillOpacity !== undefined && { fillOpacity }),
    ...(strokeOpacity !== undefined && { strokeOpacity }),
  };
}

/** `#rrggbb` in lower case, else `undefined`. */
export function colorOf(value: string | undefined): string | undefined {
  const color = value?.trim().toLowerCase();
  return color && /^#[0-9a-f]{6}$/.test(color) ? color : undefined;
}

/** A percentage (`30%`) as a share, `undefined` when none or 100 %. */
export function share(value: string | undefined): number | undefined {
  if (!value?.trim().endsWith('%')) return undefined;
  const percent = Number.parseFloat(value);
  if (!Number.isFinite(percent) || percent >= 100) return undefined;
  return Math.max(0, round(percent / 100));
}

/** A length in pt, `undefined` when none. */
export function points(value: string | undefined): number | undefined {
  const cm = lengthToCm(value);
  return cm === null ? undefined : round(cm * PT_PER_CM);
}

export const round = (value: number): number => Math.round(value * 1000) / 1000;
