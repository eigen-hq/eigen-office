import type { ElementGlow, ElementPaint } from '@slider/shared';
import type { CSSProperties } from 'react';
import { u } from './css';
import { flattenPath } from './markers';

/*
 * Soft edge and glow as LibreOffice draws them (`drawinglayer`'s `SoftEdgePrimitive2D`,
 * `GlowPrimitive2D`), from the shape's silhouette – its area and line, any pixel not clear:
 *
 * - soft edge `R`: the silhouette shrunk by `R`, blurred by a stack blur of radius `R`, masks
 *   what the shape draws (not its text);
 * - glow `R`: the silhouette grown by `R / 2`, blurred by `R / 2`, in the glow's colour as opaque
 *   as said, under the shape.
 *
 * A stack blur of radius `r` is a tent `r` wide each way: a Gaussian of deviation `r / √6`.
 * LibreOffice lays the soft edge twice on a custom shape (`paint.custom`): its mask squared;
 * a plain box of one glows twice (`glowLayers`). A shadow is cast by what the soft edge leaves.
 * Measured on `live-parity --sample` „editor effects“.
 */

/** A stack blur's radius as a Gaussian's deviation. */
export const stackBlurDeviation = (radius: number) => radius / Math.sqrt(6);

/**
 * A glow's layers: its silhouette `grown` by `R / 2` and blurred by `R / 2` – and, `boxed` (a
 * custom shape's plain box), a second from the first one's bounds: the box grown by the line's
 * half and `R`, a box again grown by `R / 2` (square corners), blurred alike. Measured on
 * `live-parity --sample` „editor effects“: a rounded box, a star, a hexagon, an ellipse and a text
 * frame show one, a plain box two.
 */
export function glowLayers(
  glow: ElementGlow,
  boxed: boolean,
  line: number,
): { kind: 'grown' | 'bounds'; spread: number; filter: string }[] {
  const filter = `blur(${u(stackBlurDeviation(glow.radius / 2))})`;
  const grown = { kind: 'grown' as const, spread: glow.radius / 2, filter };
  return boxed
    ? [{ kind: 'bounds', spread: line / 2 + glow.radius * 1.5, filter }, grown]
    : [grown];
}

/** The outline in points, `w` × `h`: what a soft edge's mask is drawn from. */
export interface OutlineShape {
  paint: ElementPaint;
  /** A preset's corners as shares of the box, mirrored as drawn. */
  corners: readonly (readonly [number, number])[] | null;
  w: number;
  h: number;
}

const n = (value: number) => Number(value.toFixed(3));

/** The outline as SVG in points (no style): rect, ellipse, polygon or the path's parts. */
function outlineSvg({ paint, corners, w, h }: OutlineShape): string {
  if (paint.outline === 'ellipse')
    return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`;
  if (paint.path) {
    const [vx, vy, vw, vh] = paint.path.viewBox;
    const parts = flattenPath(paint.path.d) ?? [];
    const d = parts
      .map(
        (part) =>
          part.points
            .map(
              (point, i) =>
                `${i ? 'L' : 'M'}${n(((point.x - vx) / vw) * w)} ${n(((point.y - vy) / vh) * h)}`,
            )
            .join('') + (part.closed ? 'Z' : ''),
      )
      .join('');
    return `<path d="${d}" fill-rule="evenodd"/>`;
  }
  if (corners)
    return `<polygon points="${corners.map(([px, py]) => `${n(px * w)},${n(py * h)}`).join(' ')}"/>`;
  const r = n(Math.min(paint.radius, w / 2, h / 2));
  return `<rect width="${n(w)}" height="${n(h)}" rx="${r}" ry="${r}"/>`;
}

/**
 * The CSS masking what a shape draws by its soft edge `radius` (points): its silhouette – `filled`
 * area and a line `line` points wide – shrunk by the radius (a black line twice as wide over its
 * outline) and blurred, as a luminance mask over the box and `margin` around it.
 */
export function softEdgeMask(
  shape: OutlineShape,
  radius: number,
  filled: boolean,
  line: number,
  twice: boolean,
): CSSProperties {
  const margin = line / 2 + radius;
  const { w, h } = shape;
  const outline = outlineSvg(shape);
  const join = 'stroke-linejoin="round"';
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-margin)} ${n(-margin)} ${n(w + 2 * margin)} ${n(h + 2 * margin)}" preserveAspectRatio="none">`,
    `<filter id="s" filterUnits="userSpaceOnUse" x="${n(-margin)}" y="${n(-margin)}" width="${n(w + 2 * margin)}" height="${n(h + 2 * margin)}"><feGaussianBlur stdDeviation="${n(stackBlurDeviation(radius))}"/></filter>`,
    `<g filter="url(#s)">`,
    `<g fill="${filled ? '#fff' : 'none'}" stroke="${line > 0 ? '#fff' : 'none'}" stroke-width="${n(line)}" ${join}>${outline}</g>`,
    `<g fill="none" stroke="#000" stroke-width="${n(line + 2 * radius)}" ${join}>${outline}</g>`,
    '</g></svg>',
  ].join('');
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  return {
    maskImage: twice ? `${url}, ${url}` : url,
    maskMode: 'luminance',
    ...(twice && { maskComposite: 'intersect' }),
    maskRepeat: 'no-repeat',
    maskPosition: `${u(-margin)} ${u(-margin)}`,
    maskSize: `calc(100% + ${u(2 * margin)}) calc(100% + ${u(2 * margin)})`,
    maskClip: 'no-clip',
    WebkitMaskClip: 'no-clip',
  } as CSSProperties;
}

/**
 * The CSS cutting what lies under frosted glass out of its shadow (LibreOffice's glass is the
 * server's baked picture, which hides it; the browser's blurs it in): its silhouette – area and a
 * line `line` points wide – black in white over the box and `reach` points around it.
 */
export function outsideMask(shape: OutlineShape, line: number, reach: number): CSSProperties {
  const { w, h } = shape;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-reach)} ${n(-reach)} ${n(w + 2 * reach)} ${n(h + 2 * reach)}" preserveAspectRatio="none">`,
    `<rect x="${n(-reach)}" y="${n(-reach)}" width="${n(w + 2 * reach)}" height="${n(h + 2 * reach)}" fill="#fff"/>`,
    `<g fill="#000" stroke="${line > 0 ? '#000' : 'none'}" stroke-width="${n(line)}">${outlineSvg(shape)}</g>`,
    '</svg>',
  ].join('');
  return {
    maskImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    maskMode: 'luminance',
    maskRepeat: 'no-repeat',
    maskPosition: `${u(-reach)} ${u(-reach)}`,
    maskSize: `calc(100% + ${u(2 * reach)}) calc(100% + ${u(2 * reach)})`,
    maskClip: 'no-clip',
    WebkitMaskClip: 'no-clip',
  } as CSSProperties;
}
