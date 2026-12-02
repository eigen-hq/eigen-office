import {
  arrowHeadWidth,
  hasHead,
  lineEnds,
  mirroredInset,
  NO_EFFECTS,
  presetPolygon,
  shownCrop,
  type EditableElement,
  type ElementLook,
  type ElementPaint,
  type ElementShadow,
  type GradientLayer,
  type LiveElement,
} from '@slider/shared';
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import { flattenPath, piecesOf, pointsPath, withMarkers, type FlatPart } from './markers';
import { elementTransform, isTilted, tiltCss } from './tilt-math';
import { unslanted } from './slant';
import { u } from './css';
import { glowLayers, outsideMask, softEdgeMask } from './effects';
import { fadeMaskImage, gradientBackground } from './gradient';
import { HatchLines } from './HatchLines';
import { PictureTiles } from './PictureTiles';
import { GroundCut, LayersCut } from './SlideGround';
import { LiveElementView, PictureAddress, TextView } from './render';
import { CellText } from './CellText';
import { holdsText } from './text';
import { growsUpwards } from './grow';
import { ObjectView } from './objects/ObjectView';
import { MeasureView } from './MeasureView';
import { FontworkView } from './FontworkView';

/*
 * An element the browser draws whole in Bearbeiten (`EditableElement.paint`): plain and
 * context-free, so the parity check (`scripts/live-parity.ts --compose`) draws exactly what the
 * editor does. A box as the live editor draws one (its fill and centred line, `LiveElementView`);
 * a rounded box, an ellipse or a preset polygon as an SVG outline under its text; a picture as
 * itself, stretched over its frame.
 */

/** Its text laid out unseen: the box keeps its height while the text is typed on the edit layer. */
function UnseenText({ live }: { live: LiveElement }) {
  return (
    <div style={{ visibility: 'hidden' }}>
      <TextView live={live} />
    </div>
  );
}

/**
 * The shadow Impress casts under a shape: its silhouette (area and line) in the shadow's colour
 * as see-through as said – however see-through the shape itself is –, moved by the offset along
 * the slide's axes (not turned with the shape: turned back here for the turned box it lies in),
 * blurred by `blur` as CSS blurs a shadow (a deviation of half of it).
 */
