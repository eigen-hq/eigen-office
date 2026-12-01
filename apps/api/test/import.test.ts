import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { commentSchema, deckSchema, slideSchema, type Deck } from '@slider/shared';
import { decks, revisions, slideVersions } from '../src/db/schema';
import {
  MAX_IMPORT_ATTEMPTS,
  endImportAttempt,
  releaseRunningImportAttempts,
  resumeImports,
} from '../src/import/attempts';
import { deband } from '../src/import/deband';
import { backfillFileAuthors } from '../src/import/file-author-backfill';
import { findInterruptedImports, importDeck } from '../src/import/import-deck';
import { findRerenderCandidates } from '../src/import/rerender';
import { deckFonts } from '../src/import/deck-font-names';
import { loadImage } from '../src/import/load-image';
import { DeckFileError, type OpenDeck } from '../src/import/parsed';
import { openDeckFile } from '../src/import/pdf-deck';
import { silentLogger } from '../src/logger';
import {
  createReadyDeck,
  createTestContext,
  parsedSlide,
  stubDeck,
  testOdp,
  type TestContext,
} from './helpers';
import { fakeRenderer } from './odp-helpers';

let ctx: TestContext | undefined;
afterEach(async () => {
  await ctx?.cleanup();
  ctx = undefined;
});

// A different file each time (`testOdp`): the same bytes again would open the deck they made.
async function upload(context: TestContext, name = 'Deck.odp', given?: Uint8Array): Promise<Deck> {
  const bytes = given ?? (await testOdp());
  const form = new FormData();
  form.append('file', new File([new Uint8Array(bytes)], name));
  const res = await context.request('/api/decks/upload', { method: 'POST', body: form });
  expect(res.status).toBe(201);
  const deck = deckSchema.parse(await res.json());
  await context.deps.queue.idle();
  return deckSchema.parse(await (await context.request(`/api/decks/${deck.id}`)).json());
}

const failingWith =
  (error: Error): OpenDeck =>
  async () => {
    throw error;
  };

