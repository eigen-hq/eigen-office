import { placedBox, type LayerPlacement, type OdpDocument } from '@slider/odp';
import { type Rect, type SlideLayers, type Viewer, type ViewSlideLayers } from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { createHash } from 'node:crypto';
import { fontSubstituteFor } from '../import/libreoffice';
import { PoolBusy, type PoolPriority } from '../import/office-pool';
import { drawLayers } from '../import/pdf-pages';
import { blobKeys, fileUrl } from '../storage/blob-storage';
import { plainParts } from './browser-slides';
import { editTarget, openFile, readFile, slideIdsOf, viewTarget, type EditTarget } from './edits';
import { describeFile, fileSlides, knownFileSlides } from './edits/file-slides';
import { drawingFonts, type DrawingFonts } from './workspace-fonts';

/** A layer drawn where it lies (`toLayerBytes` placements). */
const NOT_MOVED: LayerPlacement = { scale: { x: 1, y: 1 }, shift: { x: 0, y: 0 } };

/*
 * The pictures the editor composes a slide from (`slideLayers`) and an element alone
 * (`elementAlone`): drawn by LibreOffice from the file as it draws only that slide
 * (`toDrawingBytes`, made once per file and slide), stored by what they show.
 */

/**
 * Pictures being drawn, by revision and fingerprint: a second ask waits for the first. `urgent`:
 * someone waits for it on screen (asked for so, or again so since) – drawn in the line of those.
 */
const drawing = new Map<string, { done: Promise<void>; urgent: boolean }>();

/** The one-slide copies, by file key and page; the most recent last. */
const PAGE_COPIES = 16;
const pageCopies = new Map<string, Promise<Uint8Array>>();

/**
 * A file with only page `pageIndex` drawn (`OdpDocument.toDrawingBytes`), the workspace's fonts
 * embedded, made once.
 */
function pageCopy(
  deps: AppDeps,
  fileKey: string,
  pageIndex: number,
  fonts: DrawingFonts,
  /** The file at `fileKey`, when it is in hand (not stored yet: a step being committed). */
  bytes?: Uint8Array,
): Promise<Uint8Array> {
  const id = `${fileKey}:${pageIndex}:${fonts.fingerprint}`;
  let copy = pageCopies.get(id);
  if (copy) pageCopies.delete(id);
  else {
    copy = (async () => {
      const document = await openFile(bytes ?? (await readFile(deps, fileKey)));
      document.embedFonts(await fonts.faces(document.fontFamilies()));
      return document.toDrawingBytes([pageIndex], fontSubstituteFor(fonts.families));
    })();
    // A failed copy is made again next time.
    copy.catch(() => pageCopies.delete(id));
  }
  pageCopies.set(id, copy);
  if (pageCopies.size > PAGE_COPIES) pageCopies.delete(pageCopies.keys().next().value as string);
  return copy;
}

type ToPdf = NonNullable<NonNullable<AppDeps['rendering']>['renderers']['libreOfficePdf']>;

/**
 * Draws once what `pending` names: a second ask waits for the first, and an ask someone waits
 * for (`interactive`) moves a drawing asked for ahead to the front. `draw` gets whether someone
 * waits for it now – then its pictures are drawn in the line of those too.
 */
function drawOnce(
  toPdf: ToPdf,
  pending: string,
  priority: PoolPriority,
  draw: (urgent: () => boolean) => Promise<void>,
): Promise<void> {
  const running = drawing.get(pending);
  if (running) {
    if (priority === 'interactive' && !running.urgent) {
      running.urgent = true;
      toPdf.promote?.(pending);
    }
    return running.done;
  }
  const entry = { done: Promise.resolve(), urgent: priority === 'interactive' };
  entry.done = draw(() => entry.urgent).finally(() => drawing.delete(pending));
  drawing.set(pending, entry);
  return entry.done;
}

