import type { ElementPaint } from '@slider/shared';
import { attr, tagOf, type XmlNode } from './xml';

/*
 * The outlines of LibreOffice's drawn shapes – `draw:path`, `draw:polygon`, `draw:polyline` and an
 * ellipse's arc, pie („section“) or cut – as SVG path data: their geometry is in the file already
 * (`svg:d`, `draw:points`, the angles), stretched from `svg:viewBox` over the shape's box.
 */

type PathOutline = NonNullable<ElementPaint['path']>;

/** The longest path data the model carries (`elementPaintSchema`). */
const MAX_PATH = 20_000;

const ANGLE = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)\s*(deg|rad|grad)?\s*$/i;

/** An ODF angle in degrees (plain numbers are degrees), `null` when unreadable. */
function degrees(value: string | undefined): number | null {
  const match = value === undefined ? null : ANGLE.exec(value);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = (match[2] ?? 'deg').toLowerCase();
  const factor = unit === 'rad' ? 180 / Math.PI : unit === 'grad' ? 0.9 : 1;
  return Number.isFinite(number) ? number * factor : null;
}

/** `svg:viewBox` as four numbers, its width and height above 0 – else `null`. */
function viewBoxOf(node: XmlNode): PathOutline['viewBox'] | null {
  const parts = (attr(node, 'svg:viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
  const [x, y, w, h] = parts as [number, number, number, number];
  return w > 0 && h > 0 ? [x, y, w, h] : null;
}

/**
 * Whether every part of SVG path data is closed: each subpath (from an `M`) ends in a `Z` with
 * nothing drawn after it. LibreOffice fills a path only then – one open part makes it a line.
 */
function allClosed(d: string): boolean {
  const parts = d.split(/(?=[Mm])/).filter((part) => part.trim());
  return (
    parts.length > 0 &&
    parts.every((part) => {
      const end = Math.max(part.lastIndexOf('Z'), part.lastIndexOf('z'));
      return end >= 0 && !/[a-df-zA-DF-Z]/.test(part.slice(end + 1));
    })
  );
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

/** Where a cubic (or, with `c2` = `c1`, quadratic raised) curve's coordinate turns, as t in 0…1. */
function turns(p0: number, p1: number, p2: number, p3: number): number[] {
  // The derivative's roots: a t² + b t + c = 0.
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? [] : [-c / b];
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const root = Math.sqrt(disc);
  return [(-b + root) / (2 * a), (-b - root) / (2 * a)];
}

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;

/**
 * The bounds of SVG path data – of the curves themselves, not their control points – as
 * `[x, y, w, h]`; `null` when unreadable or holding an elliptical arc (`A`, not in any file seen).
 */
export function pathBounds(d: string): [number, number, number, number] | null {
  let at = 0;
  const skip = () => {
    while (at < d.length && /[\s,]/.test(d[at]!)) at++;
  };
  const number = (): number | null => {
    skip();
    NUMBER.lastIndex = at;
    const match = NUMBER.exec(d);
    if (!match) return null;
    at = NUMBER.lastIndex;
    return Number(match[0]);
  };
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  const cubic = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
  ) => {
    add(x3, y3);
    for (const t of turns(x0, x1, x2, x3))
      if (t > 0 && t < 1) add(cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t));
    for (const t of turns(y0, y1, y2, y3))
      if (t > 0 && t < 1) add(cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t));
  };
  let [x, y, startX, startY] = [0, 0, 0, 0];
  // The last control point, for a smooth curve's mirrored one (`S`, `T`).
  let [cx, cy] = [0, 0];
  let command = '';
  let previous = '';
  for (;;) {
    skip();
    if (at >= d.length) break;
    if (/[a-zA-Z]/.test(d[at]!)) command = d[at++]!;
    else if (!command || command === 'Z' || command === 'z') return null;
    const relative = command === command.toLowerCase();
    const [ox, oy] = relative ? [x, y] : [0, 0];
    const read = (count: number): number[] | null => {
      const out: number[] = [];
      for (let i = 0; i < count; i++) {
        const value = number();
        if (value === null) return null;
        out.push(value);
      }
      return out;
    };
    const upper = command.toUpperCase();
    if (upper === 'Z') {
      [x, y] = [startX, startY];
      [cx, cy] = [x, y];
      previous = upper;
      continue;
    }
    const counts: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2 };
    const values = counts[upper] === undefined ? null : read(counts[upper]!);
    if (!values) return null;
    if (upper === 'M' || upper === 'L' || upper === 'T') {
      const [nx, ny] = [values[0]! + ox, values[1]! + oy];
      if (upper === 'T') {
        const smooth = previous === 'Q' || previous === 'T';
        const [qx, qy] = smooth ? [2 * x - cx, 2 * y - cy] : [x, y];
        cubic(
          x,
          y,
          x + (2 / 3) * (qx - x),
          y + (2 / 3) * (qy - y),
          nx + (2 / 3) * (qx - nx),
          ny + (2 / 3) * (qy - ny),
          nx,
          ny,
        );
        [cx, cy] = [qx, qy];
      } else {
        if (upper !== 'M') add(x, y);
        add(nx, ny);
        [cx, cy] = [nx, ny];
      }
      [x, y] = [nx, ny];
      if (upper === 'M') {
        [startX, startY] = [x, y];
        // Pairs after a move are lines.
        command = relative ? 'l' : 'L';
      }
    } else if (upper === 'H' || upper === 'V') {
      add(x, y);
      if (upper === 'H') x = values[0]! + ox;
      else y = values[0]! + oy;
      add(x, y);
      [cx, cy] = [x, y];
    } else if (upper === 'C' || upper === 'S') {
      const smooth = previous === 'C' || previous === 'S';
      const [x1, y1] =
        upper === 'C'
          ? [values[0]! + ox, values[1]! + oy]
          : smooth
            ? [2 * x - cx, 2 * y - cy]
            : [x, y];
      const rest = upper === 'C' ? values.slice(2) : values;
      const [x2, y2, x3, y3] = [rest[0]! + ox, rest[1]! + oy, rest[2]! + ox, rest[3]! + oy];
      add(x, y);
      cubic(x, y, x1, y1, x2, y2, x3, y3);
      [cx, cy, x, y] = [x2, y2, x3, y3];
    } else {
      // Q: a quadratic, raised to a cubic.
      const [qx, qy, nx, ny] = [values[0]! + ox, values[1]! + oy, values[2]! + ox, values[3]! + oy];
      add(x, y);
      cubic(
        x,
        y,
        x + (2 / 3) * (qx - x),
        y + (2 / 3) * (qy - y),
        nx + (2 / 3) * (qx - nx),
        ny + (2 / 3) * (qy - ny),
        nx,
        ny,
      );
      [cx, cy, x, y] = [qx, qy, nx, ny];
    }
    previous = upper;
  }
  if (!Number.isFinite(minX)) return null;
  return [minX, minY, maxX - minX, maxY - minY];
}

