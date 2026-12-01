/**
 * A connector's way between the shapes it is glued to, as Impress lays it (`SdrEdgeObj` in
 * svx's svdoedge.cxx, ported case by case): in 1/100 mm of the page, integers as Impress
 * counts them. Pure – the odp package lays a file's connectors with it, the editor a connector
 * whose shape moved before the server answers.
 */
import { z } from 'zod';

/** A point of the page in 1/100 mm. */
export interface RoutePoint {
  x: number;
  y: number;
}

/** A rectangle of the page in 1/100 mm, its right and bottom edges included. */
export interface RouteRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Which ways a line may leave a glue point (`SdrEscapeDirection`); `SMART`: by where it lies. */
export const ESCAPE = {
  SMART: 0,
  LEFT: 1,
  RIGHT: 2,
  TOP: 4,
  BOTTOM: 8,
  HORZ: 3,
  VERT: 12,
  ALL: 0xff,
} as const;

/** A glue point on the page and the ways a line leaves it (`ESCAPE`). */
export interface RouteGlue extends RoutePoint {
  escape: number;
}

/**
 * One end of a connector: free at `point`, or glued to a shape – its snap rectangle, the box its
 * drawing covers (`bound`: the snap rectangle and half its line), the glue point (one), or the
 * four its sides' middles Impress picks the best of (no glue point named), and how far the
 * line keeps off it (`draw:start-line-spacing-horizontal`, …).
 */
export interface RouteEnd {
  point: RoutePoint;
  shape?: {
    snap: RouteRect;
    bound: RouteRect;
    glue: readonly RouteGlue[];
    spacing: { h: number; v: number };
  };
}

/** `draw:type`: Impress's „Standard“, „Linien“, „Direkt“ and „Kurve“ connectors. */
export type ConnectorKind = 'standard' | 'lines' | 'line' | 'curve';

export interface RouteSpec {
  kind: ConnectorKind;
  /** A curve laid as PowerPoint lays it (`EdgeOOXMLCurve`, guessed from the file's path). */
  ooxml?: boolean;
  /** `draw:line-skew`: up to three lines moved off their place, in 1/100 mm. */
  skew?: readonly number[];
  start: RouteEnd;
  end: RouteEnd;
}

/** A point of the way; `control`: a Bézier control point (two between points on the curve). */
export interface RouteNode extends RoutePoint {
  control: boolean;
}

const div = (a: number, b: number) => Math.trunc(a / b);
const center = (r: RouteRect): RoutePoint => ({
  x: div(r.left + r.right, 2),
  y: div(r.top + r.bottom, 2),
});
const copy = (r: RouteRect): RouteRect => ({ ...r });
const pointRect = (p: RoutePoint): RouteRect => ({
  left: p.x,
  top: p.y,
  right: p.x,
  bottom: p.y,
});
const same = (a: RoutePoint, b: RoutePoint) => a.x === b.x && a.y === b.y;

/** `BigMulDiv`: a × b / c rounded half away from zero. */
function mulDiv(a: number, b: number, c: number): number {
  if (c === 0) return a * b;
  const value = a * b;
  return Math.trunc((value + (value < 0 !== c < 0 ? -div(c, 2) : div(c, 2))) / c);
}

/** The middles of a snap rectangle's sides, top, right, bottom, left (`GetVertexGluePoint`). */
export function vertexGlue(snap: RouteRect): RouteGlue[] {
  const c = center(snap);
  return [
    { x: c.x, y: snap.top, escape: ESCAPE.SMART },
    { x: snap.right, y: c.y, escape: ESCAPE.SMART },
    { x: c.x, y: snap.bottom, escape: ESCAPE.SMART },
    { x: snap.left, y: c.y, escape: ESCAPE.SMART },
  ];
}

/** `ImpCalcEscAngle`: the ways out of a glue point by the side of its shape it lies nearest. */
export function escapeOf(snap: RouteRect, p: RoutePoint): number {
  const dxl = p.x - snap.left;
  const dyo = p.y - snap.top;
  const dxr = snap.right - p.x;
  const dyu = snap.bottom - p.y;
  const xMiddle = Math.abs(dxl - dxr) < 2;
  const yMiddle = Math.abs(dyo - dyu) < 2;
  const dx = Math.min(dxl, dxr);
  const dy = Math.min(dyo, dyu);
  const diagonal = Math.abs(dx - dy) < 2;
  if (xMiddle && yMiddle) return ESCAPE.ALL;
  if (diagonal) {
    let out: number = ESCAPE.SMART;
    if (yMiddle) out |= ESCAPE.VERT;
    if (xMiddle) out |= ESCAPE.HORZ;
    if (dxl < dxr) out |= dyo < dyu ? ESCAPE.LEFT | ESCAPE.TOP : ESCAPE.LEFT | ESCAPE.BOTTOM;
    else out |= dyo < dyu ? ESCAPE.RIGHT | ESCAPE.TOP : ESCAPE.RIGHT | ESCAPE.BOTTOM;
    return out;
  }
  if (dx < dy) return xMiddle ? ESCAPE.HORZ : dxl < dxr ? ESCAPE.LEFT : ESCAPE.RIGHT;
  return yMiddle ? ESCAPE.VERT : dyo < dyu ? ESCAPE.TOP : ESCAPE.BOTTOM;
}

