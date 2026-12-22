import { Formulas, Unknown, type ElementPaint } from '@slider/shared';
import { lengthToCm } from './units';
import { attr, childrenOf, tagOf, type XmlNode } from './xml';

/*
 * A custom shape's own outline (`draw:enhanced-geometry`: `draw:enhanced-path`, its equations,
 * modifiers, stretch points and view box) as SVG path data over the shape's box – worked out as
 * Impress does (`EnhancedCustomShape2d::CreateSubPath`, `EnhancedCustomShapeFormulas`,
 * `GetEnhancedPath` in `ximpcustomshape.cxx`): each part between two `N` its own drawing with
 * its own `F` (no area) and `S` (no line), arcs as exact curves.
 */

type PathOutline = NonNullable<ElementPaint['path']>;

/** The longest path data the model carries (`elementPaintSchema`). */
const MAX_PATH = 20_000;

/** A coordinate of the path: a number (`int`: written without dot or exponent), `$n`, `?name`, a name. */
type Parameter =
  | { kind: 'number'; value: number; int: boolean }
  | { kind: 'modifier'; index: number }
  | { kind: 'equation'; name: string }
  | { kind: 'named'; name: string };

type Pair = [Parameter, Parameter];

interface Segment {
  command: string;
  count: number;
}

/** How many coordinate pairs each command takes (`GetEnhancedPath`). */
const PAIRS: Record<string, number> = {
  M: 1,
  L: 1,
  C: 3,
  Z: 0,
  N: 0,
  F: 0,
  S: 0,
  T: 3,
  U: 3,
  A: 4,
  B: 4,
  G: 2,
  H: 0,
  I: 0,
  J: 0,
  K: 0,
  W: 4,
  V: 4,
  X: 1,
  Y: 1,
  Q: 2,
};

const NAMES = [
  'left',
  'top',
  'right',
  'bottom',
  'xstretch',
  'ystretch',
  'hasstroke',
  'hasfill',
  'width',
  'height',
  'logwidth',
  'logheight',
];

/** One parameter at `at` (`GetNextParameter`), and where the next begins; `null` when unreadable. */
function parameterAt(text: string, at: number): { parameter: Parameter; next: number } | null {
  let i = at;
  let parameter: Parameter;
  if (text[i] === '$') {
    const match = /^\d+/.exec(text.slice(i + 1));
    if (!match) return null;
    parameter = { kind: 'modifier', index: Number(match[0]) };
    i += 1 + match[0].length;
  } else if (text[i] === '?') {
    const match = /^[A-Za-z0-9]+/.exec(text.slice(i + 1));
    if (!match) return null;
    parameter = { kind: 'equation', name: match[0] };
    i += 1 + match[0].length;
  } else if ((text[i] ?? '') > '9') {
    const rest = text.slice(i).toLowerCase();
    const name = NAMES.find((candidate) => rest.startsWith(candidate));
    if (!name) return null;
    parameter = { kind: 'named', name };
    i += name.length;
  } else {
    const match = /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(text.slice(i));
    if (!match) return null;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) return null;
    parameter = { kind: 'number', value, int: !/[.eE]/.test(match[0]) };
    i += match[0].length;
  }
  while (text[i] === ' ' || text[i] === ',') i++;
  return { parameter, next: i };
}

/** The path's commands and coordinate pairs as Impress reads them, `null` when unreadable. */
function parseEnhancedPath(text: string): { segments: Segment[]; pairs: Pair[] } | null {
  const segments: Segment[] = [];
  const pairs: Pair[] = [];
  let at = 0;
  let count = 0;
  let needed = 1;
  let command = 'M';
  while (at < text.length) {
    const char = text[at] as string;
    if (char in PAIRS) {
      command = char;
      needed = PAIRS[char] as number;
      at++;
    } else if (/[$?0-9.-]/.test(char)) {
      const first = parameterAt(text, at);
      const second = first && parameterAt(text, first.next);
      if (!first || !second) return null;
      pairs.push([first.parameter, second.parameter]);
      at = second.next;
      count++;
    } else {
      at++;
    }
    if (!count && !needed) {
      segments.push({ command, count: 0 });
      needed = Number.MAX_SAFE_INTEGER;
    } else if (count >= needed) {
      // A move followed by more pairs: lines to those (ODF 1.2 §19.145).
      if (command === 'M') {
        segments.push({ command: 'M', count: 1 });
        command = 'L';
        needed = 1;
      } else {
        const last = segments[segments.length - 1];
        if (last && last.command === command) last.count++;
        else segments.push({ command, count: 1 });
      }
      count = 0;
    }
  }
  return { segments, pairs };
}