export function shadowPlace(
  shadow: ElementShadow,
  rotation = 0,
): Pick<CSSProperties, 'transform' | 'filter' | 'opacity'> {
  const turn = (rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const x = shadow.x * c + shadow.y * s;
  const y = -shadow.x * s + shadow.y * c;
  return {
    transform: `translate(${u(x)}, ${u(y)})`,
    ...(shadow.blur > 0 && { filter: `blur(${u(shadow.blur / 2)})` }),
    opacity: Number(Math.min(1, Math.max(0, shadow.opacity)).toFixed(3)),
  };
}

/** Where the element lies, turned as it is (around its centre). */
function boxStyle(element: EditableElement): CSSProperties {
  const { x, y, w, h } = element.bbox;
  // A slant of the file's own (`paint.skew`) inside the turned box, as Impress applies it.
  const skew = element.paint?.skew;
  const transform = [elementTransform(element.rotation, element.tilt), skew && `skewX(${skew}deg)`]
    .filter(Boolean)
    .join(' ');
  return {
    position: 'absolute',
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${w * 100}%`,
    height: `${h * 100}%`,
    overflow: 'visible',
    ...(transform ? { transform } : {}),
  };
}

/** Hundredths of a millimetre per point. */
const HMM_PER_PT = 2540 / 72;

/**
 * The dashes the editor writes (`strokeDash`): 4 × the line's width 2 × apart, or dots 1 × 1,
 * from the outline's first corner on – a box drawn from where Impress starts it (`fromStart`,
 * `startPath`) from that point on, a dash first.
 */
function dashes(
  dash: string | undefined,
  width: number,
  boxed: boolean,
  fromStart = false,
): Pick<CSSProperties, 'strokeDasharray' | 'strokeDashoffset'> {
  const [part, gap] = dash === 'dash' ? [4, 2] : dash === 'dot' ? [1, 1] : [0, 0];
  if (!part) return {};
  // Of the line's width as Impress holds it: in hundredths of a millimetre.
  const held = Math.round(width * HMM_PER_PT) / HMM_PER_PT;
  return {
    strokeDasharray: `${u(held * part)} ${u(held * gap)}`,
    ...(boxed && !fromStart && { strokeDashoffset: u(held * (part + gap - 1)) }),
  };
}

/**
 * A dashed box as a path from where Impress starts its line (measured, `live-parity
 * --sample` „editor effects“, 07 „Rechteck 5“), as shares of the box: a square one from the
 * middle of its bottom, round with the clock; a rounded custom shape from its top left round to
 * the left (its preset's path). SVG's box starts at its top left: the dashes, not a whole number
 * along it, would jump where Impress's start. `null`: drawn as a box.
 */
function startPath(paint: ElementPaint, size: { w: number; h: number } | null): string | null {
  if (paint.outline !== 'rect' || !size || !(size.w > 0 && size.h > 0)) return null;
  const r = Math.min(paint.radius, size.w / 2, size.h / 2);
  if (r <= 0) return 'M0.5 1L0 1L0 0L1 0L1 1Z';
  if (!paint.custom) return null;
  const [x, y] = [n6(r / size.w), n6(r / size.h)];
  const arc = (to: string) => `A${x} ${y} 0 0 0 ${to}`;
  return [
    `M${x} 0`,
    arc(`0 ${y}`),
    `L0 ${n6(1 - y)}`,
    arc(`${x} 1`),
    `L${n6(1 - x)} 1`,
    arc(`1 ${n6(1 - y)}`),
    `L1 ${y}`,
    arc(`${n6(1 - x)} 0`),
    'Z',
  ].join('');
}

const n6 = (value: number) => Number(value.toFixed(6));

/**
 * A rounded box's, an ellipse's or a preset's area and line – the line centred on its edge, as
 * Impress does; a mirrored preset mirrored within its box.
 */
function OutlineView({
  element,
  live,
  paint,
  pageAspect,
  pageWidthPt,
  src,
  turn = element.rotation,
}: {
  element: EditableElement;
  live: Pick<LiveElement, 'fill' | 'stroke'>;
  paint: ElementPaint;
  pageAspect: number;
  pageWidthPt?: number;
  /** The picture its area is filled with (`paint.fillPicture`). */
  src?: string;
  /** How the slide turns it (a growing box's under its letters lies in their turned box). */
  turn?: number;
}) {
  const stroke = live.stroke;
  const layer = paint.gradient ? element.look?.fills[0] : undefined;
  // See-through along a transparency gradient (`paint.fade`): whatever fills the area is drawn
  // opaque under that mask – a gradient's own see-through stops are the mask's.
  const fade = paint.fade;
  const gradient = layer?.type === 'gradient' ? (fade ? opaqueGradient(layer) : layer) : null;
  const { w, h } = element.bbox;
  const aspect = h > 0 ? (w * pageAspect) / h : 1;
  const hatch = paint.hatch;
  // Its area a gradient, the file's picture, a hatch or a colour fading out, laid over the box and
  // cut to the outline.
  const background = gradient
    ? gradientBackground(gradient, aspect)
    : paint.fillPicture
      ? src && pictureBackground(src, paint.fillPicture, paint.path && pathBounds(paint.path))
      : hatch
        ? (hatch.background ?? 'none')
        : fade && live.fill
          ? live.fill
          : null;
  // Frosted glass: the colour of its one layer (the file's fill is the server's baked picture).
  const frosted =
    paint.backdrop !== undefined
      ? element.look?.fills.find((item) => item.visible && item.opacity > 0)
      : undefined;
  const size = pageWidthPt ? { w: w * pageWidthPt, h: (h * pageWidthPt) / pageAspect } : null;
  // Dashed: a box from where Impress starts its line, the file's dashes and the editor's alike.
  const start = stroke?.dash && (stroke.width > 0 || paint.dashes) ? startPath(paint, size) : null;
  // A hairline (0) is one pixel.
  const width = stroke ? (stroke.width > 0 ? u(stroke.width) : '1px') : undefined;
  const shape: CSSProperties = {
    fill:
      paint.backdrop !== undefined || gradient || paint.fillPicture || hatch || fade || paint.layers
        ? 'none'
        : (live.fill ?? 'none'),
    fillOpacity: paint.fillOpacity,
    stroke: stroke?.color ?? 'none',
    strokeOpacity: paint.strokeOpacity,
    strokeWidth: width,
    // The file's on a hairline too, by Impress's 0.2695 mm (`strokeDashes`), the line a pixel.
    ...(stroke && paint.dashes
      ? { strokeDasharray: paint.dashes.map(u).join(' ') }
      : stroke && stroke.width > 0
        ? dashes(stroke.dash, stroke.width, paint.outline === 'rect', !!start)
        : {}),
    // Unjoined (`none`): each piece stroked on its own (`PointsPath`).
    strokeLinejoin: paint.join === 'none' ? 'round' : (paint.join ?? 'round'),
    ...(paint.join === 'miter' && { strokeMiterlimit: MITER_LIMIT }),
    ...(paint.cap && { strokeLinecap: paint.cap }),
  };
  const flip = element.flip;
  const polygon = paint.outline === 'preset' && paint.preset ? presetPolygon(paint.preset) : null;
  const corners = polygon?.map(
    ([px, py]) => [flip?.x ? 1 - px : px, flip?.y ? 1 - py : py] as const,
  );
  // A shadow: its silhouette under what is drawn, in a box of its own (a turned gradient lies
  // over the slide's upright bounds of the shape, `TurnedGradient`).
  const effects = element.look?.effects;
  const shadow = effects?.shadow;
  const box = boxStyle(element);
  // Soft edge: what it draws masked as Impress fades it (`softEdgeMask`), in a box of its own.
  const filled = !!(
    gradient ||
    paint.fillPicture ||
    hatch ||
    live.fill ||
    frosted ||
    paint.slideGround ||
    paint.layers
  );
  const lineWidth = stroke && stroke.width > 0 ? stroke.width : 0;
  const twice = !!paint.custom;
  const soft =
    effects?.blur && size
      ? softEdgeMask(
          { paint, corners: corners ?? null, w: size.w, h: size.h },
          effects.blur,
          filled,
          lineWidth,
          twice,
        )
      : null;
  const at = soft ? INSIDE : box;
  const cut =
    paint.outline === 'ellipse'
      ? 'ellipse(50% 50% at 50% 50%)'
      : corners
        ? `polygon(${corners.map(([px, py]) => `${px * 100}% ${py * 100}%`).join(', ')})`
        : paint.radius > 0
          ? `inset(0 round ${u(paint.radius)})`
          : undefined;
  // The area under its mask: over the box, or turned over the turned outline's upright bounds
  // (Impress lays a gradient, a picture, a hatch and a transparency gradient so, not turned with
  // it), cut to the outline – the fill's, or (`fill` a colour) its shadow's.
  const fadeImage = fade && ((box: number) => fadeMaskImage(fade, box));
  // `hatchIn`: its hatch's lines alone in that colour (a shadow's), over nothing.
  const areaOf = (
    place: CSSProperties,
    fill: string,
    kind = 'colour',
    lines = true,
    hatchIn?: string,
  ) => {
    const lined = lines ? hatch : hatch && hatchIn ? { ...hatch, color: hatchIn } : undefined;
    return (gradient || hatch || fade ? element.rotation : turned(element.rotation)) ? (
      <TurnedGradient
        element={element}
        paint={lines ? paint : { ...paint, hatch: lined }}
        corners={corners ?? null}
        box={place}
        cut={cut}
        pageWidthPt={pageWidthPt}
        src={lines ? src : undefined}
        background={(box) =>
          lines && gradient
            ? gradientBackground(gradient, box)
            : lines && paint.fillPicture && src
              ? pictureBackground(src, paint.fillPicture)
              : fill
        }
        opacity={lines ? paint.fillOpacity : undefined}
        pageAspect={pageAspect}
        mask={fadeImage || undefined}
      />
    ) : (
      // A gradient as CSS draws it over the box (Impress's geometry, `gradientBackground`) or the
      // file's picture, cut to the outline; the line drawn over it.
      <PathCut path={paint.path} box={place}>
        <div
          aria-hidden
          data-compose-gradient={lines ? (gradient?.kind ?? (hatch ? 'hatch' : kind)) : kind}
          style={{
            ...(paint.path ? INSIDE : place),
            background: fill,
            opacity: lines ? paint.fillOpacity : undefined,
            ...maskLayers([fadeImage && fadeImage(aspect)]),
            clipPath: paint.path ? undefined : cut,
          }}
        >
          {lined && pageWidthPt && (
            <HatchLines
              hatch={lined}
              w={w * pageWidthPt}
              h={(h * pageWidthPt) / pageAspect}
              pageWidthPt={pageWidthPt}
            />
          )}
          {lines && src && paint.fillPicture?.tile?.offset && pageWidthPt && (
            <PictureTiles
              src={src}
              tile={paint.fillPicture.tile}
              w={w * pageWidthPt}
              h={(h * pageWidthPt) / pageAspect}
            />
          )}
        </div>
      </PathCut>
    );
  };
  // The slide's ground or layers not baked yet drawn over the box, cut to the outline.
  const areaClip: CSSProperties = {
    ...at,
    ...(paint.path && {
      maskImage: pathMask(paint.path),
      maskSize: '100% 100%',
      maskRepeat: 'no-repeat',
    }),
    clipPath: paint.path ? undefined : (cut ?? 'inset(0)'),
    opacity: paint.fillOpacity,
    ...maskLayers([fadeImage && fadeImage(aspect)]),
  };
  const drawn = (
    <>
      {paint.backdrop !== undefined && (
        <Frosted
          box={at}
          cut={cut}
          paint={paint}
          color={
            frosted?.type === 'solid' && !paint.layers
              ? `color-mix(in srgb, ${frosted.color} ${Number((frosted.opacity * 100).toFixed(2))}%, transparent)`
              : null
          }
          baked={
            src && paint.backdropPicture ? (
              <TurnedGradient
                element={element}
                paint={paint}
                corners={corners ?? null}
                box={at}
                cut={cut}
                background={() => pictureBackground(src, {})}
                opacity={undefined}
                pageAspect={pageAspect}
                pageWidthPt={pageWidthPt}
                mask={fadeImage || undefined}
              />
            ) : null
          }
          fade={fadeImage ? fadeImage(aspect) : undefined}
        />
      )}
      {paint.slideGround && <GroundCut element={element} clip={areaClip} />}
      {paint.layers && element.look && (
        <LayersCut fills={element.look.fills} aspect={aspect} clip={areaClip} />
      )}
      {background && areaOf(at, background, paint.fillPicture && src ? 'picture' : undefined)}
      <Outline
        paint={paint}
        polygon={corners ?? null}
        shape={shape}
        box={at}
        size={size}
        start={start}
      />
    </>
  );
  const content = soft ? (
    <div aria-hidden data-compose-soft style={{ ...box, ...soft }}>
      {drawn}
    </div>
  ) : (
    drawn
  );
  // A glow: its silhouette grown (a wider line) and blurred, under what is drawn – on a plain box
  // of a custom shape a second one, from the first one's bounds (`glowLayers`).
  const glow = effects?.glow;
  const glows = glow
    ? glowLayers(
        glow,
        twice && paint.outline === 'rect' && paint.radius === 0 && !soft,
        lineWidth,
      ).map((layer) => (
        <div
          key={layer.kind}
          aria-hidden
          data-compose-glow={layer.kind}
          style={{ ...box, opacity: Number(Math.min(1, Math.max(0, glow.opacity)).toFixed(3)) }}
        >
          {layer.kind === 'grown' ? (
            <Outline
              paint={paint}
              polygon={corners ?? null}
              size={size}
              shape={{
                fill: filled ? glow.color : 'none',
                stroke: glow.color,
                strokeWidth: u(lineWidth + 2 * layer.spread),
                strokeLinejoin: 'round',
              }}
              box={{ ...INSIDE, filter: layer.filter }}
            />
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: u(-layer.spread),
                background: glow.color,
                filter: layer.filter,
              }}
            />
          )}
        </div>
      ))
    : null;
  if (!shadow)
    return glows ? (
      <>
        {glows}
        {content}
      </>
    ) : (
      content
    );
  // Of a hatch over nothing its lines' shadow alone (probed), fading as they do.
  // Of an area fading out (`paint.fade`) the shadow fades alike, its line's not (probed).
  const shadowArea =
    hatch && !hatch.background
      ? areaOf(INSIDE, 'transparent', 'shadow', false, shadow.color)
      : fade && filled
        ? areaOf(INSIDE, shadow.color, 'shadow', false)
        : null;
  const silhouette: CSSProperties = {
    ...shape,
    fill: filled && !shadowArea ? shadow.color : 'none',
    fillOpacity: undefined,
    stroke: stroke ? shadow.color : 'none',
    strokeOpacity: undefined,
  };
  // Cast twice (`paint.shadowTwice`): once by the shape, then by the shape with that shadow – at
  // twice the offset the first shadow's own, as see-through as twice (probed).
  const reach = (Math.abs(shadow.x) + Math.abs(shadow.y)) * (paint.shadowTwice ? 2 : 1);
  // Under frosted glass only what lies outside it (`outsideMask`).
  const glassed =
    paint.backdrop !== undefined && size
      ? outsideMask(
          { paint, corners: corners ?? null, w: size.w, h: size.h },
          lineWidth,
          2 * reach + 3 * shadow.blur + lineWidth,
        )
      : null;
  // The silhouette, cut by what the soft edge leaves of it; area and line see-through as one.
  const figure = (
    <div style={{ ...INSIDE, ...soft }}>
      {shadowArea}
      <Outline
        paint={paint}
        polygon={corners ?? null}
        shape={silhouette}
        size={size}
        box={INSIDE}
      />
    </div>
  );
  const cast = (of: ReactNode) => (
    <div style={{ ...INSIDE, ...shadowPlace(shadow, turn) }}>{of}</div>
  );
  return (
    <>
      <div aria-hidden data-compose-shadow style={glassed ? { ...box, ...glassed } : box}>
        {cast(figure)}
        {paint.shadowTwice &&
          cast(
            <>
              {cast(figure)}
              {figure}
            </>,
          )}
      </div>
      {glows}
      {content}
    </>
  );
}

/** Frosted glass on screen; printed, the server's baked picture (Chrome prints no blur behind). */
const FROSTED_MEDIA =
  '@media print{[data-compose-backdrop]{display:none}}@media not print{[data-backdrop-baked]{display:none}}';

/**
 * Frosted glass: what lies under it blurred (a Gaussian of the radius, as the server bakes it)
 * with its colour over that, cut to its outline. Chrome prints no `backdrop-filter`: a printed page
 * shows the picture the server baked into the file instead (as Impress shows it, laid over the
 * upright bounds), else the colour alone.
 */
function Frosted({
  box,
  cut,
  paint,
  color,
  baked,
  fade,
}: {
  box: CSSProperties;
  cut: string | undefined;
  paint: ElementPaint;
  color: string | null;
  /** The baked picture over its upright bounds, cut to its outline (`TurnedGradient`). */
  baked: ReactNode;
  /** A transparency gradient over it (`paint.fade`), as a mask image over its box. */
  fade?: string;
}) {
  // On the blurring box itself: a masked parent would be the blur's backdrop root (nothing under).
  const shape: CSSProperties = {
    ...box,
    ...maskLayers([paint.path && pathMask(paint.path), fade]),
    clipPath: paint.path ? undefined : cut,
  };
  return (
    <>
      <style>{FROSTED_MEDIA}</style>
      <div
        aria-hidden
        data-compose-backdrop
        style={{
          ...shape,
          backdropFilter: `blur(${u(paint.backdrop ?? 0)})`,
          background: color ?? 'transparent',
        }}
      />
      {baked ? (
        // Unplaced: what it holds lies on the slide as it says.
        <div aria-hidden data-backdrop-baked>
          {baked}
        </div>
      ) : (
        color && <div aria-hidden data-backdrop-baked style={{ ...shape, background: color }} />
      )}
    </>
  );
}

/**
 * A picture fill as Impress lays it: stretched over the box, or tiled (or laid once) at its size
 * from its reference point (CSS's `background-position` shares are the same points), moved by a share of a
 * tile.
 */
function pictureBackground(
  src: string,
  fill: NonNullable<ElementPaint['fillPicture']>,
  bounds?: { x: number; y: number; w: number; h: number } | null,
): string {
  const url = `url("${src}")`;
  const tile = fill.tile;
  // Rows or columns moved along: tiled by a pattern drawn over the area (`PictureTiles`).
  if (tile?.offset) return 'transparent';
  if (!tile) {
    if (!bounds) return `0 0 / 100% 100% no-repeat ${url}`;
    // Over a path's own bounds (a quarter of a circle's box), as Impress stretches it.
    const at = (start: number, size: number) =>
      size < 1 ? `${Number(((start / (1 - size)) * 100).toFixed(4))}%` : '0';
    return `${at(bounds.x, bounds.w)} ${at(bounds.y, bounds.h)} / ${Number((bounds.w * 100).toFixed(4))}% ${Number((bounds.h * 100).toFixed(4))}% no-repeat ${url}`;
  }
  const at = (share: number, shift: number, size: number) =>
    `calc(${share * 100}% + ${u(shift * size)})`;
  return `${at(tile.at[0], tile.shift[0], tile.w)} ${at(tile.at[1], tile.shift[1], tile.h)} / ${u(tile.w)} ${u(tile.h)} ${tile.once ? 'no-repeat' : 'repeat'} ${url}`;
}

/**
 * A path's drawn bounds as shares of its box (`viewBox`), `null` when it spans the box: what
 * Impress stretches a picture fill over.
 */
function pathBounds(path: NonNullable<ElementPaint['path']>) {
  const [vx, vy, vw, vh] = path.viewBox;
  const points = (flattenPath(path.d) ?? []).flatMap((part) => part.points);
  if (!points.length) return null;
  const xs = points.map((point) => (point.x - vx) / vw);
  const ys = points.map((point) => (point.y - vy) / vh);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (!(x1 > x0 && y1 > y0)) return null;
  const spans = x0 < 0.005 && x1 > 0.995 && y0 < 0.005 && y1 > 0.995;
  return spans ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Filling the box it is drawn in (an `<svg>` too, which `inset` alone does not stretch). */
const INSIDE: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  overflow: 'visible',
};

/**
 * Impress's pictures (its PDF) mitre a corner down to about 29° and bevel sharper ones – SVG's
 * limit of 4 (measured with `live-parity --sample`, the comb on the last slide).
 */
const MITER_LIMIT = 4;

/** How Impress fills a path whose parts overlap or lie in one another. */
const FILL_RULE = 'evenodd';

/** A path as a picture to mask with: its area over its view box, stretched to the box. */
const pathMask = (path: NonNullable<ElementPaint['path']>) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${path.viewBox.join(' ')}" preserveAspectRatio="none"><path d="${path.d}" fill-rule="${FILL_RULE}"/></svg>`,
  )}")`;

/**
 * What it holds cut to a path's own outline – a mask stretched over the box (no id to share), on
 * a box of its own: a printed page keeps one mask per box (`mask-composite` it drops).
 */
function PathCut({
  path,
  box,
  children,
}: {
  path: ElementPaint['path'];
  box: CSSProperties;
  children: ReactNode;
}) {
  if (!path) return children;
  return (
    <div aria-hidden style={{ ...box, ...maskLayers([pathMask(path)]) }}>
      {children}
    </div>
  );
}

/**
 * Mask images over the box, each stretched over it, laid one in another (what all of them leave):
 * a path's outline, a transparency gradient – on screen only where one box must hold both
 * (frosted glass, `PathCut`).
 */
function maskLayers(images: readonly (string | false | null | undefined)[]): CSSProperties {
  const shown = images.filter((image): image is string => !!image);
  if (shown.length === 0) return {};
  return {
    maskImage: shown.join(', '),
    maskSize: shown.map(() => '100% 100%').join(', '),
    maskRepeat: 'no-repeat',
    ...(shown.length > 1 && { maskComposite: 'intersect' }),
  };
}

/** A gradient's colours alone, opaque: a transparency gradient over it is its mask (`paint.fade`). */
const opaqueGradient = (layer: GradientLayer): GradientLayer => ({
  ...layer,
  stops: layer.stops.map(({ color, at }) => ({ color, at })),
});

/** Turned more than a file's rounding (Grey Elegant's dots lie 0.02° turned). */
const turned = (rotation: number) => Math.abs((((rotation % 360) + 540) % 360) - 180) > 0.05;

/**
 * The outline's points (`w` × `height` box, slide widths, around its centre) – enough of them to
 * bound it: an ellipse's or rounded corner's curve, a path flattened, a polygon's corners.
 */
function outlinePoints(
  paint: ElementPaint,
  corners: readonly (readonly [number, number])[] | null,
  w: number,
  height: number,
  radius: number,
): [number, number][] {
  const arc = (cx: number, cy: number, rx: number, ry: number, from: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = from + (i * Math.PI) / 2 / steps;
      return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)] as [number, number];
    });
  const [hw, hh] = [w / 2, height / 2];
  if (paint.outline === 'ellipse')
    return [0, 1, 2, 3].flatMap((k) => arc(0, 0, hw, hh, (k * Math.PI) / 2, 48));
  if (paint.path) {
    const [vx, vy, vw, vh] = paint.path.viewBox;
    const points = (flattenPath(paint.path.d) ?? []).flatMap((part) => part.points);
    if (points.length > 0 && vw > 0 && vh > 0)
      return points.map((point) => [
        ((point.x - vx) / vw - 0.5) * w,
        ((point.y - vy) / vh - 0.5) * height,
      ]);
  }
  if (corners) return corners.map(([px, py]) => [(px - 0.5) * w, (py - 0.5) * height]);
  const r = Math.min(radius, hw, hh);
  if (r <= 0)
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
  return [
    ...arc(hw - r, hh - r, r, r, 0, 12),
    ...arc(-hw + r, hh - r, r, r, Math.PI / 2, 12),
    ...arc(-hw + r, -hh + r, r, r, Math.PI, 12),
    ...arc(hw - r, -hh + r, r, r, (3 * Math.PI) / 2, 12),
  ];
}