/** LibreOffice's PDF of some pages of a prepared file; too many asked for ahead is a 503. */
function drawPages(
  toPdf: ToPdf,
  bytes: Uint8Array,
  pages: readonly number[],
  priority: PoolPriority,
  pending: string,
): Promise<Uint8Array> {
  return toPdf.pages!(bytes, pages, { priority, key: pending, prepared: true }).catch(
    (error: unknown) => {
      // Asked for ahead while many are: drawn when asked for again.
      if (error instanceof PoolBusy) {
        throw new ApiError(503, 'internal', 'Gerade zu viel zu zeichnen.');
      }
      throw error;
    },
  );
}

/**
 * What a picture is stored by: what it shows – and the workspace's fonts, so one drawn before a
 * font came is drawn again in it.
 */
const pictureId = (fingerprint: string, fonts: DrawingFonts) =>
  fonts.fingerprint
    ? createHash('sha256').update(`${fingerprint}\n${fonts.fingerprint}`).digest('hex').slice(0, 32)
    : fingerprint;

/**
 * A slide taken apart for the layers view: the slide without its elements and each element
 * alone, bottom first (`OdpDocument.toLayerBytes`). Each part is drawn once per look of its own:
 * restacked, nothing is drawn again; an element changed, only it – the parts missing in one go
 * (a page per element on white and on black). An element reaching off the slide is drawn whole
 * (moved onto its page alone): its box then reaches off the slide too.
 */
export async function slideLayers(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  slideId: string,
  priority: PoolPriority = 'interactive',
  /** For the per-element editor (`toLayerBytes` `compose`): browser-drawn elements not drawn. */
  compose = false,
): Promise<SlideLayers> {
  const target = await editTarget(deps, viewer, deckId);
  return (await layersOf(deps, target, slideId, { priority, compose, draw: true })).layers;
}

/**
 * {@link slideLayers} for everyone who may open the deck (Prüfen, the slide show) – but only what
 * is drawn already: reading never sets LibreOffice to work. Who may only look can be many (a
 * deck shown to a room, a script with a viewer's account); drawing for them would queue two pages
 * per element per slide in the pool the editors wait on. The parts are drawn when someone edits
 * the slide (and the editor draws ahead), stored by revision and fingerprint – readers get those.
 * Not drawn yet (a deck never opened in Bearbeiten): `missing` says what, and the slide's picture
 * stands in for it. Still a fingerprint per element (`toLayerBytes`, no LibreOffice): throttled
 * in the route.
 */
export async function storedSlideLayers(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  slideId: string,
  compose = false,
): Promise<ViewSlideLayers> {
  const target = await viewTarget(deps, viewer, deckId);
  const { layers, missing } = await layersOf(deps, target, slideId, {
    priority: 'background',
    compose,
    draw: false,
  });
  const notThere = new Set(missing.elements);
  // No URL for what is not drawn: a `null` there would otherwise read as "draws nothing".
  return {
    seq: layers.seq,
    background: missing.background ? null : layers.background,
    ...(layers.masterShapes && {
      masterShapes: missing.master ? { url: null, box: null } : layers.masterShapes,
    }),
    ...(layers.masterGround && !missing.master && { masterGround: layers.masterGround }),
    ...(layers.masterLayers && {
      masterLayers: layers.masterLayers.map((layer) =>
        notThere.has(layer.elementId) ? { ...layer, url: null, box: null } : layer,
      ),
    }),
    layers: layers.layers.map((layer) =>
      notThere.has(layer.elementId) ? { ...layer, url: null, box: null } : layer,
    ),
    missing,
  };
}

/**
 * Draws ahead what readers of a slide would miss (`LayerPredraw`): its composed parts (or, not
 * `compose`, each element alone – the slide show's morph and entrances), in the pool's last line
 * (`idle`) – drawn only while nothing else waits. Whether anything was drawn.
 */
