import type { OdpDocument } from '@slider/odp';
import { type Rect, type SlideLayers, type Viewer, type ViewSlideLayers } from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { createHash } from 'node:crypto';
import { blobKeys, fileUrl } from '../storage/blob-storage';
import { plainParts } from './browser-slides';
import { editTarget, openFile, readFile, slideIdsOf, viewTarget, type EditTarget } from './edits';
import { describeFile, fileSlides, knownFileSlides } from './edits/file-slides';

/*
 * The parts the editor composes a slide from (`slideLayers`) and an element alone
 * (`elementAlone`): the slide's own parts and plain pictures (`plainParts`), a ground of more
 * than one colour and an element alone drawn by the server Chrome.
 */

/**
 * A slide taken apart for the layers view: its ground, the master's parts (`compose`) and its
 * elements, bottom first – what the browser draws has no picture, what neither it nor the server
 * Chrome draws a stand-in (`plainParts`).
 */
export async function slideLayers(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  slideId: string,
  /** For the per-element editor: the master's parts too. */
  compose = false,
): Promise<SlideLayers> {
  const target = await editTarget(deps, viewer, deckId);
  return layersOf(deps, target, slideId, compose);
}

/** {@link slideLayers} for everyone who may open the deck (Prüfen, the slide show). */
export async function storedSlideLayers(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  slideId: string,
  compose = false,
): Promise<ViewSlideLayers> {
  const target = await viewTarget(deps, viewer, deckId);
  return layersOf(deps, target, slideId, compose);
}

/** A slide's layers, by its id. */
async function layersOf(
  deps: AppDeps,
  target: EditTarget,
  slideId: string,
  compose: boolean,
): Promise<SlideLayers> {
  const fileKey = target.revision.fileKey;
  const index = (await slideIdsOf(deps.db, target.revision.id)).indexOf(slideId);
  if (index === -1 || fileKey === null) {
    throw new ApiError(404, 'not_found', 'Die Folie gibt es nicht mehr.');
  }
  return partsOf(deps, target, { key: fileKey, index }, compose);
}

/**
 * The composed parts of slide `index` (file position) of the file at `key`, for the server
 * Chrome's slide picture (`services/eigen-slides.ts`). `bytes`: the file in hand, not stored yet
 * (a step being committed, the AI's copy).
 */
export function slidePartsAt(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: { key: string; index: number; bytes?: Uint8Array },
): Promise<SlideLayers> {
  return partsOf(deps, target, file, true);
}

async function partsOf(
  deps: AppDeps,
  { deck, revision }: Pick<EditTarget, 'deck' | 'revision'>,
  { key: fileKey, index, bytes }: { key: string; index: number; bytes?: Uint8Array },
  compose: boolean,
): Promise<SlideLayers> {
  const file =
    knownFileSlides(fileKey) ??
    (bytes ? await describeFile(await openFile(bytes), null) : await fileSlides(deps, fileKey));
  const slide = file.slides[index];
  // The file opened only for a picture fill's stand-in, once.
  let opened: Promise<OdpDocument> | undefined;
  const picture = async (src: string) =>
    (await (opened ??= (async () => openFile(bytes ?? (await readFile(deps, fileKey))))())).picture(
      src,
    );
  const plain = slide
    ? await plainParts(deps, { deck, revision }, slide, compose, {
        // Taken apart, a ground of more than one colour from the server Chrome (it composes the
        // slide from these very parts – no loop).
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
  if (!plain) throw new ApiError(409, 'bad_request', 'Folien werden hier nicht gezeichnet.');
  return plain;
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
  const fileKey = revision.fileKey;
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
