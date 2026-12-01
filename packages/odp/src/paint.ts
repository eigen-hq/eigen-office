import {
  isFilePicture,
  isPresetPolygon,
  type ElementLook,
  type ElementPaint,
  type ElementTilt,
  type LiveElement,
} from '@slider/shared';
import { degrees, fadeMask, readFills } from './fills';
import { clipCrop, clipOf, fittedInSlider, framePicture } from './image-fit';
import { readCornerRadius } from './corners';
import { graphicPropsOf, opaqueSharp, shadowCastTwice } from './live';
import { customShapeOutline } from './enhanced-geometry';
import { captionPathOf } from './caption';
import { DRAWN_TAGS, pathOutlineOf } from './outline-path';
import type { Properties, StyleIndex } from './styles';
import { readParagraphs } from './text';
import { STANDARD_DASHES, STANDARD_MARKERS } from './palette';
import { lengthToCm } from './units';
import { attr, childrenOf, firstChild, tagOf, type XmlNode } from './xml';

/*
 * Which elements the browser draws whole in Bearbeiten (the per-element editor, docs/do-not-break.md):
 * a strict whitelist, so what it draws is what Impress draws – checked per element by
 * `live-parity --compose`. Anything not named here gets a stand-in.
 */

const PT_PER_CM = 72 / 2.54;
/** The paths Impress writes for its own presets – the preset drawn, nothing of its own. */
const PRESET_PATHS: Record<string, readonly string[]> = {
  rectangle: ['M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N'],
  ellipse: ['U 10800 10800 10800 10800 0 360 Z N', 'U 10800 10800 10800 10800 0 23592960 Z N'],
};

