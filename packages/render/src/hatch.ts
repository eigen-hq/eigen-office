import type { ElementPaint } from '@slider/shared';

type Hatch = NonNullable<ElementPaint['hatch']>;

/**
 * LibreOffice draws a hatch's lines as hairlines – one pixel of its picture, and Slider's slide
 * pictures are 3840 pixels wide: so thin a share of the slide's width.
 */
export const HATCH_LINE_SHARE = 1 / 3840;

/** LibreOffice's units: a hundredth of a millimetre per point, and per pixel of its PDF writer (720 dpi). */
const LOGIC = 2540 / 72;
const DEVICE = 2540 / 720;

/** Each set's turn from the hatch's angle, in tenths of a degree (`OutputDevice::DrawHatch`). */
const SETS: Record<Hatch['style'], readonly number[]> = {
  single: [0],
  double: [0, 900],
  triple: [0, 900, 450],
};

type Line = readonly [number, number, number, number];

/**
 * A hatch's lines over bounds of `w` × `h` pt as an SVG path in them, as LibreOffice's PDF export
 * lays them (VCL's `OutputDevice::DrawHatch`, probed: its distances are whole pixels at 720 dpi):
 * in hundredths of a millimetre, from the bounds grown by a pixel, each set's first line through
 * their corner, a line every distance (a slanted set's measured along an edge, rounded again).
 * Drawn as an inline SVG: Chrome snaps a background picture's size to whole pixels, moving lines.
 */
export function hatchPath(hatch: Hatch, w: number, h: number): string {
  const grow = Math.round(DEVICE);
  const rect = {
    left: -grow,
    top: -grow,
    right: Math.round(w * LOGIC) + grow,
    bottom: Math.round(h * LOGIC) + grow,
  };
  const distance = Math.round(Math.max(Math.round((hatch.distance * LOGIC) / DEVICE), 3) * DEVICE);
  const tenths = Math.round(hatch.angle * 10);
  const parts: string[] = [];
  for (const turn of SETS[hatch.style]) {
    for (const [x1, y1, x2, y2] of hatchLines(rect, distance, tenths + turn)) {
      parts.push(`M${n(x1 / LOGIC)} ${n(y1 / LOGIC)}L${n(x2 / LOGIC)} ${n(y2 / LOGIC)}`);
    }
  }
  return parts.join('');
}

/** One set's lines over `rect` (VCL's `CalcHatchValues`, its reference point the corner). */
function hatchLines(
  rect: { left: number; top: number; right: number; bottom: number },
  distance: number,
  tenths: number,
): Line[] {
  let angle = (((tenths % 3600) + 3600) % 3600) % 1800;
  if (angle > 900) angle -= 1800;
  const { left, top, right, bottom } = rect;
  let start: [number, number, number, number];
  let step: [number, number];
  let end: [number, number];
  if (angle === 0) {
    start = [left, top, right, top];
    step = [0, distance];
    end = [left, bottom];
  } else if (angle === 900) {
    start = [left, top, left, bottom];
    step = [distance, 0];
    end = [right, top];
  } else if (angle >= -450 && angle <= 450) {
    const turn = (Math.abs(angle) * Math.PI) / 1800;
    const tan = Math.tan(turn);
    const rise = Math.round((right - left) * tan);
    const along = Math.round(distance / Math.cos(turn));
    step = [0, along];
    if (angle > 0) {
      start = [left, top, right, top - rise];
      end = [left, bottom + rise];
    } else {
      const from = Math.round(top + (right - left) * tan);
      const offset = along - ((from - top) % along);
      start = [right, top - offset, left, top - rise - offset];
      end = [right, bottom + rise];
    }
  } else {
    const turn = (Math.abs(angle) * Math.PI) / 1800;
    const tan = Math.tan(turn);
    const run = Math.round((bottom - top) / tan);
    const along = Math.round(distance / Math.sin(turn));
    step = [along, 0];
    if (angle > 0) {
      start = [left, top, left - run, bottom];
      end = [right + run, top];
    } else {
      const from = Math.round(left + (bottom - top) / tan);
      const offset = along - ((from - left) % along);
      start = [left - offset, bottom, left - run - offset, top];
      end = [right + run, bottom];
    }
  }
  const lines: Line[] = [];
  let [x1, y1, x2, y2] = start;
  while (x1 <= end[0] && y1 <= end[1] && lines.length < 4000) {
    lines.push([x1, y1, x2, y2]);
    x1 += step[0];
    y1 += step[1];
    x2 += step[0];
    y2 += step[1];
  }
  return lines;
}

const n = (value: number) => Number(value.toFixed(3));
