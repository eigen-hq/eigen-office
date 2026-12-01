import {
  arrowHeadWidth,
  hasHead,
  headsOf,
  lineEnds,
  turnedLine,
  type ElementFlip,
  type ElementLook,
  type ElementPaint,
  type LineHeads,
  type LiveElement,
} from '@slider/shared';
import { transformedEnds, type CmBox } from './geometry';
import { graphicPropsOf, shapeParagraphs } from './live';
import { lineEndsOf, paintMarkersOf, refuse, strokeDashes, type PaintRefusal } from './paint';
import type { Properties, StyleIndex } from './styles';
import { cm, lengthToCm } from './units';
import { readParagraphs } from './text';
import { attr, element, setAttr, tagOf, type XmlNode } from './xml';

/*
 * Straight lines (`draw:line`) as the editor works on them: their ends are the corners of their
 * box (`lineEnds`), the way they run their `flip`; an arrow head is Impress's own „Arrow“
 * marker at an end – what PowerPoint takes as its medium triangle.
 */

const PT_PER_CM = 72 / 2.54;

/** Impress's standard arrow head, as it writes it into styles.xml. */
export const ARROW_MARKER = {
  'draw:name': 'Arrow',
  'svg:viewBox': '0 0 20 30',
  'svg:d': 'M10 0l-10 30h20z',
} as const;

/** The marker element Impress writes for its arrow head. */
export const arrowMarker = (): XmlNode => element('draw:marker', { ...ARROW_MARKER });

/** Whether `marker` is Impress's „Arrow“ as it writes it. */
const isArrow = (marker: XmlNode | undefined): boolean =>
  !!marker &&
  attr(marker, 'svg:viewBox')?.trim() === ARROW_MARKER['svg:viewBox'] &&
  attr(marker, 'svg:d')?.replace(/\s+/g, '') === ARROW_MARKER['svg:d'].replace(/\s+/g, '');

const props = (styles: StyleIndex, node: XmlNode): Properties => graphicPropsOf(styles, node);

/** The heads a line's style sets (any marker counts as one). */
export function readHeads(styles: StyleIndex, node: XmlNode): LineHeads {
  const p = props(styles, node);
  return headsOf(!!p['draw:marker-start'], !!p['draw:marker-end']);
}

/** The way a line runs: from its first end (`svg:x1`, `svg:y1`) to its second. */
export function readLineFlip(node: XmlNode): ElementFlip {
  const [x1, y1, x2, y2] = ['svg:x1', 'svg:y1', 'svg:x2', 'svg:y2'].map(
    (name) => lengthToCm(attr(node, name)) ?? 0,
  );
  return { x: x1! > x2!, y: y1! > y2! };
}

/**
 * Where a line with a `draw:transform` is drawn (`frameOf` places none): its box and way from its
 * ends as Impress moves them (`transformedEnds`) – never moved itself, as a slanted shape.
 */
export function drawnLineOf(node: XmlNode): { box: CmBox; rotation: 0; flip: ElementFlip } | null {
  const ends = transformedEnds(node);
  if (!ends) return null;
  const { from, to } = ends;
  return {
    box: {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      w: Math.abs(to.x - from.x),
      h: Math.abs(to.y - from.y),
    },
    rotation: 0,
    flip: { x: from.x > to.x, y: from.y > to.y },
  };
}

/**
 * Lays a line into `box` (cm) running as `flip` says (as it ran when left out), turned by
 * `rotation` degrees round the box's centre.
 */
export function placeLine(
  node: XmlNode,
  box: CmBox,
  flip: ElementFlip | undefined,
  rotation = 0,
): void {
  const laid = turnedLine(box, flip ?? readLineFlip(node), rotation);
  const { from, to } = lineEnds(laid.box, laid.flip);
  setAttr(node, 'svg:x1', cm(from.x));
  setAttr(node, 'svg:y1', cm(from.y));
  setAttr(node, 'svg:x2', cm(to.x));
  setAttr(node, 'svg:y2', cm(to.y));
}

/**
 * The graphic properties of a line's heads: the „Arrow“ at each end that has one, as wide as
 * `arrowHeadWidth` makes it for a line `width` pt wide, its tip at the end; nothing at the others.
 */
export function headProperties(heads: LineHeads, width: number): Record<string, string> {
  const size = cm(arrowHeadWidth(width) / PT_PER_CM);
  const out: Record<string, string> = {};
  for (const [end, side] of [
    [false, 'start'],
    [true, 'end'],
  ] as const) {
    if (!hasHead(heads, end)) continue;
    out[`draw:marker-${side}`] = ARROW_MARKER['draw:name'];
    out[`draw:marker-${side}-width`] = size;
    out[`draw:marker-${side}-center`] = 'false';
  }
  return out;
}

