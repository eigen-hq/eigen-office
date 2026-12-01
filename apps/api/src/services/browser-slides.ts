import { createHash } from 'node:crypto';
import { createCanvas, type Image } from '@napi-rs/canvas';
import type { OdpSlide } from '@slider/odp';
import {
  composable,
  composedParts,
  coverCrop,
  drawnParts,
  gradientPixels,
  picturesInFile,
  slideParts,
  type EditableElement,
  type FillLayer,
  type Rect,
  type SlideLayers,
} from '@slider/shared';
import type { AppDeps } from '../deps';
import type { DeckRow, RevisionRow } from '../db/schema';
import { ApiError } from '../http/errors';
import { loadImage } from '../import/load-image';
import { blobKeys, fileUrl } from '../storage/blob-storage';

/*
 * Slides without LibreOffice (docs/plan-eigenes-format.md, Phase 2 „Editor ohne LibreOffice,
 * Teil 1“, Phase 3 „LibreOffice zeichnet nichts Sichtbares mehr“): on a server without it
 * (`LIBREOFFICE_LAYERS=off`, or none installed) every slide is made of the browser's parts
 * ({@link plainParts}) – its slide picture and PDF from the server Chrome. What neither draws
 * (a part without `paint`, a master background without `masterFills`) is a stand-in picture:
 * its fill as far as it is one colour or a gradient, else grey, striped – plainly not the real
 * thing ({@link standIn}). A slide the browser draws whole ({@link browserDrawsWhole}) has none.
 */

/** Whether this server has LibreOffice drawing pages (the pool) – layers, its slide pictures. */
export const hasLibreOffice = (deps: Pick<AppDeps, 'rendering'>): boolean =>
  !!deps.rendering?.renderers.libreOfficePdf?.pages;

/**
 * Whether the browser draws this slide whole, LibreOffice not needed: the rule the server Chrome
 * draws a slide by (`composable`, `picturesInFile` – `eigenDraws`) with nothing LibreOffice draws
 * (`drawnParts` 0) – its master's shapes counted (`masterElements`) –, its master's background
 * and its own of a kind the browser draws as LibreOffice does (`masterDrawn`, `groundDrawn`).
 */
export const browserDrawsWhole = (slide: OdpSlide): boolean =>
  composable(slideParts(slide)) &&
  picturesInFile(slideParts(slide)) &&
  drawnParts(slideParts(slide)) === 0 &&
  !slide.masterDrawn &&
  !slide.groundDrawn;

/**
 * LibreOffice for what the server Chrome did not draw (an export, a slide picture) – a deck the
 * browser draws whole is edited without it, and a failed Chrome picture of it then has no
 * stand-in: a 503, to try again.
 */
export function libreOfficeFor(
  deps: Pick<AppDeps, 'rendering'>,
): NonNullable<NonNullable<AppDeps['rendering']>['renderers']['libreOfficePdf']> {
  const toPdf = deps.rendering?.renderers.libreOfficePdf;
  if (!toPdf?.pages) {
    throw new ApiError(
      503,
      'internal',
      'Das ließ sich gerade nicht zeichnen. Bitte versuch es gleich noch einmal.',
    );
  }
  return toPdf;
}

/** A step refused where it would leave a slide only LibreOffice draws, on a server without it. */
export const NEEDS_LIBREOFFICE =
  'Auf diesem Server fehlt LibreOffice – das Element kann der Browser noch nicht selbst zeichnen.';

/**
 * On a server without LibreOffice, refuses a step that gives a slide a part only LibreOffice
 * draws that was none before (`NEEDS_LIBREOFFICE`, 409) – a glow, a blur set, a shape the
 * browser does not draw added: it would show only as a striped stand-in. A part left for its fill
 * ({@link standInFills}) is not refused – its stand-in is that fill. One that was so
 * already (a deck brought along with one, a master's part) keeps its stand-in and blocks nothing.
 * `before`: the file's slides before the step (`undefined`: a new file, every part counts);
 * `changed`: the positions in `after` the step changed.
 */
