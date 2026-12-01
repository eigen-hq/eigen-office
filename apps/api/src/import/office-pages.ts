import type { ParsedSlide } from './parsed';
import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client';
import { cloudVersions, type DeckRow, type RevisionRow, type SlideRenderer } from '../db/schema';
import type { Logger } from '../logger';
import { isOdpBytes } from '@slider/odp';
import { isPdfBytes } from '../sources/safe-fetch';
import { blobKeys, type BlobStorage } from '../storage/blob-storage';
import { PAGE_IMAGE_WIDTH, PageCountMismatch, rasterizePdf } from './pdf-pages';
import { svgThumbnail } from './svg-thumbnail';
import { importsStopping } from './attempts';
import { ConversionAborted } from './conversion';

/** What a {@link renderSlidePages} call came up with. */
export interface SlidePages {
  /**
   * `eigen` / `pdf` / …: that renderer's pages are in `pages`. `svg`: tried, and nothing better
   * comes of it – a PDF's pages that failed, an ODP the server Chrome draws no slide of by its
   * rule; every slide keeps its SVG preview. `null`: none was available to try, or the server
   * Chrome failed on every slide – the slides stay untried, so the re-render backfill tries
   * again on a later start (a bounded number of times, `rerender.ts`).
   */
  renderer: SlideRenderer | null;
  /**
   * One entry per slide, in order: the stored WebP image and thumbnail of its PDF page, or
   * `null` where the slide keeps its SVG preview (hidden ones).
   */
  pages: (StoredPage | null)[];
}

/** A PDF page's images, already in blob storage under the revision's prefix. */
export interface StoredPage {
  imageKey: string;
  thumbnailKey: string;
  /** Who drew this one when not the result's renderer: the server Chrome. */
  renderer?: 'eigen';
}

/**
 * The server Chrome's pictures of an ODP's visible slides it draws whole (`eigenImportPages` in
 * services/eigen-slides.ts), stored, by file position; the others are left out. Throws when it
 * failed on every slide it would draw (an empty map: there was none).
 */
export type EigenPages = (
  deck: DeckRow,
  revision: RevisionRow,
  odp: Uint8Array,
  options: { onPage?: (done: number) => Promise<void> },
) => Promise<Map<number, StoredPage>>;

export interface SlidePagesDeps {
  /** Where page images go the moment they are drawn. */
  storage: BlobStorage;
  log: Logger;
  db?: Database;
  /**
   * Takes the fonts an ODP brings along into its workspace's own (`adoptDeckFonts`), before it is
   * drawn – so it is drawn in them already the first time.
   */
  adoptFonts?: (deck: DeckRow, file: Uint8Array) => Promise<unknown>;
  /** With it, an ODP's slides are drawn by the server Chrome. */
  eigenPages?: EigenPages;
}

/**
 * Whether {@link renderSlidePages} has anything better than the SVG preview for an ODP: the
 * server Chrome. Without it syncs keep a deck's images instead of rendering them again each time.
 */
export const hasPdfRenderer = (deps: Pick<SlidePagesDeps, 'eigenPages'>): boolean =>
  Boolean(deps.eigenPages);

/**
 * The slides' pictures: a PDF's own pages (one per slide), an ODP's by the server Chrome where it
 * draws them whole (`eigenPages`) – the other slides keep their SVG preview. A PDF whose page
 * count differs from the visible slides cannot be mapped and is skipped. Whatever fails falls
 * back to the SVG preview; it only throws `ConversionAborted` (shutdown).
 */
