import {
  isFilePicture,
  isPresetPolygon,
  type ElementLook,
  type ElementPaint,
  type ElementTilt,
  type LiveElement,
} from '@slider/shared';
import { degrees, fadeLayer, gradientBands } from './fills';
import { clipOf, fittedInSlider, framePicture } from './image-fit';
import { readCornerRadius } from './corners';
import { graphicPropsOf, opaqueSharp, shadowCastTwice } from './live';
import { customShapeOutline } from './enhanced-geometry';
import { DRAWN_TAGS, pathOutlineOf } from './outline-path';
import type { Properties, StyleIndex } from './styles';
import { readParagraphs } from './text';
import { lengthToCm } from './units';
import { attr, childrenOf, firstChild, tagOf, type XmlNode } from './xml';

/*
 * Which elements the browser draws whole in Bearbeiten (the per-element editor, docs/do-not-break.md):
 * a strict whitelist, so what it draws is what LibreOffice draws – checked per element by
 * `live-parity --compose`. Anything not named here is LibreOffice's picture of it.
 */

const PT_PER_CM = 72 / 2.54;
/** The paths LibreOffice writes for its own presets – the preset drawn, nothing of its own. */
const PRESET_PATHS: Record<string, readonly string[]> = {
  rectangle: ['M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N'],
  ellipse: ['U 10800 10800 10800 10800 0 360 Z N', 'U 10800 10800 10800 10800 0 23592960 Z N'],
};

/** Its outline when the browser can draw it: a box (corners rounded) or an ellipse. */
function outlineOf(node: XmlNode, why?: PaintRefusal): ElementPaint | null {
  const tag = tagOf(node);
  if (tag === 'draw:frame')
    return firstChild(node, 'draw:text-box') ? { outline: 'rect', radius: 0 } : null;
  if (tag === 'draw:rect') {
    const radius = lengthToCm(attr(node, 'draw:corner-radius')) ?? 0;
    return { outline: 'rect', radius: radius * PT_PER_CM };
  }
  if (tag === 'draw:ellipse' || tag === 'draw:circle') {
    const kind = attr(node, 'draw:kind');
    if (!kind || kind === 'full') return { outline: 'ellipse', radius: 0 };
  }
  // A shape drawn from its own geometry (a path, polygon, polyline, an ellipse's arc, pie or cut).
  if (tag && DRAWN_TAGS.has(tag)) {
    const path = pathOutlineOf(node);
    return path && { outline: 'path', radius: 0, path };
  }
  if (tag !== 'draw:custom-shape') return null;
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  if (!geometry) return null;
  const type = attr(geometry, 'draw:type');
  // Letters along a path (Fontwork): drawn as LibreOffice does.
  if (attr(geometry, 'draw:text-path') === 'true') return null;
  const path = attr(geometry, 'draw:enhanced-path');
  // One of the presets a new box takes, as Slider writes it (its type alone, no path of its own).
  if (isPresetPolygon(type) && path === undefined) {
    const modifiers = (attr(geometry, 'draw:modifiers') ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number);
    if (!modifiers.every(Number.isFinite)) return null;
    return {
      outline: 'preset',
      radius: 0,
      preset: { type, ...(modifiers.length > 0 && { modifiers }) },
    };
  }
  if (type === 'rectangle' || type === 'ellipse') {
    if (path !== undefined && !PRESET_PATHS[type]?.includes(path.trim())) return null;
    return type === 'rectangle'
      ? { outline: 'rect', radius: 0 }
      : { outline: 'ellipse', radius: 0 };
  }
  if (type === 'round-rectangle') {
    const radius = readCornerRadius(node);
    return radius === undefined ? null : { outline: 'rect', radius };
  }
  // PowerPoint's rectangle as LibreOffice imports it: its path over the box's own size.
  if (type === 'ooxml-rect' && path?.trim() === OOXML_RECT_PATH) {
    const formulas = new Map(
      childrenOf(geometry)
        .filter((child) => tagOf(child) === 'draw:equation')
        .map((child) => [attr(child, 'draw:name'), attr(child, 'draw:formula')?.trim()]),
    );
    return formulas.get('f2') === 'logheight' && formulas.get('f3') === 'logwidth'
      ? { outline: 'rect', radius: 0 }
      : null;
  }
  // Its own geometry, worked out as LibreOffice does (`enhanced-geometry.ts`).
  if (path === undefined && attr(geometry, 'drawooo:enhanced-path') === undefined) return null;
  const outline = customShapeOutline(node, geometry);
  if (typeof outline === 'string') {
    if (why) why.reason = outline;
    return null;
  }
  return { outline: 'path', radius: 0, path: outline };
}

const OOXML_RECT_PATH = 'M 0 0 L ?f3 0 ?f3 ?f2 0 ?f2 Z N';

/**
 * Why the browser does not draw an element whole – filled by {@link paintOf},
 * {@link picturePaintOf} and `linePaintOf` when one is passed (`apps/web/scripts/census.ts`).
 */
export type PaintRefusal = { reason?: string };

/** `undefined`, noting why in `why` when asked. */
export function refuse(why: PaintRefusal | undefined, reason: string): undefined {
  if (why) why.reason = reason;
  return undefined;
}

