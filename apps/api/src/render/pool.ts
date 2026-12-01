import type { Logger } from '../logger';

/*
 * The pool behind the server Chrome (Phase 2 of docs/plan-eigenes-format.md): `size` pages, each
 * opened on the first job that needs it (nothing starts with the server), jobs wait in one line
 * and go to the next free page. A page is replaced after `maxJobsPerPage` jobs, after a job that
 * ran out of time (a page stuck in a loop cannot be reused), when it or the whole browser
 * crashed, and when the job says it is spoiled ({@link PageSpoiled}). Knows nothing of Chrome:
 * `open` gives a page (`chrome.ts` – a Playwright page; tests a fake one), so the line, the
 * recycling and the time limits are tested without a browser.
 */

/** How long one job may take before its page is replaced. */
export const RENDER_JOB_TIMEOUT_MS = 30_000;
/** How long opening a page (and launching the browser for it) may take. */
export const RENDER_OPEN_TIMEOUT_MS = 30_000;
/** Jobs before a page is replaced by a fresh one, before the renderer's memory grows. */
export const MAX_JOBS_PER_PAGE = 100;
/** Jobs that may wait for a page; more are refused ({@link RenderBusy}). */
export const MAX_WAITING_JOBS = 200;
/** How long closing a page may take before the browser behind it is killed. */
const CLOSE_TIMEOUT_MS = 5_000;

/** One open page: what a job gets, how it ends, how it is closed. */
export interface OpenedPage<P> {
  page: P;
  /** Settles when the page (or its browser) crashed or closed; the pool then replaces it. */
  gone: Promise<Error>;
  /** Closes the page; must not hang forever (the pool gives up after a while and calls `kill`). */
  close(): Promise<void>;
  /** Last resort when `close` hangs: the browser behind it goes down. */
  kill(): Promise<void>;
}

export interface RenderPoolOptions<P> {
  size: number;
  open: () => Promise<OpenedPage<P>>;
  log: Logger;
  jobTimeoutMs?: number;
  openTimeoutMs?: number;
  maxJobsPerPage?: number;
  maxWaiting?: number;
}

export interface RenderPool<P> {
  /** Runs `task` on the next free page. The signal aborts when the job ran out of time. */
  run<R>(task: (page: P, signal: AbortSignal) => Promise<R>): Promise<R>;
  /** Closes every page; waiting and later jobs end in {@link RenderUnavailable}. */
  close(): Promise<void>;
  /** For tests and logs: pages open, jobs running, jobs waiting, pages opened so far. */
  stats(): { open: number; busy: number; waiting: number; opened: number };
}

/** No page could be opened (no Chrome, it did not start in time) or the pool was closed. */
export class RenderUnavailable extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RenderUnavailable';
  }
}

/** Too many jobs wait already. */
export class RenderBusy extends Error {
  constructor() {
    super('The renderer is busy');
    this.name = 'RenderBusy';
  }
}

/** The job ran longer than allowed; its page was replaced. */
export class RenderTimedOut extends Error {
  constructor(ms: number) {
    super(`Rendering took longer than ${ms} ms`);
    this.name = 'RenderTimedOut';
  }
}

/**
 * A job found its page no good to draw on (a capture failed half-way): thrown by the job, its
 * page is replaced like one that ran out of time, and the next job gets a fresh one.
 */
