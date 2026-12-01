import { createHash, randomUUID } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawnPicture, imageSize, OdpDocument, type OdpSlide } from '@slider/odp';
import {
  isFilePicture,
  composable,
  partsIdentified,
  picturesInFile,
  slideParts,
  type EditableElement,
  type Rect,
  type SlideLayers,
} from '@slider/shared';
import type { AppDeps } from '../deps';
import type { DeckRow, RevisionRow } from '../db/schema';
import type { StoredPage } from '../import/office-pages';
import { prepareOdp } from '../import/odp-deck';
import { blobKeys } from '../storage/blob-storage';
import { renderBundle } from '../render/bundle';
import type { StagedSlide } from '../render';
import { verifyFileUrl } from '../storage/file-urls';
import { slidePartsAt } from './edit-backgrounds';
import { describeFile, fileSlides } from './edits/file-slides';
import { openFile, readFile as readDeckFile, type EditTarget } from './edits/target';
import { workspaceFontsOf } from './workspace-fonts';

/*
 * Slide pictures and PDFs from the server Chrome (Phase 2 of docs/plan-eigenes-format.md): the
 * slide drawn by the render bundle (`@slider/render/standalone`, `window.eigenRender`) as Prüfen
 * composes it – the model's elements, a stand-in for what the browser does not draw
 * (`plainParts`) and the fonts. Everything the page loads is answered
 * here, in-process ({@link serveRender}): the bundle, the file's pictures, the layer pictures and
 * workspace fonts by their signed `/files/…` URL, the office fonts from disk – no cookie, no
 * request over the network.
 *
 * A slide this cannot draw whole – more parts the browser leaves than Prüfen composes, a picture
 * not in the file, a picture that did not load, no server Chrome – is left out of the answer: the
 * caller keeps what it has (the slide's preview), never a broken picture.
 */

/** Where the render pages live: answered by {@link serveRender} alone, never the network. */
export const RENDER_ORIGIN = 'http://eigen-render.localhost';

/** A slide's width in CSS pixels as the bundle lays it out for a picture (3840 = 3×). */
const IMAGE_CSS_WIDTH = 1280;
/** Slides drawn at once by {@link eigenSlideImages}. */
const AT_ONCE = 3;
/** CSS pixels per centimetre: a PDF page is the slide's own size. */
const PX_PER_CM = 96 / 2.54;

const REPO_ROOT = fileURLToPath(new URL('../../../..', import.meta.url));

/** The office fonts' files (`/fonts/office`): the built web app's, else its source's. */
function officeFontsDir(deps: Pick<AppDeps, 'config'>): string {
  const dist = deps.config.hosting?.webDistDir;
  const built = dist && path.join(dist, 'fonts/office');
  return built && existsSync(built) ? built : path.join(REPO_ROOT, 'apps/web/public/fonts/office');
}

/** The files whose pictures the render pages may read, by token (a hash of the file's key). */
const files = new Map<string, { bytes: Uint8Array; users: number }>();

/**
 * Lends `bytes` to the render pages: its pictures under the returned token until `release` (once;
 * the same file lent twice stays lent until both are released).
 */
function lend(key: string, bytes: Uint8Array): { token: string; release: () => void } {
  const token = createHash('sha256').update(key).digest('hex').slice(0, 32);
  const entry = files.get(token) ?? { bytes, users: 0 };
  entry.users++;
  files.set(token, entry);
  let released = false;
  return {
    token,
    release: () => {
      if (released) return;
      released = true;
      if (--entry.users === 0) files.delete(token);
    },
  };
}

/** Lends `bytes` to the render pages while `work` runs: its pictures under the returned token. */
async function withFile<T>(
  key: string,
  bytes: Uint8Array,
  work: (token: string) => Promise<T>,
): Promise<T> {
  const { token, release } = lend(key, bytes);
  try {
    return await work(token);
  } finally {
    release();
  }
}

