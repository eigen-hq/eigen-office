import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end suite: the API (dev login, fresh PGlite data folder) and the Vite dev server on
 * their own ports, so a running `bun run dev` (5173/8787) is never touched.
 *
 *   bun run e2e                 # all specs
 *   bun run e2e:bundle          # the same specs against the production build, served by the API
 *                               # (plus what needs it: `08-bundle`)
 *   E2E_SHOTS=1 bun run e2e     # plus full-page screenshots (folder: E2E_SHOTS_DIR)
 *
 * Bundle mode (`E2E_BUNDLE=1`) runs no Vite: it builds apps/web, and the API serves apps/web/dist
 * itself (WEB_DIST_DIR) like the container does – built chunks, lazy routes, the SPA fallback and
 * the document headers the API sets. Only the dev login stays (NODE_ENV=development).
 */
const API_PORT = 18787;
const WEB_PORT = 15173;
const BUNDLE = !!process.env.E2E_BUNDLE;
const API_ORIGIN = `http://localhost:${API_PORT}`;
const WEB_ORIGIN = BUNDLE ? API_ORIGIN : `http://localhost:${WEB_PORT}`;
/**
 * „Without a connection“ (`08-bundle`) leaves messages, notes and to-dos behind, which the specs
 * after it do not expect: it has an instance of its own, serving the same build.
 */
const OFFLINE = /without a connection/;
const OFFLINE_PORT = 18789;
const OFFLINE_ORIGIN = `http://localhost:${OFFLINE_PORT}`;
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const dataDir = fileURLToPath(new URL('./.data', import.meta.url));
const offlineDataDir = fileURLToPath(new URL('./.data-offline', import.meta.url));
const CI = !!process.env.CI;

/** The side bar with its names, as the specs find it; it comes folded. */
const opened = (origin: string) => ({
  cookies: [],
  origins: [{ origin, localStorage: [{ name: 'slider.cloud.sidebar', value: 'open' }] }],
});

// Locally the installed Google Chrome; CI installs Playwright's chromium.
const browser = {
  ...devices['Desktop Chrome'],
  ...(CI ? {} : { channel: 'chrome' }),
  // Only localhost is visited; without this, Chrome's proxy auto-detection can stall the
  // first navigation for a minute on some machines.
  launchOptions: { args: ['--no-proxy-server'] },
};

const apiEnv = (port: number, data: string, origin: string) => ({
  NODE_ENV: 'development',
  PORT: String(port),
  DATA_DIR: data,
  // Fresh per run: the data folder is wiped anyway, so nothing signed outlives it.
  OFFICE_SECRET: randomBytes(32).toString('base64url'),
  OFFICE_URL: origin,
  AUTH_DEV_LOGIN: 'true',
  // Mails logged, never sent (the repo's .env may hold a real SMTP server; set, it is kept).
  SMTP_URL: '',
  MAIL_FROM: '',
  ...(BUNDLE ? { WEB_DIST_DIR: 'apps/web/dist' } : {}),
});

export default defineConfig({
  testDir: './specs',
  outputDir: './.results',
  // One instance, one dev owner: the specs share state, so they run one after another.
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: CI ? [['list'], ['html', { open: 'never', outputFolder: '.report' }]] : 'list',
  use: {
    baseURL: WEB_ORIGIN,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // The app follows the system's theme; the tests look at the dark one, as always.
    colorScheme: 'dark',
    storageState: opened(WEB_ORIGIN),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: browser, ...(BUNDLE ? { grepInvert: OFFLINE } : {}) },
    ...(BUNDLE
      ? [
          {
            name: 'offline',
            grep: OFFLINE,
            use: { ...browser, baseURL: OFFLINE_ORIGIN, storageState: opened(OFFLINE_ORIGIN) },
          },
        ]
      : []),
  ],
  webServer: [
    {
      // Every run starts on an empty instance. (Wiped here, not at the top of this file: the
      // config is evaluated again in every worker, while the server is already running.)
      command: [
        `rm -rf "${dataDir}"`,
        `mkdir -p "${dataDir}"`,
        ...(BUNDLE ? ['bun run --cwd apps/web vite build --logLevel warn'] : []),
        // Its request log (stdout) in the data folder; warnings and errors (stderr) show up in the
        // test output.
        `bun apps/api/src/server.ts > "${dataDir}/api.log"`,
      ].join(' && '),
      cwd: repoRoot,
      url: `${API_ORIGIN}/api/health`,
      reuseExistingServer: false,
      timeout: BUNDLE ? 240_000 : 60_000,
      stdout: 'ignore',
      env: apiEnv(API_PORT, dataDir, WEB_ORIGIN),
    },
    ...(BUNDLE
      ? [
          {
            // Once the first one answers, the app is built.
            command: [
              `rm -rf "${offlineDataDir}"`,
              `mkdir -p "${offlineDataDir}"`,
              `until curl -sf ${API_ORIGIN}/api/health > /dev/null; do sleep 0.5; done`,
              `bun apps/api/src/server.ts > "${offlineDataDir}/api.log"`,
            ].join(' && '),
            cwd: repoRoot,
            url: `${OFFLINE_ORIGIN}/api/health`,
            reuseExistingServer: false,
            timeout: 270_000,
            stdout: 'ignore' as const,
            env: apiEnv(OFFLINE_PORT, offlineDataDir, OFFLINE_ORIGIN),
          },
        ]
      : [
          {
            command: `bun run --cwd apps/web vite --port ${WEB_PORT} --strictPort`,
            cwd: repoRoot,
            url: WEB_ORIGIN,
            reuseExistingServer: false,
            timeout: 60_000,
            // The files as the run started: no hot update from an edit to the checkout meanwhile.
            env: { OFFICE_API_URL: API_ORIGIN, OFFICE_E2E_NO_WATCH: '1' },
          },
        ]),
  ],
});
