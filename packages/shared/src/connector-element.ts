import {
  ESCAPE,
  routeConnector,
  routePath,
  vertexGlue,
  type Connector,
  type ConnectorEnd,
  type RouteEnd,
  type RouteNode,
  type RouteRect,
} from './connector-route';
import type { EditableElement, ElementBox, ElementPaint } from './editing';

/** A slide's size in cm. */
interface PageCm {
  width: number;
  height: number;
}

/** A connector's way laid: its path over its own bounds, its box on the slide. */
export interface ConnectorLayout {
  track: RouteNode[];
  /** SVG path data in 1/100 mm of the page. */
  d: string;
  /** Its bounds in 1/100 mm – never less than 1 across (a straight connector). */
  viewBox: [number, number, number, number];
  /** Its box as shares of the slide. */
  bbox: ElementBox;
}

/** The box of a shape a connector is glued to, as shares of the slide, and its turn. */
export type GlueBox = ElementBox & { rotation?: number };

/** A box as shares of the slide, in 1/100 mm of the page, as Impress counts them. */
function boxRect(box: ElementBox, page: PageCm): RouteRect {
  const left = Math.round(box.x * page.width * 1000);
  const top = Math.round(box.y * page.height * 1000);
  return {
    left,
    top,
    right: left + Math.round(box.w * page.width * 1000),
    bottom: top + Math.round(box.h * page.height * 1000),
  };
}

/** A cubic's extremes along one axis, between its ends (t in 0…1). */
function cubicTurns(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const roots: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) roots.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      roots.push((-b + sq) / (2 * a), (-b - sq) / (2 * a));
    }
  }
  return roots
    .filter((t) => t > 0 && t < 1)
    .map(
      (t) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3,
    );
}

/** The bounds of a way (its curves' extremes, not their control points), in 1/100 mm. */
export function trackBounds(track: readonly RouteNode[]): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < track.length; i += 1) {
    const p = track[i]!;
    if (p.control) continue;
    xs.push(p.x);
    ys.push(p.y);
    const c1 = track[i + 1];
    const c2 = track[i + 2];
    const end = track[i + 3];
    if (c1?.control && c2 && end) {
      xs.push(...cubicTurns(p.x, c1.x, c2.x, end.x));
      ys.push(...cubicTurns(p.y, c1.y, c2.y, end.y));
    }
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return [x, y, Math.max(1, Math.max(...xs) - x), Math.max(1, Math.max(...ys) - y)];
}

/** A way's layout on a slide of `page` cm. */
export function trackLayout(track: RouteNode[], page: PageCm): ConnectorLayout {
  const viewBox = trackBounds(track);
  const [x, y, w, h] = viewBox;
  return {
    track,
    d: routePath(track),
    viewBox,
    bbox: {
      x: x / 1000 / page.width,
      y: y / 1000 / page.height,
      w: w / 1000 / page.width,
      h: h / 1000 / page.height,
    },
  };
}

/**
 * One end for the router: glued to a shape whose box is `box` (1/100 mm), turned by `turn`
 * degrees (clockwise, round its centre), else free where it was. Turned, its glue points lie
 * half its line out (on `bound`) turned with it, leaving it by where they lie (`SMART`), its snap
 * rectangle the upright bounds of the turned one (an ellipse's of its outline, `oval`), its bound
 * that grown by `bound` – measured against Impress's SVG export (30° box, 75° ellipse, 200° box).
 * Its shadow (`cast`) widens the bound it keeps off.
 */
