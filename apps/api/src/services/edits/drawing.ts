import { eq, inArray, or } from 'drizzle-orm';
import type { OdpSlide } from '@slider/odp';
import { runInBackground, runLater } from '../../background-work';
import { slideVersions } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { ApiError } from '../../http/errors';
import { blobKeys } from '../../storage/blob-storage';
import { eigenSlideImages, logNoImage } from '../eigen-slides';
import { notEditable, type EditTarget } from './target';

/*
 * Drawing the slides a step changed by the server Chrome (its 1280 picture while someone waits,
 * the 3840 one after) and deleting the pictures no slide shows any more.
 */

export interface DrawnSlide {
  imageKey: string;
  thumbnailKey: string;
  /** Who drew it (`slide_versions.renderer`). */
  renderer?: 'eigen';
}

/** What {@link drawSlides} drew quick: the server Chrome's 3840 pictures still to come. */
export interface QuickDrawing {
  /** Slides the server Chrome drew, their 3840 picture to come (stored with its 1280 for now). */
  full?: Map<number, Promise<Uint8Array>>;
}

/** Where the drawn file will be stored and its page size, for the server Chrome. */
export interface EigenTarget {
  key: string;
  pageSize: { width: number; height: number };
}

/**
 * Draws some slides of a file (0-based file positions of visible slides) by the server Chrome,
 * stores their images under the revision and returns them by position. `quick`: each stored with
 * its 1280 picture for now, {@link sharpenLater} swaps in the 3840 one once the step is committed.
 * A slide it did not draw is a 503, to try again.
 */
export async function drawSlides(
  deps: AppDeps,
  target: EditTarget,
  bytes: Uint8Array,
  slides: readonly OdpSlide[],
  indices: Iterable<number>,
  eigen: EigenTarget,
  quick?: QuickDrawing,
): Promise<Map<number, DrawnSlide>> {
  // Hidden slides are not drawn – variants are: they show above their slide.
  const visible = [...indices].filter((index) => {
    const slide = slides[index];
    return slide && (!slide.hidden || slide.variantOf !== null);
  });
  if (visible.length === 0) return new Map();
  if (!deps.renderer) throw notEditable('Folien werden hier nicht gezeichnet.');
  const drawn = await drawByChrome(deps, target, bytes, slides, visible, eigen, quick);
  if (visible.some((index) => !drawn.has(index))) {
    const stored = [...drawn.values()].flatMap((keys) => [keys.imageKey, keys.thumbnailKey]);
    await Promise.all([...new Set(stored)].map((key) => deps.storage.delete(key).catch(() => {})));
    throw new ApiError(
      503,
      'internal',
      'Die Folie ließ sich gerade nicht zeichnen. Bitte versuch es gleich noch einmal.',
    );
  }
  return drawn;
}

/**
 * The slides of `visible` the server Chrome draws whole, stored: with `quick` its 1280 picture
 * stands in for the 3840 one ({@link sharpenLater} swaps it), else both are waited for.
 */
async function drawByChrome(
  deps: AppDeps,
  target: EditTarget,
  bytes: Uint8Array,
  slides: readonly OdpSlide[],
  visible: readonly number[],
  eigen: EigenTarget,
  quick?: QuickDrawing,
): Promise<Map<number, DrawnSlide>> {
  const drawn = new Map<number, DrawnSlide>();
  const pictures = await eigenSlideImages(
    deps,
    target,
    { key: eigen.key, bytes, pageSize: eigen.pageSize, slides },
    visible,
  );
  if (pictures.size === 0) return drawn;
  const stored: string[] = [];
  try {
    await Promise.all(
      [...pictures].map(async ([index, picture]) => {
        const thumbnailKey = blobKeys.slideRender(target.deck.id, target.revision.id, 'webp');
        stored.push(thumbnailKey);
        await deps.storage.put(thumbnailKey, picture.thumbnail);
        if (quick) {
          (quick.full ??= new Map()).set(index, picture.image);
          drawn.set(index, { imageKey: thumbnailKey, thumbnailKey, renderer: 'eigen' });
          return;
        }
        const image = await picture.image.catch(
          logNoImage(deps, target.deck.id, index, 'its 1280 picture stands in'),
        );
        let imageKey = thumbnailKey;
        if (image) {
          imageKey = blobKeys.slideRender(target.deck.id, target.revision.id, 'webp');
          stored.push(imageKey);
          await deps.storage.put(imageKey, image);
        }
        drawn.set(index, { imageKey, thumbnailKey, renderer: 'eigen' });
      }),
    );
  } catch (error) {
    await Promise.all(stored.map((key) => deps.storage.delete(key).catch(() => {})));
    throw error;
  }
  return drawn;
}

