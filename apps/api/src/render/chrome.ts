import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { chromium, type CDPSession, type Page } from 'playwright-core';
import type { Logger } from '../logger';
import { lockNetwork, NO_NETWORK_ARGS, type RenderNetwork, type RouteEntry } from './network';
import type { OpenedPage } from './pool';

/*
 * The server Chrome: Chrome for Testing's headless shell at the current stable version, driven by
 * Playwright (docs/phase0-report.md – the headless shell breaks text like the full build of the
 * same version; the version is what matters). The Docker image pins it (`ARG
 * RENDER_CHROME_VERSION`) and sets RENDER_CHROME_PATH; development installs the same version with
 * `scripts/render-chrome.sh`. Each page of the pool is a browser of its own: one browser captures
 * its pages one after another (4 pages took 4× as long as one), separate browsers side by side. A
 * page replaced (after its jobs, a timeout, a crash) takes its browser down with it – a new one
 * starts in ~0.1 s, and a page stuck in a loop goes for sure.
 */

/** Where `scripts/render-chrome.sh` puts the pinned version for development. */
export const DEV_CHROME = path.join(
  process.env.XDG_CACHE_HOME || path.join(homedir(), '.cache'),
  'eigen-office/chrome-headless-shell/current/chrome-headless-shell',
);

/**
 * The headless shell to drive: RENDER_CHROME_PATH, else the development install, else `null` –
 * Playwright's own headless shell (`npx playwright install chromium-headless-shell`), which is
 * the Chromium of Playwright's release, not the stable Chrome users have.
 */
export function findRenderChrome(configured?: string | null): string | null {
  if (configured) return configured;
  return existsSync(DEV_CHROME) ? DEV_CHROME : null;
}

/** One page of the server Chrome, ready for jobs. */
export interface ChromePage {
  page: Page;
  cdp: CDPSession;
  /** The bundle the page has loaded (its entry URL); loaded once, then reused. */
  bundle: string | null;
  /** Layout size the device metrics are set to (`width×height@scale`), so unchanged ones stay. */
  metrics: string | null;
  /** Requests the page made during the current job. */
  requests: RouteEntry[];
}

export interface ChromeOptions {
  /** The headless shell; `null` → Playwright's own. */
  executablePath: string | null;
  network: RenderNetwork;
  log: Logger;
}

export interface ChromeBrowser {
  /** Launches a browser with one page in it, locked to `network`. */
  open(): Promise<OpenedPage<ChromePage>>;
  /** The server Chrome's version, once one was launched. */
  version(): string | null;
}

export function createChrome(options: ChromeOptions): ChromeBrowser {
  let version: string | null = null;
  let warned = false;
  return {
    async open() {
      const started = performance.now();
      const browser = await chromium.launch({
        headless: true,
        ...(options.executablePath && { executablePath: options.executablePath }),
        args: NO_NETWORK_ARGS,
        // The server's own shutdown closes the pool; a killed server takes the browser along (its
        // pipe closes).
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
      });
      try {
        const context = await browser.newContext({
          viewport: null,
          serviceWorkers: 'block',
          acceptDownloads: false,
        });
        const requests: RouteEntry[] = [];
        const state: ChromePage = {
          page: null as unknown as Page,
          cdp: null as unknown as CDPSession,
          bundle: null,
          metrics: null,
          requests,
        };
        await lockNetwork(context, options.network, (entry) => state.requests.push(entry));
        state.page = await context.newPage();
        state.cdp = await context.newCDPSession(state.page);
        const gone = new Promise<Error>((resolve) => {
          browser.on('disconnected', () => resolve(new Error('browser gone')));
          state.page.on('crash', () => resolve(new Error('page crashed')));
          state.page.on('close', () => resolve(new Error('page closed')));
        });
        if (version !== browser.version() || !warned) {
          version = browser.version();
          options.log.info(
            `Server Chrome ${version} started in ${Math.round(performance.now() - started)} ms` +
              (options.executablePath ? '' : ' – Playwright’s own, run scripts/render-chrome.sh'),
          );
          warned = true;
        }
        const close = () => browser.close();
        return { page: state, gone, close, kill: close };
      } catch (error) {
        await browser.close().catch(() => {});
        throw error;
      }
    },
    version: () => version,
  };
}