const MEDIA_TYPES: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

const answer = (body: Uint8Array, type: string) =>
  new Response(body, {
    headers: {
      'content-type': type,
      // Each URL names one content: kept by the page across jobs.
      'cache-control': 'max-age=86400, immutable',
    },
  });

/**
 * The server Chrome's requests answered in-process (`RenderNetwork.serve`): the render page and
 * bundle, a lent file's pictures, signed `/files/…` blobs (a signature only this server makes –
 * no other deck's blob without one), the office fonts. Anything else: `null` – refused.
 */
export async function serveRender(
  deps: Pick<AppDeps, 'storage' | 'config'>,
  url: URL,
): Promise<Response | null> {
  if (url.origin !== RENDER_ORIGIN) return null;
  const { pathname } = url;
  if (pathname.startsWith('/__render/page-')) {
    const { hash } = await renderBundle();
    return answer(
      new TextEncoder().encode(
        `<!doctype html><html><head><meta charset="utf-8"></head><body>` +
          `<script src="/__render/bundle-${hash}.js"></script></body></html>`,
      ),
      'text/html; charset=utf-8',
    );
  }
  if (pathname.startsWith('/__render/bundle-')) {
    return answer((await renderBundle()).js, 'text/javascript; charset=utf-8');
  }
  const picture = /^\/__render\/file\/([0-9a-f]{32})\/picture$/.exec(pathname);
  if (picture) {
    const file = files.get(picture[1] as string);
    const at = url.searchParams.get('path') ?? '';
    if (!file || !isFilePicture(at)) return null;
    const bytes = await OdpDocument.pictureOf(file.bytes, at);
    const drawn = bytes && drawnPicture(bytes, at);
    return drawn ? answer(drawn.bytes, drawn.mediaType) : null;
  }
  if (pathname.startsWith('/files/')) {
    const key = decodeURIComponent(pathname.slice('/files/'.length));
    const valid = verifyFileUrl(
      key,
      url.searchParams.get('exp') ?? undefined,
      url.searchParams.get('sig') ?? undefined,
    );
    if (valid === null) return null;
    const bytes = await deps.storage.get(key);
    const ending = key.split('.').pop()?.toLowerCase() ?? '';
    return bytes
      ? answer(
          bytes,
          MEDIA_TYPES[ending] ?? imageSize(bytes)?.mediaType ?? 'application/octet-stream',
        )
      : null;
  }
  const font = /^\/fonts\/office\/([A-Za-z0-9_-]+\.woff2)$/.exec(pathname);
  if (font) {
    const bytes = await readFile(path.join(officeFontsDir(deps), font[1] as string)).catch(
      () => null,
    );
    return bytes ? answer(new Uint8Array(bytes), 'font/woff2') : null;
  }
  return null;
}

/**
 * The server Chrome is there – which slides it draws says {@link eigenDraws} (the browser every
 * part, a stand-in where it cannot).
 */
export const eigenAvailable = (deps: AppDeps): boolean => !!deps.renderer;

/**
 * Whether the server Chrome draws this slide whole – else its preview stays. The rule Prüfen
 * composes by (`composable`), and every picture the browser draws is the file's.
 */
export const eigenDraws = (slide: OdpSlide): boolean =>
  composable(slideParts(slide)) && picturesInFile(slideParts(slide));

/** Why the server Chrome leaves `slide` by {@link eigenDraws} (for the log). */
function whyNotHere(slide: OdpSlide): string {
  if (!partsIdentified(slideParts(slide)))
    return 'a part the browser leaves without an id of its own';
  return 'a picture not in the file';
}

/** A full-size picture that did not come: logged with what is done instead and why. */
export const logNoImage =
  (deps: Pick<AppDeps, 'log'>, deckId: string, index: number, instead: string) =>
  (error: unknown): null => {
    deps.log.warn(
      `Server Chrome: no 3840 picture of slide ${index + 1} of deck ${deckId} – ${instead}`,
      error,
    );
    return null;
  };