/** `SdrEdgeInfoRec`: the lines of the last way and how far each is moved (`draw:line-skew`). */
interface EdgeInfo {
  angle1: number;
  angle2: number;
  obj1Lines: number;
  obj2Lines: number;
  /** `0xFFFF` in Impress: none. */
  middleLine: number;
  obj1Line2: RoutePoint;
  obj1Line3: RoutePoint;
  obj2Line2: RoutePoint;
  obj2Line3: RoutePoint;
  middle: RoutePoint;
  ooxml: boolean;
}

type LineCode = 'obj1Line2' | 'obj1Line3' | 'obj2Line2' | 'obj2Line3' | 'middle';

const NO_LINE = -1;

function freshInfo(ooxml: boolean): EdgeInfo {
  return {
    angle1: 0,
    angle2: 0,
    obj1Lines: 0,
    obj2Lines: 0,
    middleLine: NO_LINE,
    obj1Line2: { x: 0, y: 0 },
    obj1Line3: { x: 0, y: 0 },
    obj2Line2: { x: 0, y: 0 },
    obj2Line3: { x: 0, y: 0 },
    middle: { x: 0, y: 0 },
    ooxml,
  };
}

const cloneInfo = (info: EdgeInfo): EdgeInfo => ({
  ...info,
  obj1Line2: { ...info.obj1Line2 },
  obj1Line3: { ...info.obj1Line3 },
  obj2Line2: { ...info.obj2Line2 },
  obj2Line3: { ...info.obj2Line3 },
  middle: { ...info.middle },
});

function polyIndex(info: EdgeInfo, code: LineCode, count: number): number {
  switch (code) {
    case 'obj1Line2':
      return 1;
    case 'obj1Line3':
      return 2;
    case 'obj2Line2':
      return count - 3;
    case 'obj2Line3':
      return count - 4;
    default:
      return info.middleLine;
  }
}

function isHorzLine(info: EdgeInfo, code: LineCode, count: number): boolean {
  let index = polyIndex(info, code, count);
  let horz = info.angle1 === 0 || info.angle1 === 18000;
  if (code === 'obj2Line2' || code === 'obj2Line3') {
    index = count - index;
    horz = info.angle2 === 0 || info.angle2 === 18000;
  }
  if ((index & 1) === 1) horz = !horz;
  return horz;
}

function setLineOffset(info: EdgeInfo, code: LineCode, count: number, value: number) {
  if (isHorzLine(info, code, count)) info[code].y = value;
  else info[code].x = value;
}

/** `ImpCalcObjToCenter`: from a glue point out of its beware rectangle towards the meeting. */
function toCenter(start: RoutePoint, angle: number, rect: RouteRect, meeting: RoutePoint) {
  const out: RoutePoint[] = [{ ...start }];
  const right = angle === 0;
  const up = angle === 9000;
  const left = angle === 18000;
  const down = angle === 27000;
  const p1 = { ...start };
  if (left) p1.x = rect.left;
  if (right) p1.x = rect.right;
  if (up) p1.y = rect.top;
  if (down) p1.y = rect.bottom;
  const p2 = { ...p1 };
  if (left && meeting.x <= p2.x) p2.x = meeting.x;
  if (right && meeting.x >= p2.x) p2.x = meeting.x;
  if (up && meeting.y <= p2.y) p2.y = meeting.y;
  if (down && meeting.y >= p2.y) p2.y = meeting.y;
  out.push({ ...p2 });
  const p3 = { ...p2 };
  if ((left && meeting.x > p2.x) || (right && meeting.x < p2.x)) {
    if (meeting.y < p2.y) {
      p3.y = rect.top;
      if (meeting.y < p3.y) p3.y = meeting.y;
    } else {
      p3.y = rect.bottom;
      if (meeting.y > p3.y) p3.y = meeting.y;
    }
    out.push({ ...p3 });
    if (p3.y !== meeting.y) {
      p3.x = meeting.x;
      out.push({ ...p3 });
    }
  }
  if ((up && meeting.y > p2.y) || (down && meeting.y < p2.y)) {
    if (meeting.x < p2.x) {
      p3.x = rect.left;
      if (meeting.x < p3.x) p3.x = meeting.x;
    } else {
      p3.x = rect.right;
      if (meeting.x > p3.x) p3.x = meeting.x;
    }
    out.push({ ...p3 });
    if (p3.x !== meeting.x) {
      p3.y = meeting.y;
      out.push({ ...p3 });
    }
  }
  return out;
}

const OVERFLOW = 0xfffffffe;

/**
 * The inner `ImpCalcEdgeTrack`: the way from `pt1` leaving at `angle1` (0 right, 9000 up, 18000
 * left, 27000 down) to `pt2` arriving from `angle2`, and how good it is (lower better).
 */
