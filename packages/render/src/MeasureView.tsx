import {
  layMeasure,
  type EditableElement,
  type ElementPaint,
  type LiveRun,
  type MeasureInk,
  type PaintMarker,
} from '@slider/shared';
import { layoutSize, textColor } from './css';
import { canvasFont, measuring, useFontsLoaded } from './canvas-text';
import { fontCss } from './fonts';
import { markerLength, pointsPath, withMarkers } from './markers';

/*
 * A dimension line (`draw:measure`, `ElementPaint.measure`) over the whole slide in points, as
 * Impress lays it (`layMeasure`): its geometry hangs on the label's ink, measured here first.
 */

/** The label's ink round its origin, run after run (a rough guess where nothing can measure). */
function labelInk(label: readonly LiveRun[]): MeasureInk {
  const ctx = measuring();
  let advance = 0;
  let [left, right, ascent, descent] = [-Infinity, -Infinity, 0, 0];
  for (const run of label) {
    const size = layoutSize(run.size);
    if (!ctx) {
      right = advance += run.text.length * size * 0.5;
      ascent = Math.max(ascent, size * 0.72);
      continue;
    }
    ctx.font = canvasFont(run, size);
    const metrics = ctx.measureText(run.text);
    if (metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight > 0) {
      left = Math.max(left, metrics.actualBoundingBoxLeft - advance);
      right = Math.max(right, advance + metrics.actualBoundingBoxRight);
      ascent = Math.max(ascent, metrics.actualBoundingBoxAscent);
      descent = Math.max(descent, metrics.actualBoundingBoxDescent);
    }
    advance += metrics.width;
  }
  return {
    left: Number.isFinite(left) ? left : 0,
    right: Number.isFinite(right) ? right : 0,
    ascent,
    descent,
  };
}

const headOf = (marker: PaintMarker | undefined) =>
  marker ? { width: marker.width, length: markerLength(marker), center: marker.center } : null;

export function MeasureView({
  element,
  paint,
  pageWidthPt,
  pageAspect,
}: {
  element: EditableElement;
  paint: ElementPaint;
  pageWidthPt: number;
  pageAspect: number;
}) {
  useFontsLoaded();
  const measure = paint.measure;
  if (!measure) return null;
  const stroke = element.look?.stroke ?? null;
  const markers = paint.markers ?? {};
  const laid = layMeasure(
    measure,
    { start: headOf(markers.start), end: headOf(markers.end) },
    stroke?.width ?? 0,
    labelInk(measure.label),
  );
  const height = pageWidthPt / pageAspect;
  // A hairline (0) is one pixel, however the slide is scaled.
  const hair = !!stroke && stroke.width <= 0;
  const line = stroke && {
    fill: 'none',
    stroke: stroke.color,
    strokeWidth: hair ? 1 : stroke.width,
    vectorEffect: hair ? ('non-scaling-stroke' as const) : undefined,
    strokeDasharray: paint.dashes?.join(' '),
    strokeLinecap: paint.cap,
  };
  const { label } = laid;
  // Lines, ends and label – in `color` for its shadow.
  const drawn = (color?: string) => (
    <>
      {line && (
        <g opacity={paint.strokeOpacity}>
          {laid.parts.map((part, i) => {
            const marked = withMarkers([part.from, part.to], {
              start: part.start ? markers.start : undefined,
              end: part.end ? markers.end : undefined,
            });
            return (
              <g key={i}>
                {marked.line && (
                  <path d={pointsPath(marked.line)} {...line} stroke={color ?? line.stroke} />
                )}
                {marked.heads.map((head, j) => (
                  <path
                    key={j}
                    d={head.marker.d}
                    transform={head.transform}
                    fill={color ?? stroke.color}
                    fillRule="evenodd"
                  />
                ))}
              </g>
            );
          })}
        </g>
      )}
      <text
        transform={`translate(${label.x} ${label.y}) rotate(${label.rotate})`}
        style={{ whiteSpace: 'pre' }}
      >
        {measure.label.map((run, i) => (
          <tspan
            key={i}
            fontFamily={fontCss(run.font)}
            fontSize={layoutSize(run.size)}
            fontWeight={run.bold ? 700 : 400}
            fontStyle={run.italic ? 'italic' : 'normal'}
            fill={color ?? textColor(run)}
            textDecoration={run.underline ? 'underline' : undefined}
            style={{ fontKerning: run.kerning === false ? 'none' : 'normal' }}
          >
            {run.text}
          </tspan>
        ))}
      </text>
    </>
  );
  // Its shadow: the whole of it moved in the shadow's colour, as see-through as said (probed).
  // Soft, blurred as a shape's shadow (`shadowPlace`); Impress blurs a box behind the label too,
  // left out (R8 probe: 0.17 % of the slide).
  const shadow = element.look?.effects.shadow;
  const soft =
    shadow && shadow.blur > 0 ? `measure-${element.id.replace(/[^\w-]/g, '_')}-soft` : undefined;
  return (
    <svg
      aria-hidden
      data-compose-outline="measure"
      viewBox={`0 0 ${pageWidthPt} ${height}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      {soft && shadow && (
        <filter
          id={soft}
          filterUnits="userSpaceOnUse"
          x={-pageWidthPt}
          y={-height}
          width={3 * pageWidthPt}
          height={3 * height}
        >
          <feGaussianBlur stdDeviation={shadow.blur / 2} />
        </filter>
      )}
      {shadow && (
        <g
          data-compose-shadow
          filter={soft && `url(#${soft})`}
          transform={`translate(${shadow.x} ${shadow.y})`}
          opacity={Number(Math.min(1, Math.max(0, shadow.opacity)).toFixed(3))}
        >
          {drawn(shadow.color)}
        </g>
      )}
      {drawn()}
    </svg>
  );
}