/**
 * A turned shape's gradient or picture as Impress draws it: over the upright bounds of the
 * turned outline on the slide (an ellipse's curve, a path's own points – not its box), cut to the
 * shape – in its own turned box, cut as an upright one is (`cut`, a path's mask), the fill turned
 * back inside it.
 */
function TurnedGradient({
  element,
  paint,
  corners,
  box,
  cut,
  background,
  opacity,
  pageAspect,
  pageWidthPt,
  mask,
  src,
}: {
  element: EditableElement;
  paint: ElementPaint;
  corners: readonly (readonly [number, number])[] | null;
  /** The element's box, turned (`boxStyle`). */
  box: CSSProperties;
  cut: string | undefined;
  background: (aspect: number) => string;
  opacity: number | undefined;
  pageAspect: number;
  pageWidthPt: number | undefined;
  /** A transparency gradient over the same upright bounds (`paint.fade`), as a mask image. */
  mask?: (aspect: number) => string;
  /** The picture tiled over them with rows moved along (`PictureTiles`). */
  src?: string;
}) {
  const { w, h } = element.bbox;
  // In the slide's widths: its height then counts as much as its width.
  const height = h / pageAspect;
  const turn = (element.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const skew = element.paint?.skew ?? 0;
  const slant = Math.tan((skew * Math.PI) / 180);
  // On the slide (around the box's centre): slanted, then turned – as `boxStyle` places it.
  // A path's picture over its own bounds turned (`pathBounds`, measured on `--compose` 10
  // „Herz“), a gradient over the turned outline's.
  const bounds = paint.fillPicture && paint.path ? pathBounds(paint.path) : null;
  const points: [number, number][] =
    paint.fillPicture && paint.path
      ? (() => {
          const { x, y, w: bw, h: bh } = bounds ?? { x: 0, y: 0, w: 1, h: 1 };
          return [
            [x, y],
            [x + bw, y],
            [x + bw, y + bh],
            [x, y + bh],
          ].map(([px, py]) => [(px! - 0.5) * w, (py! - 0.5) * height] as [number, number]);
        })()
      : outlinePoints(paint, corners, w, height, pageWidthPt ? paint.radius / pageWidthPt : 0);
  const placed = points.map(
    ([x, y]) => [(x + slant * y) * c - y * s, (x + slant * y) * s + y * c] as const,
  );
  const xs = placed.map(([x]) => x);
  const ys = placed.map(([, y]) => y);
  const [left, right, top, bottom] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const across = right - left;
  const down = bottom - top;
  const share = (part: number, whole: number) => `${whole > 0 ? (part / whole) * 100 : 0}%`;
  return (
    <div
      aria-hidden
      data-compose-gradient="turned"
      style={{
        ...box,
        ...(paint.path && {
          maskImage: pathMask(paint.path),
          maskSize: '100% 100%',
          maskRepeat: 'no-repeat',
        }),
        clipPath: paint.path ? undefined : (cut ?? 'inset(0)'),
      }}
    >
      {/* Centred on the box, turned back and moved to the bounds' centre. */}
      <div
        style={{
          position: 'absolute',
          left: share((w - across) / 2, w),
          top: share((height - down) / 2, height),
          width: share(across, w),
          height: share(down, height),
          transform: `${skew ? `skewX(${-skew}deg) ` : ''}rotate(${-element.rotation}deg) translate(${share((left + right) / 2, across)}, ${share((top + bottom) / 2, down)})`,
          background: background(down > 0 ? across / down : 1),
          opacity,
          ...maskLayers([mask?.(down > 0 ? across / down : 1)]),
        }}
      >
        {paint.hatch && pageWidthPt && (
          <HatchLines
            hatch={paint.hatch}
            w={across * pageWidthPt}
            h={down * pageWidthPt}
            pageWidthPt={pageWidthPt}
          />
        )}
        {src && paint.fillPicture?.tile?.offset && pageWidthPt && (
          <PictureTiles
            src={src}
            tile={paint.fillPicture.tile}
            w={across * pageWidthPt}
            h={down * pageWidthPt}
          />
        )}
      </div>
    </div>
  );
}

/**
 * A path laid out in points over its box, part by part: an open part's ends planted as Impress
 * does (`withMarkers`, the line cut back), a custom shape's every open part with them (probed
 * R7); its corners left unjoined (`unjoined`, `join` `none`) each piece stroked on its own,
 * its ends cut square and the dashes running on along the part. A custom shape's open part with
 * an area is filled as closed, as Impress fills it.
 */
function PointsPath({
  path,
  markers,
  unjoined,
  size,
  shape,
}: {
  path: NonNullable<ElementPaint['path']>;
  markers?: ElementPaint['markers'];
  unjoined: boolean;
  size: { w: number; h: number };
  shape: CSSProperties;
}) {
  const [vx, vy, vw, vh] = path.viewBox;
  const line = { ...shape, fill: 'none' };
  const area: CSSProperties = { ...shape, stroke: 'none', fillRule: FILL_RULE };
  const pieces = (part: FlatPart, key: string) =>
    piecesOf(part).map((piece, j) => (
      <path
        key={`${key}-${j}`}
        d={pointsPath(piece.points)}
        vectorEffect="non-scaling-stroke"
        style={{
          ...line,
          strokeLinecap: 'butt',
          ...(shape.strokeDasharray !== undefined && { strokeDashoffset: u(piece.from) }),
        }}
      />
    ));
  const groups = path.parts ?? [{ d: path.d, fill: path.closed, stroke: true }];
  return (
    <svg
      viewBox={`0 0 ${size.w} ${size.h}`}
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      overflow="visible"
    >
      {groups.map((group, g) =>
        (flattenPath(group.d) ?? []).map((flat, i) => {
          const part: FlatPart = {
            ...flat,
            points: flat.points.map((point) => ({
              x: vw > 0 ? ((point.x - vx) * size.w) / vw : 0,
              y: vh > 0 ? ((point.y - vy) * size.h) / vh : 0,
            })),
          };
          const key = `${g}-${i}`;
          // A caption's open tail beside its box never (one path, `!path.parts`).
          const filled = group.fill && shape.fill !== 'none' && (part.closed || !!path.parts);
          const marked = !part.closed && markers ? withMarkers(part.points, markers) : null;
          return (
            <g key={key}>
              {filled && <path d={`${pointsPath(part.points)}Z`} style={area} />}
              {!group.stroke ? null : marked ? (
                <>
                  {marked.line && (
                    <path
                      d={pointsPath(marked.line)}
                      vectorEffect="non-scaling-stroke"
                      style={line}
                    />
                  )}
                  {marked.heads.map((head, j) => (
                    <path
                      key={j}
                      d={head.marker.d}
                      transform={head.transform}
                      style={{
                        fill: shape.stroke,
                        fillOpacity: shape.strokeOpacity,
                        fillRule: 'evenodd',
                        stroke: 'none',
                      }}
                    />
                  ))}
                </>
              ) : unjoined ? (
                pieces(part, key)
              ) : (
                <path
                  d={`${pointsPath(part.points)}${part.closed ? 'Z' : ''}`}
                  vectorEffect="non-scaling-stroke"
                  style={line}
                />
              )}
            </g>
          );
        }),
      )}
    </svg>
  );
}

/** The outline as SVG: its area (unless a gradient lies under it) and its line. */
function Outline({
  paint,
  polygon,
  shape,
  box,
  size,
  start,
}: {
  paint: ElementPaint;
  polygon: readonly (readonly [number, number])[] | null;
  shape: CSSProperties;
  /** A box drawn as this path over shares of it (`startPath`): its dashes from there. */
  start?: string | null;
  /** Its box in points, when known: a path's own ends (`markers`) are planted in them. */
  size: { w: number; h: number } | null;
  /** Where it lies: the element's box, or the whole of a box drawn in. */
  box: CSSProperties;
}) {
  // Laid out in points: a path with line ends, or any outline with corners left unjoined (a box
  // from where Impress starts it, a preset by its corners).
  const unjoined = paint.join === 'none';
  const pieced: ElementPaint['path'] | null =
    paint.path && (paint.markers || unjoined)
      ? paint.path
      : unjoined && (start || polygon || paint.outline === 'rect')
        ? {
            d:
              start ??
              (polygon
                ? `M${polygon.map(([px, py]) => `${px} ${py}`).join('L')}Z`
                : 'M0 0L1 0L1 1L0 1Z'),
            viewBox: [0, 0, 1, 1],
            closed: true,
          }
        : null;
  return (
    <svg
      aria-hidden
      data-compose-outline={paint.outline}
      // A path in a box of no height or width (a rule, `svg:height` 0.001 cm): Chrome paints
      // nothing in a viewport under a pixel – kept a pixel, its line drawn.
      style={paint.path ? { ...box, minWidth: 1, minHeight: 1 } : box}
    >
      {paint.outline === 'ellipse' ? (
        <ellipse cx="50%" cy="50%" rx="50%" ry="50%" style={shape} />
      ) : pieced && size ? (
        <PointsPath
          path={pieced}
          markers={paint.markers}
          unjoined={paint.join === 'none'}
          size={size}
          shape={shape}
        />
      ) : paint.path ? (
        // Its own outline over its view box, stretched to the box – the line keeps its width.
        <svg
          viewBox={paint.path.viewBox.join(' ')}
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          overflow="visible"
        >
          {paint.path.parts ? (
            // A custom shape's parts one after another, each with or without its area and line.
            paint.path.parts.map((part, i) => (
              <path
                key={i}
                d={part.d}
                vectorEffect="non-scaling-stroke"
                style={{
                  ...shape,
                  ...(!part.fill && { fill: 'none' }),
                  ...(!part.stroke && { stroke: 'none' }),
                  fillRule: FILL_RULE,
                }}
              />
            ))
          ) : (
            <path
              d={paint.path.d}
              vectorEffect="non-scaling-stroke"
              style={{
                ...shape,
                ...(!paint.path.closed && { fill: 'none' }),
                fillRule: FILL_RULE,
              }}
            />
          )}
        </svg>
      ) : start ? (
        <svg
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          overflow="visible"
        >
          <path d={start} vectorEffect="non-scaling-stroke" style={shape} />
        </svg>
      ) : polygon ? (
        // Its corners as shares of the box, the box's own size by the viewBox – the line kept
        // its width however the box is stretched.
        <svg
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          overflow="visible"
        >
          <polygon
            points={polygon.map(([px, py]) => `${px},${py}`).join(' ')}
            vectorEffect="non-scaling-stroke"
            style={shape}
          />
        </svg>
      ) : (
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          style={{ ...shape, rx: u(paint.radius), ry: u(paint.radius) } as CSSProperties}
        />
      )}
    </svg>
  );
}

/** A picture over its frame, stretched to it – mirrored as it is. */
function PictureView({
  element,
  src,
  behindSrc,
  pageAspect,
  pageWidthPt,
  paint,
}: {
  element: EditableElement;
  src: string;
  behindSrc?: string;
  pageAspect: number;
  pageWidthPt?: number;
  paint?: ElementPaint;
}) {
  // What Impress draws under it in its frame (`paint.behind`): a colour or a picture stretched
  // over the frame, see-through by its own share – never mirrored with the picture. A picture as
  // an `<img>`: what waits for pictures (the server's capture, printing) waits for it too.
  const behind = paint?.behind;
  // See-through along a transparency gradient too (`paint.fade`): only what lies under it.
  const { w, h } = element.bbox;
  const seen: CSSProperties = {
    ...(behind?.opacity !== undefined && { opacity: behind.opacity }),
    ...maskLayers([paint?.fade && fadeMaskImage(paint.fade, h > 0 ? (w * pageAspect) / h : 1)]),
  };
  // A gradient, a hatch, tiles, or a picture under a turned frame (laid upright over its bounds):
  // drawn as a box's area is.
  const asArea =
    behind &&
    (behind.gradient || behind.hatch || behind.tile || (behind.picture && turned(element.rotation)));
  const under = asArea ? (
    <BehindArea
      element={element}
      behind={behind}
      fade={paint?.fade}
      src={behindSrc}
      pageAspect={pageAspect}
      pageWidthPt={pageWidthPt}
    />
  ) : behind?.color ? (
    <div
      aria-hidden
      data-compose-behind
      style={{ ...boxStyle(element), background: behind.color, ...seen }}
    />
  ) : behind?.picture && behindSrc ? (
    <img
      aria-hidden
      data-compose-behind
      src={behindSrc}
      alt=""
      draggable={false}
      style={{ ...boxStyle(element), objectFit: 'fill', ...seen }}
    />
  ) : null;
  const drawn = <PictureOnly element={element} src={src} pageAspect={pageAspect} paint={paint} />;
  return under ? (
    <>
      {under}
      {drawn}
    </>
  ) : (
    drawn
  );
}

/**
 * What lies under a picture in its frame (`paint.behind`) as a box's area over the frame
 * (`OutlineView`): its gradient, hatch or picture tiled or stretched – turned with it, laid upright
 * over its bounds as Impress lays them – see-through flat or along a transparency gradient.
 */
function BehindArea({
  element,
  behind,
  fade,
  src,
  pageAspect,
  pageWidthPt,
}: {
  element: EditableElement;
  behind: NonNullable<ElementPaint['behind']>;
  fade: ElementPaint['fade'];
  src?: string;
  pageAspect: number;
  pageWidthPt?: number;
}) {
  const area: ElementPaint = {
    outline: 'rect',
    radius: 0,
    ...(behind.gradient && { gradient: true }),
    ...(behind.hatch && { hatch: behind.hatch }),
    ...(behind.picture && { fillPicture: behind.tile ? { tile: behind.tile } : {} }),
    ...(fade && { fade }),
    ...(behind.opacity !== undefined && { fillOpacity: behind.opacity }),
  };
  const look: ElementLook = {
    fill: null,
    fills: behind.gradient ? [behind.gradient] : [],
    fillAspect: null,
    stroke: null,
    effects: NO_EFFECTS,
  };
  return (
    <OutlineView
      element={{ ...element, flip: null, look }}
      live={{ fill: null, stroke: null }}
      paint={area}
      pageAspect={pageAspect}
      pageWidthPt={pageWidthPt}
      src={behind.picture ? src : undefined}
    />
  );
}

/** The picture alone over its frame (`PictureView` without what lies under it). */
function PictureOnly({
  element,
  src,
  pageAspect,
  paint,
}: {
  element: EditableElement;
  src: string;
  pageAspect: number;
  paint?: ElementPaint;
}) {
  const style: CSSProperties = {
    ...boxStyle(element),
    ...(paint?.pictureOpacity !== undefined && { opacity: paint.pictureOpacity }),
  };
  const adjust = paint?.adjust && adjustFilter(paint.adjust);
  const mirror = element.flip?.x ? 'scaleX(-1)' : '';
  const transform = [style.transform, mirror].filter(Boolean).join(' ');
  const { w, h } = element.bbox;
  // Filled, the part it shows (`shownCrop`, as the file's `fo:clip`; another file's cut as it
  // says, `paint.crop`): the whole picture placed so that part covers the frame, the rest cut off
  // by it.
  const crop =
    paint?.crop ??
    (element.picture ? shownCrop(element.picture, h > 0 ? (w * pageAspect) / h : 1) : null);
  const whole = !crop || (crop.w >= 1 && crop.h >= 1);
  const picture: CSSProperties = {
    display: 'block',
    maxWidth: 'none',
    objectFit: 'fill',
    imageOrientation: 'none',
  };
  if (adjust) picture.filter = `url(#${adjust.id})`;
  if (whole) {
    return (
      <>
        {adjust?.svg}
        <img
          aria-hidden
          data-compose-outline="picture"
          src={src}
          alt=""
          draggable={false}
          style={{ ...style, ...(transform ? { transform } : {}), ...picture }}
        />
      </>
    );
  }
  return (
    <div
      aria-hidden
      data-compose-outline="picture"
      style={{ ...style, ...(transform ? { transform } : {}), overflow: 'hidden' }}
    >
      {adjust?.svg}
      <img
        src={src}
        alt=""
        draggable={false}
        style={{
          ...picture,
          position: 'absolute',
          left: `${(-crop.x / crop.w) * 100}%`,
          top: `${(-crop.y / crop.h) * 100}%`,
          width: `${100 / crop.w}%`,
          height: `${100 / crop.h}%`,
        }}
      />
    </div>
  );
}

/**
 * A picture's colours as Impress adjusts them (`ElementPaint.adjust`, its
 * `BColorModifier_RGBLuminanceContrast` then `BColorModifier_gamma`): an SVG filter of a table
 * per channel, named by its values – the same adjustment, the same filter wherever it is drawn.
 */
function adjustFilter(adjust: NonNullable<ElementPaint['adjust']>) {
  const { luminance, contrast, gamma } = adjust;
  const slope = contrast >= 0 ? 128 / (128 - contrast * 127) : (128 + contrast * 127) / 128;
  const offset = luminance + (128 - slope * 128) / 255;
  const table = (own: number) =>
    Array.from({ length: 256 }, (_, i) => {
      const linear = Math.min(1, Math.max(0, (i / 255) * slope + own + offset));
      return Number((gamma === 1 ? linear : linear ** (1 / gamma)).toFixed(4));
    }).join(' ');
  const id = `lo-adjust-${[luminance, contrast, adjust.red, adjust.green, adjust.blue, gamma]
    .map((value) => Math.round(value * 1000))
    .join('_')
    .replace(/-/g, 'm')}`;
  return {
    id,
    svg: (
      <svg aria-hidden width={0} height={0} style={{ position: 'absolute' }}>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="table" tableValues={table(adjust.red)} />
            <feFuncG type="table" tableValues={table(adjust.green)} />
            <feFuncB type="table" tableValues={table(adjust.blue)} />
          </feComponentTransfer>
        </filter>
      </svg>
    ),
  };
}

/** A head's length over its width: Impress's „Arrow“ (`svg:viewBox` 0 0 20 30). */
const HEAD_LENGTH = 1.5;
/** How much earlier, in line widths, Impress's dashes begin after a head at the start. */
const DASH_LEAD = 0.22;

/**
 * A line from end to end of its box as it runs (`lineEnds`), over the whole slide in points – its
 * heads Impress's „Arrow“, the tip at the end, the line stopping at the head's base (as
 * Impress draws it, `live-parity --compose`).
 */
function LineView({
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
  const stroke = element.look?.stroke;
  if (!stroke) return null;
  const height = pageWidthPt / pageAspect;
  const ends = lineEnds(element.bbox, element.flip);
  const from = { x: ends.from.x * pageWidthPt, y: ends.from.y * height };
  const to = { x: ends.to.x * pageWidthPt, y: ends.to.y * height };
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const [dx, dy] = length > 0 ? [(to.x - from.x) / length, (to.y - from.y) / length] : [1, 0];
  const heads = element.line?.heads ?? 'none';
  const head = arrowHeadWidth(stroke.width);
  const reach = head * HEAD_LENGTH;
  // The heads' triangles, each pointing out of its end; the line between their bases.
  const triangle = (tip: { x: number; y: number }, sx: number, sy: number) => {
    const base = { x: tip.x - sx * reach, y: tip.y - sy * reach };
    const [nx, ny] = [-sy * (head / 2), sx * (head / 2)];
    return `${tip.x},${tip.y} ${base.x + nx},${base.y + ny} ${base.x - nx},${base.y - ny}`;
  };
  const atStart = hasHead(heads, false);
  const atEnd = hasHead(heads, true);
  const cut = (atStart ? reach : 0) + (atEnd ? reach : 0);
  const start = atStart ? { x: from.x + dx * reach, y: from.y + dy * reach } : from;
  const end = atEnd ? { x: to.x - dx * reach, y: to.y - dy * reach } : to;
  // The file's own ends instead (`markers`): the line cut back as Impress cuts it.
  const marked = paint.markers ? withMarkers([from, to], paint.markers) : null;
  const [part, gap] = stroke.dash === 'dash' ? [4, 2] : stroke.dash === 'dot' ? [1, 1] : [0, 0];
  // A hairline (0) is one pixel, however the slide is scaled.
  const hair = stroke.width <= 0;
  // The file's own dashes (in points; on a hairline, stroked in the screen's pixels, of the
  // slide's points) – else the editor's, in line widths.
  const dashArray = paint.dashes
    ? hair
      ? paint.dashes.map(u).join(' ')
      : paint.dashes.join(' ')
    : part && !hair
      ? `${part * stroke.width} ${gap * stroke.width}`
      : undefined;
  // Its shadow along the slide's axes, turned back into the text's turned box (`letterShadow`).
  const angle = Math.atan2(dy, dx);
  const shadow = element.look?.effects.shadow ?? null;
  const textShadow = shadow && {
    ...shadow,
    x: shadow.x * Math.cos(angle) + shadow.y * Math.sin(angle),
    y: -shadow.x * Math.sin(angle) + shadow.y * Math.cos(angle),
  };
  // Its text in a box as long as it, turned with it round the middle of the box's top edge –
  // on the line's middle, lifted off it by its paddings across (`lineText`; Impress's letters
  // within 2 pt of these, measured on a 14 pt text across and upright).
  const text = paint.lineText;
  const lift = text ? text.padding.top + text.padding.bottom : 0;
  const middle = { x: (from.x + to.x) / 2 + lift * dy, y: (from.y + to.y) / 2 - lift * dx };
  const textBox = text && (
    <LiveElementView
      element={{
        ...element,
        bbox: {
          x: (middle.x - length / 2) / pageWidthPt,
          y: middle.y / height,
          w: length / pageWidthPt,
          h: 0,
        },
        rotation: (angle * 180) / Math.PI,
        flip: null,
        tilt: null,
        look: element.look && {
          ...element.look,
          effects: { ...element.look.effects, shadow: textShadow },
        },
      }}
      live={text}
      textOnly
      style={{ transformOrigin: '50% 0' }}
    />
  );
  // The line and its ends in one colour: drawn, and its shadow's silhouette.
  const figure = (color: string) =>
    marked ? (
      <>
        {marked.line && (
          <path
            d={pointsPath(marked.line)}
            fill="none"
            stroke={color}
            strokeWidth={hair ? 1 : stroke.width}
            vectorEffect={hair ? 'non-scaling-stroke' : undefined}
            style={{ strokeDasharray: dashArray }}
            strokeLinecap={paint.cap}
          />
        )}
        {marked.heads.map((head, i) => (
          <path
            key={i}
            d={head.marker.d}
            transform={head.transform}
            fill={color}
            fillRule="evenodd"
          />
        ))}
      </>
    ) : (
      <>
        {length > cut && (
          <line
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke={color}
            strokeWidth={hair ? 1 : stroke.width}
            vectorEffect={hair ? 'non-scaling-stroke' : undefined}
            style={{ strokeDasharray: dashArray }}
            // Under a head at its start Impress's dashes begin a little earlier (about a
            // fifth of the line's width, measured by `live-parity --compose`).
            strokeDashoffset={dashArray && atStart ? DASH_LEAD * stroke.width : undefined}
            strokeLinecap={paint.cap}
          />
        )}
        {atStart && <polygon points={triangle(from, -dx, -dy)} fill={color} />}
        {atEnd && <polygon points={triangle(to, dx, dy)} fill={color} />}
      </>
    );
  const svg = (shown: ReactNode, compose?: string) => (
    <svg
      aria-hidden
      data-compose-outline={compose}
      viewBox={`0 0 ${pageWidthPt} ${height}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      {shown}
    </svg>
  );
  // Impress casts a line's shadow as a shape's (`shadowPlace`): line and ends, opaque however
  // see-through the line is, moved along the slide and blurred.
  const drawn = (
    <>
      {shadow && (
        <div aria-hidden data-compose-shadow style={{ ...INSIDE, ...shadowPlace(shadow) }}>
          {svg(figure(shadow.color))}
        </div>
      )}
      {svg(<g opacity={paint.strokeOpacity}>{figure(stroke.color)}</g>, 'line')}
      {textBox}
    </>
  );
  // Tilted in depth: the line and its text tilted about its box's centre, as its picture is
  // (`bakeTilt`) – drawn across the slide, so tilted as a box over it (`tiltCss`).
  const { x, y, w, h } = element.bbox;
  return isTilted(element.tilt) ? (
    <div
      style={{
        ...INSIDE,
        ...tiltCss({ x: 0, y: 0, w: 1, h: 1 }, { x: x + w / 2, y: y + h / 2 }, element.tilt),
      }}
    >
      {drawn}
    </div>
  ) : (
    drawn
  );
}

const JUSTIFY_CELL = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;

type TableCellPaint = NonNullable<ElementPaint['table']>['rows'][number]['cells'][number];

/** Where each side of a cell runs, in shares of its box, and which way is out of it. */
const CELL_SIDES = {
  top: { at: ['0', '0', '100%', '0'], out: [0, -1] },
  right: { at: ['100%', '0', '100%', '100%'], out: [1, 0] },
  bottom: { at: ['0', '100%', '100%', '100%'], out: [0, 1] },
  left: { at: ['0', '0', '0', '100%'], out: [-1, 0] },
} as const;

/**
 * How Impress dashes a cell's line, in its widths: dashes 3.1 long 0.85 apart, dots 0.28 each
 * (measured at 1.5 pt, job r6).
 */
const CELL_DASHES = {
  dash: [3.1, 0.85],
  dot: [0.28, 0.28],
  // Dash and dot (and dot) as Impress draws them, its dots about as long as the line is wide (R9).
  dashDot: [3.1, 0.85, 0.85, 0.85],
  dashDotDot: [3.1, 0.85, 0.85, 0.85, 0.85, 0.85],
} as const;

/** A 3D line's darker half: the colour at 40 % (as Impress shades groove, ridge, inset, outset). */
const darker = (color: string) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round(Number.parseInt(color.slice(at, at + 2), 16) * 0.4)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/**
 * A cell's lines, centred on its edges as Impress draws them – over every cell's area, at
 * their own width (a CSS border would snap to whole pixels). Where two cells meet both draw: the
 * wider shows. Dashed, dotted or both along it; double as two lines, the outer one outside, one
 * of them darker where said (`shade`: groove, ridge, inset, outset).
 */
function CellLines({ border, area }: { border: TableCellPaint['border']; area: CSSProperties }) {
  const sides = (Object.keys(CELL_SIDES) as (keyof typeof CELL_SIDES)[]).filter(
    (side) => border[side],
  );
  if (sides.length === 0) return null;
  return (
    <svg
      aria-hidden
      width="100%"
      height="100%"
      // Placed on its cell's grid area, out of the flow: the rows' heights stay the text's.
      style={{
        ...area,
        position: 'absolute',
        inset: 0,
        overflow: 'visible',
        pointerEvents: 'none',
      }}
    >
      {sides.map((side) => {
        const { at, out } = CELL_SIDES[side];
        const [x1, y1, x2, y2] = at;
        const line = border[side]!;
        const pattern = line.dash ? CELL_DASHES[line.dash] : null;
        // Double: the outer line half the whole width out, the inner one half in.
        const parts = line.double
          ? [
              { width: line.double[2], shift: (line.width - line.double[2]) / 2 },
              { width: line.double[0], shift: -(line.width - line.double[0]) / 2 },
            ]
          : [{ width: line.width, shift: 0 }];
        // A 3D style's darker line (`shade`): the outer or the inner.
        const dark = line.shade === 'outer' ? 0 : line.shade === 'inner' ? 1 : -1;
        return parts.map((part, at) => (
          <line
            key={`${side}${at}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={at === dark ? darker(line.color) : line.color}
            strokeLinecap={pattern ? 'butt' : 'square'}
            style={{
              strokeWidth: u(part.width),
              ...(pattern && {
                strokeDasharray: pattern.map((share) => u(share * line.width)).join(' '),
              }),
              ...(part.shift && {
                transform: `translate(${u(out[0] * part.shift)}, ${u(out[1] * part.shift)})`,
              }),
            }}
          />
        ));
      })}
    </svg>
  );
}

