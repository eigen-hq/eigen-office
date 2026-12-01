import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import type { Logger } from '../logger';
import { launchElectron, type ElectronOptions } from './electron';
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
 * starts in ~0.1 s, and a page stuck in a loop goes for sure. The desktop app's is its own
 * Electron instead (`electron.ts`).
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
  /** The page printed as a PDF of pages `size` large, no margins. */
  print(size: PrintSize): Promise<Uint8Array>;
}

/** A PDF page's size in CSS pixels. */
export interface PrintSize {
  width: number;
  height: number;
}

/** A browser started for one pool page: Chrome's headless shell, or Electron (`electron.ts`). */
export interface LaunchedBrowser {
  context: BrowserContext;
  /** The page jobs draw in – opened once the network is locked, where the browser can. */
  page(): Promise<Page>;
  print(page: Page, size: PrintSize): Promise<Uint8Array>;
  version: string;
  /** For the log. */
  kind: 'Chrome' | 'Electron';
  /** Settles when the browser goes. */
  gone: Promise<Error>;
  close(): Promise<void>;
  /** What it leaves behind once closed or killed. */
  dispose(): Promise<void>;
}

/**
 * Glyphs at the advances the Mac draws them with (gate „Server-Bild Mac ↔ Linux“, agent-notes): on
 * Linux the headless shell hints fully by default – advances rounded to whole pixels, text ran
 * apart within lines (up to 5.7 % of a slide) and 2 of 299 paragraphs broke elsewhere. Unhinted,
 * the advances are the font's own, as CoreText's on the Mac. Only this flag counts there: the
 * headless shell takes no hinting from fontconfig (a FONTCONFIG_FILE changed nothing), and on the
 * Mac it changes no pixel.
 */
export const FONT_ARGS = ['--font-render-hinting=none'];

/**
 * Chrome as on a big machine also on a small server: with 2 GB of memory or less (measured in a
 * 2 GB Linux VM) Chrome counts itself a low-end device, and a slide with two full-size pictures (a
 * photo behind, another on top) took 12–15 s per 3840 capture instead of 0.3 s – past the capture
 * limit, so the full-size picture was lost after the small one. On the Mac it changes no pixel.
 */
export const MEMORY_ARGS = ['--disable-low-end-device-mode'];

export interface ChromeOptions {
  /** The headless shell; `null` → Playwright's own. */
  executablePath: string | null;
  /** The desktop app's Electron, in place of the headless shell. */
  electron?: ElectronOptions | null;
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
      // Names this browser's process, for killing it when it no longer answers.
      const marker = `--eigen-render=${randomUUID()}`;
      const args = [...NO_NETWORK_ARGS, ...FONT_ARGS, ...MEMORY_ARGS, marker];
      const browser = options.electron
        ? await launchElectron(options.electron, args)
        : await launchChrome(options.executablePath, args);
      try {
        const requests: RouteEntry[] = [];
        const state: ChromePage = {
          page: null as unknown as Page,
          cdp: null as unknown as CDPSession,
          bundle: null,
          metrics: null,
          requests,
          print: (size) => browser.print(state.page, size),
        };
        await lockNetwork(browser.context, options.network, (entry) => state.requests.push(entry));
        state.page = await browser.page();
        state.cdp = await browser.context.newCDPSession(state.page);
        const gone = Promise.race([
          browser.gone,
          new Promise<Error>((resolve) => {
            state.page.on('crash', () => resolve(new Error('page crashed')));
            state.page.on('close', () => resolve(new Error('page closed')));
          }),
        ]);
        if (version !== browser.version || !warned) {
          version = browser.version;
          options.log.info(
            `Server Chrome ${version} started in ${Math.round(performance.now() - started)} ms` +
              (browser.kind === 'Electron'
                ? ' – the desktop app’s Electron'
                : options.executablePath
                  ? ''
                  : ' – Playwright’s own, run scripts/render-chrome.sh'),
          );
          warned = true;
        }
        return {
          page: state,
          gone,
          close: () => browser.close().finally(() => browser.dispose()),
          kill: () => killMarked(marker).finally(() => browser.dispose()),
        };
      } catch (error) {
        await browser.close().catch(() => {});
        await browser.dispose();
        throw error;
      }
    },
    version: () => version,
  };
}

/** Chrome's headless shell (`null`: Playwright's own) with the server Chrome's `args`. */
async function launchChrome(
  executablePath: string | null,
  args: readonly string[],
): Promise<LaunchedBrowser> {
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath && { executablePath }),
    args: [...args],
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
    return {
      context,
      page: () => context.newPage(),
      print: async (page, size) =>
        page.pdf({
          width: `${size.width}px`,
          height: `${size.height}px`,
          margin: { top: '0', right: '0', bottom: '0', left: '0' },
          printBackground: true,
        }),
      version: browser.version(),
      kind: 'Chrome',
      gone: new Promise((resolve) =>
        browser.on('disconnected', () => resolve(new Error('browser gone'))),
      ),
      close: () => browser.close(),
      dispose: async () => {},
    };
  } catch (error) {
    await browser.close().catch(() => {});
    throw error;
  }
}

/** SIGKILLs the process whose command line has `marker` (Playwright does not give its pid). */
async function killMarked(marker: string): Promise<void> {
  for (const pid of await processesWith(marker)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Gone meanwhile.
    }
  }
}

async function processesWith(marker: string): Promise<number[]> {
  if (process.platform === 'linux') {
    // /proc: the slim image has no `ps`.
    const found: number[] = [];
    for (const entry of await readdir('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      const line = await readFile(`/proc/${entry}/cmdline`, 'utf8').catch(() => '');
      if (line.split('\0').includes(marker)) found.push(Number(entry));
    }
    return found;
  }
  const listing = await new Promise<string>((resolve) =>
    execFile('ps', ['-axo', 'pid=,args='], (error, stdout) => resolve(error ? '' : stdout)),
  );
  return listing
    .split('\n')
    .filter((line) => line.split(/\s+/).includes(marker))
    .map((line) => Number(line.trim().split(/\s+/)[0]))
    .filter((pid) => pid > 0 && pid !== process.pid);
}