type Point = [number, number];

type Step = { line: Point } | { curve: [Point, Point, Point] };

interface Polygon {
  start: Point;
  steps: Step[];
  closed: boolean;
}

/** A drawing Impress makes of one part: its polygons, with an area, a line or both. */
interface ShapePart {
  polygons: Polygon[];
  fill: boolean;
  stroke: boolean;
}

const endOf = (polygon: Polygon): Point => {
  const last = polygon.steps[polygon.steps.length - 1];
  return !last ? polygon.start : 'line' in last ? last.line : last.curve[2];
};

const same = (a: Point, b: Point) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/**
 * An elliptical arc as curves: centre `c`, radii `rx`/`ry`, from parameter `from` turning by
 * `sweep` (radians; positive clockwise on the page) – points c + (rx cos t, ry sin t).
 */
function arcSteps(c: Point, rx: number, ry: number, from: number, sweep: number): Step[] {
  const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): Point => [c[0] + rx * Math.cos(t), c[1] + ry * Math.sin(t)];
  const steps: Step[] = [];
  for (let i = 0; i < pieces; i++) {
    const t0 = from + i * step;
    const t1 = t0 + step;
    const p0 = at(t0);
    const p1 = at(t1);
    steps.push({
      curve: [
        [p0[0] - k * rx * Math.sin(t0), p0[1] + k * ry * Math.cos(t0)],
        [p1[0] + k * rx * Math.sin(t1), p1[1] - k * ry * Math.cos(t1)],
        p1,
      ],
    });
  }
  return steps;
}

const TAU = 2 * Math.PI;

/** An angle (radians) in [0, 2π) – 2π itself falls back to 0 (`createPolygonFromUnitEllipseSegment`). */
const normalized = (angle: number) => {
  const a = ((angle % TAU) + TAU) % TAU;
  return a >= TAU - 1e-12 ? 0 : a;
};

/** An ellipse segment from parameter `s` to `e`, always clockwise (increasing) – a point when equal. */
function segment(
  c: Point,
  rx: number,
  ry: number,
  s: number,
  e: number,
): { start: Point; steps: Step[] } {
  const from = normalized(s);
  const to = normalized(e);
  const start: Point = [c[0] + rx * Math.cos(from), c[1] + ry * Math.sin(from)];
  if (Math.abs(from - to) < 1e-12) return { start, steps: [] };
  const sweep = to > from ? to - from : to + TAU - from;
  return { start, steps: arcSteps(c, rx, ry, from, sweep) };
}

/** Reversed: the same curve from its end to its start. */
function reversed(start: Point, steps: Step[]): { start: Point; steps: Step[] } {
  const points: Point[] = [start];
  for (const step of steps) points.push('line' in step ? step.line : step.curve[2]);
  const back: Step[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Step;
    const to = points[i] as Point;
    back.push('line' in step ? { line: to } : { curve: [step.curve[1], step.curve[0], to] });
  }
  return { start: points[points.length - 1] as Point, steps: back };
}

/** Impress's ellipse angle (degrees) as the parameter where its leg meets the ellipse. */
function circleAngle(wr: number, hr: number, degrees: number): number {
  let a = degrees % 360;
  if (a < 0) a += 360;
  if (a === 0 || a === 90 || a === 180 || a === 270) return (a * Math.PI) / 180;
  const x = hr * Math.cos((a * Math.PI) / 180);
  const y = wr * Math.sin((a * Math.PI) / 180);
  if (x === 0 && y === 0) return 0;
  const r = Math.atan2(y, x);
  return r < 0 ? r + TAU : r;
}

const plainAngle = (degrees: number) => {
  let a = degrees % 360;
  if (a < 0) a += 360;
  return (a * Math.PI) / 180;
};