/**
 * A cell's area other than one colour (`TableCell.area`): a gradient, a hatch, a picture of the
 * file, see-through and fading as said – under its text, over its colour.
 */
function CellArea({
  cell,
  w,
  h,
  pageWidthPt,
  pictureOf,
}: {
  cell: TableCellPaint;
  /** Its size in points, as its shares of the frame say. */
  w: number;
  h: number;
  pageWidthPt?: number;
  pictureOf?: (path: string) => string | undefined;
}) {
  const { area } = cell;
  if (!area && !cell.live.fill) return null;
  const picture = area?.picture && pictureOf?.(area.picture.picture);
  const background = area?.gradient
    ? gradientBackground(area.gradient, w / Math.max(h, 1e-6))
    : picture && area?.picture
      ? pictureBackground(picture, area.picture)
      : undefined;
  return (
    <div
      aria-hidden
      style={{
        ...INSIDE,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: area?.hatch?.background ?? cell.live.fill ?? undefined,
        ...(background && { background }),
        ...(area?.opacity !== undefined && { opacity: area.opacity }),
        ...(area?.fade && {
          maskImage: fadeMaskImage(area.fade, w / Math.max(h, 1e-6)),
          maskSize: '100% 100%',
        }),
      }}
    >
      {area?.hatch && pageWidthPt && (
        <HatchLines hatch={area.hatch} w={w} h={h} pageWidthPt={pageWidthPt} />
      )}
      {picture && area?.picture?.tile?.offset && (
        <PictureTiles src={picture} tile={area.picture.tile} w={w} h={h} />
      )}
    </div>
  );
}

