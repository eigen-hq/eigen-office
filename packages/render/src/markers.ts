import { arcCubics, type PaintMarker } from '@slider/shared';

/*
 * A file's own line ends (`draw:marker-start`, `-end`) as Impress plants them
 * (`basegfx::utils::createAreaGeometryForLineStartEnd`, `PolygonStrokeArrowPrimitive2D`): the
 * marker's tight bounds scaled to its width, the middle of their top on the line's end (or their
 * middle, `center`ed), pointing along the line from where it meets the marker's foot; the line
 * itself cut back by the marker's length (half of it centred), less a fifteenth of its width to
 * overlap.
 */

export type Point = { x: number; y: number };
/** A part of a path laid flat: its points, and whether it is closed. */
/** A part laid flat: its points, closed or not, and where each of its pieces ends (`ends`, its
 * points' indices – a corner, or the end of a curve). */
export type FlatPart = { points: Point[]; closed: boolean; ends: number[] };

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
/** How many straight pieces a curve is laid flat in. */
const CURVE_STEPS = 96;

/**
 * SVG path data laid flat into straight pieces, part by part (each from an `M`) – `null` when
 * unreadable. An elliptical arc (`A`) is laid flat as its cubics.
 */
export function flattenPath(d: string): FlatPart[] | null {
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
  const parts: FlatPart[] = [];
  let part: FlatPart | null = null;
  let [x, y, sx, sy, cx, cy] = [0, 0, 0, 0, 0, 0];
  let command = '';
  let previous = '';
  const add = (px: number, py: number) => {
    if (!part) {
      part = { points: [{ x, y }], closed: false, ends: [] };
      parts.push(part);
    }
    part.points.push({ x: px, y: py });
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    for (let i = 1; i <= CURVE_STEPS; i++) {
      const t = i / CURVE_STEPS;
      const m = 1 - t;
      add(
        m * m * m * x + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3,
        m * m * m * y + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3,
      );
    }
  };
  for (;;) {
    skip();
    if (at >= d.length) break;
    if (/[a-zA-Z]/.test(d[at]!)) command = d[at++]!;
    else if (!command || command === 'Z' || command === 'z') return null;
    const upper = command.toUpperCase();
    const relative = command !== upper;
    const [ox, oy] = relative ? [x, y] : [0, 0];
    if (upper === 'Z') {
      if (part) {
        (part as FlatPart).closed = true;
        if (x !== sx || y !== sy) add(sx, sy);
        (part as FlatPart).ends.push((part as FlatPart).points.length - 1);
      }
      [x, y] = [sx, sy];
      part = null;
      previous = upper;
      continue;
    }
    const count = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[upper];
    if (!count) return null;
    const values: number[] = [];
    for (let i = 0; i < count; i++) {
      const value = number();
      if (value === null) return null;
      values.push(value);
    }
    if (upper === 'M') {
      [x, y] = [values[0]! + ox, values[1]! + oy];
      [sx, sy] = [x, y];
      part = null;
      // Pairs after a move are lines.
      command = relative ? 'l' : 'L';
    } else if (upper === 'L') {
      add(values[0]! + ox, values[1]! + oy);
      [x, y] = [values[0]! + ox, values[1]! + oy];
    } else if (upper === 'H') {
      add(values[0]! + ox, y);
      x = values[0]! + ox;
    } else if (upper === 'V') {
      add(x, values[0]! + oy);
      y = values[0]! + oy;
    } else if (upper === 'A') {
      const [nx, ny] = [values[5]! + ox, values[6]! + oy];
      const flag = (value: number) => value !== 0;
      for (const [x1, y1, x2, y2, x3, y3] of arcCubics(
        x,
        y,
        values[0]!,
        values[1]!,
        values[2]!,
        flag(values[3]!),
        flag(values[4]!),
        nx,
        ny,
      )) {
        cubic(x1, y1, x2, y2, x3, y3);
        [x, y] = [x3, y3];
      }
      [cx, cy, x, y] = [nx, ny, nx, ny];
    } else if (upper === 'C' || upper === 'S') {
      const [x1, y1] =
        upper === 'C'
          ? [values[0]! + ox, values[1]! + oy]
          : previous === 'C' || previous === 'S'
            ? [2 * x - cx, 2 * y - cy]
            : [x, y];
      const rest = upper === 'C' ? values.slice(2) : values;
      const [x2, y2, x3, y3] = [rest[0]! + ox, rest[1]! + oy, rest[2]! + ox, rest[3]! + oy];
      cubic(x1, y1, x2, y2, x3, y3);
      [cx, cy, x, y] = [x2, y2, x3, y3];
    } else {
      const [qx, qy] =
        upper === 'Q'
          ? [values[0]! + ox, values[1]! + oy]
          : previous === 'Q' || previous === 'T'
            ? [2 * x - cx, 2 * y - cy]
            : [x, y];
      const [nx, ny] =
        upper === 'Q' ? [values[2]! + ox, values[3]! + oy] : [values[0]! + ox, values[1]! + oy];
      cubic(
        x + (2 / 3) * (qx - x),
        y + (2 / 3) * (qy - y),
        nx + (2 / 3) * (qx - nx),
        ny + (2 / 3) * (qy - ny),
        nx,
        ny,
      );
      [cx, cy, x, y] = [qx, qy, nx, ny];
    }
    if (part && upper !== 'M') {
      const last = (part as FlatPart).points.length - 1;
      if ((part as FlatPart).ends.at(-1) !== last) (part as FlatPart).ends.push(last);
    }
    previous = upper;
  }
  return parts;
}

