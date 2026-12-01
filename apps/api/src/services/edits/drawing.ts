import { eq, inArray, or } from 'drizzle-orm';
import type { OdpDocument, OdpSlide } from '@slider/odp';
import { runInBackground, runLater } from '../../background-work';
import { slideVersions } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { ApiError } from '../../http/errors';
import { ConversionAborted, fontSubstituteFor } from '../../import/libreoffice';
import { rasterizePdf } from '../../import/pdf-pages';
import { blobKeys } from '../../storage/blob-storage';
import { browserDrawsWhole, hasLibreOffice, NEEDS_LIBREOFFICE } from '../browser-slides';
import { eigenSlideImages, logNoImage, type EigenFile } from '../eigen-slides';
import { drawingFonts } from '../workspace-fonts';
import { notEditable, openFile, type EditTarget } from './target';

/*
 * Drawing the slides a step changed – by the server Chrome where it draws them whole (its 1280
 * picture while someone waits, the 3840 one after), else with LibreOffice (quick JPEG while
 * someone waits, its WebP after) – and deleting the pictures no slide shows any more.
 */

export interface DrawnSlide {
  imageKey: string;
  thumbnailKey: string;
  /** Who drew it (`slide_versions.renderer`); LibreOffice when not said. */
  renderer?: 'eigen' | 'libreoffice';
}

/** What {@link drawSlides} drew quick: its PDF and the slides of its pages, in order. */
export interface QuickDrawing {
  pdf?: Uint8Array;
  order?: readonly number[];
  /** Slides the server Chrome drew, their 3840 picture to come (stored with its 1280 for now). */
  full?: Map<number, Promise<Uint8Array>>;
  /** Slides LibreOffice drew for now, the server Chrome to draw them after (many at once). */
  upgrade?: { file: EigenFile; indices: readonly number[] };
}

/**
 * At most this many slides of a step are drawn by the server Chrome while someone waits: each
 * new slide's layers are drawn by LibreOffice one by one first, where LibreOffice draws many
 * slides in one go (25 copied slides: 8.6 s against 2.3 s) – those are drawn by LibreOffice and
 * then again by the server Chrome, after.
 */
const CHROME_WHILE_WAITING = 4;

/** Where the drawn file will be stored and its page size: the server Chrome may draw it. */
export interface EigenTarget {
  key: string;
  pageSize: { width: number; height: number };
}

/**
 * Draws some slides of a file (0-based file positions of visible slides) – by the server Chrome
 * with `eigen` where it draws them whole, the rest with LibreOffice –, stores their images under
 * the revision and returns them by position.
 */
