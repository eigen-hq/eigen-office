import { createHash } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import type { OdpSlide } from '@slider/odp';
import {
  composable,
  drawnParts,
  picturesInFile,
  slideParts,
  type EditableElement,
  type SlideLayers,
} from '@slider/shared';
import type { AppDeps } from '../deps';
import type { DeckRow, RevisionRow } from '../db/schema';
import { ApiError } from '../http/errors';
import { blobKeys, fileUrl } from '../storage/blob-storage';

/*
 * Editing without LibreOffice (docs/plan-eigenes-format.md, Phase 2 „Editor ohne LibreOffice,
 * Teil 1“): a slide the browser draws whole – nothing on it LibreOffice draws (no layer), its
 * pictures the file's, of its master a background of one colour at most – needs LibreOffice for
 * nothing. Its parts ({@link plainParts}) are the browser's and two plain pictures, its slide
 * picture and PDF come from the server Chrome. A deck with any other slide stays blocked on a
 * server without LibreOffice ({@link withoutOfficeReason}).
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
 * Why a deck of these slides cannot be edited on this server for want of LibreOffice, or `null`:
 * with LibreOffice nothing; without it and without the server Chrome nobody draws a slide; with
 * the server Chrome only a slide it cannot draw whole without LibreOffice blocks it.
 */
export async function withoutOfficeReason(
  deps: Pick<AppDeps, 'rendering' | 'renderer'>,
  slides: () => Promise<readonly OdpSlide[]>,
): Promise<string | null> {
  if (hasLibreOffice(deps)) return null;
  if (!deps.renderer) {
    return 'Auf diesem Server fehlt LibreOffice – ohne lassen sich Folien nicht neu zeichnen.';
  }
  // A file that cannot be read is no deck the browser draws.
  const all = await slides().catch(() => null);
  return all?.every(browserDrawsWhole)
    ? null
    : 'Auf diesem Server fehlt LibreOffice – und diese Präsentation hat ein Element, das der Browser noch nicht selbst zeichnen kann.';
}

/** Each element as composed: a group by its parts. */
const leaves = (elements: readonly EditableElement[]): EditableElement[] =>
  elements.flatMap((element) => (element.children ? leaves(element.children) : [element]));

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
 * The parts of a slide the browser draws whole ({@link browserDrawsWhole}), as `slideLayers`
 * answers them – without LibreOffice: no element picture (each `paint`, drawn by the browser).
 * Composed: its master's parts apart (`masterLayers`, each drawn by the browser), the master's
 * background its one colour (white without one; the browser draws `masterFills` over it), and
 * nothing of LibreOffice's over the browser's ground (see-through). Taken apart („Ebenen“): the
 * slide without its elements – its one colour, else as `ground` draws it (the server Chrome) –,
 * each element one layer (a group too, its parts drawn by the browser on its plane); `null` when
 * the ground fails.
 */
export async function plainParts(
  deps: Pick<AppDeps, 'storage'>,
  target: { deck: Pick<DeckRow, 'id'>; revision: Pick<RevisionRow, 'id' | 'editSeq'> },
  slide: OdpSlide,
  compose: boolean,
  ground: () => Promise<Uint8Array | null> = async () => null,
): Promise<SlideLayers | null> {
  // Composed a group by its parts; taken apart one layer – no picture: the browser draws its parts.
  const layers = (compose ? leaves(slide.elements) : slide.elements).map((element) => ({
    elementId: element.id,
    url: null,
    box: null,
  }));
  if (!compose) {
    const color = groundColor(slide);
    const background =
      color === undefined
        ? await drawnGround(deps, target, slide, ground)
        : await plainPicture(deps, target, color);
    return background ? { seq: target.revision.editSeq, background, layers } : null;
  }
  const [background, masterGround] = await Promise.all([
    plainPicture(deps, target, null),
    plainPicture(deps, target, slide.masterColor ?? '#ffffff'),
  ]);
  return {
    seq: target.revision.editSeq,
    background,
    masterGround,
    masterLayers: leaves(slide.masterElements).map((element) => ({
      elementId: element.id,
      url: null,
      box: null,
    })),
    layers,
  };
}