/** The address of a cell's picture (`TableCell.area`), if it has one. */
const cellPicture = (cell: TableCellPaint, pictureOf?: (path: string) => string | undefined) =>
  cell.area?.picture && pictureOf?.(cell.area.picture.picture);

/**
 * A table as Impress lays it out (`paint.table`): its columns over the box's width (no narrower
 * than `minWidths`: then running out of it), each row at least its share of the box's height –
 * higher when its text needs it – each cell's area, line per side (between two cells the wider
 * shows, as both collapse into one) and text, turned a quarter where said. Turned, slanted and
 * tilted with its frame.
 */
function TableView({
  element,
  table,
  skew,
  pageWidthPt,
  pageAspect,
  pictureOf,
  typingCell,
}: {
  element: EditableElement;
  table: NonNullable<ElementPaint['table']>;
  skew?: number;
  pageWidthPt?: number;
  pageAspect: number;
  pictureOf?: (path: string) => string | undefined;
  /** The cell typed in on the edit layer: its text laid out here unseen. */
  typingCell?: string;
}) {
  const { x, y, w, h } = element.bbox;
  const transform = [elementTransform(element.rotation, element.tilt), skew && `skewX(${skew}deg)`]
    .filter(Boolean)
    .join(' ');
  const cells = table.rows.flatMap((one, row) => one.cells.map((cell) => ({ cell, row })));
  const sum = (shares: readonly number[], from: number, count: number) =>
    shares.slice(from, from + count).reduce((a, b) => a + b, 0);
  const rowShares = table.rows.map((row) => row.height);
  const widthPt = (pageWidthPt ?? 960) * w;
  const heightPt = ((pageWidthPt ?? 960) / pageAspect) * h;
  return (
    <div
      data-live-element={element.id}
      data-live-table=""
      style={{
        position: 'absolute',
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: `${w * 100}%`,
        ...(transform ? { transform } : {}),
      }}
    >
      <div
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: table.columns
            .map((share, at) =>
              table.minWidths
                ? `minmax(${u(table.minWidths[at] ?? 0)}, ${share * 100}fr)`
                : `${share * 100}%`,
            )
            .join(' '),
          // The frame's height by the rows' shares; a row its text makes higher takes it from the
          // others by theirs (Impress keeps the frame), the table higher only once none can give.
          height: `calc(${h} * var(--page-h))`,
          // (As hundreds: flex factors summing under 1 leave space over.)
          gridTemplateRows: table.rows.map((row) => `${row.height * 100}fr`).join(' '),
        }}
      >
        {cells.map(({ cell, row }) => (
          <div
            key={`${row}:${cell.col}`}
            data-cell={cell.id}
            style={{
              gridColumn: `${cell.col + 1} / span ${cell.cols}`,
              gridRow: `${row + 1} / span ${cell.rows}`,
              position: 'relative',
              minWidth: 0,
              display: 'flex',
              // Turned: its lines across the cell, from its left (top), middle or right (bottom).
              flexDirection: cell.rotate ? 'row' : 'column',
              justifyContent: JUSTIFY_CELL[cell.live.verticalAlign],
              boxSizing: 'border-box',
              padding: `${u(cell.live.padding.top)} ${u(cell.live.padding.right)} ${u(cell.live.padding.bottom)} ${u(cell.live.padding.left)}`,
            }}
          >
            <CellArea
              cell={cell}
              w={sum(table.columns, cell.col, cell.cols) * widthPt}
              h={sum(rowShares, row, cell.rows) * heightPt}
              pageWidthPt={pageWidthPt}
              pictureOf={pictureOf}
            />
            {cell.rotate ? (
              // Read upwards (90) or downwards (270), as long as it runs: its row grows to it.
              <div
                style={{
                  position: 'relative',
                  writingMode: 'vertical-rl',
                  minHeight: 'max-content',
                  ...(cell.rotate === 90 && { transform: 'rotate(180deg)' }),
                }}
              >
                <CellText live={cell.live} picture={cellPicture(cell, pictureOf)} />
              </div>
            ) : (
              <div
                style={{
                  position: 'relative',
                  ...(typingCell !== undefined &&
                    cell.id === typingCell && { visibility: 'hidden' }),
                }}
              >
                <CellText live={cell.live} picture={cellPicture(cell, pictureOf)} />
              </div>
            )}
          </div>
        ))}
        {/* Over every cell's area: the lines, each centred on its cell's edge. */}
        {cells.map(({ cell, row }) => (
          <CellLines
            key={`${row}:${cell.col}:lines`}
            border={cell.border}
            area={{
              gridColumn: `${cell.col + 1} / span ${cell.cols}`,
              gridRow: `${row + 1} / span ${cell.rows}`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** Read out, never seen: an element's alternative text over its drawing. */
const ALT_TEXT: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

/**
 * One element drawn by the browser: `element` where it shows now (dragged, its box as dragged).
 * `typing`: its text is typed on the edit layer – laid out here unseen, its shape still drawn.
 * `src`: a picture's address (`paint.outline` 'picture'). Its alternative text (`element.alt`,
 * the file's `svg:title` and `svg:desc`) is read out with it.
 */
export function ElementView(props: Parameters<typeof ElementDrawn>[0]) {
  // A painted text's picture bullets are the file's pictures (`PictureAddress`).
  const drawn = (
    <PictureAddress value={props.pictureOf}>
      <ElementDrawn {...props} />
    </PictureAddress>
  );
  const { alt } = props.element;
  return alt ? (
    <>
      {drawn}
      <span style={ALT_TEXT}>{alt}</span>
    </>
  ) : (
    drawn
  );
}

function ElementDrawn({
  element,
  live,
  paint,
  src,
  behindSrc,
  typing = false,
  pageAspect = 16 / 9,
  pageWidthPt,
  textRef,
  pictureOf,
}: {
  element: EditableElement;
  live: LiveElement | null;
  paint: ElementPaint;
  src?: string;
  /** The address of a picture of the file a table's cells are filled with (`TableCell.area`). */
  pictureOf?: (path: string) => string | undefined;
  /** The picture under a picture in its frame (`behindPictureOf`). */
  behindSrc?: string;
  /** Typed in on the edit layer; a table: the id of the cell typed in (its text unseen here). */
  typing?: boolean | string;
  /** The slide's width over its height: a gradient out from a centre is sized by the box. */
  pageAspect?: number;
  /** The slide's width in points: a line is drawn in them. */
  pageWidthPt?: number;
  /** Its text's box, as laid out (a box growing with its text is measured by it). */
  textRef?: Ref<HTMLDivElement>;
}) {
  // Slanted: laid out over its upright bounds, as Impress draws it (`unslanted`) – its text in
  // its own box, slanted with it (`boxCss`).
  const own = { ...element, paint };
  const slanted = unslanted(element, paint, pageWidthPt, pageAspect);
  if (slanted) ({ element, paint } = slanted);
  // Text the editor cannot type drawn as near to Impress as it comes, never typed.
  live ??= paint.text ?? null;
  if (paint.outline === 'picture')
    return src ? (
      <PictureView
        element={element}
        src={src}
        behindSrc={behindSrc}
        pageAspect={pageAspect}
        pageWidthPt={pageWidthPt}
        paint={paint}
      />
    ) : null;
  if (paint.outline === 'table')
    return paint.table ? (
      <TableView
        element={element}
        table={paint.table}
        skew={paint.skew}
        pageWidthPt={pageWidthPt}
        pageAspect={pageAspect}
        pictureOf={pictureOf}
        typingCell={typeof typing === 'string' ? typing : undefined}
      />
    ) : null;
  if (paint.outline === 'object')
    return paint.object ? (
      <ObjectView object={paint.object} src={src} style={boxStyle(element)} id={element.id} />
    ) : null;
  if (paint.outline === 'line')
    return pageWidthPt ? (
      <LineView element={element} paint={paint} pageWidthPt={pageWidthPt} pageAspect={pageAspect} />
    ) : null;
  if (paint.outline === 'measure')
    return pageWidthPt ? (
      <MeasureView
        element={element}
        paint={paint}
        pageWidthPt={pageWidthPt}
        pageAspect={pageAspect}
      />
    ) : null;
  if (paint.outline === 'fontwork') {
    // Grown with its text: as high as Impress makes it, from its top.
    const grow = paint.fontwork?.grow;
    if (grow) element = { ...element, bbox: { ...element.bbox, h: element.bbox.h * grow } };
    return pageWidthPt ? (
      <FontworkView
        element={element}
        paint={paint}
        pageWidthPt={pageWidthPt}
        pageAspect={pageAspect}
        style={boxStyle(element)}
        src={src}
      />
    ) : null;
  }
  // A shape without text to type (a path, polygon, ellipse, an empty custom shape): its look's
  // area and line alone – a connector's text over it in its box (`lineText`). A connector as
  // Impress draws it: with its shadow, no glow nor soft edge (probed R10, as on a line).
  if (element.connector && element.look)
    element = {
      ...element,
      look: { ...element.look, effects: { ...element.look.effects, glow: null, blur: null } },
    };
  if (!live)
    return element.look ? (
      <>
        <OutlineView
          element={element}
          live={element.look}
          paint={paint}
          pageAspect={pageAspect}
          pageWidthPt={pageWidthPt}
          src={src}
        />
        {paint.lineText && <LiveElementView element={element} live={paint.lineText} textOnly />}
      </>
    ) : null;
  const unseen = typing ? <UnseenText live={live} /> : undefined;
  // A box growing with its text is as high as the text lays out (`LiveElementView`), an empty
  // placeholder drawn as the live editor draws it; any other outline exactly on its box – its
  // padding never makes it higher (a thin bar), an empty line grows it not.
  if ((live.autoGrow && holdsText(live)) || live.placeholder) {
    if (paint.outline === 'rect' && paint.radius === 0) {
      // Dashes, a gradient, a picture, effects or frosted glass: drawn as on any box, under its
      // letters in the box they lay out (its share of the slide and of a point as the element's).
      const effects = element.look?.effects;
      const decorated =
        !!live.stroke?.dash ||
        !!paint.gradient ||
        !!paint.fillPicture ||
        !!paint.slideGround ||
        !!paint.layers ||
        !!paint.hatch ||
        !!paint.fade ||
        paint.strokeOpacity !== undefined ||
        paint.backdrop !== undefined ||
        !!(effects && (effects.shadow || effects.glow || effects.blur));
      const { w, h } = element.bbox;
      const under = decorated && w > 0 && h > 0 && (
        <OutlineView
          element={{ ...element, bbox: { x: 0, y: 0, w: 1, h: 1 }, rotation: 0, tilt: null }}
          live={live}
          paint={{ ...paint, skew: undefined }}
          pageAspect={(w * pageAspect) / h}
          pageWidthPt={pageWidthPt && w * pageWidthPt}
          src={src}
          turn={element.rotation}
        />
      );
      return (
        <LiveElementView
          ref={textRef}
          element={element}
          live={under ? { ...live, fill: null, stroke: null } : live}
          prompt="room"
          under={under || undefined}
        >
          {unseen}
        </LiveElementView>
      );
    }
  }
  // Any other outline growing with its text: as Impress grows a custom shape (`GrowingShape`).
  if (live.autoGrow && holdsText(live) && !live.placeholder)
    return (
      <GrowingShape
        element={element}
        live={live}
        paint={paint}
        pageAspect={pageAspect}
        pageWidthPt={pageWidthPt}
        src={src}
        textRef={textRef}
      >
        {unseen}
      </GrowingShape>
    );
  return (
    <>
      <OutlineView
        element={element}
        live={live}
        paint={paint}
        pageAspect={pageAspect}
        pageWidthPt={pageWidthPt}
        src={src}
      />
      {/* Its outline drawn above: the text alone (a placeholder's box line not again). */}
      <LiveElementView
        ref={textRef}
        element={slanted ? own : element}
        live={live.placeholder ? { ...live, placeholder: false } : live}
        prompt="room"
        textOnly
      >
        {unseen}
      </LiveElementView>
    </>
  );
}

/**
 * A box laid out by the browser, its content drawn for its width to its height as laid
 * (`aspect`, untransformed; `null` before it is measured – in static markup never).
 */
function MeasuredBox({
  ref,
  style,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  style: CSSProperties;
  children: (aspect: number | null) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  useImperativeHandle(ref, () => box.current!, []);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = () =>
      setAspect(node.offsetHeight > 0 ? node.offsetWidth / node.offsetHeight : null);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    return () => resize.disconnect();
  }, []);
  return (
    <div ref={box} style={style}>
      {children(aspect)}
    </div>
  );
}

/**
 * A drawn shape (not a plain box) growing with its text, as Impress grows a custom shape (probed
 * R7: ellipse, diamond, triangle, rounded box, hexagon): as high as its text area – a share of
 * its height (`textArea`) – needs for the text, lower than in the file too (`grownBox`), from
 * where its text is anchored. Laid out by the browser alone: the box laid is the text area, as
 * high as its text; the shape round it reaches its shares of the whole beyond it (its outline
 * stretched to that, its line with it). Without a text area of its own (a rounded box, a path) it
 * grows as a box does, never lower, its outline under its letters.
 */
function GrowingShape({
  element,
  live,
  paint,
  pageAspect,
  pageWidthPt,
  src,
  textRef,
  children,
}: {
  element: EditableElement;
  live: LiveElement;
  paint: ElementPaint;
  pageAspect: number;
  pageWidthPt?: number;
  src?: string;
  textRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  const { x, y, w, h } = element.bbox;
  const flip = element.flip ?? { x: false, y: false };
  // Upside down Impress turns the text half round (`boxCss`): the box turned so, the outline
  // mirrored back across.
  const upside = flip.y;
  // Drawn at the size it grew to (`MeasuredBox`) – else its line's ends, dashes, corners and soft
  // edge laid out for the file's would stretch with it; the file's before it is measured.
  const outline = (shown: EditableElement['flip'], grown: number | null) => (
    <OutlineView
      element={{
        ...element,
        bbox: { x: 0, y: 0, w: 1, h: 1 },
        rotation: 0,
        tilt: null,
        flip: shown,
      }}
      live={live}
      paint={{ ...paint, skew: undefined }}
      pageAspect={grown ?? (h > 0 ? (w * pageAspect) / h : pageAspect)}
      pageWidthPt={pageWidthPt && w * pageWidthPt}
      src={src}
      turn={element.rotation}
    />
  );
  const text = { ...live, fill: null, stroke: null };
  if (!live.textArea)
    return (
      <LiveElementView
        ref={textRef}
        element={element}
        live={text}
        prompt="room"
        under={
          <MeasuredBox style={{ position: 'absolute', inset: 0 }}>
            {(grown) => outline(flip, grown)}
          </MeasuredBox>
        }
      >
        {children}
      </LiveElementView>
    );
  const area = mirroredInset(live.textArea, upside ? { x: !flip.x, y: false } : flip);
  const across = 1 - area.left - area.right;
  const down = 1 - area.top - area.bottom;
  if (across <= 0 || down <= 0) return null;
  // The whole as high as its text area's share of it needs: k times the text's height.
  const k = 1 / down;
  const up = growsUpwards(live);
  const n = (value: number) => Number(value.toFixed(5));
  const box: EditableElement = {
    ...element,
    bbox: { x: x + area.left * w, y: y + h * up, w: across * w, h: 0 },
  };
  return (
    <LiveElementView
      element={box}
      live={{ ...text, textArea: undefined, autoGrow: true, verticalAlign: 'top' }}
      prompt="room"
      style={{
        // Moved by shares of its own height, the text's: its anchor's side where it stays.
        translate: `0 ${n((area.top - up) * k * 100)}%`,
        transformOrigin: `${n(((0.5 - area.left) / across) * 100)}% ${n((0.5 - area.top) * k * 100)}%`,
      }}
      under={
        <MeasuredBox
          ref={textRef}
          style={{
            position: 'absolute',
            left: `${n((-area.left / across) * 100)}%`,
            width: `${n(100 / across)}%`,
            top: `${n(-area.top * k * 100)}%`,
            height: `${n(k * 100)}%`,
          }}
        >
          {(grown) => outline(upside ? { x: !flip.x, y: false } : flip, grown)}
        </MeasuredBox>
      }
    >
      {children}
    </LiveElementView>
  );
}
