import type { MeasurePaint } from './editing';

/*
 * A dimension line (`draw:measure`) laid out as Impress lays it
 * (`SdrMeasurePrimitive2D::create2DDecomposition`): in the line's own frame – x along it from its
 * start, y across (up negative) – the main line `lineDistance` off it, the help lines from near
 * the measured points past the main line, arrows inside or out, the label beside or in the line.
 * Its geometry hangs on the label's size, so the renderer lays it once it has measured the text.
 */

type Point = { x: number; y: number };

/** A marker's size along the line: `width` across, `length` along (its tight bounds, scaled). */
export type MeasureHead = { width: number; length: number; center: boolean };

/**
 * The label's ink round its origin (the baseline's start), as the canvas measures it
 * (`actualBoundingBox…`): left of it, right of it, above and below the baseline. Impress
 * places the text by those bounds, not its advance or line height.
 */
export type MeasureInk = { left: number; right: number; ascent: number; descent: number };

/**
 * A piece of the dimension line on the slide (points): `start`/`end` – whether it carries the
 * measure's start marker at `from`, its end marker at `to`.
 */
export type MeasurePart = { from: Point; to: Point; start: boolean; end: boolean };

export type MeasureLayout = {
  parts: MeasurePart[];
  /** Where the label's origin lies on the slide and how it is turned (degrees, clockwise). */
  label: { x: number; y: number; rotate: number };
};

/**
 * `measure` laid out with its markers (`null`: none at that end), its line `lineWidth` points wide
 * and its label's `ink`.
 */
export function layMeasure(
  measure: MeasurePaint,
  heads: { start: MeasureHead | null; end: MeasureHead | null },
  lineWidth: number,
  ink: MeasureInk,
): MeasureLayout {
  const { from, to, padding } = measure;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const textW = ink.left + ink.right;
  const textH = ink.ascent + ink.descent;
  // Text turned upside down by more than a quarter turn: Impress turns it the right way up – by
  // the line's angle in its whole hundredths of a degree (a line at 45° stays, probed).
  const degrees = Math.round((angle * 18_000) / Math.PI) / 100;
  const upsideDown = degrees > 45 || degrees < -135;

  const sW = heads.start?.width ?? 0;
  const eW = heads.end?.width ?? 0;
  const sH = heads.start ? heads.start.length * (heads.start.center ? 0.5 : 1) : 0;
  const eH = heads.end ? heads.end.length * (heads.end.center ? 0.5 : 1) : 0;
  const spaceNeeded = sH + eH + (sW + eW) * 0.5;
  const outsideLen = (sH + eH + sW + eW) * 0.5;
  const halfLine = lineWidth * 0.5;

  let outside = spaceNeeded > distance;
  let vertical = measure.vertical === 'auto' ? 'above' : measure.vertical;
  const split = vertical === 'center';
  let horizontal = measure.horizontal;
  if (horizontal === 'auto') {
    horizontal = textW > distance ? 'left' : 'center';
    const need = split ? spaceNeeded : sH + eH + (sW + eW) * 0.125;
    if (textW + need > distance) outside = true;
  }
  if (horizontal !== 'center') outside = true;
  if (measure.below || upsideDown) {
    if (vertical === 'above') vertical = 'below';
    else if (vertical === 'below') vertical = 'above';
  }

  const mainY = measure.below ? measure.lineDistance : -measure.lineDistance;
  const local: { a: Point; b: Point; start: boolean; end: boolean }[] = [];
  const piece = (ax: number, bx: number, start: boolean, end: boolean, ay = mainY, by = mainY) =>
    local.push({ a: { x: ax, y: ay }, b: { x: bx, y: by }, start, end });
  if (outside) {
    let lenLeft = outsideLen;
    let lenRight = outsideLen;
    if (!split && horizontal === 'left') lenLeft = sH + textW;
    else if (!split && horizontal === 'right') lenRight = eH + textW;
    piece(-lenLeft, 0, false, true);
    piece(distance, distance + lenRight, true, false);
    if (!split || horizontal !== 'center') piece(0, distance, false, false);
  } else if (split) {
    const half = (distance - (textW + (sH + eH) * 0.25)) * 0.5;
    piece(0, half, true, false);
    piece(distance - half, distance, false, true);
  } else piece(0, distance, true, true);

  // The help lines: from near the measured points (`guideDistance`, less their own length) past
  // the main line by `overhang`.
  const top = measure.below
    ? measure.overhang + measure.lineDistance
    : -measure.overhang - measure.lineDistance;
  const [guide1, guide2] = measure.guides;
  const bottom = (delta: number) =>
    measure.below ? measure.guideDistance - delta : delta - measure.guideDistance;
  piece(0, 0, false, false, bottom(guide1), top);
  piece(distance, distance, false, false, bottom(guide2), top);

  let textX: number;
  if (horizontal === 'left') {
    textX = -(sH + textW + outsideLen * 0.18 + halfLine) - padding.right;
    if (split) textX -= outsideLen - sH;
  } else if (horizontal === 'right') {
    textX = distance + eH + outsideLen * 0.18 + halfLine + padding.left;
    if (split) textX += outsideLen - eH;
  } else textX = (distance - textW) * 0.5 + (padding.left - padding.right) / 2;
  const textY =
    vertical === 'above'
      ? mainY - (textH + outsideLen * 0.1 + halfLine) - padding.bottom
      : vertical === 'below'
        ? mainY + outsideLen * 0.1 + halfLine + padding.top
        : mainY - textH * 0.5 + (padding.top - padding.bottom) / 2;

  // The label's origin in the frame – turned half round its ink's middle when upside down.
  let origin = { x: textX + ink.left, y: textY + ink.ascent };
  if (upsideDown) {
    const middle = { x: textX + textW / 2, y: textY + textH / 2 };
    origin = { x: 2 * middle.x - origin.x, y: 2 * middle.y - origin.y };
  }
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const onSlide = (p: Point): Point => ({
    x: from.x + p.x * cos - p.y * sin,
    y: from.y + p.x * sin + p.y * cos,
  });
  const at = onSlide(origin);
  return {
    parts: local.map(({ a, b, start, end }) => ({ from: onSlide(a), to: onSlide(b), start, end })),
    label: { x: at.x, y: at.y, rotate: (angle * 180) / Math.PI + (upsideDown ? 180 : 0) },
  };
}
