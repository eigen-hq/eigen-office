import type { EditableElement, ElementPaint, FontworkPaint, LiveRun } from '@slider/shared';
import type { CSSProperties, SVGProps } from 'react';
import { canvasFont, measuring, useFontsLoaded } from './canvas-text';
import { u } from './css';
import { stackBlurDeviation } from './effects';
import { fontCss } from './fonts';
import { fadeMaskImage, gradientBackground } from './gradient';
import { HatchLines } from './HatchLines';
import { flattenPath, type Point } from './markers';

/*
 * Fontwork (`ElementPaint.fontwork`): a custom shape's letters along its paths, laid as Impress
 * lays them (`EnhancedCustomShapeFontWork.cxx`). An odd number of paths: each a text area whose
 * letters ride on it, turned along it; else pairs, the letters stretched between the two. Each
 * text area takes its share of the lines. The letters are measured on a canvas at the size
 * Impress takes (the font's, shrunk to fit, with `scaleX`; else the box's height per line) and
 * each drawn on its own, mapped by its ink box's corners – Impress bends every outline point,
 * the browser keeps a letter straight (no warping within one).
 */

type Glyph = {
  char: string;
  /** Its origin (the baseline's start) in the text area's own space. */
  x: number;
  baseline: number;
  /** Its ink box there, before and after `sameHeights`. */
  ink: { left: number; right: number; top: number; bottom: number };
  box: { left: number; right: number; top: number; bottom: number };
};

type Line = { glyphs: Glyph[]; left: number; right: number; top: number; bottom: number };

/** A path laid flat, with how far along it (0–1) each point lies. */
type Track = { points: Point[]; at: number[]; length: number };

function track(points: Point[]): Track {
  const at = [0];
  for (let i = 1; i < points.length; i++)
    at.push(
      at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y),
    );
  const length = at.at(-1)!;
  return { points, at: length > 0 ? at.map((d) => d / length) : at, length };
}

/** The point `f` (0–1) along `t` (`GetPoint`): its ends beyond. */
function pointAt(t: Track, f: number): Point {
  const { points, at } = t;
  const i = at.findIndex((d) => d >= f);
  if (i < 0) return points.at(-1)!;
  if (i === 0) return points[0]!;
  const d = (f - at[i - 1]!) / (at[i]! - at[i - 1]! || 1);
  return {
    x: points[i - 1]!.x + (points[i]!.x - points[i - 1]!.x) * d,
    y: points[i - 1]!.y + (points[i]!.y - points[i - 1]!.y) * d,
  };
}

const textOf = (line: readonly LiveRun[]) => line.map((run) => run.text).join('');

/**
 * Lines of `lines` laid in one text area at `size` points (`GetTextAreaOutline`): stacked a
 * line `lineHeight` apart, half a line down when the area holds fewer than the most.
 */
function layArea(
  ctx: CanvasRenderingContext2D,
  font: LiveRun,
  lines: readonly LiveRun[][],
  size: number,
  lineHeight: number,
  offset: number,
  sameHeights: boolean,
): Line[] {
  ctx.font = canvasFont(font, size);
  const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
  return lines.map((line, index) => {
    const text = textOf(line);
    const baseline = offset + index * lineHeight + ascent;
    const glyphs: Glyph[] = [];
    let at = 0;
    for (const char of text) {
      const m = ctx.measureText(char);
      const x = ctx.measureText(text.slice(0, at)).width;
      at += char.length;
      if (m.actualBoundingBoxLeft + m.actualBoundingBoxRight <= 0) continue;
      const ink = {
        left: x - m.actualBoundingBoxLeft,
        right: x + m.actualBoundingBoxRight,
        top: baseline - m.actualBoundingBoxAscent,
        bottom: baseline + m.actualBoundingBoxDescent,
      };
      glyphs.push({ char, x, baseline, ink, box: { ...ink } });
    }
    const bounds = {
      left: Math.min(...glyphs.map((g) => g.ink.left)),
      right: Math.max(...glyphs.map((g) => g.ink.right)),
      top: Math.min(...glyphs.map((g) => g.ink.top)),
      bottom: Math.max(...glyphs.map((g) => g.ink.bottom)),
    };
    // Every letter as high as its line, its top at the line's.
    if (sameHeights)
      for (const g of glyphs) g.box = { ...g.box, top: bounds.top, bottom: bounds.bottom };
    return { glyphs, ...bounds };
  });
}

