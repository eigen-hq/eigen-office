import {
  ESCAPE,
  likelyOoxmlCurve,
  routeConnector,
  routePath,
  trackLayout,
  parseRoute,
  routeEndOf,
  type Connector,
  type ConnectorEnd,
  type ConnectorKind,
  type ConnectorLayout,
  type EditableElement,
  type ElementLook,
  type ElementPaint,
  type RouteEnd,
  type RouteNode,
  type RouteRect,
} from '@slider/shared';
import { drawnFrameOf, frameOf } from './geometry';
import { graphicPropsOf, readLook } from './live';
import { lineTextOf } from './lines';
import {
  lineEndsOf,
  paintMarkersOf,
  refuse,
  shownTurn,
  strokeDashes,
  type PaintRefusal,
} from './paint';
import type { StyleIndex } from './styles';
import { readParagraphs } from './text';
import { cm, lengthToCm } from './units';
import { attr, childrenOf, descendants, firstChild, setAttr, tagOf, type XmlNode } from './xml';

/*
 * Connectors (`draw:connector`) as Impress draws them: glued to shapes of their page, their
 * way laid anew from those shapes each time it is drawn (`routeConnector`, svdoedge.cxx) – a
 * file's path (`svg:d`) only stands for a connector glued to nothing. Measured against
 * Impress's SVG export: a glue point lies on its shape's snap rectangle (not half its line
 * out, as `GetVertexGluePoint` reads), the line keeps its spacing off the shape's line.
 */

const TYPES: Record<string, ConnectorKind> = {
  standard: 'standard',
  lines: 'lines',
  line: 'line',
  curve: 'curve',
};

/** Impress's default spacing of a connector off its shapes (`SdrEdgeNode1HorzDistItem`). */
const SPACING = 500;

const mm100 = (value: string | undefined): number | null => {
  const length = lengthToCm(value);
  return length === null ? null : Math.round(length * 1000);
};

const PERCENT = /^(-?[\d.]+)%$/;

const ESCAPES: Record<string, number> = {
  auto: ESCAPE.SMART,
  left: ESCAPE.LEFT,
  right: ESCAPE.RIGHT,
  up: ESCAPE.TOP,
  down: ESCAPE.BOTTOM,
  horizontal: ESCAPE.HORZ,
  vertical: ESCAPE.VERT,
};

/**
 * Glue point `id` of `target`: a side's middle (0…3), or shares of its box and its ways out –
 * `undefined` for the best of its four sides' middles (also for an id it cannot read).
 */