/** Its shape as the census names it: the tag, a custom shape's type, Fontwork, an own path. */
export function shapeName(node: XmlNode): string {
  const tag = tagOf(node) ?? '?';
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  if (!geometry) {
    const kind = tag === 'draw:ellipse' ? attr(node, 'draw:kind') : undefined;
    return kind ? `${tag} ${kind}` : tag;
  }
  if (attr(geometry, 'draw:text-path') === 'true') return 'Fontwork';
  const type = attr(geometry, 'draw:type') ?? 'ohne Typ';
  return attr(geometry, 'draw:enhanced-path') !== undefined && !type.startsWith('ooxml-')
    ? `${type} (eigener Pfad)`
    : type;
}

/**
 * A whole ellipse or a rounded `draw:rect` dashed by the file (not the editor's dashes): drawn as
 * its path from where LibreOffice starts it, so the file's dashes (`strokeDashes`) fall where its
 * do – an ellipse from its bottom on round to the left (its unit circle), a rounded box from the
 * middle of its bottom on to the right (`createPolygonFromRect`); measured (`live-parity`, one
 * short and one long dash). Else the outline as it is.
 */
function laidFromStart(
  styles: StyleIndex,
  node: XmlNode,
  look: ElementLook,
  paint: ElementPaint | null,
): ElementPaint | null {
  const dash = look.stroke?.dash;
  if (!paint || !dash || sliderDash(styles, graphicPropsOf(styles, node)['draw:stroke-dash']))
    return paint;
  const tag = tagOf(node);
  if (paint.outline === 'ellipse' && (tag === 'draw:ellipse' || tag === 'draw:circle')) {
    const arc = (x: number, y: number) => `A0.5 0.5 0 0 1 ${x} ${y}`;
    const d = `M0.5 1${arc(0, 0.5)}${arc(0.5, 0)}${arc(1, 0.5)}${arc(0.5, 1)}Z`;
    return { outline: 'path', radius: 0, path: { d, viewBox: [0, 0, 1, 1], closed: true } };
  }
  const [w, h] = ['svg:width', 'svg:height'].map((key) =>
    Math.round((lengthToCm(attr(node, key)) ?? 0) * 1000),
  ) as [number, number];
  if (paint.outline !== 'rect' || paint.radius <= 0 || tag !== 'draw:rect' || !(w > 0 && h > 0))
    return paint;
  // In 1/100 mm over its box, the corners' arcs turning against the clock.
  const r = Math.min(Math.round((paint.radius / PT_PER_CM) * 1000), w / 2, h / 2);
  const corner = (x: number, y: number) => `A${r} ${r} 0 0 0 ${x} ${y}`;
  const d =
    `M${w / 2} ${h}L${w - r} ${h}${corner(w, h - r)}L${w} ${r}${corner(w - r, 0)}` +
    `L${r} 0${corner(0, r)}L0 ${h - r}${corner(r, h)}Z`;
  return { outline: 'path', radius: 0, path: { d, viewBox: [0, 0, w, h], closed: true } };
}

/** A custom shape mirrored one way only (left to right or upside down, not both). */
function mirroredOnce(node: XmlNode): boolean {
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  return (
    !!geometry &&
    (attr(geometry, 'draw:mirror-horizontal') === 'true') !==
      (attr(geometry, 'draw:mirror-vertical') === 'true')
  );
}

/**
 * Where LibreOffice shows a shape: it mirrors **after** turning (probed in all four states,
 * parallelogram and an uneven triangle), so one mirrored once stands at the negated turn round
 * the same centre (its upright box the same) – mirrored both ways it stands as turned. `frame`
 * turned back and marked `mirrorTurned` for {@link paintOf} only where nobody moves, turns or
 * selects it by its frame (`unmoved`: a master's part, a shape without a frame of its own); else
 * as it is (a slide's frame, selection and writes take the file's turn – LibreOffice's picture).
 */
export function mirrorTurned<F extends { rotation: number; skew?: number }>(
  node: XmlNode,
  frame: F | null,
  unmoved: boolean,
): (F & { mirrorTurned?: boolean }) | null {
  if (!frame || !unmoved || !frame.rotation || frame.skew || !mirroredOnce(node)) return frame;
  return { ...frame, rotation: 360 - frame.rotation, mirrorTurned: true };
}

/** Percent as a share (1 when not said). */
const share = (value: string | undefined) => {
  const percent = value === undefined ? NaN : Number.parseFloat(value);
  return Number.isFinite(percent) ? percent / 100 : 1;
};

/**
 * How the browser draws the element whole (`EditableElement.paint`), else `undefined`: its
 * outline a box or an ellipse, its area and line one colour each or none (solid, not
 * see-through), its text typed live or none – flat, not turned, mirrored or in depth, without
 * shadow, glow, soft edge, blur or a frosted backdrop.
 */
