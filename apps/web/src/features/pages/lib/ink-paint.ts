import { accentColor } from '@/lib/accent';
import { inkShape, touches, wipePoints, type InkColor, type InkPoint, type InkStroke } from './ink';
import type { EraserMode } from './pen';

/* How ink is drawn and taken by the pen – the same in a drawing with room (`InkBlock`) and over the
   text (`InkOver`, `PenCatcher`). */

/** Room the eraser wipes around the pointer, in the drawing's units. */
export const ERASER: Record<EraserMode, number> = { stroke: 10, point: 9 };
/** Room (units) round what the lasso holds that still grabs it to move. */
export const GRAB = 12;
/** Points closer than this (units) to the last are left out – smooth lines, short files. */
export const STEP = 1.2;
/** Held this long still at its end, a stroke becomes its form (Apple's own pause). */
export const HOLD_MS = 550;
/** Moved less than this (units) the pen is held still. */
export const HOLD_SLACK = 3;

/** The marker: see-through, the writing under it read through it. */
export const MARKER_OPACITY = 0.45;
export const colorOf = (color: InkColor) =>
  color === 'text' ? 'var(--color-fg)' : accentColor(color);

/** Paints a stroke into a path element as it is drawn – no React render on every move. */
export function paint(path: SVGPathElement | null, stroke: InkStroke | null, last = false) {
  if (!path) return;
  if (!stroke || stroke.points.length === 0) {
    path.setAttribute('d', '');
    return;
  }
  const shape = inkShape(stroke, last);
  const color = colorOf(stroke.color);
  const opacity = String(stroke.tool === 'marker' ? MARKER_OPACITY : 1);
  path.setAttribute('d', shape.d);
  if (shape.line) {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', String(stroke.width));
    path.setAttribute('stroke-opacity', opacity);
    path.removeAttribute('fill-opacity');
  } else {
    path.setAttribute('fill', color);
    path.setAttribute('fill-opacity', opacity);
    path.removeAttribute('stroke');
  }
}

/**
 * What is left of a stroke once the eraser was at `at` – `was`: what was left of it before (none:
 * all of it); `null`: the eraser did not touch it. „Ganze Striche“ takes it whole, else the
 * points under the eraser go.
 */
export function wipeStroke(
  stroke: InkStroke,
  was: readonly InkStroke[] | undefined,
  at: InkPoint,
  mode: EraserMode,
): InkStroke[] | null {
  const radius = ERASER[mode];
  if (mode === 'stroke') return !was && touches(stroke, at, radius) ? [] : null;
  const pieces = was ?? [stroke];
  const next = pieces.flatMap((piece) => wipePoints(piece, at, radius));
  if (next.length === pieces.length && next.every((piece, n) => piece === pieces[n])) return null;
  return next.filter((piece) => piece.points.length > 0);
}