function trackBetween(
  kind: ConnectorKind,
  pt1: RoutePoint,
  angle1: number,
  bound1In: RouteRect,
  beware1In: RouteRect,
  pt2: RoutePoint,
  angle2: number,
  bound2In: RouteRect,
  beware2In: RouteRect,
  info: EdgeInfo,
): { track: RouteNode[]; quality: number } {
  const rts1 = angle1 === 0;
  const obn1 = angle1 === 9000;
  const lks1 = angle1 === 18000;
  const unt1 = angle1 === 27000;
  const hor1 = lks1 || rts1;
  const ver1 = obn1 || unt1;
  const rts2 = angle2 === 0;
  const obn2 = angle2 === 9000;
  const lks2 = angle2 === 18000;
  const unt2 = angle2 === 27000;
  const hor2 = lks2 || rts2;
  const ver2 = obn2 || unt2;
  info.angle1 = angle1;
  info.angle2 = angle2;
  info.obj1Lines = 1;
  info.obj2Lines = 1;
  info.middleLine = NO_LINE;
  const bound1 = copy(bound1In);
  const bound2 = copy(bound2In);
  let beware1 = copy(beware1In);
  let beware2 = copy(beware2In);
  const meeting = { x: div(pt1.x + pt2.x + 1, 2), y: div(pt1.y + pt2.y + 1, 2) };
  const node = (p: RoutePoint): RouteNode => ({ x: p.x, y: p.y, control: false });
  if (kind === 'line') {
    return {
      track: [node(pt1), node(pt2)],
      quality: Math.abs(pt1.x - pt2.x) + Math.abs(pt1.y - pt2.y),
    };
  }
  if (kind === 'lines') {
    const xp = [{ ...pt1 }, { ...pt1 }, { ...pt2 }, { ...pt2 }] as RoutePoint[];
    if (rts1) xp[1]!.x = beware1.right;
    if (obn1) xp[1]!.y = beware1.top;
    if (lks1) xp[1]!.x = beware1.left;
    if (unt1) xp[1]!.y = beware1.bottom;
    if (rts2) xp[2]!.x = beware2.right;
    if (obn2) xp[2]!.y = beware2.top;
    if (lks2) xp[2]!.x = beware2.left;
    if (unt2) xp[2]!.y = beware2.bottom;
    let quality = 0;
    for (let i = 1; i < 4; i += 1)
      quality += Math.abs(xp[i]!.x - xp[i - 1]!.x) + Math.abs(xp[i]!.y - xp[i - 1]!.y);
    info.obj1Lines = 2;
    info.obj2Lines = 2;
    if (hor1) xp[1]!.x += info.obj1Line2.x;
    else xp[1]!.y += info.obj1Line2.y;
    if (hor2) xp[2]!.x += info.obj2Line2.x;
    else xp[2]!.y += info.obj2Line2.y;
    return { track: xp.map(node), quality };
  }
  let intersections = 0;
  {
    const c1 = center(beware1);
    const c2 = center(beware2);
    if (beware1.left <= beware2.right && beware1.right >= beware2.left) {
      const n1 = Math.max(beware1.left, beware2.left);
      const n2 = Math.min(beware1.right, beware2.right);
      meeting.x = div(n1 + n2 + 1, 2);
    } else if (c1.x < c2.x) meeting.x = div(beware1.right + beware2.left + 1, 2);
    else meeting.x = div(beware1.left + beware2.right + 1, 2);
    if (beware1.top <= beware2.bottom && beware1.bottom >= beware2.top) {
      const n1 = Math.max(beware1.top, beware2.top);
      const n2 = Math.min(beware1.bottom, beware2.bottom);
      meeting.y = div(n1 + n2 + 1, 2);
    } else if (c1.y < c2.y) meeting.y = div(beware1.bottom + beware2.top + 1, 2);
    else meeting.y = div(beware1.top + beware2.bottom + 1, 2);
    const xMin = Math.min(beware1.left, beware2.left);
    const xMax = Math.max(beware1.right, beware2.right);
    const yMin = Math.min(beware1.top, beware2.top);
    const yMax = Math.max(beware1.bottom, beware2.bottom);
    const bewareOverlap =
      beware1.right > beware2.left &&
      beware1.left < beware2.right &&
      beware1.bottom > beware2.top &&
      beware1.top < beware2.bottom;
    let mainCase = 3;
    if (angle1 === angle2) mainCase = 1;
    else if ((hor1 && hor2) || (ver1 && ver2)) mainCase = 2;
    if (mainCase === 1) {
      if (ver1) meeting.x = div(pt1.x + pt2.x + 1, 2);
      if (hor1) meeting.y = div(pt1.y + pt2.y + 1, 2);
      const x1Ok = pt1.x <= beware2.left || pt1.x >= beware2.right;
      const x2Ok = pt2.x <= beware1.left || pt2.x >= beware1.right;
      const y1Ok = pt1.y <= beware2.top || pt1.y >= beware2.bottom;
      const y2Ok = pt2.y <= beware1.top || pt2.y >= beware1.bottom;
      if (lks1 && (y1Ok || beware1.left < beware2.right) && (y2Ok || beware2.left < beware1.right))
        meeting.x = xMin;
      if (rts1 && (y1Ok || beware1.right > beware2.left) && (y2Ok || beware2.right > beware1.left))
        meeting.x = xMax;
      if (obn1 && (x1Ok || beware1.top < beware2.bottom) && (x2Ok || beware2.top < beware1.bottom))
        meeting.y = yMin;
      if (unt1 && (x1Ok || beware1.bottom > beware2.top) && (x2Ok || beware2.bottom > beware1.top))
        meeting.y = yMax;
    } else if (mainCase === 2) {
      if (hor1) {
        // Normalized: R1 the one leaving to the right, R2 the one leaving to the left.
        const bewR1 = rts1 ? beware1 : beware2;
        const bewR2 = rts1 ? beware2 : beware1;
        const bndR1 = rts1 ? bound1 : bound2;
        const bndR2 = rts1 ? bound2 : bound1;
        if (bewR1.bottom > bewR2.top && bewR1.top < bewR2.bottom && bewR1.right > bewR2.left) {
          let direct = false;
          const case29 = bewR1.right > bewR2.left;
          if (bndR1.right <= bndR2.left) {
            if (
              (pt1.y > beware2.top && pt1.y < beware2.bottom) ||
              (pt2.y > beware1.top && pt2.y < beware1.bottom)
            )
              direct = true;
          }
          if (!direct) {
            const topLong = Math.abs(yMin - meeting.y) <= Math.abs(yMax - meeting.y);
            meeting.y = topLong ? yMin : yMax;
            if (case29) {
              if (center(bewR1).y < center(bewR2).y !== topLong) meeting.x = bewR2.right;
              else meeting.x = bewR1.left;
            }
          } else {
            const want1 = bewR1.right - bndR1.right;
            const want2 = bndR2.left - bewR2.left;
            const space = bndR2.left - bndR1.right;
            const get1 = mulDiv(want1, space, want1 + want2);
            const get2 = space - get1;
            if (rts1) {
              beware1 = { ...beware1, right: beware1.right + get1 - want1 };
              beware2 = { ...beware2, left: beware2.left - (get2 - want2) };
            } else {
              beware2 = { ...beware2, right: beware2.right + get1 - want1 };
              beware1 = { ...beware1, left: beware1.left - (get2 - want2) };
            }
            intersections += 1;
          }
        }
      } else if (ver1) {
        const bewR1 = unt1 ? beware1 : beware2;
        const bewR2 = unt1 ? beware2 : beware1;
        const bndR1 = unt1 ? bound1 : bound2;
        const bndR2 = unt1 ? bound2 : bound1;
        if (bewR1.right > bewR2.left && bewR1.left < bewR2.right && bewR1.bottom > bewR2.top) {
          let direct = false;
          const case29 = bewR1.bottom > bewR2.top;
          if (bndR1.bottom <= bndR2.top) {
            if (
              (pt1.x > beware2.left && pt1.x < beware2.right) ||
              (pt2.x > beware1.left && pt2.x < beware1.right)
            )
              direct = true;
          }
          if (!direct) {
            const leftLong = Math.abs(xMin - meeting.x) <= Math.abs(xMax - meeting.x);
            meeting.x = leftLong ? xMin : xMax;
            if (case29) {
              if (center(bewR1).x < center(bewR2).x !== leftLong) meeting.y = bewR2.bottom;
              else meeting.y = bewR1.top;
            }
          } else {
            const want1 = bewR1.bottom - bndR1.bottom;
            const want2 = bndR2.top - bewR2.top;
            const space = bndR2.top - bndR1.bottom;
            const get1 = mulDiv(want1, space, want1 + want2);
            const get2 = space - get1;
            if (unt1) {
              beware1 = { ...beware1, bottom: beware1.bottom + get1 - want1 };
              beware2 = { ...beware2, top: beware2.top - (get2 - want2) };
            } else {
              beware2 = { ...beware2, bottom: beware2.bottom + get1 - want1 };
              beware1 = { ...beware1, top: beware1.top - (get2 - want2) };
            }
            intersections += 1;
          }
        }
      }
    } else {
      // Case 3: one leaves sideways, the other up or down.
      let tmp1 = beware1;
      let tmp2 = beware2;
      if (bewareOverlap) {
        tmp1 = bound1;
        tmp2 = bound2;
      }
      if (
        (((rts1 && tmp1.right <= pt2.x) || (lks1 && tmp1.left >= pt2.x)) &&
          ((unt2 && tmp2.bottom <= pt1.y) || (obn2 && tmp2.top >= pt1.y))) ||
        (((rts2 && tmp2.right <= pt1.x) || (lks2 && tmp2.left >= pt1.x)) &&
          ((unt1 && tmp1.bottom <= pt2.y) || (obn1 && tmp1.top >= pt2.y)))
      ) {
        // 3.2: facing each other openly, two lines do.
        if (hor1) {
          meeting.x = pt2.x;
          meeting.y = pt1.y;
        } else {
          meeting.x = pt1.x;
          meeting.y = pt2.y;
        }
        beware1 = copy(tmp1);
        beware2 = copy(tmp2);
      } else if (
        (((rts1 && beware1.right > beware2.left) || (lks1 && beware1.left < beware2.right)) &&
          ((unt2 && beware2.bottom > beware1.top) || (obn2 && beware2.top < beware1.bottom))) ||
        (((rts2 && beware2.right > beware1.left) || (lks2 && beware2.left < beware1.right)) &&
          ((unt1 && beware1.bottom > beware2.top) || (obn1 && beware1.top < beware2.bottom)))
      ) {
        // 3.3
        if (rts1 || rts2) meeting.x = xMax;
        if (lks1 || lks2) meeting.x = xMin;
        if (unt1 || unt2) meeting.y = yMax;
        if (obn1 || obn2) meeting.y = yMin;
      }
    }
  }
  const xp1 = toCenter(pt1, angle1, beware1, meeting);
  const xp2 = toCenter(pt2, angle2, beware2, meeting);
  let n1 = xp1.length;
  let n2 = xp2.length;
  info.obj1Lines = n1 - 1;
  info.obj2Lines = n2 - 1;
  const ep1 = xp1[n1 - 1]!;
  const ep2 = xp2[n2 - 1]!;
  const insertMeeting = ep1.x !== ep2.x && ep1.y !== ep2.y;
  const horzE1 = ep1.y === xp1[n1 - 2]!.y;
  const horzE2 = ep2.y === xp2[n2 - 2]!.y;
  if (
    same(ep1, ep2) &&
    ((horzE1 && horzE2 && ep1.y === ep2.y) || (!horzE1 && !horzE2 && ep1.x === ep2.x))
  ) {
    // An 'I' connector.
    n1 -= 1;
    xp1.splice(n1, 1);
    n2 -= 1;
    xp2.splice(n2, 1);
  }
  if (insertMeeting) {
    xp1.push({ ...meeting });
    if (info.obj1Lines === info.obj2Lines) {
      info.obj1Lines += 1;
      info.obj2Lines += 1;
    } else if (info.obj1Lines > info.obj2Lines) {
      info.obj2Lines += 1;
      info.middleLine = n1 - 1;
    } else {
      info.obj1Lines += 1;
      info.middleLine = n1;
    }
  } else if (!same(ep1, ep2) && n1 + n2 >= 4) {
    info.middleLine = n1 - 1;
  }
  let take = xp2.length;
  if (n1 > 1 && n2 > 1 && same(xp1[n1 - 1]!, xp2[n2 - 1]!)) take -= 1;
  while (take > 0) {
    take -= 1;
    xp1.push({ ...xp2[take]! });
  }
  let count = xp1.length;
  let form = '?';
  if (count === 2) form = 'I';
  else if (count === 3) form = 'L';
  else if (count === 4) form = angle1 === angle2 ? 'U' : 'Z';
  else if (count === 6) {
    if (angle1 !== angle2) {
      const [a, b, c, d] = [xp1[1]!, xp1[2]!, xp1[3]!, xp1[4]!];
      if (a.y === b.y) form = a.x < b.x === c.x < d.x ? 'S' : 'C';
      else form = a.y < b.y === c.y < d.y ? 'S' : 'C';
    } else form = '4';
  }
  if (form === 'I' || form === 'L' || form === 'Z' || form === 'U') {
    info.obj1Lines = 1;
    info.obj2Lines = 1;
    info.middleLine = form === 'Z' || form === 'U' ? 1 : NO_LINE;
  } else if (form === 'S' || form === 'C') {
    info.obj1Lines = 2;
    info.obj2Lines = 2;
    info.middleLine = 2;
  }
  // Its quality: length, then corners, then crossings of either shape's beware rectangle.
  let quality = 0;
  let overflow = false;
  for (let i = 1; i < count; i += 1)
    quality += Math.abs(xp1[i]!.x - xp1[i - 1]!.x) + Math.abs(xp1[i]!.y - xp1[i - 1]!.y);
  let corners = count;
  if (form === 'Z') {
    corners = 2;
    let l1 = Math.abs(xp1[1]!.x - xp1[0]!.x) + Math.abs(xp1[1]!.y - xp1[0]!.y);
    const l2 = Math.abs(xp1[2]!.x - xp1[1]!.x) + Math.abs(xp1[2]!.y - xp1[1]!.y);
    let l3 = Math.abs(xp1[3]!.x - xp1[2]!.x) + Math.abs(xp1[3]!.y - xp1[2]!.y);
    let better = 0;
    l1 += l3;
    l3 = Math.floor(l2 / 4);
    if (l1 >= l2) better = 6;
    else if (l1 >= 3 * l3) better = 4;
    else if (l1 >= 2 * l3) better = 2;
    if (xp1[0]!.y !== xp1[1]!.y) better += 1;
    quality = quality > better ? quality - better : 0;
  }
  if (corners >= 3) {
    quality += corners * 0x01000000;
    if (corners > 15) overflow = true;
  }
  if (count >= 2) {
    const a = { x: xp1[1]!.x - xp1[0]!.x, y: xp1[1]!.y - xp1[0]!.y };
    const b = {
      x: xp1[count - 2]!.x - xp1[count - 1]!.x,
      y: xp1[count - 2]!.y - xp1[count - 1]!.y,
    };
    const angleOf = (v: RoutePoint) => {
      let angle = 0;
      if (v.x < 0) angle = 18000;
      if (v.y > 0) angle = 27000;
      if (v.y < 0) angle = 9000;
      if (v.x !== 0 && v.y !== 0) angle = 1;
      return angle;
    };
    if (angleOf(a) !== angle1) intersections += 1;
    if (angleOf(b) !== angle2) intersections += 1;
  }
  const b1 = beware1In;
  const b2 = beware2In;
  let prev = xp1[0]!;
  for (let i = 0; i < count; i += 1) {
    const p = xp1[i]!;
    const in1 = p.x > b1.left && p.x < b1.right && p.y > b1.top && p.y < b1.bottom;
    const in2 = p.x > b2.left && p.x < b2.right && p.y > b2.top && p.y < b2.bottom;
    const before = intersections;
    if (i === 0 || i === count - 1) {
      if (in1 && in2) intersections += 1;
    } else {
      if (in1) intersections += 1;
      if (in2) intersections += 1;
    }
    if (i > 0 && before === intersections) {
      if (prev.y === p.y) {
        for (const b of [b1, b2])
          if (
            prev.y > b.top &&
            prev.y < b.bottom &&
            ((prev.x <= b.left && p.x >= b.right) || (p.x <= b.left && prev.x >= b.right))
          )
            intersections += 1;
      } else {
        for (const b of [b1, b2])
          if (
            prev.x > b.left &&
            prev.x < b.right &&
            ((prev.y <= b.top && p.y >= b.bottom) || (p.y <= b.top && prev.y >= b.bottom))
          )
            intersections += 1;
      }
    }
    prev = p;
  }
  if (count <= 1) intersections += 1;
  quality += intersections * 0x10000000;
  if (intersections > 15) overflow = true;
  if (overflow || quality >= 0xffffffff) quality = OVERFLOW;
  // The lines moved off their place (`draw:line-skew`).
  const moveLine = (code: LineCode) => {
    const index = polyIndex(info, code, xp1.length);
    const a = xp1[index];
    const b = xp1[index + 1];
    if (!a || !b) return;
    if (isHorzLine(info, code, xp1.length)) {
      a.y += info[code].y;
      b.y += info[code].y;
    } else {
      a.x += info[code].x;
      b.x += info[code].x;
    }
  };
  if (info.middleLine !== NO_LINE) moveLine('middle');
  if (info.obj1Lines >= 2) moveLine('obj1Line2');
  if (info.obj1Lines >= 3) moveLine('obj1Line3');
  if (info.obj2Lines >= 2) moveLine('obj2Line2');
  if (info.obj2Lines >= 3) moveLine('obj2Line3');
  const track: RouteNode[] = xp1.map(node);
  if (kind !== 'curve' || count <= 2) return { track, quality };
  if (info.ooxml) {
    // As PowerPoint: control points on the bent connector's lines.
    const at = (end: number, factor: number): RouteNode => ({
      x: track[end - 1]!.x + Math.round(factor * (track[end]!.x - track[end - 1]!.x)),
      y: track[end - 1]!.y + Math.round(factor * (track[end]!.y - track[end - 1]!.y)),
      control: true,
    });
    track.splice(count - 1, 0, at(count - 1, 0.5));
    for (let segment = count - 2; segment > 1; segment -= 1) {
      const control = at(segment, 0.25);
      const normal = { ...at(segment, 0.5), control: false };
      track[segment] = at(segment, 0.75);
      track.splice(segment, 0, control, normal);
    }
    track[1] = at(1, 0.5);
    return { track, quality };
  }
  const p1 = track[0]!;
  const p2 = track[1]!;
  const p3 = track[count - 2]!;
  const p4 = track[count - 1]!;
  const dx1 = p2.x - p1.x;
  const dy1 = p2.y - p1.y;
  const dx2 = p3.x - p4.x;
  const dy2 = p3.y - p4.y;
  if (form === 'L') {
    p2.control = true;
    track.splice(2, 0, { ...p2 });
    count = track.length;
    const c2 = track[1]!;
    const c3 = track[count - 2]!;
    c2.x -= div(dx1, 3);
    c2.y -= div(dy1, 3);
    c3.x -= div(dx2, 3);
    c3.y -= div(dy2, 3);
  } else if (count >= 4 && count <= 6) {
    p2.control = true;
    p3.control = true;
    p2.x += div(dx1, 2);
    p2.y += div(dy1, 2);
    p3.x += div(dx2, 2);
    p3.y += div(dy2, 2);
    if (count === 5) {
      const c = { ...track[2]! };
      const dx1b = c.x - track[1]!.x;
      const dy1b = c.y - track[1]!.y;
      const dx2b = c.x - track[3]!.x;
      const dy2b = c.y - track[3]!.y;
      track.splice(2, 0, { ...c, control: true });
      track[3]!.control = false;
      track.splice(4, 0, { ...c, control: true });
      track[2]!.x -= div(dx1b, 2);
      track[2]!.y -= div(dy1b, 2);
      track[3]!.x -= div(dx1b + dx2b, 4);
      track[3]!.y -= div(dy1b + dy2b, 4);
      track[4]!.x -= div(dx2b, 2);
      track[4]!.y -= div(dy2b, 2);
    }
    if (count === 6) {
      const a = { ...track[2]! };
      const b = { ...track[3]! };
      track.splice(2, 0, { ...a, control: true });
      track.splice(5, 0, { ...b, control: true });
      track[3]!.x -= div(a.x - b.x, 2);
      track[3]!.y -= div(a.y - b.y, 2);
      track[3]!.control = false;
      track.splice(4, 1);
    }
  }
  return { track, quality };
}