export function paintOf(
  styles: StyleIndex,
  node: XmlNode,
  typed: LiveElement | null,
  look: ElementLook | null,
  frame: { rotation: number; skew?: number; mirrorTurned?: boolean } | null,
  tilt: ElementTilt | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  // A drawn shape without text has nothing to type: drawn from its look alone.
  const live = typed ?? (look && lookOnly(node, look));
  if (!live || !look || !frame)
    return refuse(why, !frame ? 'ohne Rahmen' : !live ? 'Text nicht live' : 'ohne Aussehen');
  // Tilted in depth (`tilt`): the browser tilts it as its text (`elementTransform`, CSS 3D) – in
  // colours and lines only, nothing drawn over other bounds.
  if (
    tilt &&
    (look.effects.shadow ||
      look.effects.glow ||
      look.effects.blur ||
      look.effects.backdrop ||
      look.fills.some((layer) => layer.type !== 'solid'))
  )
    return refuse(why, 'gekippt (3D) mit Schatten, Effekt, Verlauf oder Bild');
  const outlineWhy: PaintRefusal = {};
  const paint = laidFromStart(styles, node, look, outlineOf(node, outlineWhy));
  if (!paint)
    return refuse(
      why,
      `Umriss: ${shapeName(node)}${outlineWhy.reason ? ` – ${outlineWhy.reason}` : ''}`,
    );
  // Mirrored with text: LibreOffice turns the text with it – only an empty one the browser draws.
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  const mirrored =
    !!geometry &&
    (attr(geometry, 'draw:mirror-horizontal') === 'true' ||
      attr(geometry, 'draw:mirror-vertical') === 'true');
  if (mirrored && holdsText(live)) return refuse(why, 'gespiegelt mit Text');
  // Mirrored once and turned: LibreOffice's turn is the other way (`mirrorTurned`) – drawn so
  // where the caller placed it there, else LibreOffice's (the frame's turn, selection and writes
  // would all flip). Mirrored both ways it stands as turned.
  if (mirroredOnce(node) && paint.outline === 'path' && frame.rotation && !frame.mirrorTurned)
    return refuse(why, 'gespiegelt und gedreht');
  // A mirrored shape's gradient LibreOffice lays as on the shape not mirrored (probed, `--sample`
  // „fades“): drawn so.
  // Only a box grows with its text: the browser's box follows it, an outline drawn apart would not.
  if (live.autoGrow && (paint.outline !== 'rect' || paint.radius > 0))
    return refuse(why, 'wächst mit Text, kein eckiges Rechteck');
  const { effects } = look;
  // A shadow the browser casts as LibreOffice does (`shadowPlace`): not under a box growing with
  // its text (its letters would cast it too).
  if (effects.shadow && shadowRefused(paint, live, look)) return refuse(why, 'Schatten');
  if (effects.blur) return refuse(why, 'Unschärfe');
  if (effects.glow) return refuse(why, 'Glühen');
  // Frosted glass: the browser blurs what lies under it (`backdrop-filter`) and lays the mark's
  // colour over that – the file's fill (the server's baked picture, for LibreOffice) not drawn.
  const frosted = effects.backdrop ? frostedLayer(look) : undefined;
  if (effects.backdrop && frosted === undefined)
    return refuse(why, 'Hintergrund-Unschärfe mit Verlauf, Bild oder mehreren Füllungen');
  if (effects.backdrop && effects.shadow) return refuse(why, 'Hintergrund-Unschärfe mit Schatten');
  // Its printed picture is cut to a box, an ellipse or a preset's corners (`TurnedGradient`).
  if (effects.backdrop && paint.outline === 'path')
    return refuse(why, 'Hintergrund-Unschärfe auf eigenem Pfad');
  if (look.fillAspect !== null && !effects.backdrop) return refuse(why, 'Bildfüllung');
  const props = graphicPropsOf(styles, node);
  // A turned shape's gradient or picture lies over its upright bounds, cut to the turned shape
  // (`TurnedGradient`).
  const gradient = !effects.backdrop && plainGradient(styles, props, look);
  if (look.fills.length > 1 && !effects.backdrop) return refuse(why, 'mehrere Füllungen');
  const pictureWhy: PaintRefusal = {};
  const picture = !effects.backdrop && pictureFillOf(props, look, frame, pictureWhy);
  const odd =
    !effects.backdrop &&
    look.fills.find((layer) => layer.type !== 'solid' && !gradient && !picture);
  if (odd)
    return refuse(
      why,
      odd.type === 'gradient'
        ? 'Verlauf (Sonderfall)'
        : `Füllung ${odd.type}${pictureWhy.reason ? ` – ${pictureWhy.reason}` : ''}`,
    );
  // A path's dashes as the file lays them, whichever they are; elsewhere the editor's only.
  const dashes =
    paint.outline === 'path' && live.stroke?.dash
      ? strokeDashes(styles, props['draw:stroke-dash'], live.stroke.width)
      : undefined;
  if (dashes === null) return refuse(why, 'Strichmuster unlesbar');
  // Along a curve too: LibreOffice lays them over its flattened curve, the browser over the curve
  // – the same dashes within a pixel (Candy 12, Grey Elegant 6: ≤ 1.96 %).
  // A hairline is one pixel however the slide is scaled: dashes of points do not fit it.
  if (dashes && live.stroke && live.stroke.width <= 0)
    return refuse(why, 'Strichmuster auf Haarlinie');
  if (live.stroke?.dash && !dashes && !sliderDash(styles, props['draw:stroke-dash']))
    return refuse(why, 'Strichmuster fremd');
  const ends = paint.outline === 'path' ? lineEndsOf(props) : {};
  if (!ends) return refuse(why, 'Linienecken ohne Verbindung');
  // Dashes the browser lays as LibreOffice does (`live-parity --compose`): not a star's many short
  // sides, a box's dots or a rounded box's – LibreOffice spaces those per side.
  if (
    live.stroke?.dash &&
    ((paint.outline === 'preset' && paint.preset?.type === 'star5') ||
      (paint.outline === 'rect' && (live.stroke.dash === 'dot' || paint.radius > 0)))
  )
    return refuse(why, 'Strichmuster auf Stern, Punkte oder runden Ecken');
  const shapeKind = tagOf(node) === 'draw:frame' ? 'none' : 'solid';
  const area = props['draw:fill'] ?? shapeKind;
  const hatch = !effects.backdrop && area === 'hatch' ? hatchOf(styles, props) : null;
  // One colour see-through along a transparency gradient: drawn as a gradient of that colour
  // (`fadeLayer`) – linear, radial or ellipsoid, as probed; with `draw:opacity` below 100 % beside
  // it LibreOffice draws that alone, flat (`--sample` „fades“).
  const flat = share(props['draw:opacity']) < 1;
  const see =
    area === 'solid' && !effects.backdrop && !flat
      ? styles.opacity(props['draw:opacity-name'])
      : undefined;
  const fade = see && live.fill ? fadeLayer(live.fill.toLowerCase(), see) : null;
  // An axial one LibreOffice lays otherwise (not worked out); casting a shadow: not measured.
  // Mirrored, LibreOffice lays it as on the shape not mirrored (probed).
  if (fade && (fade.kind === 'axial' || fade.kind === 'square' || fade.kind === 'rectangular'))
    return refuse(why, `Transparenzverlauf ${fade.kind}`);
  if (fade && effects.shadow) return refuse(why, 'Transparenzverlauf mit Schatten');
  if (
    !effects.backdrop &&
    !['none', 'solid'].includes(area) &&
    !(area === 'gradient' && gradient) &&
    !(area === 'bitmap' && picture) &&
  // Cast twice, see-through or soft: two shadows (`shadowCastTwice`).
  if (effects.shadow && !opaqueSharp(effects.shadow) && shadowCastTwice(styles, node))
    return refuse(why, 'Schatten doppelt');
    !hatch
  )
    return refuse(why, area === 'gradient' ? 'Verlauf (Sonderfall)' : `Füllart ${area}`);
  // Its shadow over a background: the outline's (Vivid's twice as far, `readLook`); of its lines
  // alone LibreOffice's.
  if (hatch && effects.shadow && !hatch.background) return refuse(why, 'Schraffur mit Schatten');
  const line = props['draw:stroke'] ?? shapeKind;
  if (!['none', 'solid'].includes(line) && !(line === 'dash' && live.stroke?.dash))
    return refuse(why, `Linienart ${line}`);
  const extra =
    props['loext:fill-use-slide-background'] === 'true'
      ? 'Folienhintergrund als Füllung'
      : (lengthToCm(props['loext:softedge-radius']) ?? 0) > 0
        ? 'weiche Kante'
        : (lengthToCm(props['loext:glow-radius']) ?? 0) > 0
          ? 'Glühen'
          : props['draw:opacity-name'] && !fade && !(area === 'solid' && flat)
            ? 'Transparenzverlauf'
            : null;
  if (extra) return refuse(why, extra);
  // Slanted (`drawnFrameOf`): a path's or polygon's area and line in one colour each, nothing
  // laid over its bounds (a gradient, a shadow) or along its line (dashes, ends) – not measured.
  const skew = frame.skew ?? 0;
  if (
    skew &&
    (paint.outline !== 'path' ||
      gradient ||
      picture ||
      hatch ||
      fade ||
      effects.shadow ||
      live.stroke?.dash ||
      paintMarkersOf(styles, props) !== undefined)
  )
    return refuse(why, 'schief mit Verlauf, Schatten, Strichen oder Enden');
  // Line ends on an open path as LibreOffice plants them (`withMarkers`); a closed outline takes
  // none.
  const markers = paint.outline === 'path' ? paintMarkersOf(styles, props) : undefined;
  if (markers === null || (markers && paint.path?.parts)) return refuse(why, 'Linienenden');
  // Its area and line as `live` has them: a fill or line LibreOffice draws but `live` misses
  // would go unseen.
  if (!effects.backdrop && (props['draw:fill'] ?? shapeKind) === 'solid' && !live.fill)
    return refuse(why, 'Füllung, die live fehlt');
  if (line !== 'none' && !live.stroke) return refuse(why, 'Linie, die live fehlt');
  const fillOpacity = frosted ? frosted.opacity : fade ? 1 : share(props['draw:opacity']);
  const strokeOpacity = share(props['svg:stroke-opacity']);
  // A box growing with its text (or an empty placeholder) is drawn as the live editor draws it
  // (`LiveElementView`): solid lines, colours see-through or not (`fillOpacity`, `boxCss`).
  const growing = (live.autoGrow && holdsText(live)) || live.placeholder;
  if (
    growing &&
    paint.outline === 'rect' &&
    paint.radius === 0 &&
    (live.stroke?.dash || strokeOpacity < 1 || gradient || picture || hatch || fade)
  )
    return refuse(
      why,
      'wachsende Box mit Strichmuster, Linien-Transparenz, Verlauf oder Schraffur',
    );
  // A growing box is drawn by the live editor's view, which blurs nothing.
  if (effects.backdrop && growing) return refuse(why, 'Hintergrund-Unschärfe, wachsende Box');
  // The picture the server baked for LibreOffice, stretched over the box: a printed page shows it.
  const baked =
    effects.backdrop && area === 'bitmap' && props['style:repeat'] === 'stretch'
      ? attr(styles.fillImage(props['draw:fill-image-name']) ?? {}, 'xlink:href')
      : undefined;
  const backdropPicture =
    baked && baked.startsWith('Pictures/') && isFilePicture(baked) && !/\.svg$/i.test(baked)
      ? baked
      : undefined;
  return {
    outline: paint.outline,
    radius: Math.round(paint.radius * 100) / 100,
    ...(paint.preset && { preset: paint.preset }),
    ...(paint.path && { path: paint.path }),
    ...(skew && { skew }),
    ...ends,
    ...(dashes && { dashes }),
    ...(fillOpacity < 1 && { fillOpacity }),
    ...(strokeOpacity < 1 && { strokeOpacity }),
    ...(gradient && { gradient: true }),
    ...(hatch && { hatch }),
    ...(fade && { fade }),
    ...(effects.backdrop && { backdrop: effects.backdrop }),
    ...(backdropPicture && { backdropPicture }),
    ...(picture && { fillPicture: picture }),
    ...(markers && { markers }),
  };
}