/**
 * A slide's 3840 picture, or – when it did not come even drawn again (`renderSlideStaged`) – its
 * 1280 picture (the same bytes as `thumbnail`), never no picture at all. Logged then.
 */
async function fullOrSmall(
  deps: AppDeps,
  picture: StagedSlide,
  deckId: string,
  index: number,
): Promise<Uint8Array> {
  const image = await picture.image.catch(
    logNoImage(deps, deckId, index, 'its 1280 picture stands in'),
  );
  return image ?? picture.thumbnail;
}

/** Every picture of the file the slide names (`isFilePicture`: elements, picture fills, its own background). */
function picturesOf(value: unknown, into: Set<string>): Set<string> {
  if (typeof value === 'string') {
    if (isFilePicture(value)) into.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) picturesOf(item, into);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) picturesOf(item, into);
  }
  return into;
}

/** A deck's file with its slides as read (`describeFile`), and where it is (or will be) stored. */
export interface EigenFile {
  key: string;
  bytes: Uint8Array;
  pageSize: { width: number; height: number };
  slides: readonly OdpSlide[];
}

/** The revision's file as {@link eigenSlideImages} and {@link eigenPdf} draw it. */
export async function eigenFileOf(
  deps: Pick<AppDeps, 'storage'>,
  revision: Pick<EditTarget['revision'], 'pptxKey'>,
): Promise<EigenFile> {
  const key = revision.pptxKey;
  if (key === null) throw new Error('The revision has no file');
  const [bytes, described] = await Promise.all([readDeckFile(deps, key), fileSlides(deps, key)]);
  return { key, bytes, pageSize: described.pageSize, slides: described.slides };
}

/** One slide as the bundle draws it (`EigenSlide` in packages/render). */
interface BundleSlide {
  elements: readonly EditableElement[];
  layers: SlideLayers;
  backgroundFills: OdpSlide['backgroundFills'] | null;
  masterElements: readonly EditableElement[];
  masterFills: OdpSlide['masterFills'];
}

/** What `window.eigenRender` gets as its model (`EigenRenderInput.model`). */
async function modelOf(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: EigenFile,
  token: string,
  indices: readonly number[],
) {
  const [slides, workspaceFonts] = await Promise.all([
    Promise.all(
      indices.map(async (index): Promise<BundleSlide> => {
        const slide = file.slides[index] as OdpSlide;
        return {
          elements: slide.elements,
          layers: await slidePartsAt(deps, target, { key: file.key, index, bytes: file.bytes }),
          backgroundFills: slide.ownBackground ? slide.backgroundFills : null,
          masterElements: slide.masterElements,
          masterFills: slide.masterFills,
        };
      }),
    ),
    workspaceFontsOf(deps, target.deck.workspaceId),
  ]);
  const pictures: Record<string, string> = {};
  for (const src of picturesOf(
    indices.map((index) => file.slides[index]),
    new Set(),
  )) {
    pictures[src] = `/__render/file/${token}/picture?path=${encodeURIComponent(src)}`;
  }
  return {
    pageSize: file.pageSize,
    slides,
    pictures,
    officeFonts: '/fonts/office',
    workspaceFonts,
  };
}

const bundleUrl = async () => `${RENDER_ORIGIN}/__render/page-${(await renderBundle()).hash}.html`;

/** A drawn picture is whole: nothing refused, nothing broken. */
const whole = (result: { refused: string[]; broken: string[] }) =>
  result.refused.length === 0 && result.broken.length === 0;

/**
 * Slides of `file` (positions) drawn by the server Chrome, by position – each as soon as its 1280
 * copy is there, its 3840 one to come (`image`; when that fails, the small one is all there is).
 * One it cannot draw whole is not in the answer (logged when it failed).
 */