export async function drawLayersAhead(
  deps: AppDeps,
  target: EditTarget,
  slideId: string,
  compose = true,
): Promise<boolean> {
  const { missing } = await layersOf(deps, target, slideId, {
    priority: 'idle',
    compose,
    draw: false,
  });
  const nothing = !missing.background && !missing.master && missing.elements.length === 0;
  if (nothing) return false;
  await layersOf(deps, target, slideId, { priority: 'idle', compose, draw: true });
  return true;
}

/** What of a slide's layers is not drawn (stored) yet. */
interface MissingLayers {
  background: boolean;
  master: boolean;
  elements: string[];
}

/** What a slide's parts are drawn by – how the editor keeps them. */
interface PartsOptions {
  priority: PoolPriority;
  compose: boolean;
  draw: boolean;
}

/** A slide's layers: drawn first where missing (`draw`), else as far as they are stored. */
async function layersOf(
  deps: AppDeps,
  target: EditTarget,
  slideId: string,
  options: PartsOptions,
): Promise<{ layers: SlideLayers; missing: MissingLayers }> {
  const fileKey = target.revision.pptxKey;
  const index = (await slideIdsOf(deps.db, target.revision.id)).indexOf(slideId);
  if (index === -1 || fileKey === null) {
    throw new ApiError(404, 'not_found', 'Die Folie gibt es nicht mehr.');
  }
  return partsOf(deps, target, { key: fileKey, index }, options);
}

/**
 * The composed parts of slide `index` (file position) of the file at `key` – drawn where missing,
 * stored as {@link slideLayers} keeps them – for the server Chrome's slide picture
 * (`services/eigen-slides.ts`). `bytes`: the file in hand, not stored yet (a step being
 * committed, the AI's copy).
 */
export async function slidePartsAt(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: { key: string; index: number; bytes?: Uint8Array },
  priority: PoolPriority,
): Promise<SlideLayers> {
  return (await partsOf(deps, target, file, { priority, compose: true, draw: true })).layers;
}

