import type { Page } from 'playwright-core';
import type { Logger } from '../logger';
import { createChrome, type ChromePage } from './chrome';
import type { RenderNetwork } from './network';
import { shareIdenticalStreams } from './pdf-shrink';
import {
  createRenderPool,
  PageSpoiled,
  RenderTimedOut,
  runStaged,
  SECOND_STAGE_RETRIES,
  type RenderPool,
} from './pool';

export { DEV_CHROME, findRenderChrome } from './chrome';
export { allowOwn, type RenderNetwork, type RouteEntry } from './network';
export { RenderBusy, RenderCrashed, RenderTimedOut, RenderUnavailable } from './pool';

/*
 * Slide images and PDFs from the server Chrome (Phase 2 of docs/plan-eigenes-format.md). A job
 * names the render bundle (an HTML page, loaded once per page of the pool and reused), the model
 * and the layer pictures' URLs; the bundle draws them and the page is captured.
 *
 * The bundle's side, the whole contract: it defines
 *
 *   window.eigenRender(input: RenderInput): void | Promise<void>
 *
 * which draws `input.model` into the document at `input.size` (CSS pixels, the slide at the top
 * left; for `mode: 'pdf'` every slide one after another, one per printed page) and resolves once it
 * has. The page then waits for `document.fonts.ready` and every `<img>` decoded (a refused or
 * broken one is listed, not waited for) and is captured.
 */

/** WebP quality of slide images, as LibreOffice's (`pdf-render.ts`). */
const WEBP_QUALITY = 90;
/** Widths of a slide's picture and its small copy, as `slide_versions` keeps them. */
export const SLIDE_IMAGE_WIDTH = 3840;
export const SLIDE_THUMBNAIL_WIDTH = 1280;

/** A slide's size in CSS pixels: what the bundle lays one out at. */
export interface RenderSize {
  width: number;
  height: number;
}

export interface RenderJob {
  /** The render bundle's entry page: a URL `serve` answers or our own server's. */
  bundle: string;
  /** The deck's model (or the part the bundle needs); passed to the page as JSON. */
  model: unknown;
  /** Pictures LibreOffice drew for what the bundle cannot draw itself, by the model's ids. */
  layerUrls: Record<string, string>;
  size: RenderSize;
}

/** What the page's `window.eigenRender` gets. */
export interface RenderInput {
  model: unknown;
  layerUrls: Record<string, string>;
  size: RenderSize;
  mode: 'image' | 'pdf';
}

/** What every job reports besides its result. */
interface Loaded {
  /** URLs the page asked for and was refused (outside our server, a failed fetch). */
  refused: string[];
  /** `<img>` that did not load or decode. */
  broken: string[];
}

export interface SlideImages extends Loaded {
  /** WebP, {@link SLIDE_IMAGE_WIDTH} wide. */
  image: Uint8Array;
  /** WebP, {@link SLIDE_THUMBNAIL_WIDTH} wide. */
  thumbnail: Uint8Array;
}

/** {@link Renderer.renderSlideStaged}: the small copy at once, the full size to come. */
export interface StagedSlide extends Loaded {
  /** WebP, {@link SLIDE_THUMBNAIL_WIDTH} wide. */
  thumbnail: Uint8Array;
  /** WebP, {@link SLIDE_IMAGE_WIDTH} wide – captured right after the small copy. */
  image: Promise<Uint8Array>;
}

export interface SlidePdf extends Loaded {
  /** One page per slide, the slide's size as the page size, text as text. */
  pdf: Uint8Array;
}

export interface RendererOptions {
  /** Pages kept open at most (`RENDER_WORKERS`). */
  size: number;
  /** The headless shell (`findRenderChrome`); `null` → Playwright's own. */
  executablePath: string | null;
  network: RenderNetwork;
  log: Logger;
  jobTimeoutMs?: number;
  maxJobsPerPage?: number;
}

export interface Renderer {
  /** A slide as WebP, 3840 and 1280 wide. */
  renderSlide(job: RenderJob): Promise<SlideImages>;
  /** The same, resolved once the 1280 copy is there – the 3840 one follows. */
  renderSlideStaged(job: RenderJob): Promise<StagedSlide>;
  /** Slides as one PDF, the slide size as the page size. */
  renderPdf(job: RenderJob): Promise<SlidePdf>;
  /** The server Chrome's version, once it was started. */
  version(): string | null;
  stats: RenderPool<ChromePage>['stats'];
  close(): Promise<void>;
}