/** Its outline when the browser can draw it: a box (corners rounded) or an ellipse. */
function outlineOf(styles: StyleIndex, node: XmlNode, why?: PaintRefusal): ElementPaint | null {
  const tag = tagOf(node);
  // A callout: its box and tail as Impress lays them (`caption.ts`).
  if (tag === 'draw:caption') {
    const path = captionPathOf(styles, node);
    return path && { outline: 'path', radius: 0, path };
  }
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
  // Letters along a path (Fontwork): drawn as Impress does.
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
  // PowerPoint's rectangle as Impress imports it: its path over the box's own size.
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
  // Its own geometry, worked out as Impress does (`enhanced-geometry.ts`).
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
 * its path from where Impress starts it, so the file's dashes (`strokeDashes`) fall where its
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
 * Where Impress shows a shape: it mirrors **after** turning (probed in all four states,
 * parallelogram and an uneven triangle), so one mirrored once stands at the negated turn round
 * the same centre (its upright box the same) – mirrored both ways it stands as turned. The
 * editor holds the shown turn: read so here (`frame` turned back, marked `mirrorTurned`),
 * written back so by `shownTurn` (`setBoxOf`) – a turn read and written stays the file's.
 */
export function mirrorTurned<F extends { rotation: number; skew?: number }>(
  node: XmlNode,
  frame: F | null,
): (F & { mirrorTurned?: boolean }) | null {
  if (!frame || !frame.rotation || frame.skew || !mirroredOnce(node)) return frame;
  return { ...frame, rotation: 360 - frame.rotation, mirrorTurned: true };
}

/**
 * The turn Impress shows a shape at for the file's (`mirrorTurned`) – and the file's for the
 * shown, the same way back.
 */
export function shownTurn(node: XmlNode, rotation: number): number {
  const turn = ((rotation % 360) + 360) % 360;
  return turn && mirroredOnce(node) ? 360 - turn : turn;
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
  frame: {
    rotation: number;
    skew?: number;
    mirrorTurned?: boolean;
    box?: { w: number; h: number };
  } | null,
  tilt: ElementTilt | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  // A drawn shape without text has nothing to type: drawn from its look alone.
  const live = typed ?? (look && lookOnly(node, look));
  if (!live || !look || !frame)
    return refuse(why, !frame ? 'ohne Rahmen' : !live ? 'Text nicht live' : 'ohne Aussehen');
  // Tilted in depth (`tilt`): the browser tilts it as its text (`elementTransform`, CSS 3D) – its
  // shadow, glow, soft edge and fill with it, each layer in the tilted box as the picture of it
  // drawn flat is tilted (`bakeTilt`). Frosted glass the server's baked picture (`printed`):
  // Chrome blurs no tilted backdrop.
  const outlineWhy: PaintRefusal = {};
  const paint = laidFromStart(styles, node, look, outlineOf(styles, node, outlineWhy));
  if (!paint)
    return refuse(
      why,
      `Umriss: ${shapeName(node)}${outlineWhy.reason ? ` – ${outlineWhy.reason}` : ''}`,
    );
  // Mirrored with text: Impress keeps the text as it reads, turned half round when upside
  // down (`boxCss`, probed).
  // Mirrored once and turned: Impress's turn is the other way (`mirrorTurned`), the frame's
  // already. Mirrored both ways it stands as turned.
  // A mirrored shape's gradient Impress lays as on the shape not mirrored (probed, `--sample`
  // „fades“): drawn so.
  // Growing with its text: a box as its text lays out, any other outline over the height its text
  // area needs (`GrowingShape` in render).
  const { effects } = look;
  // A shadow, soft edge and glow the browser casts as Impress does (`shadowPlace`,
  // `effects.tsx`) – under a box growing with its text too, drawn under its letters.
  // Frosted glass: the browser blurs what lies under it (`backdrop-filter`) and lays the mark's
  // colour over that – the file's fill (the server's baked picture, for other programs) not
  // drawn; its shadow cut to what lies outside it, on a growing box under its letters
  // (`ElementView`).
  const frosted = effects.backdrop ? frostedLayer(look) : undefined;
  const props = graphicPropsOf(styles, node);
  // Over a gradient, a picture or several layers, on a path or tilted: the server's baked picture
  // (the slide under it blurred, its layers over that – what other programs show) as a picture
  // fill, not blurred live (`bakeBackdrops`).
  const baked =
    !!effects.backdrop && (frosted === undefined || paint.outline === 'path' || !!tilt)
      ? (bakedPicture(styles, props) ?? null)
      : undefined;
  const printed = baked && !frame.skew ? baked : undefined;
  // Layers the client baked into one picture (`composite`): that picture, stretched.
  const baking =
    look.fillAspect !== null && !effects.backdrop ? bakedPicture(styles, props) : undefined;
  const composite = baking && !frame.skew ? baking : undefined;
  // Not baked yet (a file Slider did not write last, or slanted, which the picture is not): its
  // layers drawn each by the browser over its area (`paint.layers`, as `bakeFills` paints them),
  // frosted glass over the blur drawn live – a printed page shows them unblurred.
  const layered = effects.backdrop
    ? baked !== undefined && !printed
    : !composite && (look.fillAspect !== null || look.fills.length > 1);
  // A turned shape's gradient or picture lies over its upright bounds, cut to the turned shape
  // (`TurnedGradient`).
  const gradient = !effects.backdrop && !layered && plainGradient(styles, props, look);
  const pictureWhy: PaintRefusal = {};
  const picture = printed
    ? { picture: printed }
    : composite
      ? { picture: composite }
      : !effects.backdrop && !layered && pictureFillOf(props, look, frame, pictureWhy, styles);
  const odd =
    !effects.backdrop &&
    !composite &&
    !layered &&
    look.fills.find((layer) => layer.type !== 'solid' && !gradient && !picture);
  if (odd)
    return refuse(
      why,
      odd.type === 'gradient'
        ? 'Verlauf (Sonderfall)'
        : `Füllung ${odd.type}${pictureWhy.reason ? ` – ${pictureWhy.reason}` : ''}`,
    );
  // The file's dashes as Impress lays them, whichever they are, on any outline from where
  // Impress starts it (`laidFromStart`, `startPath`); the editor's own drawn as it writes them.
  // Along a curve too: Impress lays them over its flattened curve, the browser over the curve
  // – the same dashes within a pixel (Candy 12, Grey Elegant 6: ≤ 1.96 %). On a hairline by
  // Impress's 0.2695 mm, the line one pixel (`OutlineView`).
  const dashes =
    live.stroke?.dash && !sliderDash(styles, props['draw:stroke-dash'])
      ? strokeDashes(styles, props['draw:stroke-dash'], live.stroke.width)
      : undefined;
  // Its corners and ends on any outline (a box's bevel, a diamond's corners unjoined).
  const ends = lineEndsOf(props);
  const shapeKind = tagOf(node) === 'draw:frame' ? 'none' : 'solid';
  // A picture fill naming none of the file's: Impress's own is empty – nothing drawn (probed).
  const filled = props['draw:fill'] ?? shapeKind;
  const area =
    filled === 'bitmap' && !styles.fillImage(props['draw:fill-image-name']) ? 'none' : filled;
  const hatch = !effects.backdrop && !layered && area === 'hatch' ? hatchOf(styles, props) : null;
  const fade = fadeOf(styles, props, area);
  // A hatch fading out: its lines under the fade's mask (`ElementView`). Impress lays them denser,
  // by no rule of its distance (probed 0.1, 0.2, 0.4 cm) – the same lines at the file's distance,
  // fading as Impress's (R8 probe: 0.95 % of the slide).
  if (
    !effects.backdrop &&
    !layered &&
    !['none', 'solid'].includes(area) &&
    !(area === 'gradient' && gradient) &&
    !(area === 'bitmap' && picture) &&
    !hatch
  )
    return refuse(why, area === 'bitmap' ? 'Bildfüllung nicht in der Datei' : `Füllart ${area}`);
  // Its shadow over a background: the outline's (Vivid's twice as far, `readLook`); over nothing
  // its lines' alone (`ElementView`).
  // Cast twice, see-through or soft: two shadows (`shadowCastTwice`).
  const shadowTwice =
    !!effects.shadow && !opaqueSharp(effects.shadow) && shadowCastTwice(styles, node);
  const line = props['draw:stroke'] ?? shapeKind;
  if (!['none', 'solid'].includes(line) && !(line === 'dash' && live.stroke?.dash))
    return refuse(why, `Linienart ${line}`);
  // Filled with the slide's background (`loext:`; Impress 26.8 reads no `draw:` one, probed):
  // the slide's ground where it lies, cut to the outline (`GroundCut`).
  const slideGround = props['loext:fill-use-slide-background'] === 'true';
  // Slanted (`drawnFrameOf`): laid out as Impress draws it, over its upright bounds
  // (`unslanted` in render) – a gradient, picture or hatch over those, a shadow along the slide,
  // dashes and ends along its slanted line (probed R7).
  const skew = frame.skew ?? 0;
  // Line ends on an open path as Impress plants them (`withMarkers`); a closed outline takes
  // none.
  // A custom shape's every open part takes them (probed R7).
  const markers = paint.outline === 'path' ? paintMarkersOf(styles, props) : undefined;
  // A caption's always through the path of line ends (`MarkedPath`), with none too: its open tail
  // beside its filled box is never filled.
  const planted = tagOf(node) === 'draw:caption' ? (markers ?? {}) : markers;
  // Its area and line as `live` has them: a fill or line Impress draws but `live` misses
  // would go unseen.
  if (!effects.backdrop && !layered && (props['draw:fill'] ?? shapeKind) === 'solid' && !live.fill)
    return refuse(why, 'Füllung, die live fehlt');
  if (line !== 'none' && !live.stroke) return refuse(why, 'Linie, die live fehlt');
  const fillOpacity = frosted ? frosted.opacity : share(props['draw:opacity']);
  const strokeOpacity = share(props['svg:stroke-opacity']);
  // A box growing with its text (or an empty placeholder) is drawn as the live editor draws it
  // (`LiveElementView`), its colours see-through or not (`fillOpacity`, `boxCss`) – dashes,
  // gradients, pictures, hatches, a transparency gradient, a see-through line and effects drawn
  // under its letters as on any box (`ElementView`).
  // The picture the server baked into the file, stretched over the box: a printed page shows it.
  const glass = effects.backdrop && !printed ? effects.backdrop : undefined;
  const backdropPicture = glass ? bakedPicture(styles, props) : undefined;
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
    ...(glass && { backdrop: glass }),
    ...(backdropPicture && { backdropPicture }),
    ...(picture && { fillPicture: picture }),
    ...(slideGround && { slideGround: true as const }),
    ...(layered && { layers: true as const }),
    ...(planted && { markers: planted }),
    ...(tagOf(node) === 'draw:custom-shape' && { custom: true as const }),
    ...(shadowTwice && { shadowTwice: true as const }),
  };
}