const ANGLES = [
  [0, ESCAPE.RIGHT],
  [9000, ESCAPE.TOP],
  [18000, ESCAPE.LEFT],
  [27000, ESCAPE.BOTTOM],
] as const;

/** The outer `ImpCalcEdgeTrack`: the best way over every glue point and way out allowed. */
function bestTrack(spec: RouteSpec, info: EdgeInfo): { track: RouteNode[]; info: EdgeInfo } {
  const sides = [spec.start, spec.end].map((end) => {
    const shape = end.shape;
    if (!shape) {
      const rect = pointRect(end.point);
      return {
        bound: rect,
        beware: rect,
        glue: [{ ...end.point, escape: ESCAPE.ALL }],
      };
    }
    const beware = {
      left: shape.bound.left - shape.spacing.h,
      right: shape.bound.right + shape.spacing.h,
      top: shape.bound.top - shape.spacing.v,
      bottom: shape.bound.bottom + shape.spacing.v,
    };
    return {
      bound: shape.bound,
      beware,
      glue: shape.glue.map((glue) => ({
        ...glue,
        escape: glue.escape === ESCAPE.SMART ? escapeOf(shape.snap, glue) : glue.escape,
      })),
    };
  });
  const [one, two] = sides as [(typeof sides)[number], (typeof sides)[number]];
  let best: { track: RouteNode[]; info: EdgeInfo } | null = null;
  let bestQuality = 0xffffffff;
  for (const g1 of one.glue)
    for (const g2 of two.glue)
      for (const [a1, e1] of ANGLES)
        for (const [a2, e2] of ANGLES) {
          if (!(g1.escape & e1) || !(g2.escape & e2)) continue;
          const tried = cloneInfo(info);
          const { track, quality } = trackBetween(
            spec.kind,
            g1,
            a1,
            one.bound,
            one.beware,
            g2,
            a2,
            two.bound,
            two.beware,
            tried,
          );
          if (quality < bestQuality) {
            best = { track, info: tried };
            bestQuality = quality;
          }
        }
  return best ?? { track: [], info };
}