/**
 * A hatch the browser draws as LibreOffice does (`paint.hatch`): one of the file's, its lines
 * however fine (LibreOffice draws them at their distance, probed down to 0.02 cm). `null`: a fill
 * naming none or an unreadable one – LibreOffice falls back to a default hatch then.
 */
function hatchOf(styles: StyleIndex, props: Properties): NonNullable<ElementPaint['hatch']> | null {
  const hatch = styles.hatch(props['draw:fill-hatch-name']);
  const distance = lengthToCm(attr(hatch ?? {}, 'draw:distance'));
  const style = attr(hatch ?? {}, 'draw:style') ?? 'single';
  if (!hatch || !distance || distance <= 0) return null;
  if (style !== 'single' && style !== 'double' && style !== 'triple') return null;
  const angle = degrees(attr(hatch, 'draw:rotation')) % 360;
  return {
    color: (attr(hatch, 'draw:color') ?? '#000000').toLowerCase(),
    distance: Math.round(distance * PT_PER_CM * 1000) / 1000,
    angle,
    style,
    ...(props['draw:fill-hatch-solid'] === 'true' && {
      background: (props['draw:fill-color'] ?? '#729fcf').toLowerCase(),
    }),
  };
}

/**
 * The colour frosted glass lays over what it blurs: its one visible solid layer, `null` for none,
 * `undefined` when its layers are more (a gradient, a picture, several).
 */