const bounds = new Map<string, [number, number, number, number]>();
/** A marker's tight bounds: x, y, width, height (a unit square when unreadable). */
function boundsOf(d: string): [number, number, number, number] {
  const known = bounds.get(d);
  if (known) return known;
  const points = (flattenPath(d) ?? []).flatMap((part) => part.points);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y];
  const out: [number, number, number, number] =
    points.length && w > 0 && h > 0 ? [x, y, w, h] : [0, 0, 1, 1];
  bounds.set(d, out);
  return out;
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** How long a line of points is. */
export const lengthOf = (points: Point[]) =>
  points.reduce((sum, point, i) => (i ? sum + distance(points[i - 1]!, point) : sum), 0);

/** The point `at` along a line of points (clamped to its ends). */
function pointAt(points: Point[], at: number): Point {
  let left = at;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const piece = distance(a, b);
    if (left <= piece && piece > 0) {
      const t = left / piece;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= piece;
  }
  return points[points.length - 1]!;
}

/** The piece of a line of points from `from` to `to` along it. */
function snippet(points: Point[], from: number, to: number): Point[] {
  const out: Point[] = [pointAt(points, from)];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    walked += distance(points[i - 1]!, points[i]!);
    if (walked > from && walked < to) out.push(points[i]!);
  }
  out.push(pointAt(points, to));
  return out;
}

/** A marker planted on an end of a line of points: its SVG transform, and how much line it takes. */
function plant(
  points: Point[],
  length: number,
  marker: PaintMarker,
  atStart: boolean,
): { transform: string; consumed: number } {
  const [bx, by, bw, bh] = boundsOf(marker.d);
  const scale = marker.width / bw;
  const reach = bh * scale;
  const dock = marker.center ? 0.5 : 0;
  const consumed = reach * (1 - dock);
  const head = atStart ? points[0]! : points[points.length - 1]!;
  const tail = pointAt(points, atStart ? consumed : length - consumed);
  const turn = (Math.atan2(head.y - tail.y, head.x - tail.x) * 180) / Math.PI + 90;
  const r = (value: number) => Number(value.toFixed(4));
  return {
    transform: `translate(${r(head.x)} ${r(head.y)}) rotate(${r(turn)}) translate(0 ${r(-reach * dock)}) scale(${r(scale)}) translate(${r(-(bx + bw / 2))} ${r(-by)})`,
    consumed,
  };
}

/**
 * An open line of points with its markers: the line as Impress cuts it (`null`: nothing of it
 * left) and each marker's transform. A closed one takes none.
 */
export function withMarkers(
  points: Point[],
  markers: { start?: PaintMarker; end?: PaintMarker },
): { line: Point[] | null; heads: { marker: PaintMarker; transform: string }[] } {
  const length = lengthOf(points);
  if (length <= 0) return { line: points, heads: [] };
  const heads: { marker: PaintMarker; transform: string }[] = [];
  let [from, to] = [0, length];
  if (markers.start) {
    const planted = plant(points, length, markers.start, true);
    heads.push({ marker: markers.start, transform: planted.transform });
    from = Math.max(0, planted.consumed - markers.start.width / 15);
  }
  if (markers.end) {
    const planted = plant(points, length, markers.end, false);
    heads.push({ marker: markers.end, transform: planted.transform });
    to = Math.min(length, length - planted.consumed + markers.end.width / 15);
  }
  return { line: to > from ? snippet(points, from, to) : null, heads };
}

/** A line of points as SVG path data. */
/**
 * A part's pieces one by one (`FlatPart.ends`), each with how far along the part it begins –
 * stroked each on its own where its corners stay unjoined (`ElementPaint.join` `none`).
 */
export function piecesOf(part: FlatPart): { points: Point[]; from: number }[] {
  const out: { points: Point[]; from: number }[] = [];
  let [start, from] = [0, 0];
  for (const end of part.ends) {
    if (end <= start) continue;
    const points = part.points.slice(start, end + 1);
    out.push({ points, from });
    from += lengthOf(points);
    start = end;
  }
  return out;
}

export const pointsPath = (points: Point[]) =>
  `M${points.map((p) => `${Number(p.x.toFixed(3))} ${Number(p.y.toFixed(3))}`).join('L')}`;

/** How far a marker reaches along its line: its tight bounds' height scaled to its width. */
export function markerLength(marker: PaintMarker): number {
  const [, , bw, bh] = boundsOf(marker.d);
  return (bh * marker.width) / bw;
}