type Placed = { glyph: Glyph; matrix: [number, number, number, number, number, number] };

/** The affine map taking points `a`, `b`, `c` to `A`, `B`, `C`, as SVG's `matrix(…)`. */
function affine(
  [a, b, c]: [Point, Point, Point],
  [A, B, C]: [Point, Point, Point],
): Placed['matrix'] | null {
  const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (Math.abs(det) < 1e-9) return null;
  const solve = (pa: number, pb: number, pc: number) => {
    const m = ((pb - pa) * (c.y - a.y) - (pc - pa) * (b.y - a.y)) / det;
    const n = ((pc - pa) * (b.x - a.x) - (pb - pa) * (c.x - a.x)) / det;
    return [m, n, pa - m * a.x - n * a.y] as const;
  };
  const [ma, mc, me] = solve(A.x, B.x, C.x);
  const [mb, md, mf] = solve(A.y, B.y, C.y);
  return [ma, mb, mc, md, me, mf];
}

/** Fontwork laid in a box `width` × `height` points: each letter and where it goes. */
function layFontwork(
  fontwork: FontworkPaint,
  paths: Point[][],
  height: number,
): { placed: Placed[]; font: LiveRun; size: number } | null {
  const ctx = measuring();
  const font = fontwork.lines.flat()[0];
  if (!ctx || !font || paths.length === 0) return null;
  const tracks = paths.map(track);
  const single = tracks.length % 2 === 1;
  const areaCount = single ? tracks.length : tracks.length / 2;
  // Its lines shared out among the text areas, the first ones taking one more (`Initialize…`).
  const lines = fontwork.lines;
  const most = Math.floor((lines.length - 1) / areaCount) + 1;
  const areas: LiveRun[][][] = [];
  for (let left = lines.length, n = 0, areasLeft = areaCount; left > 0 && areasLeft > 0;) {
    const count = Math.floor((left - 1) / areasLeft) + 1;
    areas.push(lines.slice(n, n + count));
    n += count;
    left -= count;
    areasLeft--;
  }
  const lengthOf = (area: number) =>
    single ? tracks[area]!.length : (tracks[2 * area]!.length + tracks[2 * area + 1]!.length) / 2;
  // How much wider the path is than the text (`CalculateHorizontalScalingFactor`): at the font's
  // size shrunk till it fits (`scaleX`), else the box's height per line.
  let size = fontwork.scaleX ? font.size : height / most;
  const scaling = (at: number) => {
    ctx.font = canvasFont(font, at);
    let factor = Infinity;
    areas.forEach((area, i) => {
      for (const line of area) {
        const width = ctx.measureText(textOf(line)).width;
        if (width > 0) factor = Math.min(factor, lengthOf(i) / width);
      }
    });
    return Number.isFinite(factor) ? factor : 1;
  };
  let factor = scaling(size);
  if (fontwork.scaleX && factor < 1) {
    size *= factor;
    factor = scaling(size);
  }
  const lineHeight = fontwork.scaleX ? size : (height / most) * factor;

  const placed: Placed[] = [];
  areas.forEach((area, i) => {
    const offset = most > area.length ? lineHeight / 2 : 0;
    const laid = layArea(ctx, font, area, lineHeight, lineHeight, offset, fontwork.sameHeights);
    const bound = {
      left: Math.min(...laid.map((l) => l.left)),
      right: Math.max(...laid.map((l) => l.right)),
      top: Math.min(...laid.map((l) => l.top)),
      bottom: Math.max(...laid.map((l) => l.bottom)),
    };
    const areaWidth = bound.right - bound.left;
    const areaHeight = bound.bottom - bound.top;
    if (!(areaWidth > 0 && areaHeight > 0)) return;
    // A line shorter than its area (or its path, `scaleX`) moved along as aligned.
    for (const line of laid) {
      const room = (fontwork.scaleX ? factor : 1) * areaWidth - (line.right - line.left);
      const move = fontwork.align === 'center' ? room / 2 : fontwork.align === 'right' ? room : 0;
      if (move)
        for (const g of line.glyphs) {
          g.x += move;
          g.box = { ...g.box, left: g.box.left + move, right: g.box.right + move };
          g.ink = { ...g.ink, left: g.ink.left + move, right: g.ink.right + move };
        }
    }
    const width = areaWidth * (fontwork.scaleX ? factor : 1);
    const along = (x: number) => (x - bound.left) / width;
    if (single) {
      // Each letter turned along its path where its ink lies, its line's middle on the path (a
      // line above or below the area's middle off it).
      const path = tracks[i]!;
      for (const line of laid) {
        const middle = (line.top + line.bottom) / 2;
        const off = areaHeight / 2 + bound.top - middle;
        for (const g of line.glyphs) {
          const p1 = pointAt(path, along(g.box.left));
          const p2 = pointAt(path, along(g.box.right));
          const length = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          if (length === 0) continue;
          const [cos, sin] = [(p2.x - p1.x) / length, (p2.y - p1.y) / length];
          const to = { x: (p1.x + p2.x) / 2 + sin * off, y: (p1.y + p2.y) / 2 - cos * off };
          const cx = (g.box.left + g.box.right) / 2 - g.x;
          const cy = middle - g.baseline;
          placed.push({
            glyph: g,
            matrix: [cos, sin, -sin, cos, to.x - cos * cx + sin * cy, to.y - sin * cx - cos * cy],
          });
        }
      }
      return;
    }
    // Stretched between the pair: each point a share along both paths and a share down between.
    const [upper, lower] = [tracks[2 * i]!, tracks[2 * i + 1]!];
    const bend = (x: number, y: number): Point => {
      const f = along(x);
      const top = pointAt(upper, f);
      const bottom = pointAt(lower, f);
      const down = (y - bound.top) / areaHeight;
      return { x: top.x + (bottom.x - top.x) * down, y: top.y + (bottom.y - top.y) * down };
    };
    for (const line of laid)
      for (const g of line.glyphs) {
        const { ink, box } = g;
        const local = (x: number, y: number): Point => ({ x: x - g.x, y: y - g.baseline });
        const matrix = affine(
          [local(ink.left, ink.top), local(ink.right, ink.top), local(ink.left, ink.bottom)],
          [bend(box.left, box.top), bend(box.right, box.top), bend(box.left, box.bottom)],
        );
        if (matrix) placed.push({ glyph: g, matrix });
      }
  });
  return { placed, font, size: lineHeight };
}