export async function eigenSlideImages(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: EigenFile,
  indices: Iterable<number>,
): Promise<Map<number, StagedSlide>> {
  const drawn = new Map<number, StagedSlide>();
  const renderer = deps.renderer;
  if (!renderer || !eigenAvailable(deps)) return drawn;
  const left: string[] = [];
  const wanted = [...indices].filter((index) => {
    const slide = file.slides[index];
    if (!slide) return false;
    if (eigenDraws(slide)) return true;
    left.push(`${index + 1} (${whyNotHere(slide)})`);
    return false;
  });
  if (left.length > 0) {
    deps.log.info(
      `Server Chrome leaves slides of deck ${target.deck.id} on their preview: ${left.join(', ')}`,
    );
  }
  if (wanted.length === 0) return drawn;
  const { width, height } = file.pageSize;
  const size = { width: IMAGE_CSS_WIDTH, height: (IMAGE_CSS_WIDTH * height) / width };
  // Lent until every full size is in, not just the small ones: one drawn again on a fresh page
  // (`renderSlideStaged`) loads the file's pictures anew.
  const { token, release } = lend(file.key, file.bytes);
  try {
    const bundle = await bundleUrl();
    // A few at a time: each holds a page of the server Chrome.
    const queue = [...wanted];
    const draw = async (index: number) => {
      try {
        const model = await modelOf(deps, target, file, token, [index]);
        const result = await renderer.renderSlideStaged({ bundle, model, size });
        if (whole(result)) drawn.set(index, result);
        else {
          deps.log.warn(
            `Server Chrome: slide ${index + 1} of deck ${target.deck.id} not whole – its preview stays`,
            { refused: result.refused, broken: result.broken },
          );
        }
      } catch (error) {
        deps.log.warn(
          `Server Chrome could not draw slide ${index + 1} of deck ${target.deck.id} – its preview stays`,
          error,
        );
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
        for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
          await draw(index);
        }
      }),
    );
  } finally {
    void Promise.allSettled([...drawn.values()].map((slide) => slide.image)).then(release);
  }
  return drawn;
}

/**
 * The slide without its elements as the server Chrome draws it (a JPEG) – what „Ebenen“ shows
 * under the elements of a slide the browser draws whole when its background is more than one
 * colour (`plainParts`). `null` when it cannot draw it whole.
 */
export async function eigenGround(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  { key, index, bytes }: { key: string; index: number; bytes?: Uint8Array },
  slide: OdpSlide,
): Promise<Uint8Array | null> {
  const renderer = deps.renderer;
  if (!renderer) return null;
  const odp = bytes ?? (await readDeckFile(deps, key));
  const pageSize = (await openFile(odp)).pageSize();
  const file = { key, bytes: odp, pageSize, slides: [] as OdpSlide[] };
  file.slides[index] = { ...slide, elements: [] };
  const size = {
    width: IMAGE_CSS_WIDTH,
    height: (IMAGE_CSS_WIDTH * pageSize.height) / pageSize.width,
  };
  try {
    return await withFile(key, odp, async (token) => {
      const model = await modelOf(deps, target, file, token, [index]);
      const bundle = await bundleUrl();
      const result = await renderer.renderSlide({ bundle, model, size });
      if (!whole(result)) {
        deps.log.warn(`Server Chrome: ground of slide ${index + 1} not whole`, {
          refused: result.refused,
          broken: result.broken,
        });
        return null;
      }
      const image = await loadImage(Buffer.from(result.image));
      const canvas = createCanvas(image.width, image.height);
      canvas.getContext('2d').drawImage(image, 0, 0);
      return new Uint8Array(await canvas.encode('jpeg', 90));
    });
  } catch (error) {
    deps.log.warn(`Server Chrome could not draw the ground of slide ${index + 1}`, error);
    return null;
  }
}

/**
 * Slides of `file` (positions, in order) as one PDF from the server Chrome – a page per slide,
 * the slide's size, text as text – or `null` when one of them cannot be drawn whole.
 */