function frostedLayer(look: ElementLook): { color: string; opacity: number } | null | undefined {
  const shown = look.fills.filter((layer) => layer.visible && layer.opacity > 0);
  if (shown.length === 0) return null;
  const [layer] = shown;
  return shown.length === 1 && layer?.type === 'solid'
    ? { color: layer.color, opacity: layer.opacity }
    : undefined;
}

/** Where LibreOffice lays a picture's tiles from (`draw:fill-image-ref-point`): CSS's share. */
const REF_POINTS: Record<string, readonly [number, number]> = {
  'top-left': [0, 0],
  top: [0.5, 0],
  'top-right': [1, 0],
  left: [0, 0.5],
  center: [0.5, 0.5],
  right: [1, 0.5],
  'bottom-left': [0, 1],
  bottom: [0.5, 1],
  'bottom-right': [1, 1],
};

/**
 * A picture fill the browser draws as LibreOffice does (`paint.fillPicture`): the file's one
 * picture, stretched over the box or tiled at a size of the file's from its reference point
 * (LibreOffice's default the middle) – not turned or slanted with it, not left alone
 * once (`no-repeat`), its rows not shifted. `null` with the reason why not.
 */
function pictureFillOf(
  props: Properties,
  look: ElementLook,
  frame: { rotation: number; skew?: number },
  why: PaintRefusal,
): ElementPaint['fillPicture'] | null {
  const layer = look.fills[0];
  if (props['draw:fill'] !== 'bitmap' || look.fills.length !== 1 || layer?.type !== 'image')
    return null;
  const no = (reason: string) => ((why.reason = reason), null);
  if (!layer.visible || layer.opacity < 1) return no('unsichtbar');
  if (!layer.src.startsWith('Pictures/') || /\.svg$/i.test(layer.src))
    return no('kein Bild der Datei');
  // Turned, LibreOffice lays it upright over the turned shape's bounds (`TurnedGradient`).
  if (frame.skew) return no('schief');
  const repeat = props['style:repeat'] ?? 'repeat';
  if (repeat === 'stretch') return {};
  if (repeat !== 'repeat') return no('einmal');
  const offset = (props['draw:tile-repeat-offset'] ?? '0%').trim();
  if (Number.parseFloat(offset) !== 0) return no('versetzte Reihen');
  const [w, h] = [props['draw:fill-image-width'], props['draw:fill-image-height']].map((value) =>
    value?.trim().endsWith('%') ? undefined : lengthToCm(value),
  );
  const at = REF_POINTS[props['draw:fill-image-ref-point'] ?? 'center'];
  const shift = [props['draw:fill-image-ref-point-x'], props['draw:fill-image-ref-point-y']].map(
    (value) => (value === undefined ? 0 : Number.parseFloat(value) / 100),
  );
  if (!w || !h || !at || shift.some((part) => !(part >= 0 && part <= 1)))
    return no('Kachel ohne Größe');
  const pt = (cm: number) => Math.round(cm * PT_PER_CM * 1000) / 1000;
  return { tile: { w: pt(w), h: pt(h), at: [...at], shift: [shift[0]!, shift[1]!] } };
}