/**
 * `ImpSetAttrToEdgeInfo`: the file's line moves (`draw:line-skew`) put on the lines of the way
 * laid first.
 */
function skewed(kind: ConnectorKind, skew: readonly number[], info: EdgeInfo, count: number) {
  const out = cloneInfo(info);
  const [v1 = 0, v2 = 0, v3 = 0] = skew;
  if (kind === 'standard' || kind === 'curve') {
    const values = [v1, v2, v3];
    let n = 0;
    if (out.obj1Lines >= 2 && n < 3) setLineOffset(out, 'obj1Line2', count, values[n++]!);
    if (out.obj1Lines >= 3 && n < 3) setLineOffset(out, 'obj1Line3', count, values[n++]!);
    if (out.middleLine !== NO_LINE && n < 3) setLineOffset(out, 'middle', count, values[n++]!);
    if (out.obj2Lines >= 3 && n < 3) setLineOffset(out, 'obj2Line3', count, values[n++]!);
    if (out.obj2Lines >= 2 && n < 3) setLineOffset(out, 'obj2Line2', count, values[n]!);
  } else if (kind === 'lines') {
    const hor1 = out.angle1 === 0 || out.angle1 === 18000;
    const hor2 = out.angle2 === 0 || out.angle2 === 18000;
    if (hor1) out.obj1Line2.x = v1;
    else out.obj1Line2.y = v1;
    if (hor2) out.obj2Line2.x = v2;
    else out.obj2Line2.y = v2;
  }
  return out;
}