export async function eigenPdf(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: EigenFile,
  indices: readonly number[],
): Promise<Uint8Array | null> {
  const renderer = deps.renderer;
  if (!renderer || !eigenAvailable(deps) || indices.length === 0) return null;
  if (!indices.every((index) => file.slides[index] && eigenDraws(file.slides[index]))) {
    return null;
  }
  const size = { width: file.pageSize.width * PX_PER_CM, height: file.pageSize.height * PX_PER_CM };
  try {
    const printed = await printedFile(deps, target, file, indices);
    return await withFile(printed.key, printed.bytes, async (token) => {
      const model = await modelOf(deps, target, printed, token, indices);
      const result = await renderer.renderPdf({
        bundle: await bundleUrl(),
        model,
        size,
      });
      if (whole(result)) return result.pdf;
      deps.log.warn(`Server Chrome: PDF of deck ${target.deck.id} not whole`, {
        refused: result.refused,
        broken: result.broken,
      });
      return null;
    });
  } catch (error) {
    deps.log.warn(`Server Chrome could not draw the PDF of deck ${target.deck.id}`, error);
    return null;
  }
}

/** Most frosted glass one PDF bakes: each draws the slide under it in the server Chrome once. */
const MAX_PRINTED_BAKES = 64;

/**
 * The file as a PDF prints it: frosted glass whose baked picture is stale – an imported deck's,
 * which no step has baked yet (`bakeBackdrops` runs with each step) – baked into a copy for the
 * PDF alone, the stored file left as it is until its next step bakes it. Chrome prints no blur
 * behind (`FROSTED_MEDIA` in render): a printed page shows the baked picture, else the glass
 * unblurred. `file` itself when its slides hold no glass or baking fails.
 */
async function printedFile(
  deps: AppDeps,
  target: Pick<EditTarget, 'deck' | 'revision'>,
  file: EigenFile,
  indices: readonly number[],
): Promise<EigenFile> {
  const glassed = (elements: readonly EditableElement[]): boolean =>
    elements.some((element) => !!element.look?.effects.backdrop || glassed(element.children ?? []));
  if (!indices.some((index) => glassed(file.slides[index]?.elements ?? []))) return file;
  try {
    const { bakeBackdrops } = await import('./edits/backdrops');
    const baked = await bakeBackdrops(deps, target, file.bytes, undefined, {
      most: MAX_PRINTED_BAKES,
      pages: new Set(indices),
    });
    if (!baked) return file;
    const key = `${file.key}#printed-${createHash('sha256').update(baked.bytes).digest('hex').slice(0, 32)}`;
    const described = await describeFile(baked.document, key);
    return { key, bytes: baked.bytes, pageSize: described.pageSize, slides: described.slides };
  } catch (error) {
    deps.log.warn(`Deck ${target.deck.id}: frosted glass not baked for its PDF`, error);
    return file;
  }
}

/**
 * An imported ODP's pictures (`SlidePagesDeps.eigenPages`): its visible slides the server Chrome
 * draws whole, stored under the revision, by file position – the others keep their preview.
 * Throws when it failed on every one it would draw: those are tried again later, not given up.
 */