export function refuseNewStandIns(
  deps: Pick<AppDeps, 'rendering'>,
  before: readonly OdpSlide[] | undefined,
  after: readonly OdpSlide[],
  changed: Iterable<number>,
): void {
  if (hasLibreOffice(deps)) return;
  const known = new Set(
    (before ?? []).flatMap((slide) => unpaintedParts(slideParts(slide)).map((part) => part.id)),
  );
  for (const index of changed) {
    const slide = after[index];
    const stood = (part: EditableElement) => !known.has(part.id) && !standInFills(part);
    if (slide && unpaintedParts(slide.elements).some(stood)) {
      throw new ApiError(409, 'bad_request', NEEDS_LIBREOFFICE);
    }
  }
}

/**
 * Why a deck of these slides cannot be edited on this server for want of LibreOffice, or `null`:
 * with LibreOffice or the server Chrome nothing (without LibreOffice what the browser cannot draw
 * shows a stand-in, {@link plainParts}); without both nobody draws a slide.
 */
export async function withoutOfficeReason(
  deps: Pick<AppDeps, 'rendering' | 'renderer'>,
  _slides: () => Promise<readonly OdpSlide[]>,
): Promise<string | null> {
  if (hasLibreOffice(deps) || deps.renderer) return null;
  return 'Auf diesem Server fehlt LibreOffice – ohne lassen sich Folien nicht neu zeichnen.';
}

/** The parts of `elements` that only LibreOffice draws (composed: `composedParts`, no `paint`). */
export const unpaintedParts = (elements: readonly EditableElement[]): EditableElement[] =>
  composedParts(elements).filter((element) => !element.paint);

/**
 * The one fill layer of a part without `paint` whose stand-in shows it as LibreOffice lays it
 * ({@link standIn}, not striped) – where that fill is why the browser leaves it: a picture of the
 * file the server reads (PNG, JPEG, GIF, WebP), filled with a part chosen („Ausschnitt“,
 * `fillAspect`), fitted or stretched; on a box or an ellipse, not mirrored, tilted or with
 * effects, its border plain. Else `null` (striped).
 */
export function standInFills(element: EditableElement): FillLayer[] | null {
  const look = element.look;
  if (element.paint || !look || element.children || element.tilt) return null;
  if (element.kind !== 'shape' && element.kind !== 'text') return null;
  if (element.outline && element.outline.type !== 'ellipse') return null;
  if (element.flip?.x || element.flip?.y || look.stroke?.dash) return null;
  const { shadow, blur, glow, backdrop } = look.effects;
  if (shadow || blur || glow || backdrop) return null;
  const shown = look.fills.filter((layer) => layer.visible);
  const [layer] = shown;
  if (shown.length !== 1 || layer?.type !== 'image' || layer.fit === 'tile') return null;
  return /^Pictures\/[^/]+\.(png|jpe?g|gif|webp)$/i.test(layer.src) ? [layer] : null;
}

/**
 * A picture of one colour (`null`: see-through), stored once per revision – 1 × 1 pixel,
 * stretched over the slide where it shows.
 */
async function plainPicture(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id'> },
  color: string | null,
): Promise<string> {
  const key = blobKeys.slideLayer(
    target.deck.id,
    target.revision.id,
    `plain-${color?.slice(1) ?? 'none'}`,
    'image',
  );
  if ((await deps.storage.size(key)) === null) {
    const canvas = createCanvas(1, 1);
    if (color) {
      const context = canvas.getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    }
    await deps.storage.put(key, new Uint8Array(await canvas.encode('png')));
  }
  return fileUrl(key);
}