async function partsOf(
  deps: AppDeps,
  { deck, revision }: Pick<EditTarget, 'deck' | 'revision'>,
  { key: fileKey, index, bytes }: { key: string; index: number; bytes?: Uint8Array },
  { priority, compose, draw }: PartsOptions,
): Promise<{ layers: SlideLayers; missing: MissingLayers }> {
  const toPdf = deps.rendering?.renderers.libreOfficePdf;
  if (!toPdf?.pages) {
    // Without LibreOffice: every slide is made of its own parts and plain pictures, a stand-in
    // for each part the browser does not draw (`plainParts`).
    const file =
      knownFileSlides(fileKey) ??
      (bytes ? await describeFile(await openFile(bytes), null) : await fileSlides(deps, fileKey));
    const slide = file.slides[index];
    // The file opened only for a picture fill's stand-in, once.
    let opened: Promise<OdpDocument> | undefined;
    const picture = async (src: string) =>
      (
        await (opened ??= (async () => openFile(bytes ?? (await readFile(deps, fileKey))))())
      ).picture(src);
    const plain = slide
      ? await plainParts(deps, { deck, revision }, slide, compose, {
          // Taken apart, a ground of more than one colour from the server Chrome (it composes
          // the slide from these very parts – no loop).
          ground: async () =>
            (await import('./eigen-slides')).eigenGround(
              deps,
              { deck, revision },
              { key: fileKey, index, bytes },
              slide,
            ),
          page: file.pageSize,
          picture,
        })
      : null;
    if (plain) {
      return { layers: plain, missing: { background: false, master: false, elements: [] } };
    }
    throw new ApiError(409, 'bad_request', 'Folien werden hier nicht gezeichnet.');
  }
  const fonts = await drawingFonts(deps, deck.workspaceId);
  const document = await openFile(await pageCopy(deps, fileKey, index, fonts, bytes));
  const drawing = await document.toLayerBytes(index, fontSubstituteFor(fonts.families), {
    compose,
  });
  // Each drawn part's two pages, by its place in the stack (one the browser draws has none) –
  // composed, after the master's background alone; its master's parts first.
  const pagesOf = new Map<number, number[]>();
  const [, ...afterSlide] = drawing.pages;
  const masterPages = drawing.masterGround === null ? [] : afterSlide.slice(0, 1);
  {
    const pairs = afterSlide.slice(masterPages.length);
    let next = 0;
    drawing.layers.forEach((fingerprint, at) => {
      if (fingerprint === null) return;
      pagesOf.set(at, pairs.slice(next, next + 2));
      next += 2;
    });
  }
  const key = (fingerprint: string, part: 'background' | 'image' | 'box') =>
    blobKeys.slideLayer(deck.id, revision.id, pictureId(fingerprint, fonts), part);
  const background = key(drawing.background, 'background');
  const drawBackground = (await deps.storage.size(background)) === null;
  const ground = drawing.masterGround && key(drawing.masterGround, 'background');
  // The master's background drawn once per master.
  const drawMaster = ground !== null && (await deps.storage.size(ground)) === null;
  // The elements not drawn yet, each once (two alike are one).
  const missing = [
    ...new Map(
      (
        await Promise.all(
          drawing.layers.map(async (fingerprint, at) =>
            fingerprint !== null && (await deps.storage.size(key(fingerprint, 'box'))) === null
              ? [at]
              : [],
          ),
        )
      )
        .flat()
        .map((at) => [drawing.layers[at] as string, at]),
    ).values(),
  ];
  const missingPrints = new Set(missing.map((at) => drawing.layers[at]));
  if (draw && (drawBackground || drawMaster || missing.length > 0)) {
    const pending = `${revision.id}:layers:${drawBackground ? drawing.background : ''}:${
      drawMaster ? drawing.masterGround : ''
    }:${missing.map((at) => drawing.layers[at]).join(',')}`;
    await drawOnce(toPdf, pending, priority, async (urgent) => {
      // The slide's page, then each part's two – the master's background on its own.
      const [first = 0] = drawing.pages;
      const pages = [
        ...(drawBackground ? [first] : []),
        ...missing.flatMap((at) => pagesOf.get(at) ?? []),
      ];
      const [drawn, masterDrawn] = await Promise.all([
        pages.length > 0
          ? drawPages(toPdf, drawing.bytes, pages, priority, pending).then((pdf) =>
              drawLayers(pdf, { interactive: urgent(), background: drawBackground }),
            )
          : { background: null, layers: [] },
        drawMaster
          ? drawPages(toPdf, drawing.bytes, masterPages, priority, `${pending}:master`).then(
              (pdf) => drawLayers(pdf, { interactive: urgent() }),
            )
          : null,
      ]);
      const elementLayers = drawn.layers;
      await Promise.all([
        drawn.background && deps.storage.put(background, drawn.background),
        masterDrawn?.background && deps.storage.put(ground as string, masterDrawn.background),
        ...missing.map(async (at, i) => {
          const fingerprint = drawing.layers[at] as string;
          const layer = elementLayers[i];
          if (layer?.image) await deps.storage.put(key(fingerprint, 'image'), layer.image);
          // Written last: the picture is there once it is.
          const box = layer?.image ? layer.box : null;
          await deps.storage.put(
            key(fingerprint, 'box'),
            new TextEncoder().encode(JSON.stringify(box)),
          );
        }),
      ]);
    });
  }
  const layers = await Promise.all(
    drawing.elementIds.map(async (elementId, at) => {
      const fingerprint = drawing.layers[at];
      // Drawn by the browser: no picture of it.
      if (fingerprint == null) return { elementId, url: null, box: null };
      const stored = await deps.storage.get(key(fingerprint, 'box'));
      const box = JSON.parse(
        new TextDecoder().decode(stored ?? new TextEncoder().encode('null')),
      ) as SlideLayers['layers'][number]['box'];
      const placed = box && placedBox(box, drawing.placements[at] ?? NOT_MOVED);
      return { elementId, url: box ? fileUrl(key(fingerprint, 'image')) : null, box: placed };
    }),
  );
  return {
    layers: {
      seq: revision.editSeq,
      background: fileUrl(background),
      ...(ground && { masterGround: fileUrl(ground) }),
      // Composed: the master's parts first, then the slide's elements.
      ...(compose && { masterLayers: layers.slice(0, drawing.masterParts) }),
      layers: layers.slice(drawing.masterParts),
    },
    // Drawn just now, nothing is; else what was missing before is still.
    missing: draw
      ? { background: false, master: false, elements: [] }
      : {
          background: drawBackground,
          master: drawMaster,
          elements: drawing.elementIds.filter((_, at) => {
            const fingerprint = drawing.layers[at];
            return fingerprint != null && missingPrints.has(fingerprint);
          }),
        },
  };
}