/**
 * A connector's way as Impress lays it on loading a file: laid once, its line moves
 * (`skew`) put on that way's lines, laid again. Points in 1/100 mm; empty when there is none.
 */
export function routeConnector(spec: RouteSpec): RouteNode[] {
  const info = freshInfo(spec.ooxml ?? false);
  const first = bestTrack(spec, info);
  const skew = spec.skew ?? [];
  if (!skew.some((value) => value !== 0) || spec.kind === 'line') return first.track;
  return bestTrack(spec, skewed(spec.kind, skew, first.info, first.track.length)).track;
}

/** The way as SVG path data in the page's 1/100 mm: lines, Bézier curves where it bends so. */
export function routePath(track: readonly RouteNode[]): string {
  const first = track[0];
  if (!first) return '';
  const parts = [`M${first.x} ${first.y}`];
  for (let i = 1; i < track.length; i += 1) {
    const p = track[i]!;
    const c2 = track[i + 1];
    const end = track[i + 2];
    if (p.control && c2 && end) {
      parts.push(`C${p.x} ${p.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`);
      i += 2;
    } else parts.push(`L${p.x} ${p.y}`);
  }
  return parts.join('');
}

/** A path's points: on the curve and, between two of them, the curve's two control points. */
export function parseRoute(d: string): RouteNode[] | null {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g);
  if (!tokens) return null;
  const out: RouteNode[] = [];
  let x = 0;
  let y = 0;
  let command = '';
  let i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) command = tokens[i++]!;
    const rel = command === command.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (command.toUpperCase()) {
      case 'M':
        if (out.length > 0) return null;
        x = ox + num();
        y = oy + num();
        out.push({ x, y, control: false });
        command = rel ? 'l' : 'L';
        break;
      case 'L':
        x = ox + num();
        y = oy + num();
        out.push({ x, y, control: false });
        break;
      case 'H':
        x = ox + num();
        out.push({ x, y, control: false });
        break;
      case 'V':
        y = oy + num();
        out.push({ x, y, control: false });
        break;
      case 'C': {
        const c1 = { x: ox + num(), y: oy + num(), control: true };
        const c2 = { x: ox + num(), y: oy + num(), control: true };
        x = ox + num();
        y = oy + num();
        out.push(c1, c2, { x, y, control: false });
        break;
      }
      default:
        return null;
    }
    if (out.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  }
  return out.length >= 2 ? out : null;
}

