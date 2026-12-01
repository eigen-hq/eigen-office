import type { ElementPaint } from '@slider/shared';
import { HATCH_LINE_SHARE, hatchPath } from './hatch';

/** A hatch's lines over its bounds (`w` × `h` pt), filling the box it is put in. */
export function HatchLines({
  hatch,
  w,
  h,
  pageWidthPt,
}: {
  hatch: NonNullable<ElementPaint['hatch']>;
  w: number;
  h: number;
  pageWidthPt: number;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden' }}
    >
      <path
        d={hatchPath(hatch, w, h)}
        fill="none"
        stroke={hatch.color}
        strokeWidth={pageWidthPt * HATCH_LINE_SHARE}
      />
    </svg>
  );
}
