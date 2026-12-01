import type { LiveTexts } from '../realtime/live-texts';
import type { BackgroundWork } from '../background-work';
import { and, eq, inArray } from 'drizzle-orm';
import { isOdpBytes } from '@slider/odp';
import type { ImportState } from '@slider/shared';
import type { Clock } from '../clock';
import type { Database, Executor } from '../db/client';
import { decks, revisions, slides, slideVersions } from '../db/schema';
import type { Logger } from '../logger';
import { linkDeckMaster } from '../services/workspace-masters';
import { remeasureDeck } from '../services/workspace-storage';
import { blobKeys, type BlobStorage } from '../storage/blob-storage';
import { importSyncRevision } from '../sync/sync-import';
import { beginImportAttempt, endImportAttempt, ImportCrashLoop, importsStopping } from './attempts';
import { deleteOrphanSlides, FINGERPRINT_VERSION, sha256Hex, toShape } from './common';
import { ConversionAborted } from './conversion';
import {
  hasPdfRenderer,
  openingPages,
  renderSlidePages,
  slideRenderer,
  storeSlideRender,
  type SlidePages,
  type SlidePagesDeps,
} from './office-pages';
import { isPdfBytes } from '../sources/safe-fetch';
import { isPdfPage, openDeckFile } from './pdf-deck';
import { PdfTimedOut } from './pdf-jobs';
import {
  DeckFileError,
  MAX_SLIDES,
  type DeckDocument,
  type OpenDeck,
  type ParsedSlide,
} from './parsed';
import type { ImportJob, JobQueue } from './queue';
import type { RenderProgress } from './render-progress';
import { rerenderJob } from './rerender';

export interface ImportDeps {
  db: Database;
  storage: BlobStorage;
  /** Opens a revision's file; {@link openDeckFile} unless a test reads made-up files. */
  openDeck?: OpenDeck;
  clock: Clock;
  log: Logger;
  /** Progress of background re-renders, shown by `GET /decks/:id/status`. */
  renderProgress?: RenderProgress;
  /** Fonts an ODP brings along become its workspace's (see {@link SlidePagesDeps}). */
  adoptFonts?: SlidePagesDeps['adoptFonts'];
  /** An ODP's pictures by the server Chrome (see {@link SlidePagesDeps}). */
  eigenPages?: SlidePagesDeps['eigenPages'];
  /** Texts typed in together: a synced revision is written into them. */
  liveTexts?: LiveTexts;
  /**
   * With it, a first import opens the deck on its SVG previews and queues the server Chrome's
   * pictures as a `fresh` re-render; without it, they are drawn before the deck is ready.
   */
  queue?: JobQueue<ImportJob>;
  /** Work after a job: a re-render's replaced pictures deleted once nobody names them (`rerender`). */
  background?: BackgroundWork;
}

const DECK_FILE_ERROR_MESSAGES: Record<DeckFileError['code'], string> = {
  encrypted: 'Die Datei ist passwortgeschützt. Bitte ohne Passwort speichern und erneut hochladen.',
  not_a_deck: 'Die Datei ist keine Präsentation (ODP) und kein PDF.',
  corrupt: 'Die Datei ist beschädigt und konnte nicht gelesen werden.',
  too_many_slides: `Diese Präsentation hat mehr als ${MAX_SLIDES} Folien – so große Decks können wir nicht übernehmen.`,
};
const GENERIC_FAILURE = 'Import fehlgeschlagen. Bitte erneut versuchen.';
/** A PDF cut off after its deadline (`pdf-jobs.ts`): trying the same file again would not help. */
const PDF_TIMEOUT_FAILURE =
  'Das Lesen der Datei hat zu lange gedauert und wurde abgebrochen – sie ist vermutlich zu aufwendig. Bitte vereinfacht (z. B. mit kleineren Bildern) erneut hochladen.';
const CRASH_LOOP_FAILURE =
  'Import abgebrochen – die Datei ist zu groß oder beschädigt. Bitte verkleinert oder neu gespeichert erneut hochladen.';

/** Thrown when the deck was deleted while its import was running. */
class DeckGoneError extends Error {}

/**
 * Runs an import job of any kind, then measures the deck: the workspace's storage adds up
 * measured decks (BER-151), and the measurement ends the reservation of an import that is over
 * (`revisions.reserved_bytes`) – one still under way after a shutdown keeps it.
 */
export async function importDeck(deps: ImportDeps, job: ImportJob): Promise<void> {
  try {
    await runJob(deps, job);
  } finally {
    await remeasureDeck(deps, job.deckId);
  }
}

/**
 * Turns an uploaded deck (an ODP or a PDF) into slides and renders (BER-94, BER-97).
 * Never throws: every outcome ends in `ready` or `failed` on the deck – except a shutdown in the
 * middle, which leaves it `running` for {@link findInterruptedImports}.
 */
