import { defineConfig, devices } from '@playwright/test';
import { API_ORIGIN, BUNDLE, repoRoot, WEB_ORIGIN, WEB_PORT } from './office';

/**
 * End-to-end suite: every test – and every retry of one – on an empty instance of its own
 * (`office.ts`, started by the `office` fixture in `support.ts`), on own ports, so a running
 * `bun run dev` (5173/8787) is never touched.
 *
 *   bun run e2e                 # all specs, through the Vite dev server
 *   bun run e2e:bundle          # the same specs against the production build, served by the API
 *                               # (plus what needs it: `08-bundle`)
 *   bun run e2e:slow            # e2e:bundle with slowed pages and late answers (`slow.ts`): finds
 *                               # what else only fails on GitHub's slower machines
 *   E2E_SHOTS=1 bun run e2e     # plus full-page screenshots (folder: E2E_SHOTS_DIR)
 *
 * Bundle mode (`E2E_BUNDLE=1`) runs no Vite: it builds apps/web, and the API serves apps/web/dist
 * itself (WEB_DIST_DIR) like the container does – built chunks, lazy routes, the SPA fallback and
 * the document headers the API sets. Only the dev login stays (NODE_ENV=development).
 */
const CI = !!process.env.CI;

export default defineConfig({
  testDir: './specs',
  outputDir: './.results',
  // Under Vite one after another (its proxy knows one API). The build served by the API itself:
  // two files at a time – in CI each has a machine of its own instead (`ci.yml`, --shard).
  fullyParallel: false,
  workers: BUNDLE && !CI ? 2 : 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: process.env.E2E_SLOW ? 30_000 : 15_000 },
  // „github“: what failed as a note on the run – also what passed only at the second try.
  reporter: CI
    ? [['list'], ['github'], ['html', { open: 'never', outputFolder: '.report' }]]
    : 'list',
  use: {
    ...devices['Desktop Chrome'],
    // Locally the installed Google Chrome; CI installs Playwright's chromium.
    ...(CI ? {} : { channel: 'chrome' }),
    // Only localhost is visited; without this, Chrome's proxy auto-detection can stall the
    // first navigation for a minute on some machines.
    launchOptions: { args: ['--no-proxy-server'] },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // The app follows the system's theme; the tests look at the dark one, as always.
    colorScheme: 'dark',
    // A click on what never comes says so, instead of waiting out the whole test.
    actionTimeout: process.env.E2E_SLOW ? 60_000 : 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  ...(BUNDLE
    ? { globalSetup: './build.ts' }
    : {
        webServer: {
          command: `bun run --cwd apps/web vite --port ${WEB_PORT} --strictPort`,
          cwd: repoRoot,
          url: WEB_ORIGIN,
          reuseExistingServer: false,
          timeout: 60_000,
          // The files as the run started: no hot update from an edit to the checkout meanwhile.
          env: { OFFICE_API_URL: API_ORIGIN, OFFICE_E2E_NO_WATCH: '1' },
        },
      }),
});