function gluePoint(
  target: XmlNode,
  id: string | undefined,
): number | { x: number; y: number; escape: number } | undefined {
  if (id === undefined) return undefined;
  const n = Number(id);
  if (!Number.isInteger(n) || n < 0) return undefined;
  if (n < 4) return n;
  // A glue point of its own (`draw:glue-point`), off the box's centre: Impress reads the
  // length it writes as 1/100 mm as 1/10000 of the box's size (a percentage it does not read).
  const own = childrenOf(target).find(
    (child) => tagOf(child) === 'draw:glue-point' && attr(child, 'draw:id') === id,
  );
  if (own) {
    const share = (value: string | undefined) =>
      PERCENT.test(value ?? '') ? 0 : (lengthToCm(value) ?? 0) / 10;
    // A way out it does not know: by where it lies. Aligned to a corner or side (`draw:align`):
    // off that, read alike (not measured).
    const escape = ESCAPES[attr(own, 'draw:escape-direction') ?? 'auto'] ?? ESCAPE.SMART;
    const align = attr(own, 'draw:align') ?? 'center';
    const from = (low: string, high: string) =>
      align.includes(low) ? 0 : align.includes(high) ? 1 : 0.5;
    return {
      x: from('left', 'right') + share(attr(own, 'svg:x')),
      y: from('top', 'bottom') + share(attr(own, 'svg:y')),
      escape,
    };
  }
  // A custom shape's (`draw:glue-points` in its geometry, ids after the four of its sides).
  const geometry = firstChild(target, 'draw:enhanced-geometry');
  const list = geometry && attr(geometry, 'draw:glue-points');
  if (!geometry || !list) return undefined;
  const values = list.trim().split(/\s+/).map(Number);
  const box = (attr(geometry, 'svg:viewBox') ?? '0 0 21600 21600').trim().split(/\s+/).map(Number);
  const [bx = 0, by = 0, bw = 0, bh = 0] = box;
  const gx = values[(n - 4) * 2];
  const gy = values[(n - 4) * 2 + 1];
  if (gx === undefined || gy === undefined) return undefined;
  if (![gx, gy, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return undefined;
  let x = (gx - bx) / bw;
  let y = (gy - by) / bh;
  if (attr(geometry, 'draw:mirror-horizontal') === 'true') x = 1 - x;
  if (attr(geometry, 'draw:mirror-vertical') === 'true') y = 1 - y;
  return { x, y, escape: ESCAPE.SMART };
}

/**
 * The shape of `page` a connector names (`draw:id`, else `xml:id`), in a group too: a group's
 * parts lie where they are on the page (ODF's groups are not moved as a whole).
 */
function findTarget(page: XmlNode, id: string): XmlNode | null {
  for (const node of descendants(page))
    if (attr(node, 'draw:id') === id || attr(node, 'xml:id') === id) return node;
  return null;
}

/** A box in cm as Impress's rectangle in 1/100 mm (right = left + width). */
function rectOf(box: { x: number; y: number; w: number; h: number }): RouteRect {
  const left = Math.round(box.x * 1000);
  const top = Math.round(box.y * 1000);
  return {
    left,
    top,
    right: left + Math.round(box.w * 1000),
    bottom: top + Math.round(box.h * 1000),
  };
}

const POINTS_TAGS = new Set(['draw:path', 'draw:polygon', 'draw:polyline']);

/**
 * A shape's snap rectangle (what its glue points lie on): its box – a path's one more across and
 * down (its `svg:viewBox` laid over the size Impress wrote one short), measured.
 */
function snapOf(target: XmlNode, box: RouteRect): RouteRect {
  if (!POINTS_TAGS.has(tagOf(target) ?? '')) return box;
  return { ...box, right: box.right + 1, bottom: box.bottom + 1 };
}

/**
 * How far a shape's drawing reaches beyond its snap rectangle (`GetCurrentBoundRect`), left,
 * top, right, bottom in 1/100 mm: half its line, rounded outwards – a custom ellipse's one more
 * to the right and bottom, where its outline starts and ends (left and top when mirrored),
 * measured against Impress's SVG export.
 */
function boundOf(target: XmlNode, props: Record<string, string>): [number, number, number, number] {
  const none = (props['draw:stroke'] ?? 'solid') === 'none';
  const half = none ? 0 : ((lengthToCm(props['svg:stroke-width']) ?? 0) * 1000) / 2;
  const geometry = firstChild(target, 'draw:enhanced-geometry');
  const far = geometry && attr(geometry, 'draw:type') === 'ellipse' ? 1 : 0;
  const mirrored = (axis: string) => !!geometry && attr(geometry, `draw:mirror-${axis}`) === 'true';
  const [left, right] = mirrored('horizontal') ? [far, 0] : [0, far];
  const [top, bottom] = mirrored('vertical') ? [far, 0] : [0, far];
  return [
    Math.ceil(half + left),
    Math.ceil(half + top),
    Math.ceil(half + right),
    Math.ceil(half + bottom),
  ];
}

/** Whether a shape is an ellipse (a circle's arc too, as Impress bounds it). */
function isOval(target: XmlNode): boolean {
  const tag = tagOf(target);
  if (tag === 'draw:ellipse' || tag === 'draw:circle') return true;
  const geometry = firstChild(target, 'draw:enhanced-geometry');
  return !!geometry && attr(geometry, 'draw:type') === 'ellipse';
}

/**
 * How far a shape's shadow reaches beyond its drawing (`GetCurrentBoundRect` takes it in), left,
 * top, right, bottom in 1/100 mm: its offset, its blur round it – none without a shadow.
 */
function castOf(props: Record<string, string>): { cast?: [number, number, number, number] } {
  if ((props['draw:shadow'] ?? 'hidden') === 'hidden') return {};
  const x = mm100(props['draw:shadow-offset-x']) ?? 0;
  const y = mm100(props['draw:shadow-offset-y']) ?? 0;
  const blur = mm100(props['loext:shadow-blur']) ?? 0;
  const out = (by: number) => Math.max(0, blur + by);
  return { cast: [out(-x), out(-y), out(x), out(y)] };
}

/** A connector laid: what the editor keeps of it, its way, whether it is glued at all. */
export interface LaidConnector {
  connector: Connector;
  layout: ConnectorLayout;
  glued: boolean;
  /** The shapes it is glued to. */
  targets: XmlNode[];
}

/**
 * Connector `node` of `page` laid as Impress lays it on loading the file (`ximpshap.cxx`
 * `SdXMLConnectorShapeContext`, then the connections restored): glued ends from their shapes,
 * free ends at `svg:x1` … `svg:y2`, the file's path where nothing is glued and it runs between
 * those. `undefined` (a reason in `why`) for what is not measured to match.
 */
export function layConnectorNode(
  node: XmlNode,
  page: XmlNode | null,
  styles: StyleIndex,
  pageCm: { width: number; height: number },
  why?: PaintRefusal,
): LaidConnector | undefined {
  if (!page) return refuse(why, 'Verbinder ohne Seite');
  // A type Impress does not know it lays as its default (`SdrEdgeKind::OrthoLines`).
  const kind = TYPES[attr(node, 'draw:type') ?? 'standard'] ?? 'standard';
  const p = graphicPropsOf(styles, node);
  const skew = (attr(node, 'draw:line-skew') ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    // A length it cannot read Impress takes as none.
    .map((value) => mm100(value) ?? 0);
  const d = attr(node, 'svg:d');
  const stored = d ? parseRoute(d) : null;
  // A curve whose path looks like PowerPoint's is laid as PowerPoint lays it.
  const onCurve = stored?.filter((point) => !point.control) ?? [];
  // Without a path to tell, Impress lays a curve as PowerPoint does (measured).
  const ooxml =
    !stored ||
    likelyOoxmlCurve(
      onCurve,
      stored[1]?.control ? stored[1] : null,
      stored.at(-2)?.control ? stored.at(-2)! : null,
    );
  const ends: { end: ConnectorEnd; route: RouteEnd }[] = [];
  const targets: XmlNode[] = [];
  for (const side of ['start', 'end'] as const) {
    const n = side === 'start' ? 1 : 2;
    // An end it cannot read Impress puts at the page's corner.
    const x = mm100(attr(node, `svg:x${n}`)) ?? 0;
    const y = mm100(attr(node, `svg:y${n}`)) ?? 0;
    const shapeId = attr(node, `draw:${side}-shape`);
    const target = shapeId ? findTarget(page, shapeId) : null;
    if (!target) {
      const end: ConnectorEnd = { point: [x, y] };
      ends.push({ end, route: routeEndOf(end, undefined) });
      continue;
    }
    // Glued to a shape placed otherwise (a group, a line, a slanted shape): to its box.
    const frame = frameOf(target) ?? drawnFrameOf(target);
    if (!frame) {
      const end: ConnectorEnd = { point: [x, y] };
      ends.push({ end, route: routeEndOf(end, undefined) });
      continue;
    }
    const tp = graphicPropsOf(styles, target);
    const glue = gluePoint(target, attr(node, `draw:${side}-glue-point`));
    const box = rectOf(frame.box);
    const snap = snapOf(target, box);
    const end: ConnectorEnd = {
      point: [x, y],
      shape: {
        elementId: attr(target, 'xml:id') ?? '',
        ...(glue !== undefined && { glue }),
        snap: [
          box.left - snap.left,
          box.top - snap.top,
          snap.right - box.right,
          snap.bottom - box.bottom,
        ],
        bound: boundOf(target, tp),
        ...castOf(tp),
        ...(isOval(target) && { oval: true }),
        spacing: [
          mm100(p[`draw:${side}-line-spacing-horizontal`]) ?? SPACING,
          mm100(p[`draw:${side}-line-spacing-vertical`]) ?? SPACING,
        ],
      },
    };
    ends.push({ end, route: routeEndOf(end, box, shownTurn(target, frame.rotation)) });
    targets.push(target);
  }
  const [start, end] = ends as [(typeof ends)[number], (typeof ends)[number]];
  const glued = !!(start.route.shape || end.route.shape);
  const connector: Connector = {
    kind,
    ooxml,
    skew: skew as number[],
    start: start.end,
    end: end.end,
  };
  // Glued to nothing: the file's path, when it runs from end to end (tdf#83360).
  const near = (a: RouteNode | undefined, b: { x: number; y: number }) =>
    !!a && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
  if (
    !glued &&
    stored &&
    near(stored[0], start.route.point) &&
    near(stored.at(-1), end.route.point)
  )
    return { connector, layout: trackLayout(stored, pageCm), glued, targets };
  const track = routeConnector({
    kind,
    ooxml,
    skew: skew as number[],
    start: start.route,
    end: end.route,
  });
  if (track.length < 2) return refuse(why, 'Verbinder ohne Weg');
  // Where its ends now lie (an element glued again finds them there).
  connector.start = { ...connector.start, point: [track[0]!.x, track[0]!.y] };
  connector.end = { ...connector.end, point: [track.at(-1)!.x, track.at(-1)!.y] };
  return { connector, layout: trackLayout(track, pageCm), glued, targets };
}

/**
 * How the browser draws a connector (`EditableElement.paint`), else `undefined`: its way as an
 * open path, solid or dashed, its ends' shapes the file's (`markers`), without shadow, glow, soft
 * edge – never an area; its text in its box (`lineTextOf`).
 */
export function connectorPaintOf(
  styles: StyleIndex,
  node: XmlNode,
  look: ElementLook | null,
  layout: ConnectorLayout,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const stroke = look?.stroke;
  const p = graphicPropsOf(styles, node);
  const text = readParagraphs(node).some((paragraph) => paragraph.trim())
    ? lineTextOf(styles, node, p)
    : undefined;
  if (text === null) return refuse(why, 'Text am Verbinder unlesbar');
  const line = p['draw:stroke'] ?? 'solid';
  if (line !== 'solid' && line !== 'dash' && line !== 'none')
    return refuse(why, `Linienart ${line}`);
  const dashes =
    line === 'dash' && stroke
      ? strokeDashes(styles, p['draw:stroke-dash'], stroke.width)
      : undefined;
  const extra =
    (p['draw:shadow'] ?? 'hidden') !== 'hidden'
      ? 'Schatten'
      : (lengthToCm(p['loext:softedge-radius']) ?? 0) > 0
        ? 'weiche Kante'
        : (lengthToCm(p['loext:glow-radius']) ?? 0) > 0
          ? 'Glühen'
          : null;
  if (extra) return refuse(why, extra);
  const ends = lineEndsOf(p);
  const opacity = p['svg:stroke-opacity'];
  // See-through it cannot read: opaque.
  const read = Number.parseFloat(opacity ?? '100') / 100;
  const strokeOpacity = Number.isFinite(read) ? read : 1;
  const markers = paintMarkersOf(styles, p);
  return {
    outline: 'path',
    radius: 0,
    path: { d: layout.d, viewBox: layout.viewBox, closed: false },
    ...ends,
    ...(dashes && { dashes }),
    ...(strokeOpacity < 1 && { strokeOpacity }),
    ...(markers && { markers }),
    ...(text && { lineText: text }),
  };
}

/**
 * A connector element: its box round its way, its look its line (no area), drawn by the browser
 * where `connectorPaintOf` lets it. Glued, it moves with its shapes, not on its own.
 */
export function connectorElement(
  base: EditableElement,
  laid: LaidConnector | undefined,
  paint: ElementPaint | undefined,
): EditableElement {
  if (!laid) return base;
  return {
    ...base,
    bbox: laid.layout.bbox,
    movable: !laid.glued,
    resizable: false,
    connector: laid.connector,
    ...(paint && { paint }),
  };
}

/**
 * Writes the ways of `page`'s connectors glued to `moved` shapes (or a part of them) back as
 * Impress saves them – `svg:x1` … `svg:y2`, `svg:d` in the page's 1/100 mm, `svg:viewBox` –
 * after those moved. Impress lays them anew on loading anyway; other programs read these.
 */
export function relayConnectors(
  page: XmlNode,
  styles: StyleIndex,
  pageCm: { width: number; height: number },
  moved: ReadonlySet<XmlNode>,
): void {
  const inMoved = (node: XmlNode) =>
    [...moved].some((shape) => shape === node || [...descendants(shape)].includes(node));
  for (const node of [...descendants(page)]) {
    if (tagOf(node) !== 'draw:connector') continue;
    const laid = layConnectorNode(node, page, styles, pageCm);
    if (!laid?.glued || !laid.targets.some(inMoved)) continue;
    const track = laid.layout.track;
    const stored = parseRoute(attr(node, 'svg:d') ?? '');
    const same =
      stored?.length === track.length &&
      stored.every((p, i) => p.x === track[i]!.x && p.y === track[i]!.y);
    if (same) continue;
    const first = track[0]!;
    const last = track.at(-1)!;
    setAttr(node, 'svg:x1', cm(first.x / 1000));
    setAttr(node, 'svg:y1', cm(first.y / 1000));
    setAttr(node, 'svg:x2', cm(last.x / 1000));
    setAttr(node, 'svg:y2', cm(last.y / 1000));
    setAttr(node, 'svg:d', routePath(track));
    const [, , w, h] = laid.layout.viewBox;
    setAttr(node, 'svg:viewBox', `0 0 ${w + 1} ${h + (h > 1 ? 1 : 0)}`);
  }
}

/**
 * Where an unglued connector goes moved so its way's box lies at `box` (cm): its ends and path
 * moved alike – `null` when it is glued (it follows its shapes) or not laid.
 */
export function connectorMove(
  node: XmlNode,
  page: XmlNode,
  styles: StyleIndex,
  pageCm: { width: number; height: number },
  box: { x: number; y: number },
): { dx: number; dy: number } | null {
  const laid = layConnectorNode(node, page, styles, pageCm);
  if (!laid || laid.glued) return null;
  const [x, y] = laid.layout.viewBox;
  return { dx: box.x - x / 1000, dy: box.y - y / 1000 };
}

/** A master shape's copy for one page (`masterShapesOn`) → the master's own shape. */
const COPIES = new WeakMap<XmlNode, XmlNode>();

/**
 * Notes that `copy` (a `structuredClone`) stands for `original`, its parts for the original's: a
 * connector's page and shapes are the original's.
 */
export function markCopy(copy: XmlNode, original: XmlNode): void {
  const copies = [copy, ...descendants(copy)];
  const originals = [original, ...descendants(original)];
  copies.forEach((node, i) => {
    const of = originals[i];
    if (of) COPIES.set(node, COPIES.get(of) ?? of);
  });
}

/** What `node` is a copy of (`markCopy`), else itself. */
export const originalOf = (node: XmlNode): XmlNode => COPIES.get(node) ?? node;

/** The page among `pages` holding `node` (or what it is a copy of), in a group too, else `null`. */
export function pageHolding(node: XmlNode, pages: Iterable<XmlNode>): XmlNode | null {
  const original = COPIES.get(node) ?? node;
  for (const page of pages) {
    if (childrenOf(page).includes(original)) return page;
    for (const at of descendants(page)) if (at === original) return page;
  }
  return null;
}

/** A connector's look: its line, no area (a style's fill draws nothing on a connector). */
export const connectorLookOf = (styles: StyleIndex, node: XmlNode): ElementLook => ({
  ...readLook(styles, node, true),
  fill: null,
  fills: [],
  fillAspect: null,
});

/** A connector laid, its look and how the browser draws it (`undefined` paint: a stand-in). */
export function drawConnector(
  node: XmlNode,
  page: XmlNode | null,
  styles: StyleIndex,
  pageCm: { width: number; height: number },
  why?: PaintRefusal,
): { laid?: LaidConnector; look: ElementLook; paint?: ElementPaint } {
  const look = connectorLookOf(styles, node);
  const laid = layConnectorNode(node, page, styles, pageCm, why);
  const paint = laid && connectorPaintOf(styles, node, look, laid.layout, why);
  return { look, ...(laid && { laid }), ...(paint && { paint }) };
}