export class PageSpoiled extends Error {
  constructor(cause: unknown) {
    super(`The render page is spoiled: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    this.name = 'PageSpoiled';
  }
}

/** The page or its browser crashed while the job ran; the next job gets a fresh one. */
export class RenderCrashed extends Error {
  constructor(cause: Error) {
    super(`The renderer crashed: ${cause.message}`, { cause });
    this.name = 'RenderCrashed';
  }
}

interface Slot<P> {
  opened: OpenedPage<P> | null;
  busy: boolean;
  jobs: number;
}

interface Waiting<P> {
  task: (page: P, signal: AbortSignal) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

export function createRenderPool<P>(options: RenderPoolOptions<P>): RenderPool<P> {
  const jobTimeoutMs = options.jobTimeoutMs ?? RENDER_JOB_TIMEOUT_MS;
  const openTimeoutMs = options.openTimeoutMs ?? RENDER_OPEN_TIMEOUT_MS;
  const maxJobs = options.maxJobsPerPage ?? MAX_JOBS_PER_PAGE;
  const maxWaiting = options.maxWaiting ?? MAX_WAITING_JOBS;
  const slots: Slot<P>[] = Array.from({ length: Math.max(1, options.size) }, () => ({
    opened: null,
    busy: false,
    jobs: 0,
  }));
  const line: Waiting<P>[] = [];
  let closed = false;
  let opened = 0;

  /**
   * Closes a page (callers need not wait); a close that hangs kills its browser. Settles within
   * twice {@link CLOSE_TIMEOUT_MS} whatever the page does.
   */
  function retire(page: OpenedPage<P>): Promise<void> {
    return within(page.close(), CLOSE_TIMEOUT_MS)
      .then((closed) => closed || within(page.kill(), CLOSE_TIMEOUT_MS))
      .then((gone) => {
        if (!gone) options.log.warn('A render page did not close');
      });
  }

  async function openPage(): Promise<OpenedPage<P>> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const opening = options.open();
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new RenderUnavailable(`Chrome did not start within ${openTimeoutMs} ms`)),
        openTimeoutMs,
      );
    });
    try {
      const page = await Promise.race([opening, late]);
      opened++;
      return page;
    } catch (error) {
      // One that opens after all is closed again.
      void opening.then(
        (page) => retire(page),
        () => {},
      );
      throw error instanceof RenderUnavailable
        ? error
        : new RenderUnavailable('Chrome could not be started', { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  async function runOn(slot: Slot<P>, job: Waiting<P>): Promise<void> {
    try {
      if (!slot.opened) {
        const fresh = await openPage();
        slot.opened = fresh;
        slot.jobs = 0;
        // One that crashes between jobs is dropped then, not on the next job.
        void fresh.gone.then(() => {
          if (slot.opened !== fresh || slot.busy) return;
          slot.opened = null;
          void retire(fresh);
        });
      }
      const page = slot.opened;
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new RenderTimedOut(jobTimeoutMs));
        }, jobTimeoutMs);
      });
      const gone = page.gone.then((error) => {
        throw new RenderCrashed(error);
      });
      // Settles again when the page is closed later, after the race is over.
      gone.catch(() => {});
      let replace = false;
      try {
        job.resolve(await Promise.race([job.task(page.page, controller.signal), late, gone]));
      } catch (error) {
        replace =
          error instanceof RenderTimedOut ||
          error instanceof RenderCrashed ||
          error instanceof PageSpoiled;
        job.reject(error);
      } finally {
        clearTimeout(timer);
      }
      slot.jobs++;
      if (replace || slot.jobs >= maxJobs || closed) {
        slot.opened = null;
        void retire(page);
      }
    } catch (error) {
      job.reject(error);
    } finally {
      slot.busy = false;
      pump();
    }
  }

  function pump(): void {
    while (line.length > 0) {
      // A page already open first, then one still to open.
      const slot = slots.find((s) => !s.busy && s.opened) ?? slots.find((s) => !s.busy);
      if (!slot) return;
      slot.busy = true;
      void runOn(slot, line.shift()!);
    }
  }

  return {
    run<R>(task: (page: P, signal: AbortSignal) => Promise<R>): Promise<R> {
      if (closed) return Promise.reject(new RenderUnavailable('The renderer was closed'));
      if (line.length >= maxWaiting) return Promise.reject(new RenderBusy());
      return new Promise<R>((resolve, reject) => {
        line.push({ task, resolve: resolve as (value: unknown) => void, reject });
        pump();
      });
    },
    async close() {
      closed = true;
      for (const job of line.splice(0))
        job.reject(new RenderUnavailable('The renderer was closed'));
      const pages = slots.flatMap((slot) => (slot.opened && !slot.busy ? [slot.opened] : []));
      for (const slot of slots) if (!slot.busy) slot.opened = null;
      await Promise.all(pages.map((page) => retire(page)));
    },
    stats: () => ({
      open: slots.filter((slot) => slot.opened).length,
      busy: slots.filter((slot) => slot.busy).length,
      waiting: line.length,
      opened,
    }),
  };
}

/** Goes a job's second stage gets after it failed ({@link runStaged}). */
export const SECOND_STAGE_RETRIES = 2;

/**
 * A job in two stages on one page – the first handed over the moment it is done, the second
 * right after it on the same page (a slide's small picture, then its full size). A second stage
 * that fails gets up to `retries` goes of its own (`again`), each a job of its own at the end of
 * the line – on a fresh page where the failure replaced it (a hang, a crash, {@link PageSpoiled}).
 * Not when the line is full or the pool closed. The second stage's promise never rejects
 * unhandled.
 */
export function runStaged<P, F, S>(
  pool: Pick<RenderPool<P>, 'run'>,
  stages: {
    first(page: P): Promise<F>;
    second(page: P): Promise<S>;
    again(page: P): Promise<S>;
  },
  {
    retries = SECOND_STAGE_RETRIES,
    onRetry,
  }: { retries?: number; onRetry?: (error: unknown, go: number) => void } = {},
): Promise<{ first: F; second: Promise<S> }> {
  return new Promise((resolve, reject) => {
    let firstDone = false;
    let settleSecond!: (result: { value: S } | { error: unknown }) => void;
    const onPage = new Promise<{ value: S } | { error: unknown }>((done) => {
      settleSecond = done;
    });
    const retry = (error: unknown, go: number): Promise<S> => {
      if (go > retries || error instanceof RenderBusy || error instanceof RenderUnavailable) {
        return Promise.reject(error);
      }
      onRetry?.(error, go);
      return pool.run((page) => stages.again(page)).catch((next: unknown) => retry(next, go + 1));
    };
    const second = onPage.then((result) =>
      'value' in result ? result.value : retry(result.error, 1),
    );
    // Handled by whoever waits for it; never an unhandled rejection meanwhile.
    second.catch(() => {});
    pool
      .run(async (page) => {
        const value = await stages.first(page);
        firstDone = true;
        resolve({ first: value, second });
        settleSecond({ value: await stages.second(page) });
      })
      .catch((error: unknown) => {
        if (firstDone) settleSecond({ error });
        else reject(error);
      });
  });
}

/** Whether `work` settled (fulfilled or not) within `ms`. */
async function within(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([
      work.then(
        () => true,
        () => true,
      ),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