/** The marker attributes of a line's style: dropped before its heads are written anew. */
export const HEAD_PROPERTIES = ['start', 'end'].flatMap((side) => [
  `draw:marker-${side}`,
  `draw:marker-${side}-width`,
  `draw:marker-${side}-center`,
]);

/**
 * How the browser draws a line whole (`EditableElement.paint`), else `undefined`: a plain line,
 * solid or dashed (the editor's dashes or the file's own), its ends butt, round or square, its
 * heads none, Slider's (Impress's „Arrow“ as wide as `arrowHeadWidth`, its tip at the end) or the
 * file's own (`markers`), its text along it. Its shadow (`look.effects`) as Impress casts it;
 * glow and soft edge Impress draws on no line (probed R10), nor does the browser. Tilted in depth
 * (`tilt`) the browser tilts it as its picture is (`LineView`). `frame`: where it lies –
 * `drawnLineOf`'s for one with a `draw:transform`.
 */
export function linePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  look: ElementLook | null,
  frame: { rotation: number } | null,
  sliderDash: (name: string | undefined) => boolean,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const stroke = look?.stroke;
  if (!frame || !stroke || tagOf(node) !== 'draw:line')
    return refuse(why, !stroke ? 'Linie ohne Strich' : 'Linie ohne Rahmen');
  const p = props(styles, node);
  const text = readParagraphs(node).some((paragraph) => paragraph.trim())
    ? lineTextOf(styles, node, p)
    : undefined;
  if (text === null) return refuse(why, 'Text auf der Linie unlesbar');
  const line = p['draw:stroke'] ?? 'solid';
  if (line !== 'solid' && line !== 'dash') return refuse(why, `Linienart ${line}`);
  // Dashes the editor writes as it draws them; any other pattern as Impress lays it.
  const dashes =
    line === 'dash' && !(stroke.dash && sliderDash(p['draw:stroke-dash']))
      ? strokeDashes(styles, p['draw:stroke-dash'], stroke.width)
      : undefined;
  const cap = lineEndsOf(p).cap;
  const opacity = p['svg:stroke-opacity'];
  // See-through it cannot read: opaque.
  const read = Number.parseFloat(opacity ?? '100') / 100;
  const strokeOpacity = Number.isFinite(read) ? read : 1;
  const width = arrowHeadWidth(stroke.width) / PT_PER_CM;
  // Slider's heads (`line.heads`) – else the file's own ends, planted as Impress does.
  const sliders = ['start', 'end'].every((side) => {
    const name = p[`draw:marker-${side}`];
    if (!name) return true;
    const size = lengthToCm(p[`draw:marker-${side}-width`]);
    return (
      isArrow(styles.marker(name)) &&
      p[`draw:marker-${side}-center`] !== 'true' &&
      size !== null &&
      Math.abs(size - width) <= 0.002
    );
  });
  // Ends neither the file nor Impress knows (`paintMarkersOf`): none, not Slider's heads.
  const markers = sliders ? undefined : (paintMarkersOf(styles, p) ?? {});
  return {
    outline: 'line',
    radius: 0,
    ...(cap && { cap }),
    ...(dashes && { dashes }),
    ...(strokeOpacity < 1 && { strokeOpacity }),
    ...(markers && { markers }),
    ...(text && { lineText: text }),
  };
}

/**
 * A line's or connector's text as Impress lays it (probed R7: across, slanted, right to left,
 * upright, longer than the line; a connector's): a line's in a box as long as the line turned
 * with it (from its start to its end, so upside down running right to left), its top edge's
 * middle on the line's – hanging below it; a connector's in its box from the top. Its lines
 * unbroken, one longer than the box running out at its end. `null`: not readable.
 */
export function lineTextOf(styles: StyleIndex, node: XmlNode, p: Properties): LiveElement | null {
  const paragraphs = shapeParagraphs(styles, node, node);
  if (!paragraphs) return null;
  const padding = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    // Each side's own: Impress reads no `fo:padding` for shapes.
    const value = p[`fo:padding-${side}`];
    padding[side] = (lengthToCm(value) ?? 0) * PT_PER_CM;
  }
  return {
    fill: null,
    stroke: null,
    padding,
    verticalAlign: 'top',
    autoGrow: true,
    noWrap: { fill: true, align: 'left' },
    placeholder: false,
    paragraphs,
  };
}
