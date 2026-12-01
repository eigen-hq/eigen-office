import type { ElementLook, ElementPaint, LiveRun, MeasurePaint } from '@slider/shared';
import { graphicPropsOf, shapeParagraphs } from './live';
import { paintMarkersOf, strokeDashes, type PaintRefusal } from './paint';
import type { StyleIndex } from './styles';
import { lengthToCm } from './units';
import { attr, childrenOf, element, tagOf, textNode, type XmlNode } from './xml';

/*
 * A dimension line (`draw:measure`) for the browser to draw (`ElementPaint.measure`,
 * `layMeasure`): its points, Impress's distances and placing, its label with the value
 * filled in as Impress fills it (`SdrMeasureObj::TakeRepresentation`).
 */

const PT_PER_CM = 72 / 2.54;

/**
 * Impress's item defaults for what a style leaves unset (`SdrMeasure…Item`, probed): the
 * main line 0.8 cm off the measured points, the help lines 0.2 cm past it and 0.1 cm short of
 * the points, two decimals.
 */
const DEFAULTS = { lineDistance: 0.8, overhang: 0.2, guideDistance: 0.1, decimals: 2 };

/**
 * Centimetres per unit (`draw:unit`) and how Impress writes it. Left out or `automatic`: its
 * user interface's unit – an English Impress measured in inches (probed).
 */
const UNITS: Record<string, { cm: number; label: string }> = {
  mm: { cm: 0.1, label: 'mm' },
  cm: { cm: 1, label: 'cm' },
  m: { cm: 100, label: 'm' },
  km: { cm: 100_000, label: 'km' },
  pt: { cm: 2.54 / 72, label: 'pt' },
  pc: { cm: 2.54 / 6, label: 'pc' },
  inch: { cm: 2.54, label: '"' },
  ft: { cm: 30.48, label: "'" },
  mi: { cm: 160_934.4, label: 'miles' },
};
const UI_UNIT = 'inch';

const HORIZONTAL: Record<string, MeasurePaint['horizontal']> = {
  automatic: 'auto',
  'left-outside': 'left',
  inside: 'center',
  'right-outside': 'right',
};
const VERTICAL: Record<string, MeasurePaint['vertical']> = {
  automatic: 'auto',
  above: 'above',
  center: 'center',
  below: 'below',
};

/**
 * The measured length as Impress writes it: rounded to `decimals`, trailing zeros (and a bare
 * point) cut – its „automatic decimal places“.
 */
export function measureValue(lengthCm: number, unit: string | undefined, decimals: number): string {
  const per = UNITS[unit && unit !== 'automatic' ? unit : UI_UNIT] ?? UNITS[UI_UNIT]!;
  const fixed = (lengthCm / per.cm).toFixed(Math.max(0, Math.min(decimals, 10)));
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

/** `node`'s text with its `text:measure` fields filled in: value, unit, gaps (empty upright). */
function filled(node: XmlNode, value: string, unit: string): XmlNode {
  if (tagOf(node) === 'text:measure') {
    const kind = attr(node, 'text:kind');
    return textNode(kind === 'value' ? value : kind === 'unit' ? unit : '');
  }
  const tag = tagOf(node);
  if (!tag) return node;
  const attributes: Record<string, string> = {};
  for (const name of ['text:style-name', 'text:c']) {
    const own = attr(node, name);
    if (own !== undefined) attributes[name] = own;
  }
  return element(
    tag,
    attributes,
    childrenOf(node).map((child) => filled(child, value, unit)),
  );
}

/**
 * How the browser draws dimension line `node` (`ElementPaint.measure`), its look `look`; or
 * `undefined` with the reason in `why`.
 */
export function measurePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  look: ElementLook | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const refuse = (reason: string) => {
    if (why) why.reason = reason;
    return undefined;
  };
  const props = graphicPropsOf(styles, node);
  const point = (x: string, y: string) => {
    const [cx, cy] = [lengthToCm(attr(node, x)), lengthToCm(attr(node, y))];
    return cx == null || cy == null ? null : { x: cx * PT_PER_CM, y: cy * PT_PER_CM };
  };
  const from = point('svg:x1', 'svg:y1');
  const to = point('svg:x2', 'svg:y2');
  if (!from || !to) return refuse('Maßlinie ohne Enden');
  // A `draw:transform` Impress leaves out: it lays the line by its points alone (probed – turned
  // and moved alike). `draw:parallel="false"` it lays as parallel (probed, every direction).
  // A shadow it casts of lines, ends and label in the shadow's colour, moved (`MeasureView`); a
  // soft one it blurs into a box behind the label – not drawn.
  if (look?.effects.shadow && look.effects.shadow.blur > 0) return refuse('Schatten weich');
  const markers = paintMarkersOf(styles, props);
  if (markers === null) return refuse('Linienenden');
  const stroke = look?.stroke ?? null;
  const dashes = stroke?.dash
    ? strokeDashes(styles, props['draw:stroke-dash'], stroke.width)
    : null;
  if (stroke?.dash && !dashes) return refuse('Strichmuster unlesbar');

  const length = (key: string, fallback: number) =>
    (lengthToCm(props[key]) ?? fallback) * PT_PER_CM;
  const lengthCm = Math.hypot(to.x - from.x, to.y - from.y) / PT_PER_CM;
  const decimals = Number.parseInt(props['draw:decimal-places'] ?? '', 10);
  const unitName = props['draw:unit'];
  const value = measureValue(
    lengthCm,
    unitName,
    Number.isFinite(decimals) ? decimals : DEFAULTS.decimals,
  );
  const unit =
    props['draw:show-unit'] === 'true'
      ? (UNITS[unitName && unitName !== 'automatic' ? unitName : UI_UNIT]?.label ?? '')
      : '';
  // Its own paragraphs with the fields filled in; none: Impress's – value, space, unit.
  const own = childrenOf(node).filter((child) => tagOf(child) === 'text:p');
  const paragraphs = own.length
    ? own.map((paragraph) => filled(paragraph, value, unit))
    : [element('text:p', {}, [textNode(`${value} ${unit}`)])];
  const read = shapeParagraphs(styles, node, element('draw:text-box', {}, paragraphs));
  if (!read) return refuse('Maßtext nicht lesbar');
  const label: LiveRun[] = read.flatMap((paragraph) => paragraph.runs);
  const padding = (side: string) => length(`fo:padding-${side}`, 0);
  return {
    outline: 'measure',
    radius: 0,
    ...(markers && { markers }),
    ...(dashes && { dashes }),
    measure: {
      from,
      to,
      lineDistance: length('draw:line-distance', DEFAULTS.lineDistance),
      overhang: length('draw:guide-overhang', DEFAULTS.overhang),
      guideDistance: length('draw:guide-distance', DEFAULTS.guideDistance),
      guides: [length('draw:start-guide', 0), length('draw:end-guide', 0)],
      below: props['draw:placing'] === 'below',
      horizontal: HORIZONTAL[props['draw:measure-align'] ?? 'automatic'] ?? 'auto',
      vertical: VERTICAL[props['draw:measure-vertical-align'] ?? 'automatic'] ?? 'auto',
      padding: {
        top: padding('top'),
        right: padding('right'),
        bottom: padding('bottom'),
        left: padding('left'),
      },
      label,
    },
  };
}