/** A pool of server Chrome pages; nothing starts before the first job. */
export function createRenderer(options: RendererOptions): Renderer {
  const chrome = createChrome(options);
  const pool = createRenderPool<ChromePage>({
    size: options.size,
    open: () => chrome.open(),
    log: options.log,
    jobTimeoutMs: options.jobTimeoutMs,
    maxJobsPerPage: options.maxJobsPerPage,
  });
  const clipOf = (job: RenderJob, scale: number) => ({
    x: 0,
    y: 0,
    width: job.size.width,
    height: job.size.height,
    scale,
  });
  /** The slide drawn at its full size's metrics on `page`; the pictures that failed. */
  const drawSlide = async (page: ChromePage, job: RenderJob) => {
    await prepare(page, job.bundle);
    await setMetrics(page, job.size, SLIDE_IMAGE_WIDTH / job.size.width);
    return draw(page.page, { ...job, mode: 'image' });
  };
  /**
   * The slide drawn once, its small copy captured first (what the Folienleiste and a reader's
   * slide before it is composed need) and handed over at once, its full size after it on the
   * same page – the pool page stays the job's until both are taken. A full size that fails there
   * (a capture that hung or broke off) is drawn again, alone, on a fresh page – twice at most;
   * the page it failed on is replaced.
   */
  const staged = (job: RenderJob): Promise<StagedSlide> =>
    runStaged(
      pool,
      {
        first: async (page) => {
          const broken = await drawSlide(page, job);
          const thumbnail = await capture(
            page,
            clipOf(job, SLIDE_THUMBNAIL_WIDTH / SLIDE_IMAGE_WIDTH),
          );
          return { thumbnail: Buffer.from(thumbnail, 'base64'), refused: refusedOf(page), broken };
        },
        second: (page) => fullSize(page, job),
        again: async (page) => {
          const broken = await drawSlide(page, job);
          const refused = refusedOf(page);
          // Drawn anew: only as whole as the first time counts.
          if (broken.length > 0 || refused.length > 0) {
            throw new Error(
              `Drawn again, the slide was not whole: ${[...refused, ...broken].join(', ')}`,
            );
          }
          return fullSize(page, job);
        },
      },
      {
        onRetry: (error, go) =>
          options.log.warn(
            `Server Chrome: the 3840 picture failed after the 1280 one – drawn again on a fresh page (${go} of ${SECOND_STAGE_RETRIES})`,
            error,
          ),
      },
    ).then(({ first, second }) => ({ ...first, image: second }));
  /** The slide's full size captured; a capture that fails spoils the page (it is replaced). */
  const fullSize = async (page: ChromePage, job: RenderJob): Promise<Uint8Array> => {
    try {
      return Buffer.from(await capture(page, clipOf(job, 1)), 'base64');
    } catch (error) {
      throw error instanceof RenderTimedOut ? error : new PageSpoiled(error);
    }
  };
  // A page that stopped drawing is replaced; the job gets one more go on the fresh one.
  const renderStaged = (job: RenderJob) =>
    staged(job).catch((error: unknown) => {
      if (!(error instanceof CaptureHung)) throw error;
      options.log.warn('Server Chrome stopped drawing – slide drawn again on a fresh page');
      return staged(job);
    });
  return {
    renderSlideStaged: renderStaged,
    renderSlide: async (job) => {
      const { image, ...rest } = await renderStaged(job);
      return { ...rest, image: await image };
    },
    renderPdf: (job) =>
      pool
        .run(async (page) => {
          await prepare(page, job.bundle);
          // Printing lays out at the page size; a slide image's emulated metrics would get in the way.
          if (page.metrics) {
            await page.cdp.send('Emulation.clearDeviceMetricsOverride');
            page.metrics = null;
          }
          // Laid out at the page Chrome prints for that size: it rounds a page's size up in steps
          // of its own – at the size asked, a strip of the page's white showed at the right and
          // bottom.
          const printed = await printedSize(page.page, job.size);
          const broken = await draw(page.page, { ...job, size: printed, mode: 'pdf' });
          const pdf = await printPdf(page.page, job.size);
          return { pdf: new Uint8Array(pdf), refused: refusedOf(page), broken };
        })
        .then(async (result) => ({
          ...result,
          // Chrome embeds a picture once per page it is on: once is enough (not a pixel changes).
          pdf: await shareIdenticalStreams(result.pdf),
        })),
    version: () => chrome.version(),
    stats: () => pool.stats(),
    close: () => pool.close(),
  };
}

const printPdf = async (page: Page, size: RenderSize) =>
  page.pdf({
    width: `${size.width}px`,
    height: `${size.height}px`,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
    printBackground: true,
  });

