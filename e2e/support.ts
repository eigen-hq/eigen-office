import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Page } from '@playwright/test';

const shotsDir = process.env.E2E_SHOTS
  ? path.resolve(process.env.E2E_SHOTS_DIR ?? fileURLToPath(new URL('./.shots', import.meta.url)))
  : null;

/**
 * Waits until the images on screen have loaded and finite animations (fades) are over – so
 * screenshots show the settled page.
 */
export async function settle(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const visible = (el: Element) => {
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.bottom > 0 &&
              r.top < innerHeight &&
              r.right > 0 &&
              r.left < innerWidth
            );
          };
          const loading = [...document.images].filter(
            (img) => visible(img) && !(img.complete && img.naturalWidth > 0),
          ).length;
          const animating = document
            .getAnimations()
            .filter((a) => a.playState === 'running')
            .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).length;
          return loading + animating;
        }),
      { timeout: 15_000 },
    )
    .toBe(0);
}

/** Full-page screenshot into the shots folder – only when `E2E_SHOTS` is set. */
export async function shot(page: Page, name: string): Promise<void> {
  if (!shotsDir) return;
  await settle(page);
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`), fullPage: true });
}

/**
 * `page` that fails the test on uncaught errors and `console.error` in the browser. Expected
 * errors (e.g. a 404 the test provokes) go into `allowConsoleErrors`.
 */
export const test = base.extend<{ allowConsoleErrors: RegExp[] }>({
  allowConsoleErrors: [[], { option: true }],
  page: async ({ page, allowConsoleErrors }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = `${message.text()} (${message.location().url})`;
      if (!allowConsoleErrors.some((re) => re.test(text))) errors.push(`console.error: ${text}`);
    });
    await use(page);
    expect(errors, 'browser errors during the test').toEqual([]);
  },
});
export { expect };
