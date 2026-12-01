import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';
import type { LaunchedBrowser, PrintSize } from './chrome';

/*
 * The desktop app's server Chrome is its own Electron (the user's call, P7c): no browser of its
 * own to download, the Chromium Electron brings along draws the slides. The local service starts
 * the app's binary as a render helper (`desktop/render-helper.mjs`: one hidden window, no Dock
 * icon, no menu) and drives that window over a pipe – `--remote-debugging-pipe`, never a debugging
 * port another program on the machine could reach. Electron answers the browser's CDP but makes
 * no browser context or new page (`Target.createBrowserContext`, `Target.createTarget`): the
 * helper's own window, in Playwright's persistent context, is the one page. It has no
 * `Page.printToPDF` either – its print is Electron's `webContents.printToPDF`, asked through the
 * helper's preload (same Skia PDF: fonts embedded, vectors, page sizes as Chrome's, measured).
 */

/** The switch that makes the desktop app a render helper (`desktop/start.mjs` reads it). */
export const RENDER_HELPER_SWITCH = '--eigen-render-helper';

/** What the helper's preload gives its window (`desktop/render-helper-preload.cjs`). */
interface HelperWindow {
  eigenHelper: {
    /** Electron's `printToPDF` options; the PDF as base64. */
    printToPdf(options: unknown): Promise<string>;
  };
}

/**
 * What Playwright gives Chrome by default and the pictures depend on, which `ignoreDefaultArgs`
 * leaves out: sRGB whatever the screen's profile, no scrollbars, a hidden window drawn at full
 * speed.
 */
const HELPER_ARGS = [
  '--force-color-profile=srgb',
  '--hide-scrollbars',
  '--mute-audio',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];

/** CSS pixels per inch: Electron's page size and margins are in inches. */
const PX_PER_INCH = 96;

export interface ElectronOptions {
  /** The app's binary (`RENDER_ELECTRON_PATH`). */
  executable: string;
  /** The app folder it runs, from the repo; packaged, the binary is the app (`null`). */
  app: string | null;
}

/** Starts a render helper with the server Chrome's `args`; its window is the page. */
export async function launchElectron(
  electron: ElectronOptions,
  args: readonly string[],
): Promise<LaunchedBrowser> {
  // A profile of its own, never the app's: no cookie or cache of the person's windows here.
  const profile = await mkdtemp(path.join(tmpdir(), 'eigen-render-'));
  const dispose = () => rm(profile, { recursive: true, force: true });
  try {
    const context = await chromium.launchPersistentContext(profile, {
      executablePath: electron.executable,
      // Every argument is ours: Playwright's own ask for Chrome's headless mode and a first page,
      // which Electron does not know – and it refuses the app folder as an argument.
      ignoreDefaultArgs: true,
      args: [
        ...(electron.app ? [electron.app] : []),
        RENDER_HELPER_SWITCH,
        '--remote-debugging-pipe',
        `--user-data-dir=${profile}`,
        ...HELPER_ARGS,
        ...args,
      ],
      viewport: null,
      serviceWorkers: 'block',
      acceptDownloads: false,
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    });
    const gone = new Promise<Error>((resolve) =>
      context.on('close', () => resolve(new Error('browser gone'))),
    );
    try {
      const page = context.pages()[0] ?? (await context.waitForEvent('page'));
      const agent = await page.evaluate(() => navigator.userAgent);
      return {
        context,
        page: async () => page,
        print: printToPdf,
        version: /Chrome\/([\d.]+)/.exec(agent)?.[1] ?? 'unknown',
        kind: 'Electron',
        gone,
        close: () => context.close(),
        dispose,
      };
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  } catch (error) {
    await dispose();
    throw error;
  }
}

/** The page as a PDF by Electron's `printToPDF`: the page `size` (CSS px), no margins. */
async function printToPdf(page: Page, size: PrintSize): Promise<Uint8Array> {
  const options = {
    pageSize: { width: size.width / PX_PER_INCH, height: size.height / PX_PER_INCH },
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    printBackground: true,
  };
  const pdf = await page.evaluate(
    (asked) => (globalThis as unknown as HelperWindow).eigenHelper.printToPdf(asked),
    options,
  );
  return new Uint8Array(Buffer.from(pdf, 'base64'));
}