/**
 * Whether the browser leaves a shape's shadow to LibreOffice: under a filled or lined box that
 * grows with its text or an empty placeholder (drawn as the live editor draws one, its letters in
 * the same box).
 */
function shadowRefused(paint: ElementPaint, live: LiveElement, look: ElementLook): boolean {
  const growing = (live.autoGrow && holdsText(live)) || live.placeholder;
  // Neither filled nor lined, its letters alone cast it – as the live editor draws them.
  const bare =
    !look.stroke &&
    look.fill === null &&
    !look.fills.some((layer) => layer.visible && layer.opacity > 0);
  return growing && paint.outline === 'rect' && paint.radius === 0 && !bare;
}

/**
 * A drawn shape (a path, polygon, ellipse …) without text as the browser draws it: its look's
 * area and line, nothing to type – `null` for anything else.
 */
function lookOnly(node: XmlNode, look: ElementLook): LiveElement | null {
  const tag = tagOf(node);
  // A custom shape too (an empty pill of Candy's, Growth's own path without a frame): nothing of
  // its text to draw, whatever keeps it from being typed.
  if (
    !tag ||
    !(DRAWN_TAGS.has(tag) || tag === 'draw:custom-shape') ||
    readParagraphs(node).some((line) => line.trim())
  )
    return null;
  return {
    fill: look.fill,
    stroke: look.stroke,
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    verticalAlign: 'middle',
    autoGrow: false,
    placeholder: false,
    paragraphs: [],
  };
}

/**
 * A line's ends and corners where not LibreOffice's own (butt, round): `null` for corners it
 * leaves unjoined (`none`). `middle` (an old name) is LibreOffice's mitre.
 */
export function lineEndsOf(props: Properties): Pick<ElementPaint, 'cap' | 'join'> | null {
  const cap = props['svg:stroke-linecap'];
  const join = props['draw:stroke-linejoin'];
  if (join === 'none') return null;
  return {
    ...((cap === 'round' || cap === 'square') && { cap }),
    ...((join === 'miter' || join === 'middle') && { join: 'miter' as const }),
    ...(join === 'bevel' && { join: 'bevel' as const }),
  };
}

/** The width LibreOffice dashes a hairline by, and its shortest dash (0.2695 mm, in pt). */
const SMALLEST_DASH = (0.2695 / 25.4) * 72;

/**
 * Line ends LibreOffice knows by name though a file may not define them (its `palette/
 * standard.soe`): a style naming one draws it.
 */
const STANDARD_MARKERS: Record<string, string> = {
  Circle:
    'M462 1118l-102-29-102-51-93-72-72-93-51-102-29-102-13-105 13-102 29-106 51-102 72-89 93-72 102-50 102-34 106-9 101 9 106 34 98 50 93 72 72 89 51 102 29 106 13 102-13 105-29 102-51 102-72 93-93 72-98 51-106 29-101 13z',
};

/**
 * A style's line ends as the browser plants them (`ElementPaint.markers`): `undefined` when it
 * has none, `null` when one is unknown or unreadable (an arc, no width).
 */
export function paintMarkersOf(
  styles: StyleIndex,
  props: Properties,
): ElementPaint['markers'] | null | undefined {
  const out: NonNullable<ElementPaint['markers']> = {};
  for (const side of ['start', 'end'] as const) {
    const name = props[`draw:marker-${side}`];
    if (!name) continue;
    const node = styles.marker(name);
    const d = (node && attr(node, 'svg:d')) ?? STANDARD_MARKERS[name];
    // LibreOffice's default width: 0.2 cm.
    const width = (lengthToCm(props[`draw:marker-${side}-width`]) ?? 0.2) * PT_PER_CM;
    if (!d || /[aA]/.test(d) || d.length > 4_000 || !(width > 0)) return null;
    out[side] = { d, width, center: props[`draw:marker-${side}-center`] === 'true' };
  }
  return out.start || out.end ? out : undefined;
}

/**
 * A dash pattern (`draw:stroke-dash`) as LibreOffice lays it on a line `width` pt wide
 * (`XDash::CreateDotDashArray`): `draw:dots1` dots then `draw:dots2` dashes, each followed by
 * `draw:distance` – lengths in % of the line's width when any is, else absolute; a length left
 * out is the line's width (a dot). `null` when unreadable or of no dashes.
 */
