/**
 * Whether browser engines break the live text the same (docs/plan-eigenes-format.md, Phase 0):
 * every slide of the corpus (`corpus.ts`) with typable text is laid out as the editor lays it
 * (`LiveElementView`, the same fonts), and each paragraph's line starts are compared with real
 * Chrome's. Also draws a probe – an underlined run with a space at a soft wrap, the case that
 * showed Chrome 156 and 158 apart – in each browser, to tell a version from a build (headless
 * shell vs. full Chromium of the same version).
 *
 *   cd apps/web && bun --tsconfig-override=tsconfig.app.json scripts/cross-browser.ts [out-dir]
 *
 * (`@/` imports of the editor need the app's tsconfig.) `CROSS_BROWSERS=chrome,webkit` narrows
 * the browsers.
 *
 * Browsers: Playwright's Chromium headless shell, its full Chromium (`channel: 'chromium'`, the
 * same version), installed Chrome (`channel: 'chrome'`, the reference), WebKit, Firefox. Exits
 * non-zero when WebKit or Firefox break fewer than `CROSS_BROWSER_MIN` (default 0.99) of the
 * paragraphs as Chrome does or did not run, when Chrome missed a slide, or when a slide was
 * measured without the office fonts loaded. `CROSS_BROWSER_NO_FONTS=webkit` is a control: that
 * browser gets no fonts, its breaks must then differ.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, firefox, webkit, type Browser } from '@playwright/test';
import { OdpDocument } from '../../../packages/odp/src/index';
import { officeFontFaces } from '../src/features/viewer/editing/live/fonts';
import { liveLayerStyle } from '../src/features/viewer/editing/live/css';
import { LiveElementView } from '../src/features/viewer/editing/live/render';
import { loadCorpus } from './corpus';

const out = path.resolve(process.argv[2] ?? 'cross-browser');
const minShare = Number(process.env.CROSS_BROWSER_MIN ?? 0.99);
const root = path.resolve(import.meta.dirname, '../../..');
const ORIGIN = 'http://cross-browser.local';
const fonts = officeFontFaces(`${ORIGIN}/fonts/office`);
const WIDTH = 1920;

type Page = { id: string; html: string };
const pages: Page[] = [];
for (const file of await loadCorpus()) {
  let document: OdpDocument;
  try {
    document = await OdpDocument.open(file.bytes);
  } catch {
    continue;
  }
  const size = document.pageSize();
  const height = Math.round((WIDTH * size.height) / size.width);
  for (const slide of document.slides()) {
    const live = slide.elements.filter((element) =>
      element.live?.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.text.trim())),
    );
    if (live.length === 0) continue;
    const layer = renderToStaticMarkup(
      createElement(
        'div',
        {
          style: {
            position: 'absolute',
            inset: 0,
            ...liveLayerStyle((size.width * 72) / 2.54, (size.height * 72) / 2.54),
          },
        },
        ...live.map((element) =>
          createElement(LiveElementView, {
            key: element.id,
            element,
            live: element.live!,
            textOnly: true,
          }),
        ),
      ),
    );
    pages.push({
      id: `${file.group}/${file.name}/${slide.index + 1}`,
      html: `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
        html,body{margin:0;width:${WIDTH}px;height:${height}px;overflow:hidden}
        #slide{position:relative;width:${WIDTH}px;height:${height}px}</style></head>
        <body><div id="slide">${layer}</div></body></html>`,
    });
  }
}

/** Each paragraph's text and the offsets its lines start at, in document order. */
function measure(): { text: string; starts: number[] }[] {
  return [...document.querySelectorAll('[data-live-paragraph]')].map((paragraph) => {
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let text = '';
    const starts: number[] = [];
    let lastTop = Number.NEGATIVE_INFINITY;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.nodeValue ?? '';
      for (let i = 0; i < value.length; i++) {
        if (/\s/.test(value[i]!)) {
          text += value[i];
          continue;
        }
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (rect && rect.top > lastTop + rect.height / 2) {
          starts.push(text.length);
          lastTop = rect.top;
        }
        text += value[i];
      }
    }
    return { text, starts };
  });
}

// No white space inside the paragraph: with `pre-wrap` it would make lines of its own.
const PROBE = `<!doctype html><html><head><style>${fonts}</style></head><body style="margin:0;background:#fff">\
<p style="width:310px;font:20px 'Slider Liberation Mono', monospace;white-space:pre-wrap;margin:8px;line-height:30px">\
<span style="text-decoration:underline;color:#00e">aaaa bbbb cccc dddd eeee&nbsp; ffff gggg</span></p></body></html>`;