describe('import pipeline', () => {
  it('creates slides with shapes and SVG renders, counts only visible slides and re-runs without duplicating', async () => {
    ctx = await createTestContext({ openDeck: stubDeck({}, 3) });
    const deck = await upload(ctx);
    expect(deck).toMatchObject({ import: { status: 'ready' }, slideCount: 3 });

    const list = slideSchema
      .array()
      .parse(await (await ctx.request(`/api/decks/${deck.id}/slides`)).json());
    expect(list.map((slide) => slide.title)).toEqual(['Folie 1', 'Folie 2', 'Folie 3']);
    expect(list[0]?.shapes).toEqual([
      { id: '2', name: 'Titel 1', bbox: { x: 0.1, y: 0.1, w: 0.8, h: 0.2 }, text: 'Folie 1' },
    ]);
    expect(list[0]?.aspectRatio).toBeCloseTo(16 / 9);

    const image = await ctx.request(list[0]?.imageUrl ?? '');
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/svg+xml');
    // Cached only briefly: every revalidation runs the deck's access check again.
    expect(image.headers.get('cache-control')).toBe('private, max-age=300');
    expect(await image.text()).toContain('<svg');

    // The same revision imported again keeps its slides.
    await importDeck(
      { ...ctx.deps, openDeck: stubDeck({}, 3), log: silentLogger },
      { deckId: deck.id, revisionId: deck.currentRevisionId ?? '' },
    );
    const again = deckSchema.parse(await (await ctx.request(`/api/decks/${deck.id}`)).json());
    expect(again).toMatchObject({ import: { status: 'ready' }, slideCount: 3 });

    // Hidden slides are not counted, like the viewer.
    await ctx.cleanup();
    const slides = [
      parsedSlide(256, 0),
      { ...parsedSlide(257, 1), hidden: true },
      parsedSlide(258, 2),
    ];
    ctx = await createTestContext({ openDeck: stubDeck({ slides }) });
    expect(await upload(ctx)).toMatchObject({ import: { status: 'ready' }, slideCount: 2 });
  });

  it('reports failures in German', async () => {
    const cases: [Error, string][] = [
      [
        new DeckFileError('encrypted', 'parser detail'),
        'Die Datei ist passwortgeschützt. Bitte ohne Passwort speichern und erneut hochladen.',
      ],
      [
        new DeckFileError('not_a_deck', 'parser detail'),
        'Die Datei ist keine Präsentation (ODP) und kein PDF.',
      ],
      [
        new DeckFileError('corrupt', 'parser detail'),
        'Die Datei ist beschädigt und konnte nicht gelesen werden.',
      ],
      [
        new DeckFileError('too_many_slides', 'parser detail'),
        'Diese Präsentation hat mehr als 1024 Folien – so große Decks können wir nicht übernehmen.',
      ],
      // Unexpected errors get a generic message.
      [new Error('boom'), 'Import fehlgeschlagen. Bitte erneut versuchen.'],
    ];
    for (const [error, message] of cases) {
      await ctx?.cleanup();
      ctx = await createTestContext({ openDeck: failingWith(error) });
      const deck = await upload(ctx);
      expect(deck.import, message).toEqual({ status: 'failed', error: message });
    }
    // What a file brings is read within limits: a picture whose header claims 30 000 × 30 000
    // pixels is not decoded, and font names come from a file's parts tag by tag, in no time
    // however many attributes a font face has.
    const header = new Uint8Array(64);
    header.set([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
    ]);
    new DataView(header.buffer).setUint32(16, 30_000);
    new DataView(header.buffer).setUint32(20, 30_000);
    await expect(loadImage(header)).rejects.toThrow('too many pixels');
    const odp = new JSZip();
    odp.file('mimetype', 'application/vnd.oasis.opendocument.presentation');
    const noise = Array.from({ length: 20_000 }, (_, at) => `a${at}-svg:font-family="x"`).join(' ');
    odp.file(
      'styles.xml',
      `<style:font-face ${noise} style:name="Brand" svg:font-family="&apos;Brand Sans&apos;"><svg:font-face-src></svg:font-face-src></style:font-face><style:font-face svg:font-family="Other"/>`,
    );
    const started = Date.now();
    const packed = await odp.generateAsync({ type: 'uint8array' });
    expect(await deckFonts(packed)).toEqual(expect.arrayContaining(['x', 'Brand Sans', 'Other']));
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('after a restart', () => {
  it('resumes first imports cut off mid-way; ready decks and demo decks stay as they are', async () => {
    ctx = await createTestContext({ openDeck: stubDeck({}, 3) });
    const cutOff = await upload(ctx);
    const finished = await upload(ctx, 'Fertig.odp');
    // A demo deck without an original, left "running" too.
    const demo = await createReadyDeck(ctx);
    const crashed = (deckId: string) =>
      ctx!.deps.db
        .update(decks)
        .set({ importState: { status: 'running', step: 'rendering', progress: null } })
        .where(eq(decks.id, deckId));
    await crashed(cutOff.id);
    await crashed(demo.deckId);

    const jobs = await findInterruptedImports(ctx.deps.db);
    expect(jobs).toEqual([
      { deckId: cutOff.id, revisionId: cutOff.currentRevisionId, kind: 'initial' },
    ]);
    const state = async (deckId: string) =>
      (await ctx!.deps.db.select().from(decks).where(eq(decks.id, deckId)))[0]?.importState;
    expect(await state(cutOff.id)).toEqual({ status: 'queued' });
    expect(await state(finished.id)).toEqual({ status: 'ready' });

    for (const job of jobs) ctx.deps.queue.enqueue(job);
    await ctx.deps.queue.idle();
    const resumed = deckSchema.parse(await (await ctx.request(`/api/decks/${cutOff.id}`)).json());
    expect(resumed).toMatchObject({ import: { status: 'ready' }, slideCount: 3 });
    const slides = slideSchema
      .array()
      .parse(await (await ctx.request(`/api/decks/${cutOff.id}/slides`)).json());
    expect(slides).toHaveLength(3);
  });
});

describe('imports that kill the process', () => {
  it('count each run before parsing and give up after repeated crashes instead of crash-looping', async () => {
    const seen: number[] = [];
    const parse = stubDeck({}, 2);
    let revisionId = '';
    const attempts = async () =>
      (await ctx!.deps.db.select().from(revisions).where(eq(revisions.id, revisionId)))[0]
        ?.importAttempts;
    const openDeck: OpenDeck = async (bytes) => {
      if (revisionId) seen.push((await attempts()) ?? -1);
      return parse(bytes);
    };
    ctx = await createTestContext({ openDeck });
    const deck = await upload(ctx);
    revisionId = deck.currentRevisionId ?? '';
    expect(await attempts()).toBe(0);

    const crashedRuns = async (count: number) => {
      await ctx!.deps.db
        .update(revisions)
        .set({ importAttempts: count })
        .where(eq(revisions.id, revisionId));
      await ctx!.deps.db
        .update(decks)
        .set({ importState: { status: 'running', step: 'rendering', progress: null } })
        .where(eq(decks.id, deck.id));
      for (const job of await findInterruptedImports(ctx!.deps.db)) ctx!.deps.queue.enqueue(job);
      await ctx!.deps.queue.idle();
      return deckSchema.parse(await (await ctx!.request(`/api/decks/${deck.id}`)).json());
    };

    // Fewer crashes than the limit: the import is simply tried again – and the run is on record
    // before the file is parsed, so a run the process dies in counts.
    expect((await crashedRuns(MAX_IMPORT_ATTEMPTS - 1)).import).toEqual({ status: 'ready' });
    expect(seen).toEqual([MAX_IMPORT_ATTEMPTS]);
    expect(await attempts()).toBe(0);

    // As many crashes as allowed: the next start gives up instead of dying again.
    const failed = await crashedRuns(MAX_IMPORT_ATTEMPTS);
    expect(failed.import).toEqual({
      status: 'failed',
      error: expect.stringMatching(/^Import abgebrochen – die Datei ist zu groß oder beschädigt/),
    });
    expect(seen).toHaveLength(1);
    expect(await attempts()).toBe(0);
    expect(await findInterruptedImports(ctx.deps.db)).toEqual([]);
  });
});

describe('file author backfill', () => {
  it('reads only finished imports, and marks each file before opening it', async () => {
    ctx = await createTestContext({ openDeck: stubDeck({}, 2) });
    const ready = await upload(ctx);
    const failed = await upload(ctx, 'Kaputt.odp');
    const running = await upload(ctx, 'Läuft.odp');
    await ctx.deps.db
      .update(decks)
      .set({ importState: { status: 'failed', error: 'zu groß' } })
      .where(eq(decks.id, failed.id));
    await ctx.deps.db
      .update(decks)
      .set({ importState: { status: 'running', step: 'rendering', progress: null } })
      .where(eq(decks.id, running.id));
    await ctx.deps.db.update(revisions).set({ fileAuthor: null });
    const author = async (revisionId: string | null | undefined) =>
      (
        await ctx!.deps.db
          .select()
          .from(revisions)
          .where(eq(revisions.id, revisionId ?? ''))
      )[0]?.fileAuthor;

    const opened: (string | null | undefined)[] = [];
    const parse = stubDeck({ author: 'Ada' }, 2);
    await backfillFileAuthors({
      ...ctx.deps,
      log: silentLogger,
      openDeck: async (bytes) => {
        // Already marked: a file the process dies in is not opened again on the next start.
        opened.push(await author(ready.currentRevisionId));
        return parse(bytes);
      },
    });
    expect(opened).toEqual(['']);
    expect(await author(ready.currentRevisionId)).toBe('Ada');
    // A failed import may be the file that crashed the process; a running one sets it itself.
    expect(await author(failed.currentRevisionId)).toBeNull();
    expect(await author(running.currentRevisionId)).toBeNull();
  });
});

describe('shutdown during rendering', () => {
  afterEach(() => resumeImports());

  it('opens on the previews and leaves the server Chrome’s pictures to the next start', async () => {
    let aborting = true;
    let failing = false;
    const renderer = await fakeRenderer();
    const draw = renderer.renderSlideStaged;
    // The server shuts down while its Chrome draws: the page is closed under it.
    renderer.renderSlideStaged = async (job) => {
      if (failing) throw new Error('Chrome could not be started');
      if (!aborting) return draw(job);
      await releaseRunningImportAttempts(ctx!.deps.db);
      throw new Error('Target page, context or browser has been closed');
    };
    renderer.renderSlide = renderer.renderSlideStaged as unknown as typeof renderer.renderSlide;
    ctx = await createTestContext({ renderer });
    // Ready on its SVG previews at once; the server Chrome's pictures were a job of their own.
    const cut = await upload(ctx);
    expect(cut.import.status).toBe('ready');
    const rows = await ctx.deps.db
      .select({ renderer: slideVersions.renderer })
      .from(slideVersions)
      .where(eq(slideVersions.revisionId, cut.currentRevisionId ?? ''));
    // Cut off by the shutdown: still untried, not „tried and only SVG“.
    expect(rows.map((row) => row.renderer)).toEqual([null]);
    // A shutdown is no crash: it does not count towards giving up.
    const [revision] = await ctx.deps.db
      .select()
      .from(revisions)
      .where(eq(revisions.id, cut.currentRevisionId ?? ''));
    expect(revision?.importAttempts).toBe(0);

    // Next start: nothing to import again, the pictures are drawn by the re-render backfill.
    aborting = false;
    resumeImports();
    expect(await findInterruptedImports(ctx.deps.db)).toEqual([]);
    const jobs = await findRerenderCandidates(ctx.deps.db);
    expect(jobs).toEqual([{ deckId: cut.id, revisionId: cut.currentRevisionId, kind: 'rerender' }]);
    const renderers = async (revisionId: string | null | undefined) =>
      (
        await ctx!.deps.db
          .select({ renderer: slideVersions.renderer })
          .from(slideVersions)
          .where(eq(slideVersions.revisionId, revisionId ?? ''))
      ).map((row) => row.renderer);
    const attempts = async (revisionId: string | null | undefined) =>
      (
        await ctx!.deps.db
          .select()
          .from(revisions)
          .where(eq(revisions.id, revisionId ?? ''))
      )[0]?.importAttempts;
    // That start's Chrome fails on every slide: still untried, the try counted – a later start
    // takes it up again.
    failing = true;
    for (const job of jobs) ctx.deps.queue.enqueue(job);
    await ctx.deps.queue.idle();
    expect(await renderers(cut.currentRevisionId)).toEqual([null]);
    expect(await attempts(cut.currentRevisionId)).toBe(1);
    expect(await findRerenderCandidates(ctx.deps.db)).toEqual(jobs);
    failing = false;
    for (const job of jobs) ctx.deps.queue.enqueue(job);
    await ctx.deps.queue.idle();
    expect(await renderers(cut.currentRevisionId)).toEqual(['eigen']);
    expect(await attempts(cut.currentRevisionId)).toBe(0);

    // A deck the server Chrome keeps failing on is given up after MAX_IMPORT_ATTEMPTS starts.
    failing = true;
    const lost = await upload(ctx);
    await ctx.deps.queue.idle();
    expect(await renderers(lost.currentRevisionId)).toEqual([null]);
    await ctx.deps.db
      .update(revisions)
      .set({ importAttempts: MAX_IMPORT_ATTEMPTS })
      .where(eq(revisions.id, lost.currentRevisionId ?? ''));
    ctx.deps.queue.enqueue({
      deckId: lost.id,
      revisionId: lost.currentRevisionId ?? '',
      kind: 'rerender',
    });
    await ctx.deps.queue.idle();
    expect(await renderers(lost.currentRevisionId)).toEqual(['svg']);
    expect(await findRerenderCandidates(ctx.deps.db)).toEqual([]);
  });
});

describe('shutdown in any phase of an import', () => {
  afterEach(() => resumeImports());

  it('never counts as a crash, however often it happens, and takes back no earlier one', async () => {
    let shuttingDown = true;
    const parse = stubDeck({}, 2);
    const openDeck: OpenDeck = async (bytes) => {
      if (shuttingDown) {
        // Shutdown while parsing: the attempts are released, then the database closes under us.
        await releaseRunningImportAttempts(ctx!.deps.db);
        throw new Error('database is closed');
      }
      return parse(bytes);
    };
    ctx = await createTestContext({ openDeck });
    const deck = await upload(ctx);
    const revisionId = deck.currentRevisionId ?? '';
    const attempts = async () =>
      (await ctx!.deps.db.select().from(revisions).where(eq(revisions.id, revisionId)))[0]
        ?.importAttempts;
    expect(deck.import.status).toBe('running');
    expect(await attempts()).toBe(0);

    for (let restart = 0; restart <= MAX_IMPORT_ATTEMPTS; restart++) {
      resumeImports();
      const jobs = await findInterruptedImports(ctx.deps.db);
      expect(jobs).toEqual([{ deckId: deck.id, revisionId, kind: 'initial' }]);
      for (const job of jobs) ctx.deps.queue.enqueue(job);
      await ctx.deps.queue.idle();
      expect(await attempts()).toBe(0);
    }

    resumeImports();
    shuttingDown = false;
    for (const job of await findInterruptedImports(ctx.deps.db)) ctx.deps.queue.enqueue(job);
    await ctx.deps.queue.idle();
    const done = deckSchema.parse(await (await ctx.request(`/api/decks/${deck.id}`)).json());
    expect(done.import).toEqual({ status: 'ready' });

    // A run stopped before it was counted takes back no earlier crash.
    await ctx.deps.db
      .update(revisions)
      .set({ importAttempts: 2 })
      .where(eq(revisions.id, revisionId));
    await releaseRunningImportAttempts(ctx.deps.db);
    // Shutdown before `beginImportAttempt` (e.g. the database closing under the first step).
    await endImportAttempt(ctx.deps.db, revisionId, { stopped: true });
    expect(await attempts()).toBe(2);
  });
});

const SAMPLE = fileURLToPath(new URL('../../../e2e/fixtures/slider-demo.odp', import.meta.url));

describe('real ODP import', () => {
  it('imports the demo deck end to end', async () => {
    ctx = await createTestContext({ openDeck: openDeckFile });
    const deck = await upload(ctx, 'slider-demo.odp', new Uint8Array(await readFile(SAMPLE)));

    expect(deck.import).toEqual({ status: 'ready' });
    // Five slides shown, the hidden backup slide not counted.
    expect(deck.slideCount).toBe(5);
    const list = slideSchema
      .array()
      .parse(await (await ctx.request(`/api/decks/${deck.id}/slides`)).json());
    expect(list.map((slide) => slide.title)).toEqual([
      'Q4 Strategie 2026',
      'Agenda',
      'Umsatz nach Region',
      'Produkt-Roadmap',
      'Backup: Detailzahlen pro Land',
      'Vielen Dank',
    ]);
    expect(list[4]?.hidden).toBe(true);
    const svg = await (await ctx.request(list[0]?.imageUrl ?? '')).text();
    expect(svg).toContain('<svg');
    // A deck file brings no comments.
    const imported = commentSchema
      .array()
      .parse(await (await ctx.request(`/api/decks/${deck.id}/comments`)).json());
    expect(imported).toEqual([]);
  });
});

describe('deband', () => {
  it('smooths Impress’s gradient bands, leaving lines and a lone faint edge as drawn', () => {
    const width = 400;
    const height = 3;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const set = (x: number, y: number, v: number) =>
      rgba.set([v, 40, 90, 255], (y * width + x) * 4);
    for (let x = 0; x < width; x++) {
      // Row 0: ten 20 px bands two shades apart, a white hairline through them; then flat.
      set(x, 0, x === 100 ? 255 : x < 200 ? 20 + Math.floor(x / 20) * 2 : 60);
      // Row 1: a card two shades lighter on its background – one edge, no gradient.
      set(x, 1, x < 150 ? 50 : 52);
      // Row 2: the bands without the line.
      set(x, 2, x < 200 ? 20 + Math.floor(x / 20) * 2 : 60);
    }
    const before = new Uint8ClampedArray(rgba);
    deband(rgba, width, height);
    const red = (x: number, y: number) => rgba[(y * width + x) * 4] as number;
    // Between the middles of the first and last band: no step larger than the dither's.
    for (let x = 31; x < 190; x++)
      expect(Math.abs(red(x, 2) - red(x - 1, 2))).toBeLessThanOrEqual(2);
    expect(new Set(Array.from({ length: 160 }, (_, i) => red(30 + i, 2))).size).toBeGreaterThan(15);
    // Pixels follow the ramp: about where the bands' shades say.
    expect(Math.abs(red(50, 2) - (20 + (50 - 10) / 10))).toBeLessThanOrEqual(1.5);
    expect(red(100, 0)).toBe(255);
    for (let x = 0; x < width; x++) expect(red(x, 1)).toBe(before[(width + x) * 4]);
    // Flat beyond the last band, and colour channels that did not change stay as they were.
    expect(red(300, 2)).toBe(60);
    expect(rgba[(2 * width + 50) * 4 + 1]).toBe(40);
  });
});