export function strokeDashes(
  styles: StyleIndex,
  name: string | undefined,
  width: number,
): number[] | null {
  const pattern = styles.dash(name);
  if (!pattern) return null;
  const lineWidth = width > 0 ? width : SMALLEST_DASH;
  const lengths = ['draw:dots1-length', 'draw:dots2-length', 'draw:distance'].map((key) =>
    attr(pattern, key),
  );
  const relative = lengths.some((value) => value?.trim().endsWith('%'));
  // Some in %, some absolute: LibreOffice would read the absolute ones as % too – not drawn.
  if (relative && lengths.some((value) => value !== undefined && !value.trim().endsWith('%')))
    return null;
  const length = (value: string | undefined): number | null => {
    if (value === undefined) return 0;
    if (relative) {
      const percent = Number.parseFloat(value);
      return Number.isFinite(percent) && percent >= 0 ? (percent / 100) * lineWidth : null;
    }
    const cm = lengthToCm(value);
    return cm === null || cm < 0 ? null : (cm / 2.54) * 72;
  };
  const [dotLength, dashLength, distance] = lengths.map(length);
  if (dotLength == null || dashLength == null || distance == null) return null;
  const count = (key: string) => {
    const value = Number(attr(pattern, key) ?? 0);
    return Number.isInteger(value) && value >= 0 && value <= 8 ? value : null;
  };
  const [dots, dashCount] = [count('draw:dots1'), count('draw:dots2')];
  if (dots === null || dashCount === null || dots + dashCount === 0) return null;
  // A length of 0 is a dot (the line's width); an absolute one never shorter than LibreOffice's least.
  const sized = (value: number) =>
    value === 0 ? lineWidth : relative ? value : Math.max(value, SMALLEST_DASH);
  const out: number[] = [];
  for (let i = 0; i < dots; i++) out.push(sized(dotLength), sized(distance));
  for (let i = 0; i < dashCount; i++) out.push(sized(dashLength), sized(distance));
  return out.map((value) => Math.round(value * 1000) / 1000);
}

/** The gradient kinds the browser draws as LibreOffice does (`live-parity --compose`). */
const GRADIENT_KINDS = new Set(['linear', 'axial', 'radial', 'ellipsoid', 'square', 'rectangular']);

/**
 * Whether the area is one gradient the browser draws as LibreOffice does: shown alone, of a kind
 * it knows, as the editor writes one (`gradientElement`) – no border, full intensity, smooth (no
 * steps), not see-through along it (`draw:opacity-name`).
 */
export function plainGradient(
  styles: StyleIndex,
  props: Record<string, string>,
  look: Pick<ElementLook, 'fills'>,
) {
  if (props['draw:fill'] !== 'gradient' || props['draw:opacity-name']) return false;
  const [layer] = look.fills;
  if (look.fills.length !== 1 || layer?.type !== 'gradient' || !layer.visible) return false;
  if (!GRADIENT_KINDS.has(layer.kind)) return false;
  const gradient = styles.gradient(props['draw:fill-gradient-name']);
  if (!gradient) return false;
  // An ellipsoid's colours between its ends lie otherwise than the browser's (5 % at a middle
  // stop) – its border (`gradientLayer` in fills.ts: border, intensity and bands are in the
  // layer's stops) is no colour between.
  const colors = childrenOf(gradient).filter((child) => tagOf(child) === 'loext:gradient-stop');
  if (layer.kind === 'ellipsoid' && colors.length > 2) return false;
  return gradientBands(gradient, props['draw:gradient-step-count']) !== null;
}

/** Whether any paragraph holds a character. */
const holdsText = (live: LiveElement) =>
  live.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.text));

/**
 * Whether a line's dash pattern is one the editor writes (`strokeDash`): rect dashes of 4 × the
 * line's width 2 × apart, or dots of 1 × 1 – the browser draws exactly these.
 */
export function sliderDash(styles: StyleIndex, name: string | undefined): boolean {
  const pattern = styles.dash(name);
  if (!pattern) return false;
  const style = attr(pattern, 'draw:style') ?? 'rect';
  const dots = attr(pattern, 'draw:dots1');
  const length = attr(pattern, 'draw:dots1-length');
  const distance = attr(pattern, 'draw:distance');
  if (style !== 'rect' || dots !== '1' || attr(pattern, 'draw:dots2')) return false;
  return (length === '400%' && distance === '200%') || (length === '100%' && distance === '100%');
}

/**
 * An embedded object (a chart, `draw:object`) without the file's picture of it: LibreOffice as
 * Slider runs it (no OLE – `DisableActiveContent`) draws nothing there, so the browser draws
 * nothing either (an outline without area, line or text). One with a picture is a picture
 * (`picturePaintOf`, the plan's E6).
 */
export function objectPaintOf(styles: StyleIndex, node: XmlNode): ElementPaint | undefined {
  if (tagOf(node) !== 'draw:frame') return undefined;
  // Only as probed: a frame without area or line of its own.
  const props = graphicPropsOf(styles, node);
  if ((props['draw:fill'] ?? 'none') !== 'none' || (props['draw:stroke'] ?? 'none') !== 'none')
    return undefined;
  const inner = childrenOf(node)
    .map(tagOf)
    .filter((tag): tag is string => !!tag && tag !== 'svg:title' && tag !== 'svg:desc');
  // Only the probed kind: an OLE object (`draw:object-ole`) stays LibreOffice's.
  return inner.length > 0 && inner.every((tag) => tag === 'draw:object')
    ? { outline: 'rect', radius: 0 }
    : undefined;
}

/**
 * What LibreOffice draws under a picture in its frame (`draw:fill`, `ElementPaint.behind`): one
 * colour, or a picture of the file's stretched over the frame, see-through by `draw:opacity` (the
 * picture itself not – probed, `--sample` „behind“); `undefined` without a fill, `null` for one
 * the browser does not draw so (a gradient, a hatch, tiles, a transparency gradient, turned).
 */