export async function eigenImportPages(
  deps: AppDeps,
  deck: DeckRow,
  revision: RevisionRow,
  odp: Uint8Array,
  { onPage }: { onPage?: (done: number) => Promise<void> } = {},
): Promise<Map<number, StoredPage>> {
  const pages = new Map<number, StoredPage>();
  const key = revision.pptxKey;
  if (!eigenAvailable(deps) || key === null) return pages;
  const described = await describeFile(await openFile(odp), key);
  const file = { key, bytes: odp, pageSize: described.pageSize, slides: described.slides };
  const visible = described.slides.filter((slide) => !slide.hidden).map((slide) => slide.index);
  const pictures = await eigenSlideImages(deps, { deck, revision }, file, visible);
  if (
    pictures.size === 0 &&
    visible.some((index) => file.slides[index] && eigenDraws(file.slides[index]))
  ) {
    throw new Error(`the server Chrome drew none of the slides of deck ${deck.id}`);
  }
  const stored: string[] = [];
  try {
    for (const index of visible) {
      const picture = pictures.get(index);
      if (!picture) continue;
      const image = await fullOrSmall(deps, picture, deck.id, index);
      const thumbnailKey = blobKeys.slideRender(deck.id, revision.id, 'webp');
      const imageKey =
        image === picture.thumbnail
          ? thumbnailKey
          : blobKeys.slideRender(deck.id, revision.id, 'webp');
      const page: StoredPage = { imageKey, thumbnailKey, renderer: 'eigen' };
      stored.push(...new Set([imageKey, thumbnailKey]));
      if (imageKey !== thumbnailKey) await deps.storage.put(imageKey, image);
      await deps.storage.put(thumbnailKey, picture.thumbnail);
      pages.set(index, page);
      await onPage?.(pages.size);
    }
  } catch (error) {
    await Promise.all(stored.map((at) => deps.storage.delete(at).catch(() => {})));
    throw error;
  }
  return pages;
}

/**
 * Every slide of an ODP that is no deck's revision (the blank slide, a design's layouts) as the
 * server Chrome draws it, in order – `null` unless it draws them all whole.
 * `target` says where their layers are stored and whose fonts they take.
 */
export async function eigenFilePictures(
  deps: AppDeps,
  target: { deck: { id: string; workspaceId: string }; revision: { id: string } },
  odp: Uint8Array,
): Promise<{ image: Uint8Array; thumbnail: Uint8Array }[] | null> {
  if (!eigenAvailable(deps)) return null;
  const key = `${target.deck.id}:${createHash('sha256').update(odp).digest('hex').slice(0, 32)}`;
  const described = await describeFile(await openFile(odp), key);
  const file = { key, bytes: odp, pageSize: described.pageSize, slides: described.slides };
  const all = described.slides.map((slide) => slide.index);
  const pictures = await eigenSlideImages(
    deps,
    target as Pick<EditTarget, 'deck' | 'revision'>,
    file,
    all,
  );
  const drawn: { image: Uint8Array; thumbnail: Uint8Array }[] = [];
  for (const index of all) {
    const picture = pictures.get(index);
    const image = picture && (await fullOrSmall(deps, picture, target.deck.id, index));
    if (!picture || !image) return null;
    drawn.push({ image, thumbnail: picture.thumbnail });
  }
  return drawn;
}

/**
 * `work` with a target for a file that is no deck's (a Cloud file, a design's layouts): its
 * stand-ins (`plainParts`) stored under a deck of its own for the while, all deleted after – never
 * a real deck's place.
 */
export async function withScratchTarget<T>(
  deps: Pick<AppDeps, 'storage'>,
  workspaceId: string,
  work: (target: {
    deck: { id: string; workspaceId: string };
    revision: { id: string };
  }) => Promise<T>,
): Promise<T> {
  const id = `scratch-${randomUUID()}`;
  try {
    return await work({ deck: { id, workspaceId }, revision: { id: 'file' } });
  } finally {
    await deps.storage.deletePrefix(blobKeys.deckPrefix(id)).catch(() => {});
  }
}

/** A slide's composed model has a stand-in: a part the browser does not draw (its layer a picture). */
const hasStandIn = (layers: SlideLayers) =>
  [...(layers.masterLayers ?? []), ...layers.layers].some((layer) => layer.url !== null);

/**
 * One slide of an ODP that is no deck's revision (a copy changed for a picture) composed for the
 * server Chrome: its model handed to `draw` with the renderer and the size to draw it at. The
 * copy's slides keyed by its bytes, so never another file's; its stand-ins under a scratch deck,
 * deleted after. `null`: no server Chrome, or no such slide.
 */