export async function renderSlidePages(
  deps: SlidePagesDeps,
  deck: DeckRow,
  revision: RevisionRow,
  file: Uint8Array,
  slides: readonly ParsedSlide[],
  {
    background = false,
    onPage,
  }: {
    /** Nobody waits for it: a PDF's pages after every interactive one. */
    background?: boolean;
    /** After each page drawn and stored: how many are, of the visible slides. */
    onPage?: (done: number) => Promise<void>;
  } = {},
): Promise<SlidePages> {
  const preview: SlidePages = { renderer: null, pages: slides.map(() => null) };
  if (isPdfBytes(file)) {
    // A review deck that came as a PDF: its own pages are the pictures – one per slide, drawn
    // by whoever made the PDF of a converted file.
    const renderer = revision.pdfRenderer ?? 'pdf';
    const pages = await pagesOfPdf(deps, deck, revision, file, slides, renderer, {
      background,
      onPage,
    });
    return pages ? { renderer, pages } : { ...preview, renderer: 'svg' };
  }
  if (!deps.eigenPages || !isOdpBytes(file)) return preview;
  if (deps.adoptFonts) {
    await deps
      .adoptFonts(deck, file)
      .catch((error: unknown) =>
        deps.log.warn(`Taking the fonts deck ${deck.id} brings along failed`, error),
      );
  }
  const byChrome = await deps
    .eigenPages(deck, revision, file, { onPage })
    .catch((error: unknown) => {
      deps.log.warn(`Server Chrome could not draw deck ${deck.id}`, error);
      return null;
    });
  // Shut down meanwhile (its pages closed under it): still untried, drawn on the next start.
  if (importsStopping()) throw new ConversionAborted();
  // The server Chrome failed (`EigenPages` throws when it drew none of the slides it would):
  // untried, so a later start tries again.
  if (byChrome === null) return preview;
  // `svg`: it draws none of them by its rule – trying again would not change that.
  return {
    renderer: byChrome.size > 0 ? 'eigen' : 'svg',
    pages: slides.map((slide, index) => (slide.hidden ? null : (byChrome.get(index) ?? null))),
  };
}

/**
 * Visible slides up to which a deck opens on Cloud's pictures of its file: each page drawn here
 * keeps the opening waiting (~150 ms a page after ~350 ms, measured), the SVG previews do not.
 */
const OPENING_PAGES_MAX = 8;

/**
 * What an upload opens on while the server Chrome draws it in the workspace's fonts: the PDF Cloud
 * already drew of the very same file (its small picture and pages, `cloud_versions.preview`) –
 * so a file opened from Cloud looks as it did there a moment ago, not like its SVG previews.
 * Marked as not drawn yet (`renderer` null): the `fresh` re-render replaces every page. `null`
 * when Cloud drew no such file, the deck is long (each page drawn here delays the opening) or
 * the pages do not fit the slides.
 */
export async function openingPages(
  deps: SlidePagesDeps,
  deck: DeckRow,
  revision: RevisionRow,
  slides: readonly ParsedSlide[],
  { onPage }: { onPage?: (done: number) => Promise<void> } = {},
): Promise<SlidePages | null> {
  const { db } = deps;
  const sha256 = revision.contentSha256;
  const visible = slides.filter((slide) => !slide.hidden).length;
  if (!db || !sha256 || visible === 0 || visible > OPENING_PAGES_MAX) return null;
  try {
    const [drawn] = await db
      .select({ nodeId: cloudVersions.nodeId, versionId: cloudVersions.id })
      .from(cloudVersions)
      .where(
        and(
          eq(cloudVersions.workspaceId, deck.workspaceId),
          eq(cloudVersions.sha256, sha256),
          eq(cloudVersions.preview, 'ready'),
        ),
      )
      .limit(1);
    if (!drawn) return null;
    const pdf = await deps.storage.get(
      blobKeys.cloudPreview(deck.workspaceId, drawn.nodeId, drawn.versionId),
    );
    if (!pdf) return null;
    const pages = await pagesOfPdf(deps, deck, revision, pdf, slides, 'cloud', { onPage });
    return pages && { renderer: null, pages };
  } catch (error) {
    deps.log.warn(`Cloud's pictures of deck ${deck.id} could not be used`, error);
    return null;
  }
}