/** The size (CSS pixels) of the page Chrome prints for `size`, found once per size. */
const printedSizes = new Map<string, Promise<RenderSize>>();

function printedSize(page: Page, size: RenderSize): Promise<RenderSize> {
  const key = `${size.width}×${size.height}`;
  let found = printedSizes.get(key);
  if (!found) {
    found = printPdf(page, size).then((pdf) => {
      const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(
        Buffer.from(pdf).toString('latin1'),
      );
      // Points to CSS pixels; no box read: the size asked.
      return box ? { width: Number(box[1]) / 0.75, height: Number(box[2]) / 0.75 } : size;
    });
    found.catch(() => printedSizes.delete(key));
    printedSizes.set(key, found);
  }
  return found;
}

/** Does the page still show a bundle (it may have navigated away, or a job failed in it)? */
const hasBundle = (page: Page) =>
  page
    .evaluate(() => typeof (globalThis as unknown as InPage).eigenRender === 'function')
    .catch(() => false);

/** Starts a job on `page`: its request log emptied, the bundle loaded unless it still is. */
async function prepare(page: ChromePage, bundle: string): Promise<void> {
  page.requests = [];
  if (page.bundle === bundle && (await hasBundle(page.page))) return;
  page.bundle = null;
  await page.page.goto(bundle, { waitUntil: 'load' });
  if (!(await hasBundle(page.page)))
    throw new Error(`The render bundle ${bundle} has no window.eigenRender`);
  page.bundle = bundle;
}

/** Lays the page out at the slide's size, drawn at `scale` device pixels per CSS pixel. */
async function setMetrics(page: ChromePage, size: RenderSize, scale: number): Promise<void> {
  const key = `${size.width}×${size.height}@${scale}`;
  if (page.metrics === key) return;
  await page.cdp.send('Emulation.setDeviceMetricsOverride', {
    width: Math.ceil(size.width),
    height: Math.ceil(size.height),
    deviceScaleFactor: scale,
    mobile: false,
  });
  page.metrics = key;
}

/** How long one capture may take; Chrome answers within half a second. */
const CAPTURE_TIMEOUT_MS = 5_000;

/** A capture Chrome never answered: the page is replaced and the job runs once more. */
class CaptureHung extends RenderTimedOut {
  constructor() {
    super(CAPTURE_TIMEOUT_MS);
    this.name = 'CaptureHung';
  }
}

/**
 * Captures the page as WebP. Now and then (seen on macOS under load, after many jobs) a page stops
 * drawing and never answers – not even a frame asked for again – so it is given up after
 * {@link CAPTURE_TIMEOUT_MS}, not the job's whole time limit.
 */
async function capture(
  page: ChromePage,
  clip: { x: number; y: number; width: number; height: number; scale: number },
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CaptureHung()), CAPTURE_TIMEOUT_MS);
  });
  const shot = page.cdp.send('Page.captureScreenshot', {
    format: 'webp',
    quality: WEBP_QUALITY,
    clip,
    // Chrome's quicker WebP effort: a 3840 slide in ~0.17 s instead of ~0.27 s, a few % larger.
    optimizeForSpeed: true,
  });
  try {
    return (await Promise.race([shot, late])).data;
  } finally {
    clearTimeout(timer);
    shot.catch(() => {});
  }
}

/** What the functions run in the page use of it (the API is compiled without the DOM's types). */
interface InPage {
  eigenRender?(input: RenderInput): unknown;
  document: {
    fonts: { ready: Promise<unknown> };
    images: Iterable<{
      complete: boolean;
      naturalWidth: number;
      currentSrc: string;
      src: string;
      decode(): Promise<void>;
    }>;
  };
  requestAnimationFrame(callback: () => void): number;
}

/** Has the bundle draw; waits for its fonts and pictures; gives the pictures that failed. */
async function draw(page: Page, input: RenderInput): Promise<string[]> {
  return page.evaluate(async (value) => {
    const self = globalThis as unknown as InPage;
    await self.eigenRender!(value);
    await self.document.fonts.ready;
    const images = [...self.document.images];
    await Promise.allSettled(images.map((image) => image.decode()));
    // Two frames: what was decoded is painted before the capture.
    await new Promise<void>((resolve) =>
      self.requestAnimationFrame(() => self.requestAnimationFrame(resolve)),
    );
    return images
      .filter((image) => !image.complete || image.naturalWidth === 0)
      .map((image) => image.currentSrc || image.src);
  }, input);
}

function refusedOf(page: ChromePage): string[] {
  return page.requests.filter((entry) => entry.outcome === 'refused').map((entry) => entry.url);
}