/** `draw:points` (`x,y x,y …`) as SVG path data, closed for a polygon. */
function pointsPath(points: string | undefined, close: boolean): string | null {
  const numbers = (points ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (numbers.length < 4 || numbers.length % 2 !== 0 || !numbers.every(Number.isFinite))
    return null;
  const pairs: string[] = [];
  for (let i = 0; i < numbers.length; i += 2) pairs.push(`${numbers[i]} ${numbers[i + 1]}`);
  return `M${pairs.join('L')}${close ? 'Z' : ''}`;
}

/**
 * An ellipse's arc, pie or cut over a 1 × 1 box: from `draw:start-angle` counter-clockwise to
 * `draw:end-angle` (degrees from 3 o'clock, y up), each angle taken on the circle before it is
 * stretched to the ellipse – as LibreOffice places them (`GetAnglePnt`).
 */
function ellipsePath(node: XmlNode, kind: string): PathOutline | null {
  const start = degrees(attr(node, 'draw:start-angle') ?? '0');
  const end = degrees(attr(node, 'draw:end-angle') ?? '0');
  if (start === null || end === null) return null;
  const point = (angle: number) => {
    const a = (angle * Math.PI) / 180;
    const round = (value: number) => Number(value.toFixed(6));
    return `${round(0.5 + 0.5 * Math.cos(a))} ${round(0.5 - 0.5 * Math.sin(a))}`;
  };
  let sweep = (((end - start) % 360) + 360) % 360;
  // The same angle at both ends: the whole ellipse.
  if (sweep === 0) sweep = 360;
  const arc = (to: number, large: boolean) => `A0.5 0.5 0 ${large ? 1 : 0} 0 ${point(to)}`;
  // A whole turn as two halves: one arc cannot end where it starts.
  const curve =
    sweep >= 360
      ? `M${point(start)}${arc(start + 180, false)}${arc(start, false)}`
      : `M${point(start)}${arc(start + sweep, sweep > 180)}`;
  const d = kind === 'section' ? `${curve}L0.5 0.5Z` : kind === 'cut' ? `${curve}Z` : curve;
  return { d, viewBox: [0, 0, 1, 1], closed: kind !== 'arc' };
}

/**
 * The outline of a drawn shape the browser draws as a path, else `null`: a path, polygon or
 * polyline with its own geometry, or an ellipse (circle) cut by its angles. LibreOffice scales a
 * path by its `svg:viewBox`'s size but lays its own bounds' corner (of its curves, not their
 * control points) on the box's – measured with `live-parity --sample` – so its view box here
 * starts there.
 */
export function pathOutlineOf(node: XmlNode): PathOutline | null {
  const tag = tagOf(node);
  if (tag === 'draw:ellipse' || tag === 'draw:circle') {
    const kind = attr(node, 'draw:kind') ?? 'full';
    return ['arc', 'section', 'cut'].includes(kind) ? ellipsePath(node, kind) : null;
  }
  if (tag !== 'draw:path' && tag !== 'draw:polygon' && tag !== 'draw:polyline') return null;
  const box = viewBoxOf(node);
  if (!box) return null;
  const d =
    tag === 'draw:path'
      ? attr(node, 'svg:d')?.trim()
      : pointsPath(attr(node, 'draw:points'), tag === 'draw:polygon');
  if (!d || d.length > MAX_PATH || !/^[Mm]/.test(d)) return null;
  const bounds = pathBounds(d);
  if (!bounds) return null;
  const viewBox: PathOutline['viewBox'] = [
    Number(bounds[0].toFixed(4)),
    Number(bounds[1].toFixed(4)),
    box[2],
    box[3],
  ];
  return { d, viewBox, closed: tag === 'draw:path' ? allClosed(d) : tag === 'draw:polygon' };
}

/** The tags {@link pathOutlineOf} may read: a shape LibreOffice draws from its own geometry. */
export const DRAWN_TAGS = new Set([
  'draw:path',
  'draw:polygon',
  'draw:polyline',
  'draw:ellipse',
  'draw:circle',
]);
