/*
 * SVG's elliptical arc (`A`) as cubic Béziers, so code that walks path data (bounds, laying flat
 * for line ends) needs to know curves only. The endpoint form turned into the centre form as the
 * SVG spec says (implementation notes F.6.5, radii scaled up when too small, F.6.6), then cut into
 * pieces of at most a quarter turn, each the usual cubic of a circle's arc stretched and turned.
 */

/** One cubic: its two control points and its end, absolute. */
export type ArcCubic = [x1: number, y1: number, x2: number, y2: number, x: number, y: number];

/**
 * The arc from (`x0`, `y0`) to (`x`, `y`) with radii `rx`, `ry`, turned by `angle` degrees, as
 * cubics – a straight piece (one cubic along the chord) when a radius is 0, nothing when the ends
 * are the same point (as SVG draws them).
 */
export function arcCubics(
  x0: number,
  y0: number,
  rx: number,
  ry: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  x: number,
  y: number,
): ArcCubic[] {
  if (x0 === x && y0 === y) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [[x0, y0, x, y, x, y]];
  const phi = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  // F.6.5.1: the midpoint between the ends in the ellipse's own axes.
  const dx = (x0 - x) / 2;
  const dy = (y0 - y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  // F.6.6.2: radii too small to reach are scaled up just enough.
  const reach = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (reach > 1) {
    rx *= Math.sqrt(reach);
    ry *= Math.sqrt(reach);
  }
  // F.6.5.2: the centre in the ellipse's axes.
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (factor * rx * y1) / ry;
  const cy1 = (-factor * ry * x1) / rx;
  // F.6.5.3: the centre on the page.
  const cx = cos * cx1 - sin * cy1 + (x0 + x) / 2;
  const cy = sin * cx1 + cos * cy1 + (y0 + y) / 2;
  // F.6.5.5–6: the start angle and how far the arc turns.
  const vector = (ux: number, uy: number, vx: number, vy: number) =>
    Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const theta = vector(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let delta = vector((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  else if (sweep && delta < 0) delta += 2 * Math.PI;
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / pieces;
  // The control points' distance along the tangent for a circle's arc of `step`.
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): [number, number] => {
    const [ex, ey] = [rx * Math.cos(t), ry * Math.sin(t)];
    return [cx + cos * ex - sin * ey, cy + sin * ex + cos * ey];
  };
  const tangent = (t: number): [number, number] => {
    const [tx, ty] = [-rx * Math.sin(t), ry * Math.cos(t)];
    return [cos * tx - sin * ty, sin * tx + cos * ty];
  };
  const out: ArcCubic[] = [];
  for (let i = 0; i < pieces; i++) {
    const [a, b] = [theta + i * step, theta + (i + 1) * step];
    const [ax, ay] = at(a);
    const [bx, by] = i === pieces - 1 ? [x, y] : at(b);
    const [ta, tb] = [tangent(a), tangent(b)];
    out.push([ax + k * ta[0], ay + k * ta[1], bx - k * tb[0], by - k * tb[1], bx, by]);
  }
  return out;
}