export function routeEndOf(end: ConnectorEnd, box: RouteRect | undefined, turn = 0): RouteEnd {
  const point = { x: end.point[0], y: end.point[1] };
  if (!end.shape || !box) return { point };
  const { glue, snap: s, bound: b, cast = [0, 0, 0, 0], oval, spacing } = end.shape;
  const grown = (rect: RouteRect, by: readonly number[]): RouteRect => ({
    left: rect.left - by[0]!,
    top: rect.top - by[1]!,
    right: rect.right + by[2]!,
    bottom: rect.bottom + by[3]!,
  });
  const snap = grown(box, s);
  const bound = grown(snap, b);
  const angle = (((turn % 360) + 360) % 360) * (Math.PI / 180);
  const turned = angle !== 0;
  // Glue points on the snap rectangle – turned, on the bound one.
  const on = turned ? bound : snap;
  const points =
    glue === undefined
      ? vertexGlue(on)
      : typeof glue === 'number'
        ? [vertexGlue(on)[glue]!]
        : [
            {
              x: on.left + Math.round(glue.x * (on.right - on.left)),
              y: on.top + Math.round(glue.y * (on.bottom - on.top)),
              escape: glue.escape,
            },
          ];
  const [cx, cy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const spun = (x: number, y: number) => ({
    x: Math.round(cx + (x - cx) * cos - (y - cy) * sin),
    y: Math.round(cy + (x - cx) * sin + (y - cy) * cos),
  });
  const upright = (rect: RouteRect): RouteRect => {
    if (oval) {
      const [rx, ry] = [(rect.right - rect.left) / 2, (rect.bottom - rect.top) / 2];
      const across = Math.round(Math.hypot(rx * cos, ry * sin));
      const down = Math.round(Math.hypot(rx * sin, ry * cos));
      const [x, y] = [Math.round(cx), Math.round(cy)];
      return { left: x - across, top: y - down, right: x + across, bottom: y + down };
    }
    const corners = [
      spun(rect.left, rect.top),
      spun(rect.right, rect.top),
      spun(rect.right, rect.bottom),
      spun(rect.left, rect.bottom),
    ];
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    return {
      left: Math.min(...xs),
      top: Math.min(...ys),
      right: Math.max(...xs),
      bottom: Math.max(...ys),
    };
  };
  const shown = turned ? upright(snap) : snap;
  return {
    point,
    shape: {
      snap: shown,
      bound: grown(grown(shown, b), cast),
      glue: turned
        ? points.map((p) => ({ ...spun(p.x, p.y), escape: ESCAPE.SMART }))
        : points,
      spacing: { h: spacing[0], v: spacing[1] },
    },
  };
}

/**
 * A connector's way laid again between the boxes of the elements it is glued to (`boxOf`, as
 * shares of a slide of `page` cm; one not found leaves its end free where it was).
 */
export function layConnector(
  connector: Connector,
  boxOf: (id: string) => GlueBox | undefined,
  page: PageCm,
): ConnectorLayout | null {
  const endOf = (end: ConnectorEnd) => {
    const box = end.shape && boxOf(end.shape.elementId);
    return routeEndOf(end, box ? boxRect(box, page) : undefined, box?.rotation ?? 0);
  };
  const track = routeConnector({
    kind: connector.kind,
    ooxml: connector.ooxml,
    skew: connector.skew,
    start: endOf(connector.start),
    end: endOf(connector.end),
  });
  return track.length >= 2 ? trackLayout(track, page) : null;
}

/** Whether a connector is glued to element `id` at either end. */
export const gluedTo = (connector: Connector, id: string): boolean =>
  connector.start.shape?.elementId === id || connector.end.shape?.elementId === id;

/**
 * A connector element as it is once the elements it is glued to lie at `boxOf`: its way laid
 * again, its box and path with it – unchanged when that fails.
 */
export function relaidConnector(
  element: EditableElement,
  boxOf: (id: string) => GlueBox | undefined,
  page: PageCm,
): EditableElement {
  const connector = element.connector;
  const paint = element.paint;
  if (!connector || !paint?.path) return element;
  const laid = layConnector(connector, boxOf, page);
  if (!laid) return element;
  const path: NonNullable<ElementPaint['path']> = {
    ...paint.path,
    d: laid.d,
    viewBox: laid.viewBox,
  };
  return { ...element, bbox: laid.bbox, paint: { ...paint, path } };
}