export async function drawSlides(
  deps: AppDeps,
  target: EditTarget,
  bytes: Uint8Array,
  slides: readonly OdpSlide[],
  indices: Iterable<number>,
  /** `bytes` already open, to be used for nothing else afterwards: spares opening it again. */
  opened?: OdpDocument,
  /**
   * Stored as JPEG for now (a tenth of WebP's time at full size); `quick` gets what
   * {@link sharpenLater} needs to replace them by their WebP once the step is committed.
   */
  quick?: QuickDrawing,
  eigen?: EigenTarget,
): Promise<Map<number, DrawnSlide>> {
  const drawn = new Map<number, DrawnSlide>();
  const changed = [...indices];
  // Without LibreOffice a slide the browser cannot draw whole – any of the file, hidden too, one
  // a master changed under it – refuses the step: nothing would draw it, and the deck could not be
  // opened again here.
  if (!hasLibreOffice(deps) && !slides.every(browserDrawsWhole)) {
    throw notEditable(NEEDS_LIBREOFFICE);
  }
  // Hidden slides are not drawn – variants are: they show above their slide.
  let visible = changed.filter((index) => {
    const slide = slides[index];
    return slide && (!slide.hidden || slide.variantOf !== null);
  });
  if (visible.length === 0) return drawn;
  // Without LibreOffice the server Chrome draws them all now – nothing would draw them meanwhile.
  if (eigen && quick && hasLibreOffice(deps) && visible.length > CHROME_WHILE_WAITING) {
    quick.upgrade = {
      file: { key: eigen.key, bytes, pageSize: eigen.pageSize, slides },
      indices: visible,
    };
  } else if (eigen) {
    const byChrome = await drawByChrome(deps, target, bytes, slides, visible, eigen, quick);
    for (const [index, keys] of byChrome) drawn.set(index, keys);
    visible = visible.filter((index) => !drawn.has(index));
    if (visible.length === 0) return drawn;
  }
  const toPdf = deps.rendering?.renderers.libreOfficePdf;
  if (!toPdf?.pages) {
    // Without LibreOffice: the server Chrome did not draw a slide it can now – tried again.
    if (!eigen || !deps.renderer) throw notEditable('Auf diesem Server fehlt LibreOffice.');
    throw new ApiError(
      503,
      'internal',
      'Die Folie ließ sich gerade nicht zeichnen. Bitte versuch es gleich noch einmal.',
    );
  }
  // LibreOffice's page range counts every slide, hidden ones too (it draws only the others).
  const pages = visible.map((index) => index + 1);
  let pdf: Uint8Array;
  try {
    // Only the pages drawn, as LibreOffice is to draw them – in the workspace's own fonts.
    const fonts = await drawingFonts(deps, target.deck.workspaceId);
    const document = opened ?? (await openFile(bytes));
    document.embedFonts(await fonts.faces(document.fontFamilies()));
    const deck = await document.toDrawingBytes(visible, fontSubstituteFor(fonts.families));
    pdf = await toPdf.pages(deck, pages, { prepared: true });
  } catch (error) {
    if (error instanceof ConversionAborted) throw error;
    deps.log.warn(`LibreOffice could not draw edited slides of deck ${target.deck.id}`, error);
    throw new ApiError(
      503,
      'internal',
      'Die Folie ließ sich gerade nicht zeichnen. Bitte versuch es gleich noch einmal.',
    );
  }
  let next = 0;
  // Every key put, those of a page whose second picture failed too.
  const stored: string[] = [];
  try {
    await rasterizePdf(
      pdf,
      async (images) => {
        const index = visible[next++];
        if (index === undefined) return;
        const keys = {
          imageKey: blobKeys.slideRender(
            target.deck.id,
            target.revision.id,
            quick ? 'jpg' : 'webp',
          ),
          thumbnailKey: blobKeys.slideRender(target.deck.id, target.revision.id, 'webp'),
        };
        stored.push(keys.imageKey, keys.thumbnailKey);
        await Promise.all([
          deps.storage.put(keys.imageKey, images.image),
          deps.storage.put(keys.thumbnailKey, images.thumbnail),
        ]);
        drawn.set(index, keys);
      },
      // Someone waits for it on screen: not after a running import.
      {
        expectedPages: visible.length,
        interactive: true,
        picture: quick ? 'quick' : 'slide',
      },
    );
  } catch (error) {
    // The pages drawn before it failed would be named by nothing.
    stored.push(...[...drawn.values()].flatMap((keys) => [keys.imageKey, keys.thumbnailKey]));
    await Promise.all([...new Set(stored)].map((key) => deps.storage.delete(key).catch(() => {})));
    throw error;
  }
  if (quick) {
    quick.pdf = pdf;
    quick.order = visible;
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
 * A slide picture replaced (its quick JPEG by the WebP, either by a later step's) is deleted this
 * much later: a viewer handed its URL just before still loads it – deleted at once, that load was
 * a 404 and the slide a broken picture for a moment.
 */
const REPLACED_PICTURE_GRACE_MS = 5 * 60_000;

/**
 * Replaces the JPEG pictures of a committed step by their WebP (drawn from the same PDF, after
 * what someone waits for): the same pixels at about half the bytes for everyone who looks at
 * the slide later. Viewers are told the slides changed, so they load the WebP; the JPEG goes a
 * while later, once nothing names it. Best effort, in the background: a picture that is not
 * replaced stays JPEG.
 */
export function sharpenLater(
  deps: AppDeps,
  target: EditTarget,
  quick: QuickDrawing,
  drawn: ReadonlyMap<number, DrawnSlide>,
): void {
  const { pdf, order, full } = quick;
  if (full && full.size > 0) {
    runInBackground(deps, async () => {
      const swapped = await fullSize(deps, target, full, drawn);
      if (swapped) deps.live?.slidesChanged(target.deck.id);
    });
  }
  if (!pdf || !order || order.length === 0) return;
  const { upgrade } = quick;
  runInBackground(deps, async () => {
    try {
      // Drawn again by the server Chrome first; what it does not draw is sharpened.
      const upgraded = upgrade ? await drawAgainByChrome(deps, target, upgrade, drawn) : [];
      const left = new Map(drawn);
      for (const index of upgraded) left.delete(index);
      const replaced = await sharpen(deps, target, pdf, order, left);
      if (replaced.length === 0) return;
      deps.live?.slidesChanged(target.deck.id);
      dropUnusedImagesLater(deps, replaced);
    } catch (error) {
      if (!(error instanceof ConversionAborted)) {
        deps.log.warn(`Could not sharpen the edited slides of deck ${target.deck.id}`, error);
      }
    }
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

/**
 * {@link QuickDrawing.upgrade}: the slides LibreOffice drew for a step drawn again by the server
 * Chrome (after what someone waits for), their pictures and renderer replaced where a newer step
 * did not replace them already. The positions replaced; viewers are told, the old pictures go a
 * while later.
 */
async function drawAgainByChrome(
  deps: AppDeps,
  target: EditTarget,
  { file, indices }: NonNullable<QuickDrawing['upgrade']>,
  drawn: ReadonlyMap<number, DrawnSlide>,
): Promise<number[]> {
  const pictures = await eigenSlideImages(deps, target, file, indices, { priority: 'background' });
  const upgraded: number[] = [];
  const replaced: string[] = [];
  await Promise.all(
    [...pictures].map(async ([index, picture]) => {
      const before = drawn.get(index);
      if (!before) return;
      const keys = [
        blobKeys.slideRender(target.deck.id, target.revision.id, 'webp'),
        blobKeys.slideRender(target.deck.id, target.revision.id, 'webp'),
      ] as const;
      try {
        const image = await picture.image;
        await Promise.all([
          deps.storage.put(keys[0], image),
          deps.storage.put(keys[1], picture.thumbnail),
        ]);
        const rows = await deps.db
          .update(slideVersions)
          .set({ imageKey: keys[0], thumbnailKey: keys[1], renderer: 'eigen' })
          .where(eq(slideVersions.imageKey, before.imageKey))
          .returning({ id: slideVersions.id });
        if (rows.length > 0) {
          upgraded.push(index);
          replaced.push(before.imageKey, before.thumbnailKey);
          return;
        }
      } catch (error) {
        deps.log.warn(`Server Chrome: slide ${index + 1} not drawn again`, error);
      }
      await Promise.all(keys.map((key) => deps.storage.delete(key).catch(() => {})));
    }),
  );
  if (upgraded.length > 0) {
    deps.live?.slidesChanged(target.deck.id);
    dropUnusedImagesLater(deps, replaced);
  }
  return upgraded;
}

/** {@link sharpenLater}'s pictures: the JPEG keys replaced by a WebP. */
async function sharpen(
  deps: AppDeps,
  target: EditTarget,
  pdf: Uint8Array,
  order: readonly number[],
  drawn: ReadonlyMap<number, DrawnSlide>,
): Promise<string[]> {
  const replaced: string[] = [];
  let next = 0;
  await rasterizePdf(
    pdf,
    async (images) => {
      const index = order[next++];
      const jpeg = index === undefined ? undefined : drawn.get(index)?.imageKey;
      if (!jpeg) return;
      const key = blobKeys.slideRender(target.deck.id, target.revision.id, 'webp');
      await deps.storage.put(key, images.image);
      const rows = await deps.db
        .update(slideVersions)
        .set({ imageKey: key })
        .where(eq(slideVersions.imageKey, jpeg))
        .returning({ id: slideVersions.id });
      if (rows.length > 0) replaced.push(jpeg);
      // Replaced meanwhile by a newer step: this one is not needed.
      else await deps.storage.delete(key).catch(() => {});
    },
    { expectedPages: order.length },
  );
  return replaced;
}

/** {@link dropUnusedImages} once {@link REPLACED_PICTURE_GRACE_MS} is over. */
export function dropUnusedImagesLater(deps: AppDeps, keys: readonly string[]): void {
  if (keys.length === 0) return;
  runLater(deps, REPLACED_PICTURE_GRACE_MS, () =>
    dropUnusedImages(deps, keys).catch((error: unknown) =>
      deps.log.warn('Could not delete replaced slide pictures', error),
    ),
  );
}

/** Deletes blobs no row refers to any more; best effort. */
export async function dropUnusedImages(deps: AppDeps, keys: readonly string[]): Promise<void> {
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
