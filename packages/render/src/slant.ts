import { presetPolygon, type EditableElement, type ElementPaint } from '@slider/shared';
import { flattenPath } from './markers';

const n3 = (value: number) => Number(value.toFixed(3));

/**
 * A slanted shape (`paint.skew`, a `draw:transform` with `skewX` or `skewY`) laid out as Impress
 * draws it: its outline slanted and turned into a path over the slide's upright bounds of it,
 * nothing left slanted. A gradient, picture or hatch then lies over those bounds, a shadow falls
 * along the slide, dashes and line ends lie along the slanted line unslanted – as Impress lays
 * them over a slanted object's upright range (probed R7, polygon, path, rect, ellipse, custom
 * shape). `null` when not slanted or not laid out in points.
 */
export function unslanted(
  element: EditableElement,
  paint: ElementPaint,
  pageWidthPt: number | undefined,
  pageAspect: number,
): { element: EditableElement; paint: ElementPaint } | null {
  const skew = paint.skew;
  if (!skew || !pageWidthPt || !['rect', 'ellipse', 'preset', 'path'].includes(paint.outline))
    return null;
  const pageHeightPt = pageWidthPt / pageAspect;
  const { x, y, w, h } = element.bbox;
  const [width, height] = [w * pageWidthPt, h * pageHeightPt];
  // Its outline in parts, over a view box.
  const flip = element.flip;
  const polygon =
    paint.outline === 'preset' && paint.preset
      ? presetPolygon(paint.preset)?.map(([px, py]) => [
          flip?.x ? 1 - px : px,
          flip?.y ? 1 - py : py,
        ])
      : null;
  const radius = Math.min(paint.radius, width / 2, height / 2);
  const arc = (to: string) => `A${radius} ${radius} 0 0 0 ${to}`;
  const outline: { d: string; viewBox: [number, number, number, number] } | null =
    paint.outline === 'path' && paint.path
      ? { d: '', viewBox: paint.path.viewBox }
      : paint.outline === 'ellipse'
        ? {
            d: 'M0.5 1A0.5 0.5 0 0 1 0 0.5A0.5 0.5 0 0 1 0.5 0A0.5 0.5 0 0 1 1 0.5A0.5 0.5 0 0 1 0.5 1Z',
            viewBox: [0, 0, 1, 1],
          }
        : polygon
          ? { d: `M${polygon.map(([px, py]) => `${px} ${py}`).join('L')}Z`, viewBox: [0, 0, 1, 1] }
          : paint.outline === 'rect' && radius > 0
            ? {
                d:
                  `M${width / 2} ${height}L${width - radius} ${height}${arc(`${width} ${height - radius}`)}` +
                  `L${width} ${radius}${arc(`${width - radius} 0`)}L${radius} 0${arc(`0 ${radius}`)}` +
                  `L0 ${height - radius}${arc(`${radius} ${height}`)}Z`,
                viewBox: [0, 0, width, height],
              }
            : paint.outline === 'rect'
              ? // From where Impress starts a box's line: the middle of its bottom.
                { d: 'M0.5 1L0 1L0 0L1 0L1 1Z', viewBox: [0, 0, 1, 1] }
              : null;
  if (!outline) return null;
  const groups =
    paint.outline === 'path' && paint.path
      ? (paint.path.parts ?? [{ d: paint.path.d, fill: paint.path.closed, stroke: true }])
      : [{ d: outline.d, fill: true, stroke: true }];
  // Slanted along x, then turned round the box's centre (as `boxStyle` draws it), on the slide.
  const [vx, vy, vw, vh] = outline.viewBox;
  const k = Math.tan((skew * Math.PI) / 180);
  const turn = (element.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [cx, cy] = [x * pageWidthPt + width / 2, y * pageHeightPt + height / 2];
  const place = (px: number, py: number) => {
    const ux = (vw > 0 ? ((px - vx) / vw) * width : 0) - width / 2;
    const uy = (vh > 0 ? ((py - vy) / vh) * height : 0) - height / 2;
    const sx = ux + k * uy;
    return { x: cx + cos * sx - sin * uy, y: cy + sin * sx + cos * uy };
  };
  const laid = groups.map((group) => ({
    ...group,
    parts: (flattenPath(group.d) ?? []).map((part) => ({
      closed: part.closed,
      points: part.points.map((point) => place(point.x, point.y)),
    })),
  }));
  const points = laid.flatMap((group) => group.parts.flatMap((part) => part.points));
  if (!points.length) return null;
  const left = Math.min(...points.map((point) => point.x));
  const top = Math.min(...points.map((point) => point.y));
  const across = Math.max(Math.max(...points.map((point) => point.x)) - left, 1e-3);
  const down = Math.max(Math.max(...points.map((point) => point.y)) - top, 1e-3);
  const dOf = (group: (typeof laid)[number]) =>
    group.parts
      .map(
        (part) =>
          `M${part.points.map((point) => `${n3(point.x - left)} ${n3(point.y - top)}`).join('L')}${part.closed ? 'Z' : ''}`,
      )
      .join('');
  const closed = laid.some((group) => group.parts.some((part) => part.closed));
  const path: NonNullable<ElementPaint['path']> = {
    d: laid.map(dOf).join(''),
    viewBox: [0, 0, n3(across), n3(down)],
    closed: paint.outline === 'path' && paint.path ? paint.path.closed : closed,
    ...(paint.path?.parts && {
      parts: laid.map((group) => ({ d: dOf(group), fill: group.fill, stroke: group.stroke })),
    }),
  };
  const { skew: _skew, preset: _preset, ...rest } = paint;
  const flat: ElementPaint = { ...rest, outline: 'path', radius: 0, path };
  return {
    element: {
      ...element,
      bbox: {
        x: left / pageWidthPt,
        y: top / pageHeightPt,
        w: across / pageWidthPt,
        h: down / pageHeightPt,
      },
      rotation: 0,
      flip: null,
      paint: flat,
    },
    paint: flat,
  };
}