/**
 * Whether a curve's path is likely PowerPoint's (`lcl_IsLikelyOOXMLCurve` in xmloff): Impress
 * then lays the connector's curve as PowerPoint does. `points`: its points on the curve, `next`
 * the control point after the first, `previous` the one before the last.
 */
export function likelyOoxmlCurve(
  points: readonly RoutePoint[],
  next: RoutePoint | null,
  previous: RoutePoint | null,
): boolean {
  const count = points.length;
  if (!next || !previous || count < 2) return false;
  const first = points[0]!;
  const last = points[count - 1]!;
  const start = { x: next.x - first.x, y: next.y - first.y };
  const end = { x: previous.x - last.x, y: previous.y - last.y };
  const close = (a: number, b: number, tolerance = 1e-9) =>
    Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
  const parallel = close(start.x * end.y, start.y * end.x);
  if (count === 2) {
    if (parallel) return false;
    const width = Math.abs(last.x - first.x);
    const height = Math.abs(last.y - first.y);
    const length = Math.hypot(start.x, start.y);
    return (
      (close(start.x, 0) && Math.abs(length * 2 - height) <= 2) ||
      (close(start.y, 0) && Math.abs(length * 2 - width) <= 2)
    );
  }
  if (count === 3 || count === 5) return parallel;
  if (count === 4) return close(start.x * end.x + start.y * end.y, 0);
  return false;
}