/** A number for SVG, short. */
const n = (value: number) => Number(value.toFixed(3));

/**
 * The letters' picture over their bounds (CSS, its pixels the SVG's points): stretched, or tiled at
 * its size from its reference point, moved by its share of a tile – rows moved along tiled
 * plainly.
 */
function letterPicture(src: string, fill: NonNullable<ElementPaint['fillPicture']>): string {
  const url = `url("${src}")`;
  const tile = fill.tile;
  if (!tile) return `0 0 / 100% 100% no-repeat ${url}`;
  const at = (share: number, shift: number, size: number) =>
    `calc(${n(share * 100)}% + ${n(shift * size)}px)`;
  return `${at(tile.at[0], tile.shift[0], tile.w)} ${at(tile.at[1], tile.shift[1], tile.h)} / ${n(tile.w)}px ${n(tile.h)}px ${tile.once ? 'no-repeat' : 'repeat'} ${url}`;
}

export function FontworkView({
  element,
  paint,
  pageWidthPt,
  pageAspect,
  style,
  src,
}: {
  element: EditableElement;
  paint: ElementPaint;
  pageWidthPt: number;
  pageAspect: number;
  /** Where its box lies on the slide, turned. */
  style: CSSProperties;
  /** The picture its letters are filled with (`paint.fillPicture`). */
  src?: string;
}) {
  useFontsLoaded();
  const { fontwork, path } = paint;
  if (!fontwork || !path) return null;
  const width = element.bbox.w * pageWidthPt;
  const height = (element.bbox.h * pageWidthPt) / pageAspect;
  const [vx, vy, vw, vh] = path.viewBox;
  const paths = (flattenPath(path.d) ?? []).map((part) =>
    part.points.map((p) => ({ x: ((p.x - vx) / vw) * width, y: ((p.y - vy) / vh) * height })),
  );
  const laid = layFontwork(fontwork, paths, height);
  if (!laid) return null;
  const { fill, stroke } = fontwork;
  // Mirrored: laid on its paths unmirrored, then mirrored whole around the box's middle lines.
  const flip = element.flip;
  const mirror =
    flip?.x || flip?.y
      ? `translate(${flip.x ? n(width) : 0} ${flip.y ? n(height) : 0}) scale(${flip.x ? -1 : 1} ${flip.y ? -1 : 1})`
      : undefined;
  const mirrored = (p: Point): Point => ({
    x: flip?.x ? width - p.x : p.x,
    y: flip?.y ? height - p.y : p.y,
  });
  // Its letters' bounds (their ink boxes' corners as placed): what Impress lays a gradient, a
  // picture, a hatch and a transparency gradient over (probed: the letters', not the box's).
  const corners = laid.placed.flatMap(({ glyph: g, matrix: [a, b, c, d, e, f] }) =>
    [
      [g.ink.left, g.ink.top],
      [g.ink.right, g.ink.top],
      [g.ink.left, g.ink.bottom],
      [g.ink.right, g.ink.bottom],
    ].map(([x, y]) => {
      const [lx, ly] = [x! - g.x, y! - g.baseline];
      return mirrored({ x: a * lx + c * ly + e, y: b * lx + d * ly + f });
    }),
  );
  const bounds = corners.length
    ? {
        x: Math.min(...corners.map((p) => p.x)),
        y: Math.min(...corners.map((p) => p.y)),
        w: Math.max(...corners.map((p) => p.x)) - Math.min(...corners.map((p) => p.x)),
        h: Math.max(...corners.map((p) => p.y)) - Math.min(...corners.map((p) => p.y)),
      }
    : null;
  const id = `fontwork-${element.id.replace(/[^\w-]/g, '_')}`;
  // Each letter, painted by `look`, mirrored on its own (a clip path holds no group): its line
  // about as wide on the slide however the letter is stretched – Impress strokes the bent
  // outline – and dashed so.
  const letters = (look: (scale: number) => SVGProps<SVGTextElement>) => (
    <>
      {laid.placed.map(({ glyph, matrix }, i) => {
        const scale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])) || 1;
        const painted = look(scale);
        return (
          <text
            key={i}
            transform={[mirror, `matrix(${matrix.join(' ')})`].filter(Boolean).join(' ')}
            fontFamily={fontCss(laid.font.font)}
            fontSize={laid.size}
            fontWeight={laid.font.bold ? 700 : 400}
            fontStyle={laid.font.italic ? 'italic' : 'normal'}
            strokeLinejoin="round"
            {...painted}
            style={{ whiteSpace: 'pre', ...painted.style }}
          >
            {glyph.char}
          </text>
        );
      })}
    </>
  );
  // A hairline (0) is one pixel however the letter is stretched or the slide scaled, its dashes
  // on the slide's scale (as `OutlineView` draws one).
  const lined = (color: string | undefined, scale: number): SVGProps<SVGTextElement> =>
    !stroke || !color
      ? { stroke: 'none' }
      : stroke.width > 0
        ? {
            stroke: color,
            strokeWidth: stroke.width / scale,
            ...(paint.dashes && {
              strokeDasharray: paint.dashes.map((dash) => n(dash / scale)).join(' '),
            }),
          }
        : {
            stroke: color,
            vectorEffect: 'non-scaling-stroke',
            strokeWidth: '1px',
            ...(paint.dashes && { style: { strokeDasharray: paint.dashes.map(u).join(' ') } }),
          };
  // Its area over the letters' bounds, cut to them: a gradient, the file's picture, a hatch, a
  // colour fading out (`paint.fade`) – `color` the shadow's, in its colour alone.
  const layer = paint.gradient ? element.look?.fills[0] : undefined;
  const fade = paint.fade;
  const gradient =
    layer?.type === 'gradient'
      ? fade
        ? { ...layer, stops: layer.stops.map(({ color, at }) => ({ color, at })) }
        : layer
      : null;
  const hatch = paint.hatch;
  const laidOver = !!(gradient || paint.fillPicture || hatch || fade);
  const area = (color?: string) => {
    if (!bounds || !(bounds.w > 0 && bounds.h > 0) || !laidOver) return null;
    const lines = hatch && (color ? (hatch.background ? null : { ...hatch, color }) : hatch);
    const background = color
      ? hatch && !hatch.background
        ? 'none'
        : color
      : gradient
        ? gradientBackground(gradient, bounds.w / bounds.h)
        : paint.fillPicture
          ? src
            ? letterPicture(src, paint.fillPicture)
            : 'none'
          : hatch
            ? (hatch.background ?? 'none')
            : (fill ?? 'none');
    return (
      <foreignObject
        x={n(bounds.x)}
        y={n(bounds.y)}
        width={n(bounds.w)}
        height={n(bounds.h)}
        clipPath={`url(#${id}-cut)`}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            background,
            opacity: color ? undefined : paint.fillOpacity,
            ...(fade && {
              maskImage: fadeMaskImage(fade, bounds.w / bounds.h),
              maskSize: '100% 100%',
              maskRepeat: 'no-repeat',
            }),
          }}
        >
          {lines && (
            <HatchLines hatch={lines} w={bounds.w} h={bounds.h} pageWidthPt={pageWidthPt} />
          )}
        </div>
      </foreignObject>
    );
  };
  const effects = element.look?.effects;
  const shadow = effects?.shadow;
  const glow = effects?.glow;
  // Soft edge: what it draws worn away by its radius and blurred by half of it – Impress wears
  // thin letters away almost whole (probed; its rule for letters not worked out).
  const soft = effects?.blur ?? 0;
  // Its shadow along the slide's axes, however the box is turned (`shadowPlace`).
  const turn = (element.rotation * Math.PI) / 180;
  const cast = shadow && {
    x: shadow.x * Math.cos(turn) + shadow.y * Math.sin(turn),
    y: -shadow.x * Math.sin(turn) + shadow.y * Math.cos(turn),
  };
  const opacity = (value: number) => Number(Math.min(1, Math.max(0, value)).toFixed(3));
  const blurred = (name: string, deviation: number) => (
    <filter id={`${id}-${name}`} x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation={n(deviation)} />
    </filter>
  );
  return (
    <svg
      aria-hidden
      data-compose-outline="fontwork"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{ ...style, overflow: 'visible' }}
    >
      <defs>
        {laidOver && <clipPath id={`${id}-cut`}>{letters(() => ({}))}</clipPath>}
        {shadow && shadow.blur > 0 && blurred('shadow', shadow.blur / 2)}
        {glow && blurred('glow', stackBlurDeviation(glow.radius / 2))}
        {soft > 0 && (
          <filter id={`${id}-soft`} x="-10%" y="-10%" width="120%" height="120%">
            <feMorphology in="SourceAlpha" operator="erode" radius={n(soft)} result="worn" />
            <feGaussianBlur
              in="worn"
              stdDeviation={n(stackBlurDeviation(soft / 2))}
              result="edge"
            />
            <feComposite in="SourceGraphic" in2="edge" operator="in" />
          </filter>
        )}
      </defs>
      {shadow && cast && (
        // Its letters' silhouette in the shadow's colour – of an area fading out faded alike, of
        // a hatch over nothing its lines alone (as a shape's, `ElementView`).
        <g
          data-compose-shadow
          transform={`translate(${n(cast.x)} ${n(cast.y)})`}
          opacity={opacity(shadow.opacity)}
          filter={shadow.blur > 0 ? `url(#${id}-shadow)` : undefined}
        >
          {area(shadow.color)}
          {letters((scale) => ({
            fill: fill && !laidOver ? shadow.color : 'none',
            ...lined(stroke ? shadow.color : undefined, scale),
          }))}
        </g>
      )}
      {glow && (
        // Grown by half its radius and blurred, in its colour (`glowLayers`).
        <g data-compose-glow opacity={opacity(glow.opacity)} filter={`url(#${id}-glow)`}>
          {letters((scale) => ({
            fill: fill || laidOver ? glow.color : 'none',
            stroke: glow.color,
            strokeWidth: ((stroke?.width ?? 0) + glow.radius) / scale,
          }))}
        </g>
      )}
      <g filter={soft > 0 ? `url(#${id}-soft)` : undefined}>
        {area()}
        {letters((scale) => ({
          fill: !laidOver && fill ? fill : 'none',
          ...(!laidOver &&
            fill &&
            paint.fillOpacity !== undefined && { fillOpacity: paint.fillOpacity }),
          ...lined(stroke?.color, scale),
        }))}
      </g>
    </svg>
  );
}
