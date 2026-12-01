import type { ElementPaint } from '@slider/shared';
import { graphicPropsOf } from './live';
import type { StyleIndex } from './styles';
import { lengthToCm } from './units';
import { attr, tagOf, type XmlNode } from './xml';

/*
 * A callout (`draw:caption`) as LibreOffice draws it (`SdrCaptionObj`, `svdocapt.cxx`): its box
 * (`svg:x…height`, corners rounded by `draw:corner-radius`) and a tail from the caption point
 * (`draw:caption-point-x/-y`, from the box's top left corner) to where it leaves the box – laid by
 * the graphic style's `draw:caption-*` (`ImpCaptParams::CalcEscPos`, `ImpCalcTail1..3`). Checked
 * point for point against LibreOffice's SVG export (job tmp `r2/probe`).
 */

type PathOutline = NonNullable<ElementPaint['path']>;
type Point = { x: number; y: number };
/** Where the tail leaves the box: left, right, top, bottom. */
type Side = 'left' | 'right' | 'top' | 'bottom';

/** What the style says of the tail, lengths in 1/1000 cm, LibreOffice's defaults filled in. */
export interface CaptionParams {
  /** straight-line: LibreOffice's type 1, angled-line: 2, angled-connector-line: 3. */
  type: 'straight-line' | 'angled-line' | 'angled-connector-line';
  direction: 'horizontal' | 'vertical' | 'auto';
  gap: number;
  /** Where along the box's side it leaves: a share of it (`relative`) or a length from its start. */
  escape: { relative: true; share: number } | { relative: false; length: number };
  lineLength: number;
  fitLineLength: boolean;
}

const CAPTION_TYPES = ['straight-line', 'angled-line', 'angled-connector-line'] as const;
const DIRECTIONS = ['horizontal', 'vertical', 'auto'] as const;

const milli = (value: string | undefined): number | null => {
  const cm = lengthToCm(value);
  return cm === null ? null : cm * 1000;
};

/** The graphic style's `draw:caption-*`, `null` when one is unreadable. */
export function captionParamsOf(styles: StyleIndex, node: XmlNode): CaptionParams | null {
  const props = graphicPropsOf(styles, node);
  const pick = <T extends string>(value: string | undefined, of: readonly T[], fallback: T) =>
    value === undefined ? fallback : of.find((option) => option === value);
  const type = pick(props['draw:caption-type'], CAPTION_TYPES, 'angled-connector-line');
  const direction = pick(props['draw:caption-escape-direction'], DIRECTIONS, 'horizontal');
  const gap = props['draw:caption-gap'] === undefined ? 0 : milli(props['draw:caption-gap']);
  const lineLength =
    props['draw:caption-line-length'] === undefined ? 0 : milli(props['draw:caption-line-length']);
  const escapeValue = props['draw:caption-escape']?.trim();
  const percent = escapeValue && /^-?\d+(?:\.\d+)?%$/.test(escapeValue);
  const escapeLength = escapeValue && !percent ? milli(escapeValue) : null;
  if (!type || !direction || gap === null || lineLength === null) return null;
  if (escapeValue && !percent && escapeLength === null) return null;
  return {
    type,
    direction,
    gap,
    escape:
      escapeLength !== null
        ? { relative: false, length: escapeLength }
        : { relative: true, share: percent ? Number.parseFloat(escapeValue) / 100 : 0.5 },
    lineLength,
    fitLineLength: props['draw:caption-fit-line-length'] !== 'false',
  };
}

/** Where the tail leaves a box `w` × `h` for its point `tail` (`CalcEscPos`). */
function escapeOf(
  params: CaptionParams,
  tail: Point,
  w: number,
  h: number,
): { at: Point; side: Side } {
  const { escape, gap, type, direction } = params;
  const x = escape.relative ? w * escape.share : escape.length;
  const y = escape.relative ? h * escape.share : escape.length;
  const auto = direction === 'auto';
  // A straight line leaves square to its side: „horizontal“ tries the top and bottom.
  const straight = type === 'straight-line';
  const tryH = auto || direction === (straight ? 'vertical' : 'horizontal');
  const tryV = auto || direction === (straight ? 'horizontal' : 'vertical');
  let best: { at: Point; side: Side } = { at: { x: 0, y: 0 }, side: 'left' };
  if (tryH) {
    const left = { x: -gap, y };
    const right = { x: w + gap, y };
    best =
      tail.x - left.x < right.x - tail.x
        ? { at: left, side: 'left' }
        : { at: right, side: 'right' };
  }
  if (tryV) {
    const top = { x, y: -gap };
    const bottom = { x, y: h + gap };
    const other: { at: Point; side: Side } =
      tail.y - top.y < bottom.y - tail.y
        ? { at: top, side: 'top' }
        : { at: bottom, side: 'bottom' };
    const distance = (p: Point) => (p.x - tail.x) ** 2 + (p.y - tail.y) ** 2;
    const take = !auto
      ? true
      : straight
        ? distance(other.at) >= distance(best.at)
        : distance(other.at) < distance(best.at);
    if (take) best = other;
  }
  return best;
}

/** The tail's points from the caption point to the box (`ImpCalcTail1..3`). */
export function captionTail(params: CaptionParams, tail: Point, w: number, h: number): Point[] {
  const { at, side } = escapeOf(params, tail, w, h);
  const across = side === 'left' || side === 'right';
  if (params.type === 'straight-line')
    return [across ? { x: at.x, y: tail.y } : { x: tail.x, y: at.y }, at];
  if (params.type === 'angled-line') return [tail, at];
  const bend = { ...at };
  const out = side === 'left' || side === 'top' ? -1 : 1;
  if (across) bend.x = params.fitLineLength ? (tail.x + at.x) / 2 : at.x + out * params.lineLength;
  else bend.y = params.fitLineLength ? (tail.y + at.y) / 2 : at.y + out * params.lineLength;
  return [tail, bend, at];
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * A caption's outline over its box in 1/1000 cm: the box (closed, filled and outlined) and its
 * tail (open, outlined, with the style's line ends) – `null` when unreadable.
 */
export function captionPathOf(styles: StyleIndex, node: XmlNode): PathOutline | null {
  if (tagOf(node) !== 'draw:caption') return null;
  const [w, h] = [milli(attr(node, 'svg:width')), milli(attr(node, 'svg:height'))];
  const point = [attr(node, 'draw:caption-point-x'), attr(node, 'draw:caption-point-y')].map(
    (value) => (value === undefined ? 0 : milli(value)),
  );
  const params = captionParamsOf(styles, node);
  if (!w || !h || w <= 0 || h <= 0 || point[0] == null || point[1] == null || !params) return null;
  const r = Math.min(milli(attr(node, 'draw:corner-radius')) ?? 0, w / 2, h / 2);
  const corner = (x: number, y: number) =>
    r > 0 ? `A${round(r)} ${round(r)} 0 0 1 ${round(x)} ${round(y)}` : '';
  const box =
    `M${round(r)} 0L${round(w - r)} 0${corner(w, r)}L${round(w)} ${round(h - r)}${corner(w - r, h)}` +
    `L${round(r)} ${round(h)}${corner(0, h - r)}L0 ${round(r)}${corner(r, 0)}Z`;
  const tail = captionTail(params, { x: point[0], y: point[1] }, w, h);
  const line = `M${tail.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}`;
  return { d: `${box}${line}`, viewBox: [0, 0, round(w), round(h)], closed: true };
}