async function withScratchSlide<T>(
  deps: AppDeps,
  workspaceId: string,
  odp: Uint8Array,
  index: number,
  draw: (
    model: Awaited<ReturnType<typeof modelOf>>,
    renderer: NonNullable<AppDeps['renderer']>,
    size: { width: number; height: number },
    slide: OdpSlide,
  ) => Promise<T | null>,
): Promise<T | null> {
  const renderer = deps.renderer;
  if (!renderer) return null;
  return withScratchTarget(deps, workspaceId, async (target) => {
    const key = `${target.deck.id}:${createHash('sha256').update(odp).digest('hex').slice(0, 32)}`;
    const described = await describeFile(await openFile(odp), key);
    const file = { key, bytes: odp, pageSize: described.pageSize, slides: described.slides };
    const slide = file.slides[index];
    if (!slide) return null;
    const { width, height } = file.pageSize;
    const size = { width: IMAGE_CSS_WIDTH, height: (IMAGE_CSS_WIDTH * height) / width };
    return withFile(key, odp, async (token) => {
      const model = await modelOf(
        deps,
        target as Pick<EditTarget, 'deck' | 'revision'>,
        file,
        token,
        [index],
      );
      return draw(model, renderer, size, slide);
    });
  });
}

/** Draws a model, `null` (logged) unless whole. */
async function drawnWhole(
  deps: AppDeps,
  renderer: NonNullable<AppDeps['renderer']>,
  job: { model: unknown; size: { width: number; height: number } },
  what: string,
): Promise<Uint8Array | null> {
  const result = await renderer.renderSlide({ bundle: await bundleUrl(), ...job });
  if (whole(result)) return result.image;
  deps.log.warn(`Server Chrome: ${what} not whole`, {
    refused: result.refused,
    broken: result.broken,
  });
  return null;
}

/**
 * One slide of a copy changed for a picture (the slide under a frosted element) as the server
 * Chrome draws it, a JPEG the slide's full width – `null` when it cannot draw it whole, or a part
 * of it only stands in (its stripes would be blurred into the picture).
 */
export function eigenSlidePicture(
  deps: AppDeps,
  workspaceId: string,
  odp: Uint8Array,
  index: number,
): Promise<Uint8Array | null> {
  return withScratchSlide(deps, workspaceId, odp, index, async (model, renderer, size) => {
    if (model.slides.some((slide) => slide.layers && hasStandIn(slide.layers))) {
      deps.log.info(`Server Chrome: slide ${index + 1} of a changed copy has a stand-in`);
      return null;
    }
    const drawn = await drawnWhole(deps, renderer, { model, size }, `slide ${index + 1} of a copy`);
    if (!drawn) return null;
    const image = await loadImage(Buffer.from(drawn));
    const canvas = createCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    return new Uint8Array(await canvas.encode('jpeg', 90));
  });
}

/** Alpha this close to 0 or 1 (of 255) is taken as none or whole: the WebP's noise. */
const MATTE_SNAP = 6;

/**
 * An element of a slide alone as the server Chrome draws it – nothing of the slide, its master or
 * its background with it – a PNG cut to what it covers, and that box (fractions of the slide).
 * Chrome draws no see-through picture, so it is drawn twice, on white and on black: where the two
 * differ the element lets the ground through (alpha = 1 − (white − black)), its colour the one on
 * black unblended. Only an element the browser draws itself (`paint`). `null`: none such, or it
 * draws nothing.
 */