function pictureBehindOf(
  styles: StyleIndex,
  props: Properties,
  frame: { rotation: number },
  why: PaintRefusal,
): ElementPaint['behind'] | null {
  const area = props['draw:fill'] ?? 'none';
  if (area === 'none') return undefined;
  const no = (reason: string) => ((why.reason = reason), null);
  if (area !== 'solid' && area !== 'bitmap') return no(area);
  if (props['draw:opacity-name']) return no('Transparenzverlauf');
  // Laid over the frame's upright bounds when turned (as a shape's picture fill): not drawn so.
  if (Math.abs((((frame.rotation % 360) + 540) % 360) - 180) > 0.05) return no('gedreht');
  const opacity = share(props['draw:opacity']);
  const seen = opacity < 1 ? { opacity: Math.max(0, Math.round(opacity * 1000) / 1000) } : {};
  if (area === 'solid')
    return { color: (props['draw:fill-color'] ?? '#729fcf').toLowerCase(), ...seen };
  if ((props['style:repeat'] ?? 'repeat') !== 'stretch') return no('Kacheln');
  const href = attr(styles.fillImage(props['draw:fill-image-name']) ?? {}, 'xlink:href');
  if (!href || !isFilePicture(href) || !RASTER.test(href)) return no('kein Bild der Datei');
  return { picture: href, ...seen };
}

/** Raster pictures the browser draws as LibreOffice does (no metafile formats). */
const RASTER = /\.(jpe?g|png|webp|gif)$/i;

/**
 * How the browser draws a picture whole (`EditableElement.paint`), else `undefined`: a raster
 * picture shown whole or cut as Slider fits it, not see-through, recoloured, bordered, filled behind, shadowed
 * or in depth – turned and mirrored as it is.
 */
export function picturePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  frame: { rotation: number } | null,
  tilt: ElementTilt | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  if (!frame || tilt || tagOf(node) !== 'draw:frame')
    return refuse(why, tilt ? 'gekippt (3D)' : 'Bild ohne Rahmen');
  // Of several versions the one LibreOffice draws (`framePicture`).
  const src = framePicture(node);
  if (!src) {
    const images = childrenOf(node).filter((child) => tagOf(child) === 'draw:image');
    return refuse(
      why,
      images.some((image) => firstChild(image, 'office:binary-data'))
        ? 'Bild: eingebettet'
        : 'Bild: nicht in der Datei',
    );
  }
  // An SVG stretched over its frame as LibreOffice draws it (`drawnPicture`), shown whole.
  const svg = /\.svg$/i.test(src);
  if (!RASTER.test(src) && !svg)
    return refuse(why, `Bildformat ${(/\.(\w+)$/.exec(src)?.[1] ?? 'ohne Endung').toLowerCase()}`);
  if (svg && clipOf(styles, node)) return refuse(why, 'SVG zugeschnitten');
  // Cut as Slider fits it (`shownCrop` names the part): drawn so; any other cut is LibreOffice's.
  if (clipOf(styles, node) && !fittedInSlider(node)) return refuse(why, 'fremder Zuschnitt');
  const props = graphicPropsOf(styles, node);
  const plain = (key: string, value: string) => (props[key] ?? value) === value;
  const adjusted =
    !plain('draw:luminance', '0%') ||
    !plain('draw:contrast', '0%') ||
    !plain('draw:gamma', '100%') ||
    !plain('draw:red', '0%') ||
    !plain('draw:green', '0%') ||
    !plain('draw:blue', '0%');
  // Its colours adjusted as LibreOffice does (`ElementPaint.adjust`), see-through too; greyed,
  // black and white or as a watermark (`draw:color-mode`) it stays LibreOffice's.
  const percent = (key: string) => {
    const value = Number.parseFloat(props[key] ?? '');
    return Number.isFinite(value) ? Math.max(-1, Math.min(1, value / 100)) : 0;
  };
  const gamma = Number.parseFloat(props['draw:gamma'] ?? '100') / 100;
  const adjust = adjusted
    ? {
        luminance: percent('draw:luminance'),
        contrast: percent('draw:contrast'),
        red: percent('draw:red'),
        green: percent('draw:green'),
        blue: percent('draw:blue'),
        gamma: Number.isFinite(gamma) && gamma > 0 && gamma <= 10 ? gamma : 1,
      }
    : undefined;
  const opacity = share(props['draw:image-opacity']);
  const extra = !plain('draw:color-mode', 'standard')
    ? 'Bildanpassung (Graustufen, Schwarzweiß, Wasserzeichen)'
    : opacity <= 0
      ? 'Bild unsichtbar'
      : !plain('draw:stroke', 'none')
        ? 'Bild mit Rahmenlinie'
        : (props['draw:shadow'] ?? 'hidden') !== 'hidden'
          ? 'Schatten'
          : (lengthToCm(props['loext:softedge-radius']) ?? 0) > 0
            ? 'weiche Kante'
            : (lengthToCm(props['loext:glow-radius']) ?? 0) > 0
              ? 'Glühen'
              : null;
  if (extra) return refuse(why, extra);
  const behindWhy: PaintRefusal = {};
  const behind = pictureBehindOf(styles, props, frame, behindWhy);
  if (behind === null) return refuse(why, `Bild mit Füllung dahinter – ${behindWhy.reason}`);
  return {
    outline: 'picture',
    radius: 0,
    ...(behind && { behind }),
    ...(adjust && { adjust }),
    ...(opacity < 1 && { pictureOpacity: Math.round(opacity * 1000) / 1000 }),
  };
}