/**
 * A slide picture replaced (its 1280 stand-in by the 3840 one, either by a later step's) is deleted this
 * much later: a viewer handed its URL just before still loads it – deleted at once, that load was
 * a 404 and the slide a broken picture for a moment.
 */
const REPLACED_PICTURE_GRACE_MS = 5 * 60_000;

/**
 * Replaces the 1280 pictures that stood in for a committed step's slides by their 3840 one (after
 * what someone waits for). Viewers are told the slides changed. Best effort, in the background: a
 * picture that is not replaced stays the 1280 one.
 */
export function sharpenLater(
  deps: AppDeps,
  target: EditTarget,
  { full }: QuickDrawing,
  drawn: ReadonlyMap<number, DrawnSlide>,
): void {
  if (!full || full.size === 0) return;
  runInBackground(deps, async () => {
    const swapped = await fullSize(deps, target, full, drawn);
    if (swapped) deps.live?.slidesChanged(target.deck.id);
  });
}

/**
 * {@link sharpenLater} for the server Chrome's slides: their 3840 picture stored and named where
 * the 1280 one stood in (it stays their small picture). Whether any was.
 */
async function fullSize(
  deps: AppDeps,
  target: EditTarget,
  full: ReadonlyMap<number, Promise<Uint8Array>>,
  drawn: ReadonlyMap<number, DrawnSlide>,
): Promise<boolean> {
  let swapped = false;
  await Promise.all(
    [...full].map(async ([index, image]) => {
      const small = drawn.get(index)?.thumbnailKey;
      if (!small) return;
      try {
        const bytes = await image;
        const key = blobKeys.slideRender(target.deck.id, target.revision.id, 'webp');
        await deps.storage.put(key, bytes);
        const rows = await deps.db
          .update(slideVersions)
          .set({ imageKey: key })
          .where(eq(slideVersions.imageKey, small))
          .returning({ id: slideVersions.id });
        if (rows.length > 0) swapped = true;
        // Replaced meanwhile by a newer step: this one is not needed.
        else await deps.storage.delete(key).catch(() => {});
      } catch (error) {
        // Its 1280 picture stays the large one too.
        deps.log.warn(`Server Chrome: no 3840 picture of slide ${index + 1}`, error);
      }
    }),
  );
  return swapped;
}

/** {@link dropUnusedImages} once `graceMs` ({@link REPLACED_PICTURE_GRACE_MS}) is over. */
export function dropUnusedImagesLater(
  deps: Pick<AppDeps, 'db' | 'storage' | 'log' | 'background'>,
  keys: readonly string[],
  graceMs = REPLACED_PICTURE_GRACE_MS,
): void {
  if (keys.length === 0) return;
  runLater(deps, graceMs, () =>
    dropUnusedImages(deps, keys).catch((error: unknown) =>
      deps.log.warn('Could not delete replaced slide pictures', error),
    ),
  );
}

/** Deletes blobs no row refers to any more; best effort. */
export async function dropUnusedImages(
  deps: Pick<AppDeps, 'db' | 'storage'>,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;
  const used = await deps.db
    .select({ imageKey: slideVersions.imageKey, thumbnailKey: slideVersions.thumbnailKey })
    .from(slideVersions)
    .where(
      or(
        inArray(slideVersions.imageKey, [...keys]),
        inArray(slideVersions.thumbnailKey, [...keys]),
      ),
    );
  const keep = new Set(used.flatMap((row) => [row.imageKey, row.thumbnailKey]));
  await Promise.all(
    keys.filter((key) => !keep.has(key)).map((key) => deps.storage.delete(key).catch(() => {})),
  );
}