/** Why a geometry is not drawn, for the census. */
class Refused extends Error {}

/** What the engine needs of the shape beyond its geometry. */
interface ShapeContext {
  /** The box in 1/100 mm. */
  width: number;
  height: number;
  /** `hasfill`, `hasstroke`. */
  filled: boolean;
  stroked: boolean;
}

const viewNumbers = (text: string | undefined): number[] | null => {
  if (text === undefined) return null;
  const parts = text
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  return parts.every(Number.isFinite) ? parts : null;
};

/**
 * The parts Impress draws of the geometry, in the box's own 1/100 mm (mirrored as the
 * geometry says); throws {@link Refused} with the reason when it cannot be worked out here.
 */
function enhancedParts(geometry: XmlNode, shape: ShapeContext): ShapePart[] {
  const type = attr(geometry, 'draw:type') ?? '';
  const ooxml = type.startsWith('ooxml-');
  const text = attr(geometry, 'drawooo:enhanced-path') ?? attr(geometry, 'draw:enhanced-path');
  if (text === undefined) throw new Refused('ohne Pfad');
  const parsed = parseEnhancedPath(text);
  if (!parsed) throw new Refused('Pfad unlesbar');
  const { segments, pairs } = parsed;
  if (segments.some((s) => 'HIJK'.includes(s.command))) throw new Refused('Pfad schattiert');
  const view = viewNumbers(attr(geometry, 'svg:viewBox')) ?? [0, 0, 21600, 21600];
  if (view.length !== 4) throw new Refused('viewBox unlesbar');
  const [left, top] = [Math.trunc(view[0] as number), Math.trunc(view[1] as number)];
  const viewW = Math.abs(Math.trunc(view[2] as number));
  const viewH = Math.abs(Math.trunc(view[3] as number));
  const subSizes = viewNumbers(
    attr(geometry, 'drawooo:sub-view-size') ?? attr(geometry, 'draw:sub-view-size'),
  );
  const stretchX = attr(geometry, 'draw:path-stretchpoint-x');
  const stretchY = attr(geometry, 'draw:path-stretchpoint-y');
  const modifiers = (attr(geometry, 'draw:modifiers') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (!modifiers.every(Number.isFinite)) throw new Refused('Modifikator unlesbar');
  const equations: Record<string, string> = {};
  for (const child of childrenOf(geometry)) {
    if (tagOf(child) !== 'draw:equation') continue;
    const name = attr(child, 'draw:name');
    const formula = attr(child, 'draw:formula');
    if (name && formula !== undefined) equations[name] = formula;
  }
  const W = shape.width;
  const H = shape.height;
  const xRef = stretchX === undefined ? null : Math.trunc(Number(stretchX));
  const yRef = stretchY === undefined ? null : Math.trunc(Number(stretchY));
  if ((xRef !== null && !Number.isFinite(xRef)) || (yRef !== null && !Number.isFinite(yRef)))
    throw new Refused('Streckpunkt unlesbar');

  /** `SetPathSize`: the view of part `index`, its scale and stretch. */
  const sizeOf = (index: number) => {
    const sw = subSizes?.[index * 2] ?? 0;
    const sh = subSizes?.[index * 2 + 1] ?? 0;
    const cw = sw && sh ? sw : viewW;
    const ch = sw && sh ? sh : viewH;
    let xScale = cw === 0 ? 0 : W / cw;
    let yScale = ch === 0 ? 0 : H / ch;
    if (ooxml) {
      if (cw === 0) xScale = sw ? W / sw : 1;
      if (ch === 0) yScale = sh ? H / sh : 1;
    }
    let xRatio = 1;
    let yRatio = 1;
    if (xRef !== null && H) {
      xRatio = W / H;
      if (xRatio > 1) xScale /= xRatio;
      else xRatio = 1;
    }
    if (yRef !== null && W) {
      yRatio = H / W;
      if (yRatio > 1) yScale /= yRatio;
      else yRatio = 1;
    }
    return { cw, ch, xScale, yScale, xRatio, yRatio };
  };

  // Equations are worked out once, over the first part's view (Impress caches them so).
  const first = sizeOf(0);
  const NOT_SET = -2147483648;
  const formulas = new Formulas(equations, modifiers, {
    left,
    top,
    right: (left + first.cw) * first.xRatio,
    bottom: (top + first.ch) * first.yRatio,
    width: first.cw,
    height: first.ch,
    logwidth: W,
    logheight: H,
    xstretch: xRef ?? NOT_SET,
    ystretch: yRef ?? NOT_SET,
    hasstroke: shape.stroked ? 1 : 0,
    hasfill: shape.filled ? 1 : 0,
  });

  let size = first;
  /** `GetParameter`. */
  const value = (p: Parameter, geoWidth: boolean, geoHeight: boolean): number => {
    try {
      switch (p.kind) {
        case 'modifier': {
          const modifier = modifiers[p.index];
          if (modifier === undefined) throw new Refused('Modifikator fehlt');
          return modifier;
        }
        case 'equation':
          return formulas.value(`?${p.name}`);
        case 'number':
          if (p.int && geoWidth && p.value === size.cw) return p.value * size.xRatio;
          if (p.int && geoHeight && p.value === size.ch) return p.value * size.yRatio;
          return p.value;
        case 'named':
          return p.name === 'right' ? size.cw : p.name === 'bottom' ? size.ch : 0;
      }
    } catch (error) {
      if (error instanceof Unknown) throw new Refused(`Formel unlesbar: ${error.message}`);
      throw error;
    }
  };
  /** `GetPointAsB2DPoint` (`exact`) or `GetPoint` (whole 1/100 mm, cut off). */
  const point = (pair: Pair | undefined, exact = false): Point => {
    if (!pair) throw new Refused('Pfad zu kurz');
    const x = (value(pair[0], true, false) - left) * size.xScale;
    const y = (value(pair[1], false, true) - top) * size.yScale;
    return exact ? [x, y] : [Math.trunc(x), Math.trunc(y)];
  };

  const sortFills = type === 'mso-spt100';
  const binary = type.startsWith('mso');
  const presetU = new Set([
    'ellipse',
    'ring',
    'smiley',
    'sun',
    'forbidden',
    'flowchart-connector',
    'flowchart-summing-junction',
    'flowchart-or',
    'cloud-callout',
  ]).has(type);

  const parts: ShapePart[] = [];
  let src = 0;
  let segmentIndex = 0;
  let partIndex = 0;
  while (segmentIndex <= segments.length) {
    size = sizeOf(partIndex);
    let noFill = false;
    let noStroke = false;
    const polygons: Polygon[] = [];
    let current: Polygon | null = null;
    const push = (closed: boolean | 'check') => {
      if (current && current.steps.length > 0) {
        if (closed === 'check') {
          // A polygon ending where it began is closed (`checkClosed`).
          const end = endOf(current);
          if (same(end, current.start)) {
            const last = current.steps[current.steps.length - 1];
            if (last && 'line' in last) current.steps.pop();
            current.closed = true;
          }
        } else current.closed = closed;
        polygons.push(current);
      }
      current = null;
    };
    const lineTo = (p: Point) => {
      if (!current) current = { start: p, steps: [], closed: false };
      else current.steps.push({ line: p });
    };
    const append = (arc: { start: Point; steps: Step[] }) => {
      if (!current) current = { start: arc.start, steps: [], closed: false };
      else if (!same(endOf(current), arc.start)) current.steps.push({ line: arc.start });
      current.steps.push(...arc.steps);
    };
    for (; segmentIndex < segments.length;) {
      const { command, count } = segments[segmentIndex++] as Segment;
      switch (command) {
        case 'F':
          noFill = true;
          break;
        case 'S':
          noStroke = true;
          break;
        case 'M':
          push('check');
          if (src < pairs.length) lineTo(point(pairs[src++]));
          break;
        case 'Z':
          if (current) push(true);
          break;
        case 'L':
          for (let i = 0; i < count && src < pairs.length; i++) lineTo(point(pairs[src++]));
          break;
        case 'C':
          for (let i = 0; i < count && src + 2 < pairs.length; i++) {
            const c1 = point(pairs[src++]);
            const c2 = point(pairs[src++]);
            const end = point(pairs[src++]);
            if (!current) throw new Refused('Kurve ohne Anfang');
            (current as Polygon).steps.push({ curve: [c1, c2, end] });
          }
          break;
        case 'Q':
          for (let i = 0; i < count && src + 1 < pairs.length; i++) {
            const q = point(pairs[src++], true);
            const end = point(pairs[src++], true);
            if (!current) {
              lineTo(end);
              continue;
            }
            const from = endOf(current);
            (current as Polygon).steps.push({
              curve: [
                [(from[0] + 2 * q[0]) / 3, (from[1] + 2 * q[1]) / 3],
                [(2 * q[0] + end[0]) / 3, (2 * q[1] + end[1]) / 3],
                end,
              ],
            });
          }
          break;
        case 'T':
        case 'U':
          for (let i = 0; i < count && src + 2 < pairs.length; i++) {
            if (command === 'U') push('check');
            const centre = point(pairs[src], true);
            const radii = pairs[src + 1] as Pair;
            const angles = pairs[src + 2] as Pair;
            const wr = value(radii[0], true, false);
            const hr = value(radii[1], false, true);
            let startAngle = value(angles[0], false, false);
            let endAngle = value(angles[1], false, false);
            src += 3;
            const rx = wr * size.xScale;
            const ry = hr * size.yScale;
            if (rx === 0 && ry === 0) {
              lineTo(centre);
              continue;
            }
            if (binary) {
              let swing = endAngle;
              if (type !== 'mso-spt143') {
                startAngle /= 65536;
                swing = endAngle / 65536;
              }
              startAngle = -startAngle;
              swing = -swing;
              endAngle = startAngle + swing;
              if (swing < 0) [startAngle, endAngle] = [endAngle, startAngle];
              let from = startAngle;
              let to = from + 180;
              const steps: Step[] = [];
              let begin: Point | null = null;
              const add = (s: number, e: number) => {
                const piece = segment(centre, rx, ry, plainAngle(s), plainAngle(e));
                if (!begin) begin = piece.start;
                else steps.push({ line: piece.start });
                steps.push(...piece.steps);
              };
              while (to < endAngle) {
                add(from, to);
                from = to;
                to += 180;
              }
              add(from, endAngle);
              const arc = { start: begin as unknown as Point, steps };
              append(swing < 0 ? reversed(arc.start, arc.steps) : arc);
              continue;
            }
            if (presetU) {
              append({
                start: [centre[0] + rx, centre[1]],
                steps: arcSteps(centre, rx, ry, 0, TAU),
              });
              continue;
            }
            if (Math.abs(Math.abs(endAngle - startAngle) - 360) < 1e-15) {
              const s = circleAngle(wr, hr, startAngle);
              const h = circleAngle(wr, hr, startAngle + 180);
              const e = circleAngle(wr, hr, endAngle);
              append(segment(centre, rx, ry, s, h));
              append(segment(centre, rx, ry, h, e));
              continue;
            }
            append(
              segment(
                centre,
                rx,
                ry,
                circleAngle(wr, hr, startAngle),
                circleAngle(wr, hr, endAngle),
              ),
            );
          }
          break;
        case 'A':
        case 'B':
        case 'W':
        case 'V': {
          const clockwise = command === 'W' || command === 'V';
          const implicitMove = command === 'B' || command === 'V';
          for (let i = 0; i < count && src + 3 < pairs.length; i++) {
            if (implicitMove) push('check');
            const a = point(pairs[src]);
            const b = point(pairs[src + 1]);
            const l = Math.min(a[0], b[0]);
            const r = Math.max(a[0], b[0]);
            const t = Math.min(a[1], b[1]);
            const bt = Math.max(a[1], b[1]);
            if (r - l && bt - t) {
              // Counter-clockwise from the first point to the second (`tools::Polygon`'s arc);
              // clockwise ones take the points the other way round and are walked back.
              const startPair = pairs[src + (clockwise ? 3 : 2)];
              const endPair = pairs[src + (clockwise ? 2 : 3)];
              const ps = point(startPair);
              const pe = point(endPair);
              const c: Point = [Math.trunc((l + r) / 2), Math.trunc((t + bt) / 2)];
              const rx = c[0] - l;
              const ry = c[1] - t;
              const parameter = (p: Point) => {
                const angle = Math.atan2(c[1] - p[1], p[0] - c[0]);
                return Math.atan2(rx * Math.sin(angle), ry * Math.cos(angle));
              };
              const fs = parameter(ps);
              let diff = parameter(pe) - fs;
              if (diff <= 0) diff += TAU;
              // On the page, y down: the mathematical angle a is the parameter −a.
              const arc = {
                start: [c[0] + rx * Math.cos(fs), c[1] - ry * Math.sin(fs)] as Point,
                steps: arcSteps(c, rx, ry, -fs, -diff),
              };
              append(clockwise ? reversed(arc.start, arc.steps) : arc);
            }
            src += 4;
          }
          break;
        }
        case 'G':
          for (let i = 0; i < count && src + 1 < pairs.length; i++) {
            const radii = pairs[src] as Pair;
            const angles = pairs[src + 1] as Pair;
            const wr = value(radii[0], false, false) - left;
            const hr = value(radii[1], false, false) - top;
            let startAngle = value(angles[0], false, false) - left;
            let swing = value(angles[1], false, false) - top;
            src += 2;
            if (ooxml) swing = Math.min(360, Math.max(-360, swing));
            if (!current) continue;
            let arc: { start: Point; steps: Step[] };
            if (wr === 0 && hr === 0) arc = { start: [0, 0], steps: [] };
            else {
              let endAngle = startAngle + swing;
              const c: Point = [wr, hr];
              if (swing < 0) [startAngle, endAngle] = [endAngle, startAngle];
              let from = startAngle;
              const steps: Step[] = [];
              let begin: Point | null = null;
              const add = (s: number, e: number) => {
                const piece = segment(c, wr, hr, circleAngle(wr, hr, s), circleAngle(wr, hr, e));
                if (!begin) begin = piece.start;
                else if (!same(endOfSteps(begin, steps), piece.start))
                  steps.push({ line: piece.start });
                steps.push(...piece.steps);
              };
              if (swing >= 360 || swing <= -360) {
                let to = from + 180;
                while (to < endAngle) {
                  add(from, to);
                  from = to;
                  to += 180;
                }
              }
              add(from, endAngle);
              arc = { start: begin as unknown as Point, steps };
              if (swing < 0) arc = reversed(arc.start, arc.steps);
            }
            // Scaled to the box, then moved so it begins at the current point.
            const scale = (p: Point): Point => [p[0] * size.xScale, p[1] * size.yScale];
            const begin = scale(arc.start);
            const here = endOf(current);
            const move = (p: Point): Point => {
              const s = scale(p);
              return [s[0] - begin[0] + here[0], s[1] - begin[1] + here[1]];
            };
            for (const step of arc.steps) {
              (current as Polygon).steps.push(
                'line' in step
                  ? { line: move(step.line) }
                  : { curve: [move(step.curve[0]), move(step.curve[1]), move(step.curve[2])] },
              );
            }
          }
          break;
        case 'X':
        case 'Y': {
          if (!count || src >= pairs.length) break;
          let start: Point;
          let i = 0;
          if (src) start = point(pairs[src - 1], true);
          else {
            start = point(pairs[src], true);
            lineTo(start);
            src++;
            i++;
          }
          let xFirst = command === 'X';
          for (; i < count && src < pairs.length; i++) {
            const end = point(pairs[src], true);
            const rx = Math.abs(end[0] - start[0]);
            const ry = Math.abs(end[1] - start[1]);
            const c: Point = xFirst ? [start[0], end[1]] : [end[0], start[1]];
            if (rx === 0 || ry === 0) lineTo(end);
            else {
              const from = Math.atan2((start[1] - c[1]) / ry, (start[0] - c[0]) / rx);
              const to = Math.atan2((end[1] - c[1]) / ry, (end[0] - c[0]) / rx);
              let sweep = to - from;
              while (sweep > Math.PI) sweep -= TAU;
              while (sweep < -Math.PI) sweep += TAU;
              append({ start, steps: arcSteps(c, rx, ry, from, sweep) });
            }
            src++;
            xFirst = !xFirst;
            start = end;
          }
          break;
        }
      }
      if (command === 'N') break;
    }
    if (segmentIndex === segments.length) segmentIndex++;
    push('check');
    partIndex++;
    if (polygons.length === 0) continue;
    const allClosed = polygons.every((p) => p.closed);
    const closedCopy = () => polygons.map((p) => ({ ...p, closed: true }));
    if ((!sortFills && !allClosed && !noStroke) || sortFills) {
      if (!noFill) parts.push({ polygons: closedCopy(), fill: true, stroke: false });
      if (!noStroke) parts.push({ polygons, fill: false, stroke: true });
    } else if (noFill) parts.push({ polygons, fill: false, stroke: !noStroke });
    else parts.push({ polygons: closedCopy(), fill: true, stroke: !noStroke });
  }
  if (sortFills) parts.sort((a, b) => Number(b.fill) - Number(a.fill));
  // Mirrored around the box's middle lines.
  const mirrorX = attr(geometry, 'draw:mirror-horizontal') === 'true';
  const mirrorY = attr(geometry, 'draw:mirror-vertical') === 'true';
  if (mirrorX || mirrorY) {
    const flip = (p: Point): Point => [mirrorX ? W - p[0] : p[0], mirrorY ? H - p[1] : p[1]];
    for (const part of parts) {
      part.polygons = part.polygons.map((polygon) => ({
        start: flip(polygon.start),
        closed: polygon.closed,
        steps: polygon.steps.map((step) =>
          'line' in step
            ? { line: flip(step.line) }
            : { curve: [flip(step.curve[0]), flip(step.curve[1]), flip(step.curve[2])] },
        ),
      }));
    }
  }
  return parts;
}

function endOfSteps(start: Point, steps: Step[]): Point {
  const last = steps[steps.length - 1];
  return !last ? start : 'line' in last ? last.line : last.curve[2];
}

const num = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};
const pt = (p: Point) => `${num(p[0])} ${num(p[1])}`;