async function runJob(deps: ImportDeps, job: ImportJob): Promise<void> {
  if (job.kind === 'sync') {
    await importSyncRevision(deps, job);
    return;
  }
  if (job.kind === 'rerender') {
    await rerenderJob(deps, job);
    return;
  }
  let stopped = false;
  try {
    await runImport(deps, job);
  } catch (error) {
    if (error instanceof DeckGoneError) {
      await deps.storage.deletePrefix(blobKeys.deckPrefix(job.deckId));
      return;
    }
    if (error instanceof ConversionAborted || importsStopping()) {
      // Shutdown: the deck stays `running`, and the next start imports it again.
      stopped = true;
      deps.log.info(`Import of deck ${job.deckId} stopped by shutdown; resumes on the next start`);
      return;
    }
    if (!(error instanceof DeckFileError))
      deps.log.error(`Import of deck ${job.deckId} failed`, error);
    const message =
      error instanceof DeckFileError
        ? DECK_FILE_ERROR_MESSAGES[error.code]
        : error instanceof ImportCrashLoop
          ? CRASH_LOOP_FAILURE
          : error instanceof PdfTimedOut
            ? PDF_TIMEOUT_FAILURE
            : GENERIC_FAILURE;
    await setImportState(
      deps,
      job.deckId,
      { status: 'failed', error: message },
      { touch: true },
    ).catch(() => {});
  } finally {
    await endImportAttempt(deps.db, job.revisionId, { stopped }).catch(() => {});
  }
}

async function runImport(deps: ImportDeps, { deckId, revisionId }: ImportJob): Promise<void> {
  const { db, storage } = deps;
  const running = (step: ImportState & { status: 'running' }) => setImportState(deps, deckId, step);

  await running({ status: 'running', step: 'received', progress: null });
  const [revision] = await db
    .select()
    .from(revisions)
    .where(and(eq(revisions.id, revisionId), eq(revisions.deckId, deckId)));
  if (!revision) throw new DeckGoneError();
  const [deck] = await db.select().from(decks).where(eq(decks.id, deckId));
  if (!deck) throw new DeckGoneError();
  await beginImportAttempt(db, revisionId);
  const bytes = revision.pptxKey ? await storage.get(revision.pptxKey) : null;
  if (!bytes) throw new Error(`Original file of revision ${revisionId} is missing`);

  await running({ status: 'running', step: 'parsing', progress: null });
  const document = await (deps.openDeck ?? openDeckFile)(bytes);
  const { presentation } = document;
  const aspectRatio = presentation.size.cx / presentation.size.cy;

  const planned = presentation.slides.map((parsed) => ({
    parsed,
    slideId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    // Placeholder until the slide is rendered below.
    imageKey: blobKeys.slideRender(deckId, revisionId, 'svg'),
    shapes: parsed.shapes.map(toShape),
  }));

  await db.transaction(async (tx) => {
    await clearRevisionSlides(tx, deckId, revisionId);
    await tx
      .update(revisions)
      .set({
        slideWidthEmu: presentation.size.cx,
        slideHeightEmu: presentation.size.cy,
        fileAuthor: presentation.author,
        // Set again once every slide is hashed below; a run cut off midway leaves none.
        fingerprintVersion: null,
      })
      .where(eq(revisions.id, revisionId));
    if (planned.length === 0) return;
    await tx.insert(slides).values(planned.map(({ slideId }) => ({ id: slideId, deckId })));
    await tx.insert(slideVersions).values(
      planned.map(({ parsed, slideId, versionId, imageKey, shapes }, position) => ({
        id: versionId,
        slideId,
        revisionId,
        position,
        // A PDF's and an ODP's pages have no slide id.
        pptxSldId: isPdfPage(parsed) ? null : parsed.sldId,
        hidden: parsed.hidden,
        title: parsed.title,
        layoutName: parsed.layoutName,
        textHash: parsed.textHash,
        contentHash: parsed.contentHash,
        creationId: parsed.creationId,
        imageKey,
        thumbnailKey: imageKey,
        aspectRatio,
        shapes,
        guides: parsed.guides,
        transition: parsed.transition ?? null,
      })),
    );
  });
  await storage.deletePrefix(blobKeys.slideRenderPrefix(deckId, revisionId)).catch(() => {});

  const total = planned.length;
  // Progress counts drawn pages, then stored slides – it never goes back.
  let shown = 0;
  const progress = async (done: number) => {
    if (done < shown) return;
    shown = done;
    await running({ status: 'running', step: 'rendering', progress: { done, total } });
  };
  await progress(0);
  const parsedSlides = planned.map(({ parsed }) => parsed);
  // A deck the server Chrome would draw opens at once on its SVG previews – or on
  // Cloud's pictures of the same file (`openingPages`) – and their pictures follow (`fresh`
  // re-render, below): waiting for the server Chrome's kept Candy from opening 2.5 s instead of
  // 0.3 s, CompanyConsulting 9.5 s instead of 1.1 s (measured). A PDF's own pages need neither:
  // drawn right here.
  const later =
    deps.queue !== undefined &&
    !isPdfBytes(bytes) &&
    deps.eigenPages !== undefined &&
    isOdpBytes(bytes);
  // The SVGs' hashes (what slide matching compares, BER-108) are worked out meanwhile: the PDF
  // is drawn by the server Chrome and the PDF worker, not on this thread.
  const hashing = { stopped: false };
  const hashes =
    hasPdfRenderer(deps) && !later ? renderHashes(document, parsedSlides, hashing) : null;
  hashes?.catch(() => {});
  // Opened from Cloud, it opens on the pictures already seen there, not on its SVG previews.
  const rendered: SlidePages = later
    ? ((await openingPages(deps, deck, revision, parsedSlides, {
        onPage: (done) => progress(Math.min(done, total - 1)),
      })) ?? { renderer: null, pages: parsedSlides.map(() => null) })
    : await renderSlidePages(deps, deck, revision, bytes, parsedSlides, {
        onPage: (done) => progress(Math.min(done, total - 1)),
      }).catch((error: unknown) => {
        // The import stops here: no SVG of the slides left is needed any more.
        hashing.stopped = true;
        throw error;
      });
  const known = await hashes;
  for (const [done, slide] of planned.entries()) {
    await progress(done);
    const page = rendered.pages[done] ?? null;
    const hash = known?.[done];
    // The SVG only where it is needed: its hash still missing, or no page to show instead.
    const svg = hash === undefined || !page ? await document.renderSlideSvg(slide.parsed) : null;
    const keys = await storeSlideRender(storage, deckId, revisionId, svg ?? '', page);
    await db
      .update(slideVersions)
      .set({
        ...keys,
        renderHash: hash ?? sha256Hex(svg!),
        renderer: slideRenderer(rendered, page),
      })
      .where(eq(slideVersions.id, slide.versionId));
  }
  // Every hash is in: the next sync may compare against them without rebuilding.
  await db
    .update(revisions)
    .set({ fingerprintVersion: FINGERPRINT_VERSION })
    .where(eq(revisions.id, revisionId));

  // The workspace's design it is built on, for the editor's layouts; a guess, so never fatal.
  await linkDeckMaster(db, deck, bytes).catch((error: unknown) =>
    deps.log.warn(`Could not look for the design of deck ${deckId}`, error),
  );
  await setImportState(deps, deckId, { status: 'ready' }, { touch: true });
  if (later && deps.queue && total > 0) {
    deps.renderProgress?.queued(deckId);
    deps.queue.enqueue({ deckId, revisionId, kind: 'rerender', fresh: true });
  }
}