const browsers: { name: string; launch: () => Promise<Browser> }[] = [
  { name: 'chrome', launch: () => chromium.launch({ channel: 'chrome' }) },
  { name: 'chromium-shell', launch: () => chromium.launch() },
  { name: 'chromium-full', launch: () => chromium.launch({ channel: 'chromium' }) },
  { name: 'webkit', launch: () => webkit.launch() },
  { name: 'firefox', launch: () => firefox.launch() },
];
// `PW_REMOTE_WS=ws://127.0.0.1:3999/`: the same three engines on Linux, from a Playwright server
// (`npx playwright run-server` in `mcr.microsoft.com/playwright`, the version of
// `@playwright/test`). Pages and fonts still come from here: routes run on this side.
const remote = process.env.PW_REMOTE_WS;
if (remote)
  browsers.push(
    { name: 'chromium-linux', launch: () => chromium.connect(remote, { timeout: 60_000 }) },
    { name: 'webkit-linux', launch: () => webkit.connect(remote, { timeout: 60_000 }) },
    { name: 'firefox-linux', launch: () => firefox.connect(remote, { timeout: 60_000 }) },
  );

const only = process.env.CROSS_BROWSERS?.split(',');
await mkdir(out, { recursive: true });
const results = new Map<
  string,
  {
    version: string;
    pages: Map<string, { text: string; starts: number[] }[]>;
    probe: string;
    /** Slides measured, and of them those with none of the office fonts loaded. */
    fonts: { slides: number; none: number; loaded: number };
  }
>();
// A control: these browsers get no fonts – their breaks must then differ from Chrome's.
const withoutFonts = process.env.CROSS_BROWSER_NO_FONTS?.split(',') ?? [];
for (const { name, launch } of browsers) {
  if (only && !only.includes(name)) continue;
  let browser: Browser;
  try {
    browser = await launch();
  } catch (error) {
    console.info(`${name}: nicht startbar – ${String(error).split('\n')[0]}`);
    continue;
  }
  console.info(`${name} ${browser.version()}: ${pages.length} Folien …`);
  // A fresh page per slide, and a hard limit on each: Playwright's Chromium 156 on macOS 27 stalled
  // now and then, the whole browser (`newContext` too, no timeout of its own). A stalled slide
  // gets a new browser and one more try; Playwright kills the stalled one on exit.
  let html = '';
  const newContext = async () => {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: 1200 },
      deviceScaleFactor: 1,
    });
    context.setDefaultTimeout(20_000);
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/')
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      const file = path.join(root, 'apps/web/public', decodeURIComponent(url.pathname));
      try {
        return await route.fulfill({ contentType: 'font/woff2', body: await readFile(file) });
      } catch {
        return route.fulfill({ status: 404 });
      }
    });
    return context;
  };
  const within = <T>(work: Promise<T>, ms: number) =>
    Promise.race([
      work,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`> ${ms} ms`)), ms)),
    ]);
  let context = await newContext();
  const measured = new Map<string, { text: string; starts: number[] }[]>();
  const fontCount = { slides: 0, none: 0, loaded: 0 };
  for (const { id, html: body } of pages) {
    html = withoutFonts.includes(name) ? body.replace(fonts, '') : body;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const started = Date.now();
      try {
        const paragraphs = await within(
          (async () => {
            const slide = await context.newPage();
            // `load` waits for every font of the page; `domcontentloaded` + `fonts.ready` is enough.
            await slide.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
            // A layout first: fonts only start loading once text needs them.
            const loaded = await slide.evaluate(async () => {
              void document.body.offsetHeight;
              await document.fonts.ready;
              return [...document.fonts].filter((face) => face.status === 'loaded').length;
            });
            const result = await slide.evaluate(measure);
            await slide.close();
            return { result, loaded };
          })(),
          30_000,
        );
        measured.set(id, paragraphs.result);
        fontCount.slides++;
        fontCount.loaded += paragraphs.loaded;
        if (paragraphs.loaded === 0) fontCount.none++;
        if (process.env.CROSS_BROWSER_DEBUG) console.info(`  ${id}: ${Date.now() - started} ms`);
        break;
      } catch (error) {
        console.info(`  ${id} (Versuch ${attempt}): ${String(error).split('\n')[0]}`);
        void browser.close().catch(() => {});
        browser = await launch();
        context = await newContext();
      }
    }
  }
  const page = await context.newPage();
  html = PROBE;
  await page.setViewportSize({ width: 400, height: 120 });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot({ type: 'png' });
  await writeFile(path.join(out, `probe-${name}.png`), shot);
  // Where the ink of each line ends (px from the left): the underline under the hanging spaces
  // shows as a longer first line. Pixel hashes would differ by anti-aliasing alone.
  const probe = (
    await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = new OffscreenCanvas(img.width, img.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const { data, width } = ctx.getImageData(0, 0, img.width, img.height);
      // Lines are 30 px high from y = 8 (the paragraph's margin).
      return [0, 1].map((line) => {
        let right = 0;
        for (let y = 8 + line * 30; y < 8 + (line + 1) * 30; y++)
          for (let x = 0; x < width; x++)
            if (data[(y * width + x) * 4]! < 128) right = Math.max(right, x);
        return right;
      });
    }, shot.toString('base64'))
  ).join('/');
  results.set(name, { version: browser.version(), pages: measured, probe, fonts: fontCount });
  // Full Chromium's close can hang on macOS; Playwright kills what is left on exit.
  await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 10_000))]);
}