export function eigenElementAlone(
  deps: AppDeps,
  workspaceId: string,
  odp: Uint8Array,
  index: number,
  elementId: string,
): Promise<{ image: Uint8Array; box: Rect } | null> {
  return withScratchSlide(deps, workspaceId, odp, index, async (model, renderer, size, slide) => {
    const element = slide.elements.find((candidate) => candidate.id === elementId);
    const drawnSlide = model.slides[0];
    if (!element?.paint || !drawnSlide?.layers?.masterLayers) return null;
    const on = (color: string) => ({
      ...model,
      slides: [
        {
          ...drawnSlide,
          elements: [{ ...element, tilt: null }],
          masterElements: [],
          masterFills: null,
          backgroundFills: [{ type: 'solid' as const, color, opacity: 1, visible: true }],
          layers: { ...drawnSlide.layers, masterLayers: [], masterShapes: undefined, layers: [] },
        },
      ],
    });
    const what = `element ${elementId} alone`;
    const white = await drawnWhole(deps, renderer, { model: on('#ffffff'), size }, what);
    const black = white && (await drawnWhole(deps, renderer, { model: on('#000000'), size }, what));
    if (!white || !black) return null;
    const pixels = async (bytes: Uint8Array) => {
      const image = await loadImage(Buffer.from(bytes));
      const canvas = createCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height);
    };
    const [onWhite, onBlack] = await Promise.all([pixels(white), pixels(black)]);
    const { width, height } = onBlack;
    if (onWhite.width !== width || onWhite.height !== height) return null;
    const out = new Uint8ClampedArray(width * height * 4);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        let through = 0;
        for (let c = 0; c < 3; c += 1) through += onWhite.data[at + c]! - onBlack.data[at + c]!;
        let alpha = 255 - through / 3;
        if (alpha < MATTE_SNAP) continue;
        if (alpha > 255 - MATTE_SNAP) alpha = 255;
        for (let c = 0; c < 3; c += 1) out[at + c] = (onBlack.data[at + c]! * 255) / alpha;
        out[at + 3] = alpha;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return null;
    const full = createCanvas(width, height);
    const fullContext = full.getContext('2d');
    const matte = fullContext.createImageData(width, height);
    matte.data.set(out);
    fullContext.putImageData(matte, 0, 0);
    const [w, h] = [right - left + 1, bottom - top + 1];
    const cut = createCanvas(w, h);
    cut.getContext('2d').drawImage(full, left, top, w, h, 0, 0, w, h);
    return {
      image: new Uint8Array(await cut.encode('png')),
      box: { x: left / width, y: top / height, w: w / width, h: h / height },
    };
  });
}

/**
 * The visible slides of an ODP that is no deck's (a Cloud file) as one PDF from the server
 * Chrome – `null` unless it draws every one whole. Taken in as an upload is (`prepareOdp`), in
 * the workspace's fonts.
 */
export async function eigenFilePdf(
  deps: AppDeps,
  workspaceId: string,
  odp: Uint8Array,
): Promise<Uint8Array | null> {
  if (!eigenAvailable(deps)) return null;
  const prepared = await prepareOdp(odp);
  return withScratchTarget(deps, workspaceId, async (target) => {
    const key = `${target.deck.id}:${createHash('sha256').update(prepared).digest('hex').slice(0, 32)}`;
    const described = await describeFile(await openFile(prepared), key);
    const file = { key, bytes: prepared, pageSize: described.pageSize, slides: described.slides };
    const shown = described.slides.filter((slide) => !slide.hidden).map((slide) => slide.index);
    return eigenPdf(deps, target as Pick<EditTarget, 'deck' | 'revision'>, file, shown);
  });
}

/**
 * „Neue Präsentation“'s blank slide (`BlankDecksDeps.eigenBlank`) as the server Chrome draws it –
 * `null` when it cannot draw it whole (its preview then). It has no deck: its layers
 * lie in one place for all blank decks; no workspace's fonts, the blank file names none.
 */
export async function eigenBlankPicture(
  deps: AppDeps,
  odp: Uint8Array,
): Promise<{ image: Uint8Array; thumbnail: Uint8Array } | null> {
  const target = { deck: { id: 'ready-blank', workspaceId: '' }, revision: { id: 'blank' } };
  const [picture] = (await eigenFilePictures(deps, target, odp)) ?? [];
  return picture ?? null;
}