/** Each slide's render hash, one SVG at a time – they inline their pictures, so can be large. */
async function renderHashes(
  document: DeckDocument,
  slides: readonly ParsedSlide[],
  hashing: { stopped: boolean },
): Promise<string[]> {
  const hashes: string[] = [];
  for (const slide of slides) {
    if (hashing.stopped) break;
    hashes.push(sha256Hex(await document.renderSlideSvg(slide)));
  }
  return hashes;
}

/**
 * Makes a retried import start from scratch instead of duplicating slides. Slides with comments
 * are kept (deleting them would cascade to the comments).
 */
async function clearRevisionSlides(
  db: Executor,
  deckId: string,
  revisionId: string,
): Promise<void> {
  await db.delete(slideVersions).where(eq(slideVersions.revisionId, revisionId));
  await deleteOrphanSlides(db, deckId);
}

async function setImportState(
  deps: ImportDeps,
  deckId: string,
  state: ImportState,
  options: { touch?: boolean } = {},
): Promise<void> {
  const updated = await deps.db
    .update(decks)
    .set({ importState: state, ...(options.touch ? { updatedAt: deps.clock.now() } : {}) })
    .where(eq(decks.id, deckId))
    .returning({ id: decks.id });
  if (updated.length === 0) throw new DeckGoneError();
}

/**
 * Finds imports interrupted by a restart and queues them again, so no deck hangs in
 * "Import läuft" forever. Revisions without an original file (demo data) are skipped. An import
 * whose runs keep dying with the process gives up on its next run (./attempts).
 */
export async function findInterruptedImports(db: Database): Promise<ImportJob[]> {
  const rows = await db
    .select({
      deckId: decks.id,
      revisionId: revisions.id,
      importState: decks.importState,
      pptxKey: revisions.pptxKey,
    })
    .from(decks)
    .innerJoin(revisions, eq(revisions.id, decks.currentRevisionId));
  const jobs = rows.filter(
    (row) =>
      row.pptxKey !== null &&
      (row.importState.status === 'queued' || row.importState.status === 'running'),
  );
  if (jobs.length > 0) {
    await db
      .update(decks)
      .set({ importState: { status: 'queued' } })
      .where(
        inArray(
          decks.id,
          jobs.map((job) => job.deckId),
        ),
      );
  }
  // Sync imports (BER-107) run beside a usable deck; they only need to be queued again.
  const pending = await db
    .select({ deckId: revisions.deckId, revisionId: revisions.id })
    .from(revisions)
    .where(eq(revisions.status, 'pending'));
  return [
    ...jobs.map(({ deckId, revisionId }) => ({ deckId, revisionId, kind: 'initial' as const })),
    ...pending.map(({ deckId, revisionId }) => ({ deckId, revisionId, kind: 'sync' as const })),
  ];
}
