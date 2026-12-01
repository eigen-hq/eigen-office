import { expect, it } from 'vitest';
import { silentLogger } from '../src/logger';
import {
  createRenderPool,
  RenderBusy,
  RenderCrashed,
  RenderTimedOut,
  RenderUnavailable,
  type OpenedPage,
} from '../src/render/pool';

/** A fake page: a number, a `crash` that ends it, and whether it was closed. */
interface FakePage {
  id: number;
  crash(): void;
  closed: boolean;
}

it('opens pages on demand, queues, recycles, and replaces pages that hang or crash', async () => {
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