/**
 * The PDF's pages rasterised and stored, one per visible slide in order (hidden ones `null`);
 * `null` (logged) when its page count does not fit or it cannot be drawn.
 */
async function pagesOfPdf(
  deps: Pick<SlidePagesDeps, 'storage' | 'log'>,
  deck: DeckRow,
  revision: RevisionRow,
  pdf: Uint8Array,
  slides: readonly ParsedSlide[],
  /** Who drew the PDF, for the log. */
  drawnBy: string,
  { background, onPage }: { background?: boolean; onPage?: (done: number) => Promise<void> },
): Promise<(StoredPage | null)[] | null> {
  const visible = slides.filter((slide) => !slide.hidden).length;
  // Each page goes to storage as soon as it is drawn, so a long deck never holds all its
  // images in memory; the page count is checked before the first page is drawn.
  const pages: StoredPage[] = [];
  try {
    await rasterizePdf(
      pdf,
      async (images) => {
        const page = {
          imageKey: blobKeys.slideRender(deck.id, revision.id, 'webp'),
          thumbnailKey: blobKeys.slideRender(deck.id, revision.id, 'webp'),
        };
        pages.push(page);
        await deps.storage.put(page.imageKey, images.image);
        await deps.storage.put(page.thumbnailKey, images.thumbnail);
        await onPage?.(pages.length);
      },
      { expectedPages: visible, background },
    );
  } catch (error) {
    await deleteStoredPages(deps.storage, pages);
    if (error instanceof PageCountMismatch) {
      deps.log.warn(
        `PDF (${drawnBy}) of deck ${deck.id} has ${error.pages} pages for ${visible} visible slides`,
      );
    } else {
      deps.log.warn(`PDF (${drawnBy}) of deck ${deck.id} could not be rendered`, error);
    }
    return null;
  }
  let next = 0;
  return slides.map((slide) => (slide.hidden ? null : (pages[next++] ?? null)));
}

/** Removes the images of a PDF that was given up half-way; best effort. */
async function deleteStoredPages(storage: BlobStorage, pages: StoredPage[]): Promise<void> {
  for (const page of pages) {
    await storage.delete(page.imageKey).catch(() => {});
    await storage.delete(page.thumbnailKey).catch(() => {});
  }
}

/** `slide_versions.renderer` of one slide of a {@link renderSlidePages} result. */
export const slideRenderer = (result: SlidePages, page: StoredPage | null): SlideRenderer | null =>
  page ? (page.renderer ?? result.renderer) : result.renderer === null ? null : 'svg';

/**
 * A slide's picture: the PDF page when there is one (already stored), else the SVG preview –
 * stored with its pictures scaled to what the full slide ({@link PAGE_IMAGE_WIDTH}) and the
 * thumbnail show. The render hash is the caller's, of the unscaled SVG.
 */
export async function storeSlideRender(
  storage: BlobStorage,
  deckId: string,
  revisionId: string,
  svg: string,
  page: StoredPage | null,
): Promise<{ imageKey: string; thumbnailKey: string }> {
  if (page) return { imageKey: page.imageKey, thumbnailKey: page.thumbnailKey };
  const imageKey = blobKeys.slideRender(deckId, revisionId, 'svg');
  // Pictures no larger than a PDF page would show them: a photo deck would otherwise send
  // every viewer several MB per slide.
  const full = await svgThumbnail(svg, PAGE_IMAGE_WIDTH);
  await storage.put(imageKey, new TextEncoder().encode(full));
  // Same SVG with its pictures scaled down further: a photo slide would otherwise put
  // megabytes into every minimap and deck card.
  const thumbnail = await svgThumbnail(full);
  if (thumbnail === full) return { imageKey, thumbnailKey: imageKey };
  const thumbnailKey = blobKeys.slideRender(deckId, revisionId, 'svg');
  await storage.put(thumbnailKey, new TextEncoder().encode(thumbnail));
  return { imageKey, thumbnailKey };
}