/**
 * The transparency gradient over an area (`draw:opacity-name`) as its mask (`fadeMask`): whatever
 * fills it – a colour, a gradient, a picture – see-through along it, and its shadow with it; never
 * its line nor its glow (probed, `--sample` „fades“). Beside `draw:opacity` below 100 % Impress
 * draws that alone, flat; a name the file does not define, nothing.
 */
export function fadeOf(styles: StyleIndex, props: Properties, area: string) {
  if (area === 'none' || share(props['draw:opacity']) < 1) return null;
  const see = styles.opacity(props['draw:opacity-name']);
  return see ? fadeMask(see) : null;
}

/** The picture a fill stretches over the shape, when one of the file's the browser shows. */
function bakedPicture(styles: StyleIndex, props: Properties): string | undefined {
  if (props['draw:fill'] !== 'bitmap' || props['style:repeat'] !== 'stretch') return undefined;
  const href = attr(styles.fillImage(props['draw:fill-image-name']) ?? {}, 'xlink:href');
  return href && href.startsWith('Pictures/') && isFilePicture(href) && !/\.svg$/i.test(href)
    ? href
    : undefined;
}

/**
 * A hatch the browser draws as Impress does (`paint.hatch`): the file's, else Impress's own
 * (`areaHatch`), its lines however fine (Impress draws them at their distance, probed down to
 * 0.02 cm). What the file's leaves unread is Impress's own's: lines of its kind 0.2 mm apart, one
 * set (`XHatch`'s defaults).
 */