/** Polygons as SVG path data (absolute M, L, C, Z). */
function pathData(polygons: Polygon[]): string {
  return polygons
    .map(
      (polygon) =>
        `M${pt(polygon.start)}` +
        polygon.steps
          .map((step) =>
            'line' in step
              ? `L${pt(step.line)}`
              : `C${pt(step.curve[0])} ${pt(step.curve[1])} ${pt(step.curve[2])}`,
          )
          .join('') +
        (polygon.closed ? 'Z' : ''),
    )
    .join('');
}

/**
 * A custom shape's own outline as the browser draws it (`ElementPaint.path`, over the box in
 * 1/100 mm), else the reason it is not drawn.
 */
export function customShapeOutline(
  node: XmlNode,
  geometry: XmlNode,
  look: { filled: boolean; stroked: boolean } = { filled: true, stroked: true },
): PathOutline | string {
  const width = Math.round((lengthToCm(attr(node, 'svg:width')) ?? 0) * 1000);
  const height = Math.round((lengthToCm(attr(node, 'svg:height')) ?? 0) * 1000);
  if (width <= 0 || height <= 0) return 'Pfad ohne Größe';
  let parts: ShapePart[];
  try {
    parts = enhancedParts(geometry, { width, height, ...look });
  } catch (error) {
    if (error instanceof Refused) return error.message;
    throw error;
  }
  if (parts.length === 0) return 'Pfad leer';
  const drawn = parts.map((part) => ({ ...part, d: pathData(part.polygons) }));
  const filled = drawn.filter((part) => part.fill);
  const d = (filled.length > 0 ? filled : drawn).map((part) => part.d).join('');
  const whole = drawn.length === 1 && drawn[0]!.stroke;
  const total = d.length + (whole ? 0 : drawn.reduce((sum, part) => sum + part.d.length, 0));
  if (total > MAX_PATH) return 'Pfad zu lang';
  return {
    d,
    viewBox: [0, 0, width, height],
    closed: filled.length > 0,
    ...(!whole && {
      parts: drawn.map(({ d, fill, stroke }) => ({ d, fill, stroke })),
    }),
  };
}