/**
 * One element alone, drawn by the server Chrome on white and on black and matted
 * (`eigenElementAlone`) – from a file not stored yet (the AI's copy of the deck) or the deck's own:
 * its picture (PNG, see-through around it), where it lies on the slide, and its address
 * (`source`, without query), which a tilt names as drawn from (`ElementTilt.source`). Stored by
 * what it shows, so the same element drawn again has the same address. `null` when it draws
 * nothing or the browser does not draw it (no `paint`).
 */
export async function elementAlone(
  deps: AppDeps,
  target: { deckId: string; revisionId: string; workspaceId: string },
  bytes: Uint8Array,
  pageIndex: number,
  elementId: string,
): Promise<{ image: Uint8Array; box: Rect; key: string; source: string } | null> {
  if (!deps.renderer) {
    throw new ApiError(409, 'bad_request', 'Folien werden hier nicht gezeichnet.');
  }
  const { eigenElementAlone } = await import('./eigen-slides');
  const alone = await eigenElementAlone(deps, target.workspaceId, bytes, pageIndex, elementId);
  if (!alone) return null;
  const id = createHash('sha256').update(alone.image).digest('hex').slice(0, 32);
  const key = blobKeys.slideLayer(target.deckId, target.revisionId, `alone-${id}`, 'image');
  await deps.storage.put(key, alone.image);
  const url = fileUrl(key);
  return { image: alone.image, box: alone.box, key, source: url.split('?')[0] ?? url };
}

/** The deck's own elements alone ({@link editedElementAlone}), by file and element; latest last. */
const ALONE_KEPT = 32;
const alonePictures = new Map<string, Promise<{ key: string; box: Rect } | null>>();

/**
 * An element of the deck as it is now, alone ({@link elementAlone}) – what the editor's tilt draws
 * its tilted picture from. Drawn once per file and element; `null` when it cannot be (no `paint`,
 * draws nothing).
 */
export async function editedElementAlone(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  slideId: string,
  elementId: string,
): Promise<{ seq: number; picture: { url: string; box: Rect } | null }> {
  const { deck, revision } = await editTarget(deps, viewer, deckId);
  const fileKey = revision.pptxKey;
  const index = (await slideIdsOf(deps.db, revision.id)).indexOf(slideId);
  if (index === -1 || fileKey === null) {
    throw new ApiError(404, 'not_found', 'Die Folie gibt es nicht mehr.');
  }
  const id = `${fileKey}:${elementId}`;
  let picture = alonePictures.get(id);
  if (picture) alonePictures.delete(id);
  else {
    picture = (async () => {
      const alone = await elementAlone(
        deps,
        { deckId: deck.id, revisionId: revision.id, workspaceId: deck.workspaceId },
        await readFile(deps, fileKey),
        index,
        elementId,
      );
      return alone && { key: alone.key, box: alone.box };
    })();
    // A failed one is drawn again next time.
    picture.catch(() => alonePictures.delete(id));
  }
  alonePictures.set(id, picture);
  if (alonePictures.size > ALONE_KEPT) {
    alonePictures.delete(alonePictures.keys().next().value as string);
  }
  const drawn = await picture;
  return { seq: revision.editSeq, picture: drawn && { url: fileUrl(drawn.key), box: drawn.box } };
}