export function hatchOf(styles: StyleIndex, props: Properties): NonNullable<ElementPaint['hatch']> {
  const hatch = styles.areaHatch(props['draw:fill-hatch-name']);
  const read = lengthToCm(attr(hatch, 'draw:distance'));
  const distance = read && read > 0 ? read : 0.02;
  const kind = attr(hatch, 'draw:style');
  const style = kind === 'double' || kind === 'triple' ? kind : 'single';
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

/** Where Impress lays a picture's tiles from (`draw:fill-image-ref-point`): CSS's share. */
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
 * A picture fill the browser draws as Impress does (`paint.fillPicture`): the file's one
 * picture, stretched over the box or tiled at a size of the file's from its reference point
 * (Impress's default the middle), or once there – not turned or slanted with it, its rows not
 * shifted. `null` with the reason why not.
 */
export function pictureFillOf(
  props: Properties,
  look: Pick<ElementLook, 'fills'>,
  frame: { rotation: number; skew?: number; box?: { w: number; h: number } },
  why: PaintRefusal,
  styles?: Pick<StyleIndex, 'pictureSize'>,
): ElementPaint['fillPicture'] | null {
  const layer = look.fills[0];
  if (props['draw:fill'] !== 'bitmap' || look.fills.length !== 1 || layer?.type !== 'image')
    return null;
  const no = (reason: string) => ((why.reason = reason), null);
  // See-through (`draw:opacity`): as the area is (`fillOpacity`).
  if (!layer.visible) return no('unsichtbar');
  // A picture of the file's (an SVG too: served stretched as Impress draws it, `drawnPicture`).
  if (!isFilePicture(layer.src)) return no('kein Bild der Datei');
  // Turned, Impress lays it upright over the turned shape's bounds (`TurnedGradient`).
  if (frame.skew) return no('schief');
  const repeat = props['style:repeat'] ?? 'repeat';
  if (repeat === 'stretch') return {};
  // Once (`no-repeat`): at its size from the reference point, unmoved (probed).
  const once = repeat === 'no-repeat';
  if (!once && repeat !== 'repeat') return no(`Kacheln ${repeat}`);
  // Every other row moved along (`50% horizontal`) or column down (`… vertical`), by a share of
  // a tile (`PictureTiles` in render); laid once, nothing to move.
  const [by, along] = (props['draw:tile-repeat-offset'] ?? '').trim().split(/\s+/);
  const moved = Math.min(1, Math.max(0, (Number.parseFloat(by ?? '') || 0) / 100)) % 1;
  const offset: [number, number] | undefined =
    once || !moved ? undefined : along === 'vertical' ? [0, moved] : [moved, 0];
  // Its size: the file's; a share (`200%`) of the shape's (probed R8); none, the picture's own
  // (`pictureSize`: its pixels at their resolution, 96 dpi without one – Impress's).
  const own = styles?.pictureSize(layer.src) ?? null;
  const [w, h] = (['draw:fill-image-width', 'draw:fill-image-height'] as const).map((key, i) => {
    const value = props[key]?.trim();
    const side = i === 0 ? 'w' : 'h';
    if (value?.endsWith('%')) {
      const box = frame.box?.[side];
      return box ? (box * Number.parseFloat(value)) / 100 : undefined;
    }
    const length = lengthToCm(value);
    return length && length > 0 ? length : own?.[side];
  });
  const at = REF_POINTS[props['draw:fill-image-ref-point'] ?? 'center'] ?? REF_POINTS.center!;
  // Moved from the reference point by a share of a tile; laid once, not moved (probed R8).
  const shift = [props['draw:fill-image-ref-point-x'], props['draw:fill-image-ref-point-y']].map(
    (value) =>
      once || value === undefined
        ? 0
        : Math.min(1, Math.max(0, (Number.parseFloat(value) || 0) / 100)),
  );
  // A picture of a size no one can tell (one the browser cannot read either): stretched.
  if (!w || !h) return {};
  const pt = (cm: number) => Math.round(cm * PT_PER_CM * 1000) / 1000;
  return {
    tile: {
      w: pt(w),
      h: pt(h),
      at: [...at],
      shift: [shift[0]!, shift[1]!],
      ...(once && { once }),
      ...(offset && { offset }),
    },
  };
}

/**
 * A drawn shape (a path, polygon, ellipse …) without text as the browser draws it: its look's
 * area and line, nothing to type – `null` for anything else.
 */
function lookOnly(node: XmlNode, look: ElementLook): LiveElement | null {
  const tag = tagOf(node);
  // A custom shape too (an empty pill of Candy's, Growth's own path without a frame), a box
  // without a frame (slanted): nothing of its text to draw, whatever keeps it from being typed.
  if (
    !tag ||
    !(DRAWN_TAGS.has(tag) || tag === 'draw:custom-shape' || tag === 'draw:rect') ||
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
 * A line's ends and corners where not Impress's own (butt, round). `none` leaves its corners
 * unjoined: each piece stroked on its own, its ends cut square (`B2DLineJoin::NONE`, probed R7).
 * `middle` (an old name) is Impress's mitre.
 */
export function lineEndsOf(props: Properties): Pick<ElementPaint, 'cap' | 'join'> {
  const cap = props['svg:stroke-linecap'];
  const join = props['draw:stroke-linejoin'];
  return {
    ...((cap === 'round' || cap === 'square') && { cap }),
    ...((join === 'miter' || join === 'middle') && { join: 'miter' as const }),
    ...(join === 'bevel' && { join: 'bevel' as const }),
    ...(join === 'none' && { join: 'none' as const }),
  };
}

/** The width Impress dashes a hairline by, and its shortest dash (0.2695 mm, in pt). */
const SMALLEST_DASH = (0.2695 / 25.4) * 72;

/**
 * A style's line ends as the browser plants them (`ElementPaint.markers`), `undefined` when it
 * has none. A name neither the file defines nor Impress knows (`STANDARD_MARKERS`, by the name
 * as written), or a width of 0, plants none on that side, as Impress does (probed R7).
 */
export function paintMarkersOf(
  styles: StyleIndex,
  props: Properties,
): ElementPaint['markers'] | undefined {
  const out: NonNullable<ElementPaint['markers']> = {};
  for (const side of ['start', 'end'] as const) {
    const name = props[`draw:marker-${side}`];
    if (!name) continue;
    const node = styles.marker(name);
    const d = node ? attr(node, 'svg:d') : STANDARD_MARKERS[name];
    // Impress's default width: 0.2 cm.
    const width = (lengthToCm(props[`draw:marker-${side}-width`]) ?? 0.2) * PT_PER_CM;
    if (!d || !(width > 0)) continue;
    out[side] = { d, width, center: props[`draw:marker-${side}-center`] === 'true' };
  }
  return out.start || out.end ? out : undefined;
}

/** `XDash`'s default, where a style names a pattern nobody knows: rect, a dot and a dash of 0.2 mm. */
const DEFAULT_DASH: Readonly<Record<string, string>> = {
  'draw:dots1': '1',
  'draw:dots1-length': '0.02cm',
  'draw:dots2': '1',
  'draw:dots2-length': '0.02cm',
  'draw:distance': '0.02cm',
};

/**
 * A dash pattern (`draw:stroke-dash`) as Impress lays it on a line `width` pt wide
 * (`XDash::CreateDotDashArray`; a hairline's dashes by 0.2695 mm): `draw:dots1` dots then
 * `draw:dots2` dashes, each followed by `draw:distance` – lengths in % of the line's width when
 * any is (an absolute one then read as its hundredths of a millimetre in %, as Impress does),
 * else absolute and never under 0.2695 mm; a length left out or of 0 is the line's width (a dot).
 * The file's pattern, else Impress's of that name (`STANDARD_DASHES`), else `DEFAULT_DASH`; no
 * dots nor dashes is one dot (probed R7).
 */
export function strokeDashes(
  styles: StyleIndex,
  name: string | undefined,
  width: number,
): number[] {
  const node = styles.dash(name);
  const table = (name !== undefined && STANDARD_DASHES[name]) || DEFAULT_DASH;
  const read = (key: string) => (node ? attr(node, key) : table[key]);
  const lineWidth = width > 0 ? width : SMALLEST_DASH;
  const lengths = ['draw:dots1-length', 'draw:dots2-length', 'draw:distance'].map(read);
  const relative = lengths.some((value) => value?.trim().endsWith('%'));
  const length = (value: string | undefined): number => {
    if (value === undefined) return 0;
    if (value.trim().endsWith('%')) {
      const percent = Number.parseFloat(value);
      return Number.isFinite(percent) && percent > 0 ? (percent / 100) * lineWidth : 0;
    }
    const cm = lengthToCm(value);
    if (cm === null || !(cm > 0)) return 0;
    return relative ? ((cm * 1000) / 100) * lineWidth : (cm / 2.54) * 72;
  };
  const [dotLength, dashLength, distance] = lengths.map(length) as [number, number, number];
  // At most a hundred of each: a pattern no line shows more of.
  const count = (key: string) => {
    const value = Math.trunc(Number(read(key) ?? 0));
    return Number.isFinite(value) && value > 0 ? Math.min(value, 100) : 0;
  };
  const dashCount = count('draw:dots2');
  let dots = count('draw:dots1');
  if (dots + dashCount === 0) dots = 1;
  const sized = (value: number) =>
    value === 0 ? lineWidth : relative ? value : Math.max(value, SMALLEST_DASH);
  const out: number[] = [];
  for (let i = 0; i < dots; i++) out.push(sized(dotLength), sized(distance));
  for (let i = 0; i < dashCount; i++) out.push(sized(dashLength), sized(distance));
  return out.map((value) => Math.round(value * 1000) / 1000);
}

/** The gradient kinds the browser draws as Impress does (`live-parity --compose`). */
const GRADIENT_KINDS = new Set(['linear', 'axial', 'radial', 'ellipsoid', 'square', 'rectangular']);

/**
 * Whether the area is one gradient the browser draws as Impress does: shown alone, of a kind
 * it knows, as the editor writes one (`gradientElement`) – no border, full intensity, smooth (no
 * steps). See-through along it (`draw:opacity-name`), it is drawn opaque under that mask
 * (`paint.fade`).
 */
export function plainGradient(
  styles: StyleIndex,
  props: Record<string, string>,
  look: Pick<ElementLook, 'fills'>,
) {
  if (props['draw:fill'] !== 'gradient') return false;
  const [layer] = look.fills;
  if (look.fills.length !== 1 || layer?.type !== 'gradient' || !layer.visible) return false;
  if (!GRADIENT_KINDS.has(layer.kind)) return false;
  // Any number of colours, an ellipsoid's on ellipses set in alike as Impress's (`gradientPixels`);
  // bands beyond the layer's stops smooth (`gradientBands`).
  return true;
}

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
 * What Impress draws under a picture in its frame (`draw:fill`, `ElementPaint.behind`): its area
 * as a shape's over the frame – one colour, a gradient, a hatch, a picture of the file's stretched
 * or tiled –, see-through by `draw:opacity` (the picture itself not – probed, `--sample`
 * „behind“). Turned, a gradient, a hatch and a picture lie upright over its bounds as a shape's
 * (`OutlineView`; probed, R12 probe). `undefined` without a fill (a picture fill naming none of
 * the file's: Impress's own is empty), `null` for a picture outside the file.
 */
function pictureBehindOf(
  styles: StyleIndex,
  node: XmlNode,
  props: Properties,
  frame: { rotation: number },
  why: PaintRefusal,
): ElementPaint['behind'] | null {
  const area = props['draw:fill'] ?? 'none';
  if (area === 'none') return undefined;
  const opacity = share(props['draw:opacity']);
  const seen = opacity < 1 ? { opacity: Math.max(0, Math.round(opacity * 1000) / 1000) } : {};
  if (area === 'solid')
    return { color: (props['draw:fill-color'] ?? '#729fcf').toLowerCase(), ...seen };
  if (area === 'hatch') return { hatch: hatchOf(styles, props), ...seen };
  const [layer] = readFills(styles, node, props, 'none').fills;
  if (area === 'gradient')
    return layer?.type === 'gradient' ? { gradient: { ...layer, opacity: 1 }, ...seen } : undefined;
  if (!styles.fillImage(props['draw:fill-image-name'])) return undefined;
  const no = (reason: string) => ((why.reason = reason), null);
  if (layer?.type !== 'image' || !RASTER.test(layer.src)) return no('kein Rasterbild der Datei');
  const tiled = pictureFillOf(props, { fills: [layer] }, frame, why, styles);
  if (!tiled) return why.reason ? null : undefined;
  return { picture: layer.src, ...(tiled.tile && { tile: tiled.tile }), ...seen };
}

/** Raster pictures the browser draws as Impress does (no metafile formats). */
const RASTER = /\.(jpe?g|png|webp|gif|bmp)$/i;

/**
 * How the browser draws a picture whole (`EditableElement.paint`), else `undefined`: a raster
 * picture shown whole or cut as Slider fits it, not see-through, recoloured, bordered, filled behind or
 * shadowed – turned, mirrored and tilted as it is.
 */
export function picturePaintOf(
  styles: StyleIndex,
  node: XmlNode,
  frame: { rotation: number } | null,
  tilt: ElementTilt | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  // Tilted in depth: the browser tilts it (`elementTransform`) as the picture of it drawn flat is.
  if (!frame || tagOf(node) !== 'draw:frame') return refuse(why, 'Bild ohne Rahmen');
  // Of several versions the one Impress draws (`framePicture`).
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
  // A raster picture as it is, a Windows bitmap too, an SVG stretched over its frame as Impress
  // draws it (`drawnPicture`). A metafile the browser cannot draw: the best version beside it it
  // can (a converter's PNG of it – near, not Impress's own drawing of the metafile), else a
  // placeholder naming a picture.
  const drawable = (path: string) => RASTER.test(path) || /\.svg$/i.test(path);
  const shown = drawable(src)
    ? src
    : (childrenOf(node)
        .filter((child) => tagOf(child) === 'draw:image')
        .map((image) => attr(image, 'xlink:href') ?? '')
        .find((href) => isFilePicture(href) && drawable(href)) ?? null);
  if (!shown)
    return { outline: 'object', radius: 0, object: { type: 'placeholder', kind: 'picture' } };
  // Cut as Slider fits it (`shownCrop` names the part); any other cut (`fo:clip`, lengths of the
  // picture's own size) the part it leaves stretched over the frame (`paint.crop`). Its size not
  // known: shown whole – off by what the cut leaves out.
  const own = !fittedInSlider(node) && clipOf(styles, node) ? styles.pictureSize(shown) : null;
  const crop = own && clipCrop(styles, node, own);
  const props = graphicPropsOf(styles, node);
  const plain = (key: string, value: string) => (props[key] ?? value) === value;
  const adjusted =
    !plain('draw:luminance', '0%') ||
    !plain('draw:contrast', '0%') ||
    !plain('draw:gamma', '100%') ||
    !plain('draw:red', '0%') ||
    !plain('draw:green', '0%') ||
    !plain('draw:blue', '0%');
  // Its colours adjusted as Impress does (`ElementPaint.adjust`), see-through too; greyed,
  // black and white or as a watermark (`draw:color-mode`) it gets a stand-in.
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
  const behind = pictureBehindOf(styles, node, props, frame, behindWhy);
  if (behind === null) return refuse(why, `Bild mit Füllung dahinter – ${behindWhy.reason}`);
  // See-through along a transparency gradient: only the area behind (`paint.fade`).
  const fade = behind ? fadeOf(styles, props, props['draw:fill'] ?? 'none') : null;
  return {
    outline: 'picture',
    radius: 0,
    ...(shown !== src && { pictureSrc: shown }),
    ...(crop && { crop }),
    ...(behind && { behind }),
    ...(fade && { fade }),
    ...(adjust && { adjust }),
    ...(opacity < 1 && { pictureOpacity: Math.round(opacity * 1000) / 1000 }),
  };
}