const reference = results.get('chrome');
if (!reference) throw new Error('Chrome (channel chrome) nicht startbar – Referenz fehlt');
const lines: string[] = [
  `${pages.length} Folien mit Live-Text, ${[...reference.pages.values()].flat().length} Absätze`,
  '',
  '| Browser | Version | Absätze gleich umbrochen wie Chrome | Absätze mehrzeilig gleich | Folien gemessen (ohne Fonts) | Fonts geladen je Folie | Probe: Tinte endet bei px (Zeile 1/2) |',
  '| --- | --- | --- | --- | --- | --- | --- |',
];
// A control run proves the measure, never a gate.
let failed = withoutFonts.length > 0;
// A gated browser that did not run fails the gate, unless it was left out on purpose.
// On macOS or on Linux (`PW_REMOTE_WS`): either counts.
const gatedNames = ['webkit', 'webkit-linux', 'firefox', 'firefox-linux'];
for (const gated of ['webkit', 'firefox'])
  if (
    (!only || only.some((name) => name.startsWith(gated))) &&
    !results.has(gated) &&
    !results.has(`${gated}-linux`)
  ) {
    failed = true;
    lines.splice(1, 0, `${gated}: nicht gemessen – Gate nicht erfüllt`);
  }
if (reference.pages.size < pages.length) {
  failed = true;
  lines.splice(1, 0, `Chrome hat nur ${reference.pages.size} von ${pages.length} Folien gemessen`);
}
const examples: string[] = [];
for (const [name, result] of results) {
  let same = 0;
  let total = 0;
  let multi = 0;
  let multiSame = 0;
  for (const [id, paragraphs] of reference.pages) {
    const other = result.pages.get(id) ?? [];
    paragraphs.forEach((paragraph, i) => {
      const theirs = other[i];
      const equal =
        !!theirs &&
        theirs.text === paragraph.text &&
        theirs.starts.join() === paragraph.starts.join();
      total++;
      if (equal) same++;
      if (paragraph.starts.length > 1) {
        multi++;
        if (equal) multiSame++;
      }
      if (!equal && name !== 'chrome' && examples.length < 40)
        examples.push(
          `${name} ${id} #${i}: Chrome ${paragraph.starts.join(',')} | ${theirs?.starts.join(',') ?? '–'} „${paragraph.text.slice(0, 70)}“`,
        );
    });
  }
  const share = total ? same / total : 1;
  const control = withoutFonts.includes(name);
  if (gatedNames.includes(name) && !control && share < minShare) failed = true;
  // Measured without the office fonts, a result would say nothing.
  if (!control && result.fonts.none > 0) failed = true;
  const { slides, none, loaded } = result.fonts;
  lines.push(
    `| ${name}${control ? ' (Kontrolle ohne Fonts)' : ''} | ${result.version} | ${same}/${total} (${(share * 100).toFixed(2)} %) | ${multiSame}/${multi} | ${slides} (${none}) | ${slides ? (loaded / slides).toFixed(1) : '–'} | ${result.probe}${result.probe === reference.probe ? ' (= Chrome)' : ''} |`,
  );
}
lines.push('', 'Abweichungen (Beispiele):', ...examples);
console.info(lines.join('\n'));
await writeFile(path.join(out, 'report.md'), lines.join('\n'));
process.exit(failed ? 1 : 0);