/** The slide's ground as `ground` draws it, stored once per revision and look (`null`: failed). */
async function drawnGround(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id'> },
  slide: OdpSlide,
  ground: () => Promise<Uint8Array | null>,
): Promise<string | null> {
  const look = createHash('sha256')
    .update(
      JSON.stringify([
        slide.backgroundFills,
        slide.masterColor,
        slide.masterFills,
        slide.masterElements,
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  const key = blobKeys.slideLayer(
    target.deck.id,
    target.revision.id,
    `ground-${look}`,
    'background',
  );
  if ((await deps.storage.size(key)) === null) {
    const bytes = await ground();
    if (!bytes) return null;
    await deps.storage.put(key, bytes);
  }
  return fileUrl(key);
}

/** How wide a slide is in the stand-ins' pixels (their sharpness; they are no likeness anyway). */
const STAND_IN_WIDTH = 1280;
/** A slide of no known size: LibreOffice's default (cm). */
const DEFAULT_PAGE = { width: 28, height: 15.75 };
const POINTS_PER_CM = 72 / 2.54;
/** Grey where the stand-in knows no colour (a hatch, a picture fill, a shape without a look). */
const UNKNOWN_FILL = '#9aa0a6';

/** Where a box `bbox` turned by `rotation` lies upright (0–1 of a `width` × `height` slide). */
function turnedBounds(
  bbox: { x: number; y: number; w: number; h: number },
  rotation: number,
  width: number,
  height: number,
) {
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const w = bbox.w * width;
  const h = bbox.h * height;
  const halfX = (w * cos + h * sin) / 2;
  const halfY = (w * sin + h * cos) / 2;
  const cx = (bbox.x + bbox.w / 2) * width;
  const cy = (bbox.y + bbox.h / 2) * height;
  return { x: cx - halfX, y: cy - halfY, w: halfX * 2, h: halfY * 2 };
}

/**
 * Paints a stand-in over `w` × `h` (canvas units, at 0, 0): the fill as far as it is a colour or
 * a gradient (each shown layer, see-through as it is), else see-through grey; its border; and
 * diagonal stripes over all – what marks it as a stand-in.
 */
function paintStandIn(
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  w: number,
  h: number,
  fills: readonly FillLayer[] | null,
  stroke: { color: string; width: number } | null,
  pointsToPx: number,
  drawn: {
    layers: readonly FillLayer[];
    images: ReadonlyMap<string, Image>;
    ellipse: boolean;
  } | null,
): void {
  if (drawn) {
    paintFills(context, w, h, drawn, stroke, pointsToPx);
    return;
  }
  const shown = (fills ?? []).filter((layer) => layer.visible);
  const known = shown.filter((layer) => layer.type !== 'image');
  if (known.length === 0) {
    context.globalAlpha = 0.45;
    context.fillStyle = UNKNOWN_FILL;
    context.fillRect(0, 0, w, h);
    context.globalAlpha = 1;
  }
  for (const layer of known) {
    if (layer.type === 'solid') {
      context.globalAlpha = layer.opacity;
      context.fillStyle = layer.color;
      context.fillRect(0, 0, w, h);
    } else if (layer.type === 'gradient') {
      context.globalAlpha = layer.opacity;
      paintGradient(context, layer, w, h);
    }
    context.globalAlpha = 1;
  }
  // Stripes, dark and light, so they show on any colour.
  context.save();
  context.beginPath();
  context.rect(0, 0, w, h);
  context.clip();
  context.lineWidth = 3;
  const step = 14;
  for (let d = -h; d < w + h; d += step) {
    context.strokeStyle =
      (Math.round(d / step) & 1) === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.22)';
    context.beginPath();
    context.moveTo(d, 0);
    context.lineTo(d + h, h);
    context.stroke();
  }
  context.restore();
  if (stroke && stroke.width >= 0) {
    context.strokeStyle = stroke.color;
    context.lineWidth = Math.max(1, stroke.width * pointsToPx);
    context.strokeRect(0, 0, w, h);
  }
}

/** A gradient as LibreOffice draws it (`gradientPixels`) over `w` × `h`. */
function paintGradient(
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  layer: Extract<FillLayer, { type: 'gradient' }>,
  w: number,
  h: number,
): void {
  const pw = Math.max(1, Math.round(w));
  const ph = Math.max(1, Math.round(h));
  const pixels = createCanvas(pw, ph);
  const image = pixels.getContext('2d').createImageData(pw, ph);
  image.data.set(gradientPixels(layer, pw, ph));
  pixels.getContext('2d').putImageData(image, 0, 0);
  context.drawImage(pixels, 0, 0, w, h);
}

/**
 * A part's fill as LibreOffice shows it ({@link standInFills}: one picture – filled with the part
 * chosen, `coverCrop`, fitted or stretched over the box), cut to the ellipse, its border over it.
 */
function paintFills(
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  w: number,
  h: number,
  {
    layers,
    images,
    ellipse,
  }: { layers: readonly FillLayer[]; images: ReadonlyMap<string, Image>; ellipse: boolean },
  stroke: { color: string; width: number } | null,
  pointsToPx: number,
): void {
  const outline = () => {
    context.beginPath();
    if (ellipse) context.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else context.rect(0, 0, w, h);
  };
  context.save();
  outline();
  context.clip();
  for (const layer of layers) {
    context.globalAlpha = layer.opacity;
    if (layer.type === 'solid') {
      context.fillStyle = layer.color;
      context.fillRect(0, 0, w, h);
    } else if (layer.type === 'gradient') paintGradient(context, layer, w, h);
    else {
      const image = images.get(layer.src);
      if (!image) continue;
      const [iw, ih] = [image.width, image.height];
      if (layer.fit === 'fill') {
        const crop = coverCrop(iw / ih, w / h, layer.focus ?? null);
        context.drawImage(image, crop.x * iw, crop.y * ih, crop.w * iw, crop.h * ih, 0, 0, w, h);
      } else if (layer.fit === 'fit') {
        const scale = Math.min(w / iw, h / ih);
        context.drawImage(
          image,
          (w - iw * scale) / 2,
          (h - ih * scale) / 2,
          iw * scale,
          ih * scale,
        );
      } else context.drawImage(image, 0, 0, w, h);
    }
  }
  context.restore();
  if (stroke && stroke.width >= 0) {
    context.strokeStyle = stroke.color;
    context.lineWidth = Math.max(1, stroke.width * pointsToPx);
    outline();
    context.stroke();
  }
}

/** A PNG stored once per revision under `name`, painted by `paint` when it is not yet. */
async function storedPicture(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id'> },
  name: string,
  paint: () => Promise<Uint8Array>,
): Promise<string> {
  const key = blobKeys.slideLayer(target.deck.id, target.revision.id, name, 'image');
  if ((await deps.storage.size(key)) === null) await deps.storage.put(key, await paint());
  return fileUrl(key);
}

/**
 * A stand-in for a part only LibreOffice draws, on a server without it: a picture of where it
 * lies – turned as it is, upright around that (`box`) – in its fill and border, striped
 * ({@link paintStandIn}); where its picture fill is why ({@link standInFills}) that picture as
 * LibreOffice lays it, not striped. Its text (when not live) is not drawn.
 */
async function standIn(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id'> },
  element: EditableElement,
  page: { width: number; height: number },
  picture: (src: string) => Promise<Uint8Array | null>,
): Promise<{ elementId: string; url: string | null; box: Rect | null }> {
  const width = STAND_IN_WIDTH;
  const height = (STAND_IN_WIDTH * page.height) / page.width;
  const bounds = turnedBounds(element.bbox, element.rotation, width, height);
  const box = {
    x: bounds.x / width,
    y: bounds.y / height,
    w: bounds.w / width,
    h: bounds.h / height,
  };
  const w = element.bbox.w * width;
  const h = element.bbox.h * height;
  if (!(bounds.w >= 0.5 && bounds.h >= 0.5)) return { elementId: element.id, url: null, box: null };
  const fills = element.look?.fills ?? null;
  const stroke = element.look?.stroke ?? null;
  const pointsToPx = width / (page.width * POINTS_PER_CM);
  const look = createHash('sha256')
    .update(
      JSON.stringify([
        Math.round(w),
        Math.round(h),
        element.rotation,
        fills,
        stroke,
        element.outline?.type,
        standInFills(element) ? 'fill' : 'striped',
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  const url = await storedPicture(deps, target, `stand-${look}`, async () => {
    // At most 4096 px a side (one reaching far off the slide), scaled down to fit.
    const scale = Math.min(1, 4096 / Math.max(bounds.w, bounds.h));
    const canvas = createCanvas(
      Math.max(1, Math.ceil(bounds.w * scale)),
      Math.max(1, Math.ceil(bounds.h * scale)),
    );
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    context.translate(bounds.w / 2, bounds.h / 2);
    context.rotate((element.rotation * Math.PI) / 180);
    context.translate(-w / 2, -h / 2);
    const layers = standInFills(element);
    const images = new Map<string, Image>();
    for (const layer of layers ?? []) {
      if (layer.type !== 'image' || images.has(layer.src)) continue;
      const bytes = await picture(layer.src).catch(() => null);
      const image = bytes ? await loadImage(bytes).catch(() => null) : null;
      if (image) images.set(layer.src, image);
    }
    // A picture that does not read stands in striped.
    const read = layers?.every((layer) => layer.type !== 'image' || images.has(layer.src));
    const drawn =
      layers && read ? { layers, images, ellipse: element.outline?.type === 'ellipse' } : null;
    paintStandIn(context, w, h, fills, stroke, pointsToPx, drawn);
    return new Uint8Array(await canvas.encode('png'));
  });
  return { elementId: element.id, url, box };
}

/**
 * A stand-in for a master's background the browser does not draw (`masterFills` `null`), on a
 * server without LibreOffice: the whole slide in its one colour (`masterColor`), else grey –
 * striped, as {@link standIn}.
 */
async function groundStandIn(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id'> },
  slide: OdpSlide,
  page: { width: number; height: number },
): Promise<string> {
  const width = STAND_IN_WIDTH;
  const height = Math.round((STAND_IN_WIDTH * page.height) / page.width);
  const color = slide.masterColor;
  return storedPicture(
    deps,
    target,
    `stand-ground-${color?.slice(1) ?? 'none'}-${height}`,
    async () => {
      const canvas = createCanvas(width, height);
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      paintStandIn(
        context,
        width,
        height,
        color ? [{ type: 'solid', color, opacity: 1, visible: true }] : null,
        null,
        1,
        null,
      );
      return new Uint8Array(await canvas.encode('png'));
    },
  );
}

/**
 * The colour a slide's ground shows when it is one colour – its own background, else its
 * master's (white without one), nothing of its master's shapes on it –, `undefined` when it is
 * more (a gradient, a picture, its master's shapes).
 */
function groundColor(slide: OdpSlide): string | undefined {
  if (slide.masterElements.length > 0) return undefined;
  if (!slide.ownBackground) {
    const shown = (slide.masterFills ?? []).filter((layer) => layer.visible);
    const [only] = shown;
    if (shown.length > 1 || (only && (only.type !== 'solid' || only.opacity < 1))) return undefined;
    return slide.masterColor ?? '#ffffff';
  }
  const shown = slide.backgroundFills.filter((layer) => layer.visible);
  if (shown.length === 0) return '#ffffff';
  const [only] = shown;
  return shown.length === 1 && only?.type === 'solid' && only.opacity >= 1 ? only.color : undefined;
}

/**
 * A slide's parts as `slideLayers` answers them – without LibreOffice: no element picture (each
 * `paint`, drawn by the browser), a stand-in ({@link standIn}) for each part only LibreOffice
 * draws. Composed: its master's parts apart (`masterLayers`), the master's background its one
 * colour (white without one; the browser draws `masterFills` over it – a stand-in for one it does
 * not draw), and nothing of LibreOffice's over the browser's ground (see-through). Taken apart
 * („Ebenen“): the slide without its elements – its one colour, else as `ground` draws it (the
 * server Chrome) –, each element one layer (a group too, its parts drawn by the browser on its
 * plane); `null` when the ground fails. `page`: the slide's size (cm), for the stand-ins.
 */
export async function plainParts(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id' | 'editSeq'> },
  slide: OdpSlide,
  compose: boolean,
  {
    ground = async () => null,
    page = DEFAULT_PAGE,
    picture = async () => null,
  }: {
    ground?: () => Promise<Uint8Array | null>;
    page?: { width: number; height: number };
    /** A picture of the deck's file by its path (`Pictures/…`), for a stand-in's picture fill. */
    picture?: (src: string) => Promise<Uint8Array | null>;
  } = {},
): Promise<SlideLayers | null> {
  const part = (element: EditableElement) =>
    element.paint
      ? Promise.resolve({ elementId: element.id, url: null, box: null })
      : standIn(deps, target, element, page, picture);
  // Composed a group by its parts (`composedParts`); taken apart one layer – no picture: the
  // browser draws its parts on its plane (one of them it does not draw has no stand-in there).
  const layers = await Promise.all(
    compose
      ? composedParts(slide.elements).map(part)
      : slide.elements.map((element) =>
          element.children
            ? Promise.resolve({ elementId: element.id, url: null, box: null })
            : part(element),
        ),
  );
  if (!compose) {
    const color = groundColor(slide);
    const background =
      color === undefined
        ? await drawnGround(deps, target, slide, ground)
        : await plainPicture(deps, target, color);
    return background ? { seq: target.revision.editSeq, background, layers } : null;
  }
  const [background, masterGround, masterLayers] = await Promise.all([
    plainPicture(deps, target, null),
    slide.masterFills === null && slide.masterDrawn
      ? groundStandIn(deps, target, slide, page)
      : plainPicture(deps, target, slide.masterColor ?? '#ffffff'),
    Promise.all(composedParts(slide.masterElements).map(part)),
  ]);
  return {
    seq: target.revision.editSeq,
    background,
    masterGround,
    masterLayers,
    layers,
  };
}