const sides = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** One end of a connector element ({@link connectorSchema}). */
const connectorEndSchema = z.object({
  /** Where it is when free – where it was laid when glued: 1/100 mm of the page. */
  point: z.tuple([z.number(), z.number()]),
  /**
   * Glued to element `elementId` of the same slide: its glue point – one of its four sides'
   * middles (0 top, 1 right, 2 bottom, 3 left), or shares of the shape's snap rectangle with the
   * ways out (`ESCAPE`); left out, the best of its four sides' middles. In
   * 1/100 mm, outwards, left, top, right, bottom: its snap rectangle off the element's box
   * (`snap`; a path's is its points'), the box its drawing covers off that (`bound`: half its
   * line and Impress's rounding), and how far the line keeps off it (`spacing`, across and
   * up).
   */
  shape: z
    .object({
      elementId: z.string(),
      glue: z
        .union([
          z.number().int().min(0).max(3),
          z.object({ x: z.number(), y: z.number(), escape: z.number().int().min(0).max(255) }),
        ])
        .optional(),
      snap: sides,
      bound: sides,
      /** How far its shadow reaches beyond `bound` (offset and blur), left, top, right, bottom. */
      cast: sides.optional(),
      /** An ellipse: turned, its snap rectangle is its outline's upright bounds. */
      oval: z.boolean().optional(),
      spacing: z.tuple([z.number(), z.number()]),
    })
    .optional(),
});

/**
 * A connector (`draw:connector`): what it is glued to, so its way is laid again as Impress
 * lays it when one of those elements moves (`routeConnector`).
 */
export const connectorSchema = z.object({
  kind: z.enum(['standard', 'lines', 'line', 'curve']),
  ooxml: z.boolean(),
  skew: z.array(z.number()).max(3),
  start: connectorEndSchema,
  end: connectorEndSchema,
});
export type Connector = z.infer<typeof connectorSchema>;
export type ConnectorEnd = z.infer<typeof connectorEndSchema>;
