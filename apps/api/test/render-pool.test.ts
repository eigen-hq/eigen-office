import { expect, it } from 'vitest';
import { silentLogger } from '../src/logger';
import {
  createRenderPool,
  PageSpoiled,
  RenderBusy,
  RenderCrashed,
  RenderTimedOut,
  RenderUnavailable,
  runStaged,
  type OpenedPage,
} from '../src/render/pool';

/** A fake page: a number, a `crash` that ends it, and whether it was closed. */
interface FakePage {
  id: number;
  crash(): void;
  closed: boolean;
}

it('opens pages on demand, queues, recycles, replaces pages that hang, crash or are spoiled, and gives a failed second stage fresh goes', async () => {
  const pages: FakePage[] = [];
  let failNext = false;
  const pool = createRenderPool<FakePage>({
    size: 2,
    log: silentLogger,
    jobTimeoutMs: 100,
    maxJobsPerPage: 3,
    maxWaiting: 4,
    open: async (): Promise<OpenedPage<FakePage>> => {
      let crash = () => {};
      const gone = new Promise<Error>((resolve) => {
        crash = () => resolve(new Error('crashed'));
      });
      const page: FakePage = { id: pages.length + 1, crash, closed: false };
      pages.push(page);
      return {
        page,
        gone,
        close: async () => {
          page.closed = true;
        },
        kill: async () => {},
      };
    },
  });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    // Nothing opens before the first job.
    expect(pool.stats()).toEqual({ open: 0, busy: 0, waiting: 0, opened: 0 });

    // Two at once on two pages, the third waits for a free one.
    const ran: number[] = [];
    const job = (ms: number) => async (page: FakePage) => {
      await wait(ms);
      ran.push(page.id);
      return page.id;
    };
    const three = [pool.run(job(30)), pool.run(job(30)), pool.run(job(5))];
    await wait(5);
    expect(pool.stats()).toMatchObject({ busy: 2, waiting: 1 });
    expect(await Promise.all(three)).toEqual([1, 2, expect.any(Number)]);
    expect(pages).toHaveLength(2);

    // More than may wait is refused.
    const blocking = Array.from({ length: 6 }, () => pool.run(job(20)));
    await expect(pool.run(job(1))).rejects.toBeInstanceOf(RenderBusy);
    await Promise.all(blocking);
    // Each page is replaced after three jobs: 9 jobs on 2 pages → at least 3 pages opened.
    expect(pages.length).toBeGreaterThanOrEqual(3);
    expect(pages.filter((page) => page.closed).length).toBeGreaterThanOrEqual(2);

    // A job that hangs times out, its page is closed and the next job gets a fresh one.
    let hungOn = 0;
    await expect(
      pool.run(async (page, signal) => {
        hungOn = page.id;
        await new Promise((resolve) => signal.addEventListener('abort', resolve));
        await new Promise(() => {});
      }),
    ).rejects.toBeInstanceOf(RenderTimedOut);
    await wait(1);
    expect(pages.find((page) => page.id === hungOn)!.closed).toBe(true);
    expect(await pool.run(async (page) => page.id !== hungOn)).toBe(true);

    // A crash ends the job at once (not after its time limit) and the page is replaced.
    const started = Date.now();
    let crashedOn = 0;
    await expect(
      pool.run(async (page) => {
        crashedOn = page.id;
        setTimeout(() => page.crash(), 5);
        await new Promise(() => {});
      }),
    ).rejects.toBeInstanceOf(RenderCrashed);
    expect(Date.now() - started).toBeLessThan(90);
    expect(await pool.run(async (page) => page.id !== crashedOn)).toBe(true);

    // A page that crashed between jobs is replaced before the next job, which does not fail.
    const idle = pages.filter((page) => !page.closed);
    for (const page of idle) page.crash();
    await wait(1);
    expect(await pool.run(async (page) => idle.some((gone) => gone.id === page.id))).toBe(false);

    // A job that says its page is spoiled (a capture broke off): the page is replaced.
    let spoiledOn = 0;
    await expect(
      pool.run(async (page) => {
        spoiledOn = page.id;
        throw new PageSpoiled(new Error('capture broke off'));
      }),
    ).rejects.toBeInstanceOf(PageSpoiled);
    await wait(1);
    expect(pages.find((page) => page.id === spoiledOn)!.closed).toBe(true);

    // Two stages (a slide's 1280 picture, then its 3840 one): the first is handed over at once;
    // a second that fails is drawn again alone on a fresh page, its page replaced.
    const goes: number[] = [];
    let firstOn = 0;
    const staged = await runStaged(
      pool,
      {
        first: async (page) => ((firstOn = page.id), 'small'),
        second: async () => {
          throw new PageSpoiled(new Error('hung'));
        },
        again: async (page) => page.id,
      },
      { onRetry: (_error, go) => goes.push(go) },
    );
    expect(staged.first).toBe('small');
    expect(await staged.second).not.toBe(firstOn);
    expect(goes).toEqual([1]);
    await wait(1);
    expect(pages.find((page) => page.id === firstOn)!.closed).toBe(true);
    // One that keeps failing: two goes more, then its last error. A first stage that fails
    // fails the whole and is not tried again here.
    let agains = 0;
    const failing = await runStaged(pool, {
      first: async () => 1,
      second: async () => {
        throw new Error('second');
      },
      again: async () => {
        agains++;
        throw new Error(`again ${agains}`);
      },
    });
    await expect(failing.second).rejects.toThrow('again 2');
    expect(agains).toBe(2);
    await expect(
      runStaged(pool, {
        first: async () => {
          throw new Error('first');
        },
        second: async () => 2,
        again: async () => 3,
      }),
    ).rejects.toThrow('first');

    // A page that cannot open fails its job only; the next job opens one again.
    const again = createRenderPool<FakePage>({
      size: 1,
      log: silentLogger,
      open: async () => {
        if (failNext) {
          failNext = false;
          throw new Error('no chrome');
        }
        const page: FakePage = { id: 99, crash() {}, closed: false };
        return { page, gone: new Promise(() => {}), close: async () => {}, kill: async () => {} };
      },
    });
    failNext = true;
    await expect(again.run(async (page) => page.id)).rejects.toBeInstanceOf(RenderUnavailable);
    expect(await again.run(async (page) => page.id)).toBe(99);
    await again.close();
  } finally {
    await pool.close();
  }
  // Closed: every page closed, later jobs refused.
  expect(pages.every((page) => page.closed)).toBe(true);
  await expect(pool.run(async () => 1)).rejects.toBeInstanceOf(RenderUnavailable);
});
