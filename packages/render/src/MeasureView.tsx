import {
  layMeasure,
  type EditableElement,
  type ElementPaint,
  type LiveRun,
  type MeasureInk,
  type PaintMarker,
} from '@slider/shared';
import { useEffect, useReducer } from 'react';
import { layoutSize, textColor } from './css';
import { fontCss } from './fonts';
import { markerLength, pointsPath, withMarkers } from './markers';

/*
 * A dimension line (`draw:measure`, `ElementPaint.measure`) over the whole slide in points, as
 * Impress lays it (`layMeasure`): its geometry hangs on the label's ink, measured here first.
 */

let canvas: CanvasRenderingContext2D | null | undefined;
const context = () => {
  if (canvas === undefined)
    canvas =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  return canvas;
};

const canvasFont = (run: LiveRun) =>
  `${run.italic ? 'italic ' : ''}${run.bold ? 700 : 400} ${layoutSize(run.size)}px ${fontCss(run.font)}`;

/** The label's ink round its origin, run after run (a rough guess where nothing can measure). */
function labelInk(label: readonly LiveRun[]): MeasureInk {
  const ctx = context();
  let advance = 0;
  let [left, right, ascent, descent] = [-Infinity, -Infinity, 0, 0];
  for (const run of label) {
    const size = layoutSize(run.size);
    if (!ctx) {
      right = advance += run.text.length * size * 0.5;
      ascent = Math.max(ascent, size * 0.72);
      continue;
    }
    ctx.font = canvasFont(run);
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

/** Measured anew once a font has come in (the canvas draws in a fallback till then). */
function useFontsLoaded() {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    fonts?.addEventListener('loadingdone', tick);
    return () => fonts?.removeEventListener('loadingdone', tick);
  }, []);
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
  return (
    <svg
      aria-hidden
      data-compose-outline="measure"
      viewBox={`0 0 ${pageWidthPt} ${height}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      {line && (
        <g opacity={paint.strokeOpacity}>
          {laid.parts.map((part, i) => {
            const marked = withMarkers([part.from, part.to], {
              start: part.start ? markers.start : undefined,
              end: part.end ? markers.end : undefined,
            });
            return (
              <g key={i}>
                {marked.line && <path d={pointsPath(marked.line)} {...line} />}
                {marked.heads.map((head, j) => (
                  <path
                    key={j}
                    d={head.marker.d}
                    transform={head.transform}
                    fill={stroke.color}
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
            fill={textColor(run)}
            textDecoration={run.underline ? 'underline' : undefined}
            style={{ fontKerning: run.kerning === false ? 'none' : 'normal' }}
          >
            {run.text}
          </tspan>
        ))}
      </text>
    </svg>
  );
}
