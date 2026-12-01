/**
 * How close the live editor draws a deck to LibreOffice: every visible slide once as LibreOffice
 * draws it, once as the editor shows it while typing – LibreOffice's picture of the slide with
 * its texts left out (`blankText`), the texts drawn on top by the browser – and the share of
 * pixels that differ. Writes both pictures and a diff per slide. Needs LibreOffice and Playwright's Chromium:
 *
 *   bun apps/web/scripts/live-parity.ts packages/odp/test/fixtures/demo.odp [out-dir]
 *
 * `--sample` instead of a deck draws a deck written with the editor's own operations (mixed
 * runs, alignments, wrapping, boxes with fill and border, see-through letters, a text's shadow)
 * on the slides of `demo.odp`, and last a slide of texts without wrap as PowerPoint's and
 * LibreOffice's files hold them (`noWrapSlide`).
 *
 * Exits non-zero when a slide differs by more than `LIVE_PARITY_MAX` (default 0.015 = 1.5 %).
 *
 * `--compose` also measures each element on its own (its box – joined with its lines where a
 * text without wrap runs out of it – and a margin for its outline), by
 * kind – the guard of the per-element editor (docs/do-not-break.md): an element whose share of differing
 * pixels passes `LIVE_PARITY_ELEMENT_MAX` (default 0.02) fails the run (`gated`, cut out of
 * LibreOffice's picture, the browser's and the diff into `NN-element-NNN.png`) – a browser-drawn
 * element, and any holding text (its lines sit where LibreOffice's do: `layoutSize`, `lineBox`,
 * `baselineShift` in `live/css.ts`). Listed apart and gated by their slide (`slide`): elements
 * LibreOffice draws without text, and turned text – LibreOffice's turned letters lie about a
 * pixel off their own baseline (the PDF's text origin is where the editor's is). Both worsts are
 * printed. For now the candidate is
 * what the editor draws today (the slide without its texts, the texts by the browser); the
 * browser-drawn elements plug in at `composedAs`.
 *
 *   bun apps/web/scripts/live-parity.ts --sample --compose [out-dir]
 *   LIVE_PARITY_CHANNEL=chrome … (the installed Chrome instead of Playwright's headless shell)
 *   LIVE_PARITY_SAVE=deck.odp … (the deck as drawn, e.g. the sample, written there)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from '@playwright/test';
import {
  behindPictureOf,
  composedParts,
  coverCrop,
  drawnPictureOf,
  drawnPicturesOf,
  slideParts,
  type LiveTextStyle,
  type NewShape,
  type SlideOperation,
} from '@slider/shared';
import {
  drawnPicture,
  OdpDocument,
  placedBox,
  type OdpSlide,
} from '../../../packages/odp/src/index';
import {
  officeFontFaces,
  liveLayerStyle,
  LiveElementView,
  ElementView,
  rememberPictureAspect,
  holdsText,
  fitAnchored,
  fitShrunk,
  fitStretched,
} from '@slider/render';
import { FillOverlay } from '../src/features/viewer/editing/fills/FillOverlay';
import { drawsFillsAtOnce } from '../src/features/viewer/editing/picture-fit';
import { drawLayerPages } from '../../api/src/import/pdf-render';
import { rasterizePdf } from '../../api/src/import/pdf-pages';
import { requireSoffice, sofficePdf } from './soffice';
// The API's canvas (Skia): the script runs beside it, not in the browser.
import { createCanvas, GlobalFonts, loadImage } from '../../api/node_modules/@napi-rs/canvas';

const args = process.argv.slice(2);
const compose = args.includes('--compose');
const [deckFile, outArg] = args.filter((arg) => arg !== '--compose');
if (!deckFile)
  throw new Error('usage: bun live-parity.ts <deck.odp>|--sample [--compose] [out-dir]');
const out = path.resolve(outArg ?? 'live-parity');
const maxDiff = Number(process.env.LIVE_PARITY_MAX ?? 0.015);
const maxElementDiff = Number(process.env.LIVE_PARITY_ELEMENT_MAX ?? 0.02);
const root = path.resolve(import.meta.dir, '../../..');

const toPdf = sofficePdf(await requireSoffice());

const source =
  deckFile === '--sample'
    ? await sampleDeck()
    : await OdpDocument.open(new Uint8Array(await readFile(deckFile)));
source.ensureIds();
const full = await source.toBytes();
// The deck drawn, to look into (`--sample` is made here).
if (process.env.LIVE_PARITY_SAVE) await writeFile(process.env.LIVE_PARITY_SAVE, full);
const deck = await OdpDocument.open(full);
const slides = deck.slides();
const size = deck.pageSize();
// Every text the editor can draw left out (each is drawn over such a picture while typed in).
const background = await OdpDocument.open(full);
for (const slide of slides) {
  for (const element of slide.elements) if (element.live) background.blankText(element.id);
}

/** WebP pictures of the visible slides, in order. */
async function draw(bytes: Uint8Array): Promise<Uint8Array[]> {
  const pages: Uint8Array[] = [];
  await rasterizePdf(await toPdf(bytes), async (images) => {
    pages.push(images.image);
  });
  return pages;
}

const [pictures, backgrounds] = await Promise.all([draw(full), draw(await background.toBytes())]);
const visible = slides.filter((slide) => !slide.hidden);
await mkdir(out, { recursive: true });

// Served from a made-up origin: a page set from a string may not load `file:` fonts.
const ORIGIN = 'http://live-parity.local';
const fonts = officeFontFaces(`${ORIGIN}/fonts/office`);
// The same fonts for the canvas the parts are measured on here (Fontwork's letters,
// `withCanvas`) – else it measures a fallback and the browser draws another font's letters.
for (const [, family, file] of fonts.matchAll(
  /font-family:'([^']+)';src:url\('[^']*\/([^'/]+)'\)/g,
))
  GlobalFonts.registerFromPath(path.join(root, 'apps/web/public/fonts/office', file!), family);
const width = 2400;
const height = Math.round((width * size.height) / size.width);
const pageWidthPt = (size.width * 72) / 2.54;

// Playwright's headless shell draws glyph edges a touch heavier than Chrome: `LIVE_PARITY_CHANNEL=chrome`.
const browser = await chromium.launch(
  process.env.LIVE_PARITY_CHANNEL ? { channel: process.env.LIVE_PARITY_CHANNEL } : {},
);
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
let html = '';
await page.route(`${ORIGIN}/**`, async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === '/')
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  const file = path.join(root, 'apps/web/public', decodeURIComponent(url.pathname));
  return route.fulfill({ contentType: 'font/woff2', body: await readFile(file) });
});
let worst = 0;
/** The gated worst (browser-drawn, no text) and, apart, the worst of everything else measured. */
let worstElement = { share: 0, what: '' };
let worstUngated = { share: 0, what: '' };
/** The worst of its masters' parts (`masterElements`), gated or not. */
let worstMaster = { share: 0, what: '' };
const rows: string[] = [];
const elementRows: string[] = [];
for (const [i, slide] of visible.entries()) {
  const live = slide.elements.filter((element) => element.live);
  const layer = compose
    ? await composedSlide(slide)
    : renderToStaticMarkup(
        createElement(
          'div',
          {
            style: {
              position: 'absolute',
              inset: 0,
              ...liveLayerStyle(pageWidthPt, (size.height * 72) / 2.54),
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
  const bg = compose ? '' : Buffer.from(backgrounds[i]!).toString('base64');
  html = `<!doctype html><html><head><style>${fonts}
    html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;-webkit-font-smoothing:antialiased}
    #slide{position:relative;width:${width}px;height:${height}px}
    #slide>img{position:absolute;inset:0;width:100%;height:100%}</style></head>
    <body><div id="slide">${compose ? '' : `<img src="data:image/webp;base64,${bg}">`}${layer}</div></body></html>`;
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  if (process.env.LIVE_PARITY_DEBUG) {
    console.info(
      JSON.stringify(
        await page.evaluate(() =>
          [...document.querySelectorAll('[data-live-paragraph]')].slice(0, 3).map((p) => {
            const s = getComputedStyle(p);
            const r = p.getBoundingClientRect();
            return {
              top: r.top,
              h: r.height,
              lh: s.lineHeight,
              fs: s.fontSize,
              pt: s.paddingTop,
              ff: s.fontFamily,
              shift: s.top,
            };
          }),
        ),
      ),
    );
  }
  await page.evaluate(() => document.fonts.ready);
  // Anchored wrapped, stretched and autofit texts fitted as `LiveElementView` fits them (its
  // layout effects).
  await page.evaluate(
    `document.querySelectorAll('[data-live-anchored]').forEach(${fitAnchored.toString()});` +
      `document.querySelectorAll('[data-live-stretch]').forEach(${fitStretched.toString()});` +
      `document.querySelectorAll('[data-live-fit]').forEach(${fitShrunk.toString()})`,
  );
  const shot = await page.screenshot({ type: 'png' });
  const reference = Buffer.from(pictures[i]!).toString('base64');
  // A text without wrap runs out of its box: where its lines are drawn, by element id.
  const outside = compose
    ? await page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('[data-live-nowrap]')].map((node) => {
            const r = node.getBoundingClientRect();
            const id = node.closest('[data-live-element]')?.getAttribute('data-live-element');
            return [id ?? '', { x: r.left, y: r.top, right: r.right, bottom: r.bottom }];
          }),
        ),
      )
    : {};
  // Each element's box on the picture, a margin around it for its outline (`--compose`) – and
  // around its lines where they run out of it.
  const margin = Math.round(width * 0.006);
  const boxes = compose
    ? partsOf(slideParts(slide))
        .filter(measurable)
        .map((element) => {
          const lines = outside[element.id];
          return {
            x: Math.max(
              0,
              Math.floor(Math.min(element.bbox.x * width, lines?.x ?? width)) - margin,
            ),
            y: Math.max(
              0,
              Math.floor(Math.min(element.bbox.y * height, lines?.y ?? height)) - margin,
            ),
            right: Math.min(
              width,
              Math.ceil(Math.max((element.bbox.x + element.bbox.w) * width, lines?.right ?? 0)) +
                margin,
            ),
            bottom: Math.min(
              height,
              Math.ceil(Math.max((element.bbox.y + element.bbox.h) * height, lines?.bottom ?? 0)) +
                margin,
            ),
          };
        })
    : [];
  const result = await page.evaluate(
    async ({ shot, reference, width, height, boxes }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const pixels = async (src: string) => {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(await load(src), 0, 0, width, height);
        return ctx.getImageData(0, 0, width, height);
      };
      const a = await pixels(`data:image/png;base64,${shot}`);
      const b = await pixels(`data:image/webp;base64,${reference}`);
      const diff = new OffscreenCanvas(width, height);
      const ctx = diff.getContext('2d')!;
      const image = ctx.createImageData(width, height);
      let differing = 0;
      const off = new Uint8Array(width * height);
      for (let p = 0; p < a.data.length; p += 4) {
        const delta = Math.max(
          Math.abs(a.data[p]! - b.data[p]!),
          Math.abs(a.data[p + 1]! - b.data[p + 1]!),
          Math.abs(a.data[p + 2]! - b.data[p + 2]!),
        );
        // Anti-aliasing differs a little everywhere; a pixel counts when it is clearly off.
        const wrong = delta > 64;
        if (wrong) {
          differing += 1;
          off[p / 4] = 1;
        }
        image.data[p] = wrong ? 255 : b.data[p]! / 4 + 190;
        image.data[p + 1] = wrong ? 0 : b.data[p + 1]! / 4 + 190;
        image.data[p + 2] = wrong ? 0 : b.data[p + 2]! / 4 + 190;
        image.data[p + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      const blob = await diff.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const shares = boxes.map((box) => {
        let count = 0;
        for (let y = box.y; y < box.bottom; y++) {
          for (let x = box.x; x < box.right; x++) count += off[y * width + x]!;
        }
        const area = (box.right - box.x) * (box.bottom - box.y);
        return area > 0 ? count / area : 0;
      });
      return { share: differing / (width * height), diff: btoa(binary), shares };
    },
    { shot: shot.toString('base64'), reference, width, height, boxes },
  );
  const n = String(slide.index + 1).padStart(2, '0');
  await writeFile(path.join(out, `${n}-libreoffice.webp`), pictures[i]!);
  await writeFile(path.join(out, `${n}-live.png`), shot);
  await writeFile(path.join(out, `${n}-diff.png`), Buffer.from(result.diff, 'base64'));
  worst = Math.max(worst, result.share);
  rows.push(`${n} ${(result.share * 100).toFixed(3)} %  ${live.length} live  ${slide.title}`);
  if (compose) {
    // Its master's parts too (`masterElements`), gated as the slide's own.
    const measured = partsOf(slideParts(slide)).filter(measurable);
    const ofMaster = new Set(partsOf(slide.masterElements).map((element) => element.id));
    for (const [j, element] of measured.entries()) {
      const share = result.shares[j] ?? 0;
      // Gated: what the browser draws whole, and every upright text (drawn by the browser over
      // LibreOffice's picture of the rest). Turned text is measured per slide only (see above).
      const text = Boolean(element.live && holdsText(element.live));
      const gated = text ? !element.rotation : composedAs(element) === 'browser';
      const name = ofMaster.has(element.id)
        ? `${element.name || element.id} [Master]`
        : element.name;
      const what = `${name} (${n}, ${composedAs(element)}${text ? ', text' : ''})`;
      if (gated && share > worstElement.share) worstElement = { share, what };
      if (ofMaster.has(element.id) && share > worstMaster.share) worstMaster = { share, what };
      // Over the gate: LibreOffice's, the browser's and the difference cut out, one under another.
      if (gated && share > maxElementDiff) {
        await writeFile(
          path.join(out, `${n}-element-${String(j + 1).padStart(3, '0')}.png`),
          await cutOut(boxes[j]!, [pictures[i]!, shot, Buffer.from(result.diff, 'base64')]),
        );
      }
      if (!gated && share > worstUngated.share) worstUngated = { share, what };
      elementRows.push(
        `${n} ${(share * 100).toFixed(3).padStart(7)} %  ${(gated ? 'gated' : 'slide').padEnd(6)} ${composedAs(element).padEnd(10)} ${kindOf(element).padEnd(28)} ${name}`,
      );
    }
  }
}
await browser.close();
console.info(rows.join('\n'));
console.info(`worst ${(worst * 100).toFixed(3)} % (max ${(maxDiff * 100).toFixed(1)} %) → ${out}`);
if (compose) {
  console.info(
    `\nper element (gated: browser-drawn or upright text, max ${(maxElementDiff * 100).toFixed(1)} % | slide: LibreOffice's without text or turned text, gated by its slide; drawn by: libreoffice | text | browser):\n${elementRows.join('\n')}`,
  );
  console.info(
    `worst gated element ${(worstElement.share * 100).toFixed(3)} % (max ${(maxElementDiff * 100).toFixed(1)} %) ${worstElement.what}`,
  );
  console.info(
    `worst other element ${(worstUngated.share * 100).toFixed(3)} % (not gated per element: its slide's ${(maxDiff * 100).toFixed(1)} % is) ${worstUngated.what}`,
  );
  console.info(
    `worst master part ${(worstMaster.share * 100).toFixed(3)} % (gated as above) ${worstMaster.what}`,
  );
}
if (worst > maxDiff || (compose && worstElement.share > maxElementDiff)) process.exit(1);

/** `box` (pixels at `width`) cut out of each picture, one under another, twice as large. */
async function cutOut(
  box: { x: number; y: number; right: number; bottom: number },
  images: Uint8Array[],
): Promise<Buffer> {
  const [w, h] = [box.right - box.x, box.bottom - box.y];
  const canvas = createCanvas(w * 2, (h * 2 + 4) * images.length);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [k, bytes] of images.entries()) {
    const image = await loadImage(Buffer.from(bytes));
    const scale = image.width / width;
    ctx.drawImage(
      image,
      box.x * scale,
      box.y * scale,
      w * scale,
      h * scale,
      0,
      k * (h * 2 + 4),
      w * 2,
      h * 2,
    );
  }
  return canvas.toBuffer('image/png');
}

/** Whether an element is measured on its own: one with a box – a line's may be flat one way. */
function measurable(element: OdpSlide['elements'][number]): boolean {
  const { w, h } = element.bbox;
  return element.kind === 'line' ? w > 0 || h > 0 : w > 0 && h > 0;
}

/**
 * A slide's elements as the composed editor draws them: a group by its parts, unless LibreOffice
 * draws it whole (`composedParts`, as `SlideCompositor`).
 */
function partsOf(elements: OdpSlide['elements']): OdpSlide['elements'] {
  return composedParts(elements);
}

/**
 * Who draws an element in the composed editor: `browser` whole (`paint`), `text` its text over
 * LibreOffice's picture of the rest, else `libreoffice`.
 */
function composedAs(element: OdpSlide['elements'][number]): 'browser' | 'text' | 'libreoffice' {
  if (!compose) return element.live ? 'text' : 'libreoffice';
  return element.paint ? 'browser' : element.live ? 'text' : 'libreoffice';
}

/**
 * A slide as the per-element editor shows it (`SlideCompositor`): LibreOffice's slide without
 * its elements, then each element bottom first – drawn by the browser (`ElementView`) or as
 * LibreOffice's picture of it alone (`toLayerBytes` composed) with its live text over it.
 */
async function composedSlide(slide: OdpSlide): Promise<string> {
  const document = await OdpDocument.open(full);
  const drawing = await document.toLayerBytes(slide.index, () => null, { compose: true });
  // The slide's page and its parts' two each in one go (the master's background alone, the page
  // after the slide's, is not shown settled).
  const [slidePage = 1, , ...rest] = drawing.pages;
  const main = drawing.masterGround === null ? drawing.pages : [slidePage, ...rest];
  const pdf = await toPdf.pages(drawing.bytes, main, { prepared: true });
  const drawn = await drawLayerPages(pdf, true, width);
  const css = (box: { x: number; y: number; w: number; h: number }) =>
    `position:absolute;left:${box.x * 100}%;top:${box.y * 100}%;width:${box.w * 100}%;height:${box.h * 100}%`;
  // Its ground as the editor shows it settled: LibreOffice's slide without its elements and
  // without its master's shapes (`background`, composed) – those are parts below.
  const ground = `<img style="position:absolute;inset:0;width:100%;height:100%" src="data:image/jpeg;base64,${Buffer.from(drawn.background!).toString('base64')}">`;
  // Its master's parts, then its elements, as `drawing.layers` lists them.
  const composed = partsOf(slideParts(slide));
  // The pictures the browser draws, as data addresses.
  const pictures = new Map<string, string>();
  for (const path of composed.flatMap((element) =>
    element.paint ? drawnPicturesOf(element) : [],
  )) {
    if (!path || pictures.has(path)) continue;
    // From the whole file: the drawing copy keeps only what LibreOffice draws.
    // As the server hands it to the browser: an SVG stretched over its frame (`drawnPicture`).
    const bytes = await deck.picture(path);
    const drawn = bytes && drawnPicture(bytes, path);
    if (drawn)
      pictures.set(
        path,
        `data:${drawn.mediaType};base64,${Buffer.from(drawn.bytes).toString('base64')}`,
      );
  }
  // The pictures of shapes' fills, as data addresses, their proportions known.
  const fillPictures = new Map<string, string>();
  for (const element of composed) {
    for (const layer of element.look?.fills ?? []) {
      if (layer.type !== 'image' || fillPictures.has(layer.src)) continue;
      const bytes = await deck.picture(layer.src);
      if (!bytes) continue;
      const url = `data:${/\.png$/i.test(layer.src) ? 'image/png' : 'image/jpeg'};base64,${Buffer.from(bytes).toString('base64')}`;
      const image = await loadImage(Buffer.from(bytes));
      rememberPictureAspect(url, image.width / Math.max(1, image.height));
      fillPictures.set(layer.src, url);
    }
  }
  let next = 0;
  const parts = composed.map((element, at) => {
    if (drawing.layers[at] === null && element.paint) {
      const drawnSrc = drawnPictureOf(element);
      const src = drawnSrc ? pictures.get(drawnSrc) : undefined;
      const behindSrc = behindPictureOf(element);
      return withCanvas(() =>
        renderToStaticMarkup(
          createElement(ElementView, {
            element,
            live: element.live,
            paint: element.paint!,
            src,
            behindSrc: behindSrc ? pictures.get(behindSrc) : undefined,
            pictureOf: (path: string) => pictures.get(path),
            pageAspect: size.width / size.height,
            pageWidthPt,
          }),
        ),
      );
    }
    const picture = drawing.layers[at] === null ? null : drawn.layers[next++];
    const image =
      picture?.image && picture.box
        ? `<img style="${css(placedBox(picture.box, drawing.placements[at]!))}" src="data:image/png;base64,${Buffer.from(picture.image).toString('base64')}">`
        : '';
    // A picture fill as the browser draws it at once over LibreOffice's picture (`FillsDrawn`):
    // over it, it must change nothing.
    const fills = element.look?.fills ?? [];
    const aspect = (element.bbox.w * size.width) / Math.max(1e-6, element.bbox.h * size.height);
    const fresh =
      !element.look?.fillAspect || Math.abs(element.look.fillAspect / aspect - 1) < 0.01;
    const overlay =
      picture && fresh && drawsFillsAtOnce(fills)
        ? renderToStaticMarkup(
            createElement(FillOverlay, {
              element,
              fills,
              page: size,
              pictureUrl: (src) => fillPictures.get(src) ?? '',
            }),
          )
        : '';
    const text = element.live
      ? renderToStaticMarkup(
          createElement(LiveElementView, { element, live: element.live, textOnly: true }),
        )
      : '';
    return image + overlay + text;
  });
  return renderToStaticMarkup(
    createElement('div', {
      style: {
        position: 'absolute',
        inset: 0,
        ...liveLayerStyle(pageWidthPt, (size.height * 72) / 2.54),
      },
      dangerouslySetInnerHTML: {
        __html: `${ground}${parts.join('')}`,
      },
    }),
  );
}

/** An element's kind for the report: its type, outline and how it is filled and outlined. */
function kindOf(element: OdpSlide['elements'][number]): string {
  const look = element.look;
  const stroke = look?.stroke ? `${look.stroke.width}pt ${look.stroke.dash ?? 'solid'}` : 'no line';
  const fill = look?.fills?.[0]?.type ?? (look?.fill ? 'solid' : 'none');
  const turned = element.rotation ? ` ${Math.round(element.rotation)}°` : '';
  const flipped = element.flip?.x || element.flip?.y ? ' flipped' : '';
  return `${element.outline?.type ?? element.kind} ${fill}/${stroke}${turned}${flipped}`;
}

/** A deck written with the live editor's operations, on an empty copy of a demo slide. */
async function sampleDeck(): Promise<OdpDocument> {
  const document = await OdpDocument.open(
    new Uint8Array(await readFile(path.join(root, 'packages/odp/test/fixtures/demo.odp'))),
  );
  document.ensureIds();
  // Slide 4 without its elements, three times.
  const empty = document.slides()[3]!;
  document.apply(
    empty.elements.map((element) => ({ type: 'deleteElement', elementId: element.id })),
  );
  const style = (over: Partial<LiveTextStyle> = {}): LiveTextStyle => ({
    font: 'Calibri',
    size: 20,
    color: '#1f2937',
    bold: false,
    italic: false,
    underline: false,
    ...over,
  });
  const run = (text: string, over: Partial<LiveTextStyle> = {}) => ({ ...style(over), text });
  const operations: SlideOperation[] = [
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-mixed',
      kind: 'text',
      box: { x: 0.05, y: 0.06, w: 0.42, h: 0.1 },
      fill: null,
      stroke: null,
      paragraphs: [
        {
          align: 'left',
          runs: [
            run('Gemischte '),
            run('fette', { bold: true }),
            run(' und '),
            run('kursive', { italic: true, color: '#b91c1c' }),
            run(' Wörter, '),
            run('unterstrichen', { underline: true }),
            run(' und '),
            run('groß', { size: 32, color: '#1d4ed8' }),
            run(' in einem Absatz, der lang genug ist, um umzubrechen.'),
          ],
        },
        { align: 'center', runs: [run('Zentriert in Cambria', { font: 'Cambria' })] },
        { align: 'right', runs: [run('Rechtsbündig in Arial', { font: 'Arial' })] },
        {
          align: 'justify',
          runs: [
            run(
              'Blocksatz verteilt die Wörter über die ganze Breite der Zeile, nur die letzte Zeile bleibt links.',
              { font: 'Times New Roman' },
            ),
          ],
        },
      ],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-box',
      kind: 'rect',
      box: { x: 0.55, y: 0.08, w: 0.38, h: 0.3 },
      fill: '#fde68a',
      stroke: { color: '#92400e', width: 3 },
      paragraphs: [
        { align: 'center', runs: [run('Box mit Füllung', { bold: true, size: 28 })] },
        { align: 'center', runs: [run('und Rahmen, mittig', { size: 18 })] },
      ],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-thin',
      kind: 'rect',
      box: { x: 0.55, y: 0.5, w: 0.18, h: 0.2 },
      fill: '#dbeafe',
      stroke: { color: '#1e3a8a', width: 0.75 },
      paragraphs: [{ align: 'left', runs: [run('Klein', { size: 14, font: 'DejaVu Sans' })] }],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-grow',
      kind: 'text',
      box: { x: 0.05, y: 0.7, w: 0.3, h: 0.05 },
      fill: '#e5e7eb',
      stroke: null,
      paragraphs: [
        { align: 'left', runs: [run('Diese Box wächst mit ihrem Text,', { size: 16 })] },
        {
          align: 'left',
          runs: [run('Zeile für Zeile.\nMit Umbruch.', { size: 16, font: 'Courier New' })],
        },
        { align: 'left', runs: [run('', { size: 16 })] },
        { align: 'left', runs: [run('Nach einer leeren Zeile.', { size: 16 })] },
      ],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-ruled',
      kind: 'rect',
      box: { x: 0.77, y: 0.5, w: 0.16, h: 0.35 },
      fill: null,
      stroke: { color: '#059669', width: 6 },
      paragraphs: [{ align: 'left', runs: [run('Nur Rahmen, Text unten?', { size: 16 })] }],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-shadow',
      kind: 'text',
      box: { x: 0.05, y: 0.56, w: 0.45, h: 0.08 },
      fill: null,
      stroke: null,
      paragraphs: [
        {
          align: 'left',
          runs: [
            run('Schatten, ', { size: 28, bold: true, color: '#0d9488' }),
            run('halb durchsichtig', { size: 28, bold: true, color: '#0d9488', opacity: 0.4 }),
          ],
        },
      ],
    },
    {
      type: 'addElement',
      pageId: empty.pageId!,
      elementId: 'slsample-corner',
      kind: 'text',
      box: { x: 0.38, y: 0.68, w: 0.14, h: 0.26 },
      fill: null,
      stroke: null,
      paragraphs: [{ align: 'right', runs: [run('Unten rechts im Textfeld', { size: 16 })] }],
    },
  ];
  // A slide of drawn shapes: their text wraps in their text area (a hexagon's middle), not
  // their box – a word too long for it breaks as in LibreOffice.
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-shapes',
      after: empty.pageId!,
    },
  ]);
  // A slide of texts growing past their box: anchored at the foot upwards, in the middle both ways.
  const grownLines = ['Erste Zeile', 'zweite Zeile', 'dritte Zeile, länger als die Box'].map(
    (text) => ({
      align: 'left' as const,
      runs: [run(text, { size: 24 })],
    }),
  );
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-grown',
      after: empty.pageId!,
    },
    ...(['bottom', 'middle'] as const).flatMap((anchor, i): SlideOperation[] => [
      {
        type: 'addElement',
        pageId: 'slsample-grown',
        elementId: `slsample-grown-${anchor}`,
        kind: 'text',
        box: { x: 0.05 + i * 0.5, y: 0.35, w: 0.4, h: 0.08 },
        fill: '#e5e7eb',
        stroke: null,
        paragraphs: grownLines,
      },
      { type: 'setShapeStyle', elementId: `slsample-grown-${anchor}`, verticalAlign: anchor },
    ]),
  ]);
  const shapes: NewShape[] = [
    'hexagon',
    'ellipse',
    'diamond',
    'isosceles-triangle',
    'round-rectangle',
    'right-arrow',
    'star5',
  ];
  document.apply(
    shapes.map((shape, i) => ({
      type: 'addElement',
      pageId: 'slsample-shapes',
      elementId: `slsample-${shape}`,
      kind: 'rect',
      shape,
      box: { x: 0.04 + (i % 4) * 0.24, y: i < 4 ? 0.08 : 0.52, w: 0.2, h: 0.36 },
      fill: '#dbeafe',
      stroke: { color: '#1e3a8a', width: 1.5 },
      paragraphs: [
        { align: 'center', runs: [run('asdasdlalsdl', { size: 28 })] },
        { align: 'center', runs: [run('und ein Satz, der umbricht', { size: 16 })] },
      ],
    })),
  );
  document.apply([
    {
      type: 'setBox',
      elementId: 'slsample-right-arrow',
      box: { x: 0.28, y: 0.52, w: 0.2, h: 0.36 },
      flip: { x: true, y: false },
    },
  ]);
  // A matrix of drawn shapes without text (the per-element renderer's cases): every preset a new
  // box takes, in rows of lines (none, hairline, thick, dashed, dotted), some turned, mirrored and
  // rounded.
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-matrix',
      after: 'slsample-shapes',
    },
  ]);
  const presets: NewShape[] = [
    'rectangle',
    'ellipse',
    'isosceles-triangle',
    'diamond',
    'hexagon',
    'right-arrow',
    'star5',
  ];
  const lines = [
    null,
    { color: '#1e3a8a', width: 0.75 },
    { color: '#1e3a8a', width: 6 },
    { color: '#b91c1c', width: 3, dash: 'dash' as const },
    { color: '#047857', width: 3, dash: 'dot' as const },
  ];
  const matrix: SlideOperation[] = [];
  for (const [row, stroke] of lines.entries()) {
    for (const [column, shape] of presets.entries()) {
      matrix.push({
        type: 'addElement',
        pageId: 'slsample-matrix',
        elementId: `slmatrix-${row}-${column}`,
        kind: 'rect',
        shape,
        box: { x: 0.03 + column * 0.137, y: 0.04 + row * 0.19, w: 0.1, h: 0.14 },
        fill: row === 2 ? null : ['#dbeafe', '#fde68a', '#fecaca', '#bbf7d0', '#e9d5ff'][row]!,
        stroke,
        paragraphs: [],
      });
    }
  }
  document.apply(matrix);
  // `addElement` writes a line solid whatever its dash (as the editor's new boxes are): the dashed
  // and dotted rows get theirs as the panel sets it.
  document.apply(
    matrix.flatMap((operation) =>
      operation.type === 'addElement' && operation.stroke?.dash
        ? [
            {
              type: 'setShapeStyle' as const,
              elementId: operation.elementId,
              stroke: operation.stroke,
            },
          ]
        : [],
    ),
  );
  document.apply([
    // Turned, mirrored, rounded.
    {
      type: 'setBox',
      elementId: 'slmatrix-1-2',
      box: { x: 0.304, y: 0.23, w: 0.1, h: 0.14 },
      rotation: 30,
    },
    {
      type: 'setBox',
      elementId: 'slmatrix-3-5',
      box: { x: 0.715, y: 0.61, w: 0.1, h: 0.14 },
      flip: { x: true, y: false },
    },
    {
      type: 'setBox',
      elementId: 'slmatrix-4-2',
      box: { x: 0.304, y: 0.8, w: 0.1, h: 0.14 },
      flip: { x: false, y: true },
    },
    { type: 'setCornerRadius', elementId: 'slmatrix-1-0', radius: 8 },
    // A group: drawn from its parts (entered by a double click, each edited on its own).
    {
      type: 'groupElements',
      elementIds: ['slmatrix-0-3', 'slmatrix-0-4'],
      newElementId: 'slmatrix-group',
    },
    { type: 'setCornerRadius', elementId: 'slmatrix-2-0', radius: 999 },
    // See-through, turned with its text.
    {
      type: 'setShapeStyle',
      elementId: 'slmatrix-0-1',
      fills: [{ type: 'solid', color: '#2563eb', opacity: 0.45, visible: true }],
    },
    {
      type: 'addElement',
      pageId: 'slsample-matrix',
      elementId: 'slmatrix-turned-text',
      kind: 'rect',
      shape: 'rectangle',
      box: { x: 0.03, y: 0.81, w: 0.1, h: 0.12 },
      fill: '#fef3c7',
      stroke: { color: '#92400e', width: 1.5 },
      paragraphs: [{ align: 'center', runs: [run('Gedreht', { size: 12 })] }],
    },
    {
      type: 'setBox',
      elementId: 'slmatrix-turned-text',
      box: { x: 0.03, y: 0.81, w: 0.1, h: 0.12 },
      rotation: 15,
    },
  ]);
  // Pictures the browser draws (shown whole, stretched): a PNG and a JPEG, one turned and
  // mirrored – on a slide of their own.
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-pictures',
      after: 'slsample-matrix',
    },
  ]);
  const pictures = new Map(
    (['image/png', 'image/jpeg', 'image/jpeg'] as const).map((type, i) => [
      `slmatrix-picture-${i}`,
      testPicture(type),
    ]),
  );
  document.apply(
    [...pictures.keys()].map((imageId, i) => ({
      type: 'addImage' as const,
      pageId: 'slsample-pictures',
      elementId: imageId,
      box: { x: 0.05 + i * 0.32, y: 0.15, w: 0.26, h: 0.5 },
      imageId,
    })),
    pictures,
  );
  document.apply([
    ...[...pictures.keys()].slice(0, 2).map((elementId) => ({
      type: 'setImageFit' as const,
      elementId,
      fit: 'stretch' as const,
    })),
    // Filled, a part of it zoomed in off its middle (cut as `fo:clip`).
    {
      type: 'setImageFit',
      elementId: 'slmatrix-picture-2',
      fit: 'fill',
      focus: { x: 0.3, y: 0.6, zoom: 1.6 },
    },
    {
      type: 'setBox',
      elementId: 'slmatrix-picture-1',
      box: { x: 0.37, y: 0.2, w: 0.24, h: 0.55 },
      rotation: 20,
      flip: { x: true, y: false },
    },
  ]);
  // Lines the browser draws (`LineView`): level, upright and both diagonals, a hairline to thick,
  // dashed and dotted, without heads, with one at either end and with both – on a slide of
  // their own.
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-lines',
      after: 'slsample-pictures',
    },
  ]);
  const strokes = [
    { color: '#111827', width: 0 },
    { color: '#1e3a8a', width: 0.75 },
    { color: '#b91c1c', width: 3, dash: 'dash' as const },
    { color: '#047857', width: 3, dash: 'dot' as const },
    { color: '#7c3aed', width: 8 },
  ];
  const heads = ['none', 'end', 'start', 'both'] as const;
  const runs = [
    { box: { x: 0, y: 0, w: 0.14, h: 0 }, flip: { x: false, y: false } },
    { box: { x: 0, y: 0, w: 0, h: 0.15 }, flip: { x: false, y: true } },
    { box: { x: 0, y: 0, w: 0.14, h: 0.15 }, flip: { x: false, y: false } },
    { box: { x: 0, y: 0, w: 0.14, h: 0.15 }, flip: { x: true, y: false } },
  ];
  document.apply(
    strokes.flatMap((stroke, row) =>
      runs.map(({ box, flip }, column) => ({
        type: 'addElement' as const,
        pageId: 'slsample-lines',
        elementId: `slline-${row}-${column}`,
        kind: 'line' as const,
        // Flat ones as a frame (a frame is never flat), laid flat after.
        box: {
          x: 0.04 + column * 0.24 + (box.w ? 0 : 0.07),
          y: 0.03 + row * 0.19 + (box.h ? 0 : 0.075),
          w: box.w || 0.01,
          h: box.h || 0.01,
        },
        flip,
        heads: heads[(row + column) % heads.length],
        fill: null,
        stroke,
        paragraphs: [],
      })),
    ),
  );
  document.apply(
    strokes.flatMap((_, row) =>
      runs.flatMap(({ box, flip }, column) =>
        box.w && box.h
          ? []
          : [
              {
                type: 'setBox' as const,
                elementId: `slline-${row}-${column}`,
                box: {
                  x: 0.04 + column * 0.24 + (box.w ? 0 : 0.07),
                  y: 0.03 + row * 0.19 + (box.h ? 0 : 0.075),
                  w: box.w,
                  h: box.h,
                },
                flip,
              },
            ],
      ),
    ),
  );
  // Gradients the browser draws: each kind on a box, an ellipse, a triangle and a rounded box, one
  // turned, one see-through – on a slide of their own.
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-gradients',
      after: 'slsample-pictures',
    },
  ]);
  const kinds = ['linear', 'axial', 'radial', 'ellipsoid', 'square', 'rectangular'] as const;
  const outlines: NewShape[] = ['rectangle', 'ellipse', 'isosceles-triangle', 'rectangle'];
  const gradients: SlideOperation[] = [];
  for (const [row, shape] of outlines.entries()) {
    for (const [column, kind] of kinds.entries()) {
      const elementId = `slgradient-${row}-${column}`;
      gradients.push(
        {
          type: 'addElement',
          pageId: 'slsample-gradients',
          elementId,
          kind: 'rect',
          shape,
          box: { x: 0.03 + column * 0.16, y: 0.05 + row * 0.235, w: 0.13, h: 0.18 },
          fill: '#dbeafe',
          stroke: row === 1 ? { color: '#1e3a8a', width: 1.5 } : null,
          paragraphs: [],
        },
        {
          type: 'setShapeStyle',
          elementId,
          fills: [
            {
              type: 'gradient',
              kind,
              angle: [180, 90, 0, 30, 20, 45][column]!,
              ...(row === 2 && kind !== 'linear' && kind !== 'axial'
                ? { center: { x: 0.3, y: 0.7 } }
                : {}),
              stops: [
                { color: '#1d4ed8', at: 0 },
                ...(row === 3 ? [{ color: '#f59e0b', at: 0.4 }] : []),
                { color: '#fde68a', at: 1 },
              ],
              opacity: row === 3 && column === 0 ? 0.6 : 1,
              visible: true,
            },
          ],
        },
      );
    }
  }
  document.apply(gradients);
  // Backgrounds of their own the browser draws (beneath the master's shapes): a gradient here, one
  // colour on the matrix.
  const pageOf = (pageId: string) => document.slides().find((item) => item.pageId === pageId)!;
  document.apply([
    {
      type: 'setSlideBackground',
      pageId: pageOf('slsample-gradients').pageId!,
      fills: [
        {
          type: 'gradient',
          kind: 'radial',
          angle: 0,
          center: { x: 0.7, y: 0.3 },
          stops: [
            { color: '#ffffff', at: 0 },
            { color: '#cbd5e1', at: 1 },
          ],
          opacity: 1,
          visible: true,
        },
      ],
    },
    {
      type: 'setSlideBackground',
      pageId: pageOf('slsample-matrix').pageId!,
      fills: [{ type: 'solid', color: '#f1f5f9', opacity: 1, visible: true }],
    },
  ]);
  // A picture filling the slide's background, a part of it zoomed in off its middle
  // („Ausschnitt“), baked as the editor bakes it (`bakeFills`) – on the pictures' slide.
  const ground = testPicture('image/jpeg');
  const groundFocus = { x: 0.35, y: 0.6, zoom: 1.5 };
  document.apply(
    [
      {
        type: 'setSlideBackground',
        pageId: pageOf('slsample-pictures').pageId!,
        fills: [
          {
            type: 'image',
            src: 'slground-picture',
            fit: 'fill',
            focus: groundFocus,
            opacity: 1,
            visible: true,
          },
        ],
        composite: { imageId: 'slground-baked' },
      },
    ],
    new Map([
      ['slground-picture', ground],
      ['slground-baked', await bakedCrop(ground, groundFocus, document.pageSize())],
    ]),
  );
  document.apply([
    { type: 'setCornerRadius', elementId: 'slgradient-3-1', radius: 12 },
    {
      type: 'setBox',
      elementId: 'slgradient-0-0',
      box: { x: 0.03, y: 0.05, w: 0.13, h: 0.18 },
      rotation: 25,
    },
  ]);
  // Shapes filled with a picture (its part chosen, baked as `bakeFills` does), drawn by
  // LibreOffice – and by the browser at once over them while a change is on its way
  // (`FillOverlay`, measured with them under `--compose`): presets turned and mirrored, outlines of
  // their own (PowerPoint's as LibreOffice imports them, LibreOffice's arcs).
  document.apply([
    {
      type: 'duplicateSlide',
      pageId: empty.pageId!,
      newPageId: 'slsample-fills',
      after: 'slsample-gradients',
    },
  ]);
  const paths = await OdpDocument.open(
    new Uint8Array(await readFile(path.join(root, 'packages/odp/test/fixtures/own-paths.odp'))),
  );
  const filled: {
    id: string;
    shape?: NewShape;
    from?: string;
    rotation?: number;
    flip?: 'x' | 'y';
    radius?: number;
  }[] = [
    { id: 'slfill-rect', shape: 'rectangle' },
    { id: 'slfill-ellipse', shape: 'ellipse', rotation: 30 },
    { id: 'slfill-triangle', shape: 'isosceles-triangle', rotation: 30 },
    { id: 'slfill-round', shape: 'rectangle', rotation: 20, radius: 12 },
    { id: 'slfill-diamond', shape: 'diamond' },
    { id: 'slfill-arrow', shape: 'right-arrow', flip: 'x' },
    { id: 'slfill-down', shape: 'isosceles-triangle', flip: 'y' },
    { id: 'slfill-star', shape: 'star5' },
    { id: 'slfill-cloud', from: 'slpath-cloud' },
    { id: 'slfill-heart', from: 'slpath-heart', rotation: 15 },
    { id: 'slfill-moon', from: 'slpath-moon' },
    { id: 'slfill-quarter', from: 'slpath-quarter' },
    { id: 'slfill-bolt', from: 'slpath-bolt' },
    { id: 'slfill-wave', from: 'slpath-wave' },
    { id: 'slfill-bowl', from: 'slpath-bowl' },
  ];
  const boxOf = (i: number) => ({
    x: 0.03 + (i % 5) * 0.195,
    y: 0.04 + Math.floor(i / 5) * 0.32,
    w: 0.17,
    h: 0.26,
  });
  const sources = new Map(
    await Promise.all(
      filled
        .flatMap((item) => (item.from ? [item.from] : []))
        .map(async (id) => [id, (await paths.elementSource(id))!] as const),
    ),
  );
  document.apply(
    filled.map((item, i): SlideOperation =>
      item.from
        ? {
            type: 'copyElement',
            elementId: item.from,
            pageId: 'slsample-fills',
            newElementId: item.id,
            box: boxOf(i),
          }
        : {
            type: 'addElement',
            pageId: 'slsample-fills',
            elementId: item.id,
            kind: 'rect',
            shape: item.shape,
            box: boxOf(i),
            fill: '#dbeafe',
            stroke: { color: '#1e3a8a', width: 3 },
            paragraphs: [],
          },
    ),
    new Map(),
    new Map(),
    sources,
  );
  const fillPicture = testPicture('image/jpeg');
  const fillFocus = { x: 0.4, y: 0.45, zoom: 1.2 };
  const pageCm = document.pageSize();
  const baked = new Map<
    string,
    Awaited<ReturnType<typeof bakedCrop>> | ReturnType<typeof testPicture>
  >([['slfill-picture', fillPicture]]);
  for (const [i, item] of filled.entries()) {
    const box = boxOf(i);
    baked.set(
      `${item.id}-baked`,
      await bakedCrop(fillPicture, fillFocus, {
        width: box.w * pageCm.width,
        height: box.h * pageCm.height,
      }),
    );
  }
  document.apply(
    filled.flatMap((item, i): SlideOperation[] => [
      {
        type: 'setShapeStyle',
        elementId: item.id,
        fills: [
          {
            type: 'image',
            src: 'slfill-picture',
            fit: 'fill',
            focus: fillFocus,
            opacity: 1,
            visible: true,
          },
        ],
        composite: {
          imageId: `${item.id}-baked`,
          aspect: (boxOf(i).w * pageCm.width) / (boxOf(i).h * pageCm.height),
        },
      },
      ...(item.radius
        ? [{ type: 'setCornerRadius' as const, elementId: item.id, radius: item.radius }]
        : []),
      ...(item.rotation || item.flip
        ? [
            {
              type: 'setBox' as const,
              elementId: item.id,
              box: boxOf(i),
              ...(item.rotation && { rotation: item.rotation }),
              ...(item.flip && { flip: { x: item.flip === 'x', y: item.flip === 'y' } }),
            },
          ]
        : []),
    ]),
    baked,
  );
  document.apply(operations);
  document.apply([
    { type: 'setShapeStyle', elementId: 'slsample-ruled', verticalAlign: 'bottom' },
    // A plain text box set at its bottom (the text tab's 3 × 3 grid): taller than its text.
    { type: 'setShapeStyle', elementId: 'slsample-corner', verticalAlign: 'bottom' },
    // An unfilled box's shadow is its letters' (drawn as CSS text-shadow while typing).
    {
      type: 'setShapeStyle',
      elementId: 'slsample-shadow',
      effects: {
        shadow: { x: 2, y: 2, blur: 3, color: '#000000', opacity: 0.5 },
        blur: null,
        glow: null,
      },
    },
  ]);
  // The demo's own title, reformatted.
  const title = document.slides()[1]!.elements.find((element) => element.role === 'title')!;
  document.apply([
    {
      type: 'setRichText',
      elementId: title.id,
      paragraphs: [
        {
          align: 'center',
          runs: [
            run('Agenda ', { size: 44 }),
            run('neu', { size: 44, bold: true, color: '#c2410c' }),
          ],
        },
      ],
    },
  ]);
  noWrapSlide(document);
  drawnSlide(document);
  customSlide(document);
  anchoredSlide(document);
  effectsSlide(document);
  markersSlide(document);
  pictureFillSlide(document);
  behindSlide(document);
  tableSlide(document);
  connectorsSlide(document);
  gradientsSlide(document);
  turnedSlide(document);
  hatchSlide(document);
  fadeSlide(document);
  editorEffectsSlide(document);
  measuresSlide(document);
  return OdpDocument.open(await document.toBytes());
}

/**
 * Dimension lines as LibreOffice draws them (`MeasureView`): one with a `draw:transform` (left
 * out, laid by its points), one with `draw:parallel="false"` (laid parallel all the same), one
 * casting a shadow (lines, ends and label moved, in its colour). Fontwork is not here: its letters
 * stay straight where LibreOffice bends them (10–20 % each), past this deck's gate.
 */
function measuresSlide(document: OdpDocument) {
  document.addStyles(
    [
      '<style:style style:name="sl-measure" style:family="graphic"><style:graphic-properties draw:stroke="solid" svg:stroke-width="0cm" svg:stroke-color="#000000" draw:shadow="hidden"/></style:style>',
      '<style:style style:name="sl-measure-shadow" style:family="graphic" style:parent-style-name="sl-measure"><style:graphic-properties draw:shadow="visible" draw:shadow-offset-x="0.1cm" draw:shadow-offset-y="0.1cm" draw:shadow-color="#c9211e"/></style:style>',
      '<style:style style:name="sl-measure-label" style:family="paragraph"><style:text-properties fo:color="#000000"/></style:style>',
    ].join(''),
  );
  const measure = (i: number, style: string, [x1, y1, x2, y2]: number[], extra = '') =>
    `<draw:measure draw:name="measure ${i + 1}" draw:style-name="${style}" xml:id="slms-${i + 1}" draw:id="slms-${i + 1}" svg:x1="${x1}cm" svg:y1="${y1}cm" svg:x2="${x2}cm" svg:y2="${y2}cm" ${extra}><text:p text:style-name="sl-measure-label"><text:measure text:kind="value">0</text:measure></text:p></draw:measure>`;
  const shapes = [
    measure(0, 'sl-measure', [2, 4, 12, 4], 'draw:transform="rotate (0.3) translate (1cm 1cm)"'),
    measure(1, 'sl-measure', [15, 3, 20, 8], 'draw:parallel="false"'),
    measure(2, 'sl-measure-shadow', [23, 8, 31, 4]),
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="measures" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * A slide of texts without wrap, as PowerPoint's and LibreOffice's files hold them (the editor
 * writes none): one block as wide as its widest line, put by the box's anchor – „Blocksatz“
 * filling the box and running out of it on its shape's paragraph side –, text frames growing in
 * width (`noWrap` in `packages/odp/src/live.ts`). Appended last.
 */
function noWrapSlide(document: OdpDocument) {
  const graphic = (
    name: string,
    {
      h = 'justify',
      v = 'top',
      wrap = 'no-wrap',
      growWide = false,
      fill = 'none',
      align,
    }: Partial<Record<'h' | 'v' | 'wrap' | 'fill' | 'align', string>> & {
      growWide?: boolean;
    } = {},
  ) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="${fill}" draw:fill-color="#dbeafe" draw:textarea-horizontal-align="${h}" draw:textarea-vertical-align="${v}" draw:auto-grow-height="false" draw:auto-grow-width="${growWide}" fo:min-height="0cm" fo:padding-top="0cm" fo:padding-bottom="0cm" fo:padding-left="0cm" fo:padding-right="0cm" fo:wrap-option="${wrap}"/>${align ? `<style:paragraph-properties fo:text-align="${align}"/>` : ''}</style:style>`;
  document.addStyles(
    [
      graphic('nowrap-block'),
      graphic('nowrap-block-centred', { align: 'center' }),
      graphic('nowrap-center', { h: 'center' }),
      graphic('nowrap-right', { h: 'right' }),
      graphic('nowrap-left-middle', { h: 'left', v: 'middle' }),
      graphic('nowrap-right-filled', { h: 'right', fill: 'solid' }),
      graphic('nowrap-ellipse', { h: 'center', v: 'middle', fill: 'solid' }),
      graphic('nowrap-grows', { wrap: 'wrap', growWide: true }),
      graphic('nowrap-grows-left', { h: 'left', wrap: 'wrap', growWide: true }),
      ...['left', 'center', 'right'].map(
        (align) =>
          `<style:style style:name="nowrap-${align}" style:family="paragraph"><style:paragraph-properties fo:text-align="${align}"/><style:text-properties fo:font-family="Arial" fo:font-size="20pt" fo:color="#1f2937"/></style:style>`,
      ),
    ].join(''),
  );
  const LONG = 'A line wider than its box';
  const text = (paragraphs: [string, string][]) =>
    paragraphs
      .map(
        ([align, line]) =>
          `<text:p text:style-name="nowrap-${align}">${line.split('\n').join('<text:line-break/>')}</text:p>`,
      )
      .join('');
  const geometry = {
    rect: '<draw:enhanced-geometry draw:text-areas="0 0 ?f3 ?f2" svg:viewBox="0 0 0 0" draw:type="ooxml-rect" draw:enhanced-path="M 0 0 L ?f3 0 ?f3 ?f2 0 ?f2 Z N"><draw:equation draw:name="f0" draw:formula="logwidth/2"/><draw:equation draw:name="f1" draw:formula="logheight/2"/><draw:equation draw:name="f2" draw:formula="logheight"/><draw:equation draw:name="f3" draw:formula="logwidth"/></draw:enhanced-geometry>',
    ellipse:
      '<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:text-areas="3163 3163 18437 18437" draw:type="ellipse" draw:enhanced-path="U 10800 10800 10800 10800 0 360 Z N"/>',
  };
  const cells: {
    tag: 'custom' | 'rect' | 'frame';
    style: string;
    paragraphs: [string, string][];
    shape?: keyof typeof geometry;
    turn?: number;
  }[] = [
    { tag: 'custom', style: 'nowrap-block', paragraphs: [['left', LONG]] },
    {
      tag: 'custom',
      style: 'nowrap-block',
      paragraphs: [
        ['center', LONG],
        ['center', 'Short'],
      ],
    },
    { tag: 'custom', style: 'nowrap-block', paragraphs: [['right', 'Short']] },
    { tag: 'custom', style: 'nowrap-block-centred', paragraphs: [['left', LONG]] },
    {
      tag: 'custom',
      style: 'nowrap-center',
      paragraphs: [
        ['left', LONG],
        ['right', 'Short'],
      ],
    },
    { tag: 'custom', style: 'nowrap-right', paragraphs: [['center', LONG]] },
    {
      tag: 'rect',
      style: 'nowrap-left-middle',
      paragraphs: [
        ['center', 'Short'],
        ['left', 'A break\nand a longer line'],
      ],
    },
    { tag: 'rect', style: 'nowrap-right-filled', paragraphs: [['center', LONG]] },
    { tag: 'custom', shape: 'ellipse', style: 'nowrap-ellipse', paragraphs: [['center', LONG]] },
    { tag: 'frame', style: 'nowrap-grows', paragraphs: [['center', LONG]] },
    {
      tag: 'frame',
      style: 'nowrap-grows-left',
      paragraphs: [
        ['left', LONG],
        ['right', 'Short'],
      ],
    },
    { tag: 'frame', style: 'nowrap-grows', paragraphs: [['center', LONG]], turn: 20 },
  ];
  const shapes = cells.map((cell, i) => {
    const [x, y, w, h] = [2.5 + (i % 4) * 7.9, 1.5 + Math.floor(i / 4) * 6, 5, 2];
    const place = cell.turn
      ? `draw:transform="rotate (${(cell.turn * Math.PI) / 180}) translate (${x}cm ${y + 2}cm)"`
      : `svg:x="${x}cm" svg:y="${y}cm"`;
    const common = `draw:name="nowrap ${i + 1}" draw:style-name="${cell.style}" svg:width="${w}cm" svg:height="${h}cm" ${place} xml:id="slnowrap-${i + 1}" draw:id="slnowrap-${i + 1}"`;
    const body = text(cell.paragraphs);
    if (cell.tag === 'frame')
      return `<draw:frame ${common}><draw:text-box>${body}</draw:text-box></draw:frame>`;
    if (cell.tag === 'rect') return `<draw:rect ${common}>${body}</draw:rect>`;
    return `<draw:custom-shape ${common}>${body}${geometry[cell.shape ?? 'rect']}</draw:custom-shape>`;
  });
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="nowrap" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * A slide of shapes LibreOffice draws from their own geometry (the editor writes none): paths
 * open and closed (one with a hole), polygons sharp-cornered, turned, with a gradient and with
 * dashes of their own, a polyline, an ellipse's arc, pie and cut, a whole ellipse without text
 * and one dashed (LibreOffice's: along a curve its dashes drift from the browser's), a comb of
 * mitred tips, and lines with round and square ends and dash patterns of the file's own (`path`,
 * `cap`, `join`, `dashes` of `ElementPaint`). Appended last.
 */
function drawnSlide(document: OdpDocument) {
  const graphic = (
    name: string,
    {
      fill = 'none',
      stroke = 'solid',
      width = '0.15cm',
      cap,
      join,
      dash,
      gradient,
    }: Partial<
      Record<'fill' | 'stroke' | 'width' | 'cap' | 'join' | 'dash' | 'gradient', string>
    > = {},
  ) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="${stroke}" svg:stroke-width="${width}" svg:stroke-color="#1e3a8a" draw:fill="${fill}" draw:fill-color="#f59e0b" draw:shadow="hidden"${cap ? ` svg:stroke-linecap="${cap}"` : ''}${join ? ` draw:stroke-linejoin="${join}"` : ''}${dash ? ` draw:stroke-dash="${dash}"` : ''}${gradient ? ` draw:fill-gradient-name="${gradient}"` : ''}/></style:style>`;
  document.addStyles(
    [
      '<draw:stroke-dash draw:name="drawn-mixed" draw:style="rect" draw:dots1="2" draw:dots1-length="100%" draw:dots2="1" draw:dots2-length="300%" draw:distance="150%"/>',
      '<draw:stroke-dash draw:name="drawn-absolute" draw:style="rect" draw:dots1="1" draw:dots1-length="0.5cm" draw:distance="0.25cm"/>',
      '<draw:stroke-dash draw:name="drawn-round" draw:style="round" draw:dots1="1" draw:dots1-length="200%" draw:distance="200%"/>',
      '<draw:gradient draw:name="drawn-gradient" draw:style="linear" draw:start-color="#1d4ed8" draw:end-color="#f472b6" draw:start-intensity="100%" draw:end-intensity="100%" draw:angle="30deg" draw:border="0%"/>',
      graphic('drawn-star', { fill: 'solid', join: 'miter' }),
      graphic('drawn-hole', { fill: 'solid', stroke: 'none' }),
      graphic('drawn-open', { fill: 'solid', width: '0.3cm', cap: 'round', join: 'round' }),
      graphic('drawn-zigzag', { width: '0.25cm', cap: 'square', join: 'bevel' }),
      graphic('drawn-arc', { fill: 'solid', width: '0.3cm', cap: 'round' }),
      graphic('drawn-pie', { fill: 'solid', join: 'miter' }),
      graphic('drawn-filled', { fill: 'solid' }),
      graphic('drawn-gradient', { fill: 'gradient', stroke: 'none', gradient: 'drawn-gradient' }),
      graphic('drawn-dashed', {
        stroke: 'dash',
        width: '0.1cm',
        join: 'miter',
        dash: 'drawn-absolute',
      }),
      graphic('drawn-comb', { width: '0.2cm', join: 'miter' }),
      graphic('drawn-dashed-ellipse', { stroke: 'dash', width: '0.15cm', dash: 'drawn-mixed' }),
      graphic('drawn-round-cap', { width: '0.4cm', cap: 'round' }),
      graphic('drawn-square-cap', { width: '0.4cm', cap: 'square' }),
      graphic('drawn-mixed', { stroke: 'dash', width: '0.15cm', dash: 'drawn-mixed' }),
      graphic('drawn-absolute', { stroke: 'dash', width: '0.1cm', dash: 'drawn-absolute' }),
      graphic('drawn-round', { stroke: 'dash', width: '0.2cm', cap: 'round', dash: 'drawn-round' }),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 1 + (i % 5) * 6.5, y: 1.2 + Math.floor(i / 5) * 6 });
  const box = (i: number, w = 5.5, h = 4.5) =>
    `svg:x="${cell(i).x}cm" svg:y="${cell(i).y}cm" svg:width="${w}cm" svg:height="${h}cm"`;
  const named = (i: number, style: string) =>
    `draw:name="drawn ${i + 1}" draw:style-name="${style}" xml:id="sldrawn-${i + 1}" draw:id="sldrawn-${i + 1}"`;
  const star = Array.from({ length: 10 }, (_, k) => {
    const r = k % 2 ? 180 : 500;
    const a = (k * Math.PI) / 5 - Math.PI / 2;
    return `${Math.round(500 + r * Math.cos(a))},${Math.round(500 + r * Math.sin(a))}`;
  }).join(' ');
  const shapes = [
    `<draw:polygon ${named(0, 'drawn-star')} ${box(0)} svg:viewBox="0 0 1000 1000" draw:points="${star}"/>`,
    `<draw:path ${named(1, 'drawn-hole')} ${box(1)} svg:viewBox="0 0 1000 800" svg:d="M100 0h800c55 0 100 45 100 100v600c0 55-45 100-100 100H100C45 800 0 755 0 700V100C0 45 45 0 100 0zM500 200C390 200 300 290 300 400s90 200 200 200 200-90 200-200-90-200-200-200z"/>`,
    `<draw:path ${named(2, 'drawn-open')} ${box(2)} svg:viewBox="0 0 1000 1000" svg:d="M50 900C200 50 800 50 950 900"/>`,
    `<draw:polyline ${named(3, 'drawn-zigzag')} ${box(3)} svg:viewBox="0 0 1000 1000" draw:points="0,900 250,100 500,900 750,100 1000,900"/>`,
    `<draw:ellipse ${named(4, 'drawn-arc')} ${box(4)} draw:kind="arc" draw:start-angle="30" draw:end-angle="250"/>`,
    `<draw:ellipse ${named(5, 'drawn-pie')} ${box(5)} draw:kind="section" draw:start-angle="45" draw:end-angle="315"/>`,
    `<draw:ellipse ${named(6, 'drawn-filled')} ${box(6)} draw:kind="cut" draw:start-angle="200" draw:end-angle="20"/>`,
    `<draw:ellipse ${named(7, 'drawn-filled')} ${box(7)}/>`,
    `<draw:polygon ${named(8, 'drawn-gradient')} ${box(8)} svg:viewBox="0 0 1000 1000" draw:points="0,1000 500,0 1000,1000 500,700"/>`,
    `<draw:polygon ${named(9, 'drawn-star')} svg:width="5cm" svg:height="3cm" draw:transform="rotate (${(-25 * Math.PI) / 180}) translate (${cell(9).x + 0.5}cm ${cell(9).y + 0.5}cm)" svg:viewBox="0 0 1000 1000" draw:points="0,0 1000,200 700,1000 100,700"/>`,
    `<draw:polygon ${named(10, 'drawn-dashed')} ${box(10)} svg:viewBox="0 0 1000 1000" draw:points="0,0 1000,0 600,1000 0,600"/>`,
    `<draw:line ${named(11, 'drawn-round-cap')} svg:x1="${cell(11).x + 0.5}cm" svg:y1="${cell(11).y + 0.5}cm" svg:x2="${cell(11).x + 5}cm" svg:y2="${cell(11).y + 1.5}cm"/>`,
    `<draw:line ${named(12, 'drawn-square-cap')} svg:x1="${cell(11).x + 0.5}cm" svg:y1="${cell(11).y + 3.5}cm" svg:x2="${cell(11).x + 5}cm" svg:y2="${cell(11).y + 2.5}cm"/>`,
    `<draw:line ${named(13, 'drawn-mixed')} svg:x1="${cell(0).x}cm" svg:y1="18.5cm" svg:x2="${cell(1).x + 5.5}cm" svg:y2="18.5cm"/>`,
    `<draw:line ${named(14, 'drawn-absolute')} svg:x1="${cell(2).x}cm" svg:y1="18.8cm" svg:x2="${cell(2).x + 5.5}cm" svg:y2="18.2cm"/>`,
    `<draw:line ${named(15, 'drawn-round')} svg:x1="${cell(3).x}cm" svg:y1="18.2cm" svg:x2="${cell(3).x + 5.5}cm" svg:y2="18.8cm"/>`,
    `<draw:ellipse ${named(17, 'drawn-dashed-ellipse')} ${box(13)}/>`,
    // Tips of 22°, 26°, 30°, 34° and 40°: LibreOffice bevels the first two, mitres the rest.
    `<draw:polyline ${named(16, 'drawn-comb')} ${box(12, 6)} svg:viewBox="0 0 600 450" draw:points="5,300 43.9,100 82.8,300 92.8,300 138.9,100 185.1,300 195.1,300 248.7,100 302.3,300 312.3,300 373.4,100 434.6,300 444.6,300 517.4,100 590.2,300"/>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="drawn" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * A slide of custom shapes drawn from their own geometry (`enhanced-geometry.ts` in the odp
 * package): arcs (B/W, T/U, X/Y, G), a quadratic curve, stretch points, parts with their own area
 * and line (F/S), equations over a modifier, mirrored and turned, a viewBox of its own. Appended
 * last.
 */
function customSlide(document: OdpDocument) {
  document.addStyles(
    '<style:style style:name="custom-shape" style:family="graphic"><style:graphic-properties draw:stroke="solid" svg:stroke-width="0.1cm" svg:stroke-color="#1e3a8a" draw:fill="solid" draw:fill-color="#f59e0b" draw:shadow="hidden" draw:textarea-vertical-align="middle"/></style:style>',
  );
  // Automatic text colour (`settleAutoColor`): black over the light slide, white over a dark fill.
  document.addStyles(
    '<style:style style:name="custom-auto-none" style:family="graphic" style:parent-style-name="custom-shape"><style:graphic-properties draw:fill="none" draw:auto-grow-height="false"/><style:text-properties style:use-window-font-color="true"/></style:style>',
  );
  document.addStyles(
    '<style:style style:name="custom-auto-dark" style:family="graphic" style:parent-style-name="custom-shape"><style:graphic-properties draw:fill-color="#1e3a8a" draw:auto-grow-height="false"/><style:text-properties style:use-window-font-color="true"/></style:style>',
  );
  const cell = (i: number) => ({ x: 1 + (i % 5) * 6.5, y: 1.2 + Math.floor(i / 5) * 6 });
  const shapes: {
    path: string;
    ooo?: string;
    w?: number;
    h?: number;
    viewBox?: string;
    extra?: string;
    equations?: Record<string, string>;
    turn?: number;
    style?: string;
    text?: string;
    /** Its cell's corner (cm) when not its own. */
    at?: { x: number; y: number };
  }[] = [
    // B then W: a half ring.
    {
      path: 'B 0 0 21600 21600 21600 10800 0 10800 W 5400 5400 16200 16200 0 10800 21600 10800 Z N',
    },
    // T: a pie from its centre, U: a whole ellipse of its own.
    { path: 'M 10800 10800 T 10800 10800 10800 10800 30 300 Z N U 17000 4000 3000 3000 0 360 Z N' },
    // X and Y: quarter ellipses turning in turn.
    {
      path: 'M 0 10800 Y 10800 0 X 21600 10800 Y 10800 21600 X 0 10800 Z N M 5000 10800 L 16600 10800 F N',
    },
    // Q: two quadratic curves.
    { path: 'M 0 21600 Q 5400 0 10800 10800 16200 21600 21600 0 L 21600 21600 Z N' },
    // G: an arc by its radii and angles (`drawooo:enhanced-path` only).
    {
      path: 'M 0 10800 L 21600 10800 Z N',
      ooo: 'M 0 10800 G 10800 10800 180 180 L 10800 21600 Z N',
    },
    // Stretch points: its rounded corners kept round on a wide box.
    {
      path: 'M 3600 0 L 18000 0 X 21600 3600 L 21600 18000 Y 18000 21600 L 3600 21600 X 0 18000 L 0 3600 Y 3600 0 Z N',
      h: 2,
      extra: 'draw:path-stretchpoint-x="10800" draw:path-stretchpoint-y="10800"',
    },
    // Parts with their own area and line: a box, a stroke only (F), an area only (S).
    {
      path: 'M 0 0 L 21600 0 21600 21600 0 21600 Z N M 3000 3000 L 18600 18600 F N M 18600 3000 L 10800 12000 3000 3000 Z S N',
    },
    // Equations over a modifier: a trapezoid, one corner by sin, sqrt, atan2, if, min, max, abs.
    {
      path: 'M ?f0 0 L ?f1 0 21600 ?f2 21600 21600 0 21600 Z N',
      extra: 'draw:modifiers="5400"',
      equations: {
        f0: '$0',
        f1: '21600-$0',
        f2: 'min(21600,max(0,if(?f0-10000,0,sqrt(?f0*?f0)+sin(pi/6)*abs(-4000)+atan2(1,1)*1000)))',
      },
    },
    // Mirrored left to right.
    { path: 'M 0 0 L 21600 21600 0 21600 Z N', extra: 'draw:mirror-horizontal="true"' },
    // Mirrored upside down and turned.
    {
      path: 'M 0 0 L 21600 10800 0 21600 L 5400 10800 Z N',
      extra: 'draw:mirror-vertical="true"',
      turn: 30,
    },
    // A viewBox of its own, an arc (A) closing a half ellipse, V back the other way.
    {
      path: 'M 0 1000 A 0 0 2000 2000 0 1000 2000 1000 Z N M 500 1000 V 500 500 1500 1500 500 1000 1500 1000 F N',
      viewBox: '0 0 2000 1000',
      h: 2.5,
    },
    // `left`/`right`/`bottom` in a path, `logwidth` in an equation.
    {
      path: 'M left top L right ?f0 right bottom ?f1 bottom Z N',
      equations: { f0: 'logheight/logheight*5400', f1: 'width/4' },
    },
    // Automatic text colour, typed live: black on none, white on a dark area.
    {
      path: 'M 0 0 L 21600 0 21600 21600 0 21600 Z N',
      h: 2,
      style: 'custom-auto-none',
      text: 'Auto',
    },
    {
      path: 'M 0 0 L 21600 0 21600 21600 0 21600 Z N',
      h: 2,
      style: 'custom-auto-dark',
      text: 'Auto',
    },
    // Not typed live (a field): LibreOffice's picture, drawn alone on white and on black – its
    // automatic colour still as over the slide (`settleAutoColor`).
    {
      path: 'M 0 0 L 21600 0 21600 21600 0 21600 Z N',
      h: 2,
      style: 'custom-auto-none',
      text: 'Auto <text:author-name>A</text:author-name>',
    },
    // Mirrored both ways and turned: as turned (LibreOffice mirrors after turning), under the
    // last row.
    {
      path: 'M 0 0 L 21600 10800 0 21600 L 5400 10800 Z N',
      extra: 'draw:mirror-horizontal="true" draw:mirror-vertical="true"',
      turn: 30,
      w: 2.4,
      h: 1.4,
      at: { x: 20.5, y: 14.5 },
    },
  ];
  const nodes = shapes.map((shape, i) => {
    const [w, h] = [shape.w ?? 5.5, shape.h ?? 4.5];
    const { x, y } = shape.at ?? cell(i);
    const place = shape.turn
      ? `draw:transform="rotate (${(shape.turn * Math.PI) / 180}) translate (${x + 0.5}cm ${y + 3}cm)"`
      : `svg:x="${x}cm" svg:y="${y}cm"`;
    const equations = Object.entries(shape.equations ?? {})
      .map(([name, formula]) => `<draw:equation draw:name="${name}" draw:formula="${formula}"/>`)
      .join('');
    return `<draw:custom-shape draw:name="custom ${i + 1}" draw:style-name="${shape.style ?? 'custom-shape'}" svg:width="${w}cm" svg:height="${h}cm" ${place} xml:id="slcustom-${i + 1}" draw:id="slcustom-${i + 1}">${shape.text ? `<text:p>${shape.text}</text:p>` : ''}<draw:enhanced-geometry svg:viewBox="${shape.viewBox ?? '0 0 21600 21600'}" draw:type="non-primitive" draw:enhanced-path="${shape.path}"${shape.ooo ? ` drawooo:enhanced-path="${shape.ooo}"` : ''} ${shape.extra ?? ''}>${equations}</draw:enhanced-geometry></draw:custom-shape>`;
  });
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="custom" draw:master-page-name="Title_20_and_20_Content">${nodes.join('')}</draw:page>`,
  );
}

/**
 * A slide of wrapped texts in boxes anchored left, centred or right (`LiveElement.anchored`):
 * LibreOffice lays each out as one block as wide as its longest wrapped line, put by the anchor,
 * its lines aligned within it. Appended last.
 */
function anchoredSlide(document: OdpDocument) {
  const graphic = (name: string, h: string, fill = 'none', stroke = 'none') =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="${stroke}" svg:stroke-width="0.05cm" svg:stroke-color="#1e3a8a" draw:fill="${fill}" draw:fill-color="#dbeafe" draw:textarea-horizontal-align="${h}" draw:textarea-vertical-align="top" draw:auto-grow-height="false" fo:min-height="0cm" fo:padding-top="0.1cm" fo:padding-bottom="0.1cm" fo:padding-left="0.2cm" fo:padding-right="0.2cm" fo:wrap-option="wrap"/></style:style>`;
  document.addStyles(
    [
      graphic('anchored-left', 'left'),
      graphic('anchored-center', 'center'),
      graphic('anchored-right', 'right'),
      graphic('anchored-right-filled', 'right', 'solid', 'solid'),
      ...['left', 'center', 'right'].map(
        (align) =>
          `<style:style style:name="anchored-${align}-p" style:family="paragraph"><style:paragraph-properties fo:text-align="${align}"/><style:text-properties fo:font-family="Arial" fo:font-size="20pt" fo:color="#1f2937"/></style:style>`,
      ),
    ].join(''),
  );
  const LONG = 'Lines wrapped in a box not as wide';
  const cells: { style: string; paragraphs: [string, string][]; frame?: boolean }[] = [
    { style: 'anchored-right', paragraphs: [['center', LONG]] },
    { style: 'anchored-right', paragraphs: [['left', LONG]] },
    { style: 'anchored-center', paragraphs: [['left', LONG]] },
    { style: 'anchored-left', paragraphs: [['right', LONG]] },
    {
      style: 'anchored-center',
      paragraphs: [
        ['center', LONG],
        ['right', 'Short'],
      ],
    },
    { style: 'anchored-right-filled', paragraphs: [['center', LONG]] },
    { style: 'anchored-right', paragraphs: [['left', 'Short']] },
    { style: 'anchored-center', paragraphs: [['left', LONG]], frame: true },
  ];
  const rect =
    '<draw:enhanced-geometry draw:text-areas="0 0 ?f3 ?f2" svg:viewBox="0 0 0 0" draw:type="ooxml-rect" draw:enhanced-path="M 0 0 L ?f3 0 ?f3 ?f2 0 ?f2 Z N"><draw:equation draw:name="f0" draw:formula="logwidth/2"/><draw:equation draw:name="f1" draw:formula="logheight/2"/><draw:equation draw:name="f2" draw:formula="logheight"/><draw:equation draw:name="f3" draw:formula="logwidth"/></draw:enhanced-geometry>';
  const nodes = cells.map((cell, i) => {
    const [x, y] = [1.5 + (i % 4) * 8, 2 + Math.floor(i / 4) * 7];
    const common = `draw:name="anchored ${i + 1}" draw:style-name="${cell.style}" svg:width="7cm" svg:height="5cm" svg:x="${x}cm" svg:y="${y}cm" xml:id="slanchored-${i + 1}" draw:id="slanchored-${i + 1}"`;
    const body = cell.paragraphs
      .map(([align, line]) => `<text:p text:style-name="anchored-${align}-p">${line}</text:p>`)
      .join('');
    return cell.frame
      ? `<draw:frame ${common}><draw:text-box>${body}</draw:text-box></draw:frame>`
      : `<draw:custom-shape ${common}>${body}${rect}</draw:custom-shape>`;
  });
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="anchored" draw:master-page-name="Title_20_and_20_Content">${nodes.join('')}</draw:page>`,
  );
}

/**
 * A slide of shapes casting shadows as files hold them (sharp and blurred, see-through, under a
 * line, a gradient, turned, with text in a filled box and letters of an unfilled one), drawn by
 * the browser (`shadowFilter`). Appended last.
 */
function effectsSlide(document: OdpDocument) {
  const graphic = (
    name: string,
    {
      fill = 'solid',
      stroke = 'none',
      x = '0.2cm',
      y = '0.2cm',
      blur,
      color = '#000000',
      opacity = '100%',
      fillOpacity,
      gradient,
    }: Partial<
      Record<
        'fill' | 'stroke' | 'x' | 'y' | 'blur' | 'color' | 'opacity' | 'fillOpacity' | 'gradient',
        string
      >
    > = {},
  ) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="${stroke}" svg:stroke-width="0.1cm" svg:stroke-color="#111111" draw:fill="${fill}" draw:fill-color="#f59e0b"${gradient ? ` draw:fill-gradient-name="${gradient}"` : ''}${fillOpacity ? ` draw:opacity="${fillOpacity}"` : ''} draw:shadow="visible" draw:shadow-offset-x="${x}" draw:shadow-offset-y="${y}" draw:shadow-color="${color}" draw:shadow-opacity="${opacity}"${blur ? ` loext:shadow-blur="${blur}"` : ''} draw:auto-grow-height="false" draw:textarea-vertical-align="middle" fo:padding-top="0.1cm" fo:padding-bottom="0.1cm" fo:padding-left="0.2cm" fo:padding-right="0.2cm"/></style:style>`;
  document.addStyles(
    [
      '<draw:gradient draw:name="shadow-gradient" draw:style="linear" draw:start-color="#1d4ed8" draw:end-color="#f472b6" draw:start-intensity="100%" draw:end-intensity="100%" draw:angle="30deg" draw:border="0%"/>',
      graphic('shadow-sharp', { color: '#808080' }),
      graphic('shadow-lined', { stroke: 'solid', blur: '0.3cm', opacity: '50%' }),
      graphic('shadow-soft', {
        blur: '0.42cm',
        opacity: '38%',
        color: '#0d2226',
        x: '0.04cm',
        y: '0.14cm',
      }),
      graphic('shadow-gradient', {
        fill: 'gradient',
        gradient: 'shadow-gradient',
        blur: '0.28cm',
        opacity: '28%',
        color: '#3a2610',
        x: '0.05cm',
        y: '0.1cm',
      }),
      graphic('shadow-turned', { x: '0.3cm', y: '0.3cm', opacity: '60%' }),
      graphic('shadow-polygon', { blur: '0.14cm', opacity: '50%' }),
      graphic('shadow-text', { opacity: '20%', x: '0.203cm', y: '0.203cm' }),
      graphic('shadow-letters', {
        fill: 'none',
        blur: '0.05cm',
        opacity: '50%',
        x: '0.1cm',
        y: '0.1cm',
      }),
      graphic('shadow-see-through', { fillOpacity: '50%', opacity: '50%' }),
      graphic('shadow-material', { x: '0cm', y: '0.1cm', blur: '1cm', opacity: '30%' }),
      graphic('shadow-brutal', { stroke: 'solid', x: '0.3cm', y: '0.3cm', color: '#111111' }),
      graphic('shadow-path', { opacity: '20%', x: '0.2cm', y: '0.2cm' }),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 1 + (i % 5) * 6.5, y: 1.2 + Math.floor(i / 5) * 6 });
  const box = (i: number, w = 5, h = 4) =>
    `svg:x="${cell(i).x}cm" svg:y="${cell(i).y}cm" svg:width="${w}cm" svg:height="${h}cm"`;
  const named = (i: number, style: string) =>
    `draw:name="effect ${i + 1}" draw:style-name="${style}" xml:id="sleffect-${i + 1}" draw:id="sleffect-${i + 1}"`;
  const rectangle = '<draw:enhanced-geometry draw:type="rectangle" svg:viewBox="0 0 21600 21600"/>';
  const shapes = [
    `<draw:custom-shape ${named(0, 'shadow-sharp')} ${box(0)}>${rectangle}</draw:custom-shape>`,
    `<draw:custom-shape ${named(1, 'shadow-lined')} ${box(1)}>${rectangle}</draw:custom-shape>`,
    `<draw:ellipse ${named(2, 'shadow-soft')} ${box(2)}/>`,
    `<draw:rect ${named(3, 'shadow-gradient')} ${box(3)} draw:corner-radius="0.6cm"/>`,
    `<draw:custom-shape ${named(4, 'shadow-turned')} svg:width="4cm" svg:height="2.5cm" draw:transform="rotate (${(-20 * Math.PI) / 180}) translate (${cell(4).x + 0.5}cm ${cell(4).y + 0.5}cm)">${rectangle}</draw:custom-shape>`,
    `<draw:polygon ${named(5, 'shadow-polygon')} ${box(5)} svg:viewBox="0 0 1000 1000" draw:points="0,1000 500,0 1000,1000 500,700"/>`,
    `<draw:custom-shape ${named(6, 'shadow-text')} ${box(6)}><text:p>Schatten</text:p>${rectangle}</draw:custom-shape>`,
    `<draw:frame ${named(7, 'shadow-letters')} ${box(7)}><draw:text-box><text:p>Buchstaben</text:p></draw:text-box></draw:frame>`,
    `<draw:custom-shape ${named(8, 'shadow-see-through')} ${box(8)}>${rectangle}</draw:custom-shape>`,
    `<draw:custom-shape ${named(9, 'shadow-material')} ${box(9)}>${rectangle}</draw:custom-shape>`,
    `<draw:custom-shape ${named(10, 'shadow-brutal')} ${box(10)}>${rectangle}</draw:custom-shape>`,
    `<draw:path ${named(11, 'shadow-path')} ${box(11)} svg:viewBox="0 0 1000 800" svg:d="M100 0h800c55 0 100 45 100 100v600c0 55-45 100-100 100H100C45 800 0 755 0 700V100C0 45 45 0 100 0z"/>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="effects" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * `fn` with a `document` that makes canvases (`@napi-rs/canvas`): a gradient out from a centre is
 * painted as the editor paints it (`gradientBackground`), not CSS's near guess.
 */
function withCanvas<T>(fn: () => T): T {
  const global = globalThis as { document?: unknown };
  const before = global.document;
  global.document = { createElement: () => createCanvas(1, 1) };
  try {
    return fn();
  } finally {
    global.document = before;
  }
}

/**
 * Shapes filled with a picture of the file's (`paint.fillPicture`): tiled from LibreOffice's
 * default reference point and from others, moved by a share of a tile, tiny tiles (Grey Elegant's
 * dots) under a shadow, stretched over a polygon, a path and a rounded box.
 */
function pictureFillSlide(document: OdpDocument) {
  const picture = testPicture('image/png');
  const href = document.addPicture(picture.bytes, picture.mediaType);
  const tiled = (
    name: string,
    {
      w = '1.3cm',
      h = '0.9cm',
      at,
      x,
      y,
      repeat = 'repeat',
      extra = '',
    }: Partial<Record<'w' | 'h' | 'at' | 'x' | 'y' | 'repeat' | 'extra', string>> = {},
  ) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties${extra.includes('draw:stroke=') ? '' : ' draw:stroke="none"'} draw:fill="bitmap" draw:fill-image-name="sl-fill-picture" draw:fill-image-width="${w}" draw:fill-image-height="${h}" style:repeat="${repeat}"${at ? ` draw:fill-image-ref-point="${at}"` : ''}${x ? ` draw:fill-image-ref-point-x="${x}"` : ''}${y ? ` draw:fill-image-ref-point-y="${y}"` : ''}${extra}/></style:style>`;
  const shadow =
    ' draw:shadow="visible" draw:shadow-offset-x="0.203cm" draw:shadow-offset-y="0.203cm" draw:shadow-opacity="65%"';
  document.addStyles(
    [
      `<draw:fill-image draw:name="sl-fill-picture" xlink:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`,
      tiled('fill-tiled'),
      tiled('fill-top-left', { at: 'top-left' }),
      tiled('fill-moved', { at: 'bottom-right', x: '30%', y: '60%' }),
      tiled('fill-dots', { w: '0.211cm', h: '0.211cm', extra: shadow }),
      tiled('fill-stretched', { repeat: 'stretch', w: '11.373cm', h: '11.373cm' }),
      tiled('fill-lined', {
        repeat: 'stretch',
        extra: ' draw:stroke="solid" svg:stroke-width="0.1cm" svg:stroke-color="#111111"',
      }),
      tiled('fill-wide', { w: '2.4cm', h: '1.8cm', at: 'right' }),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 1 + (i % 5) * 6.5, y: 1.2 + Math.floor(i / 5) * 6 });
  const box = (i: number, w = 5.3, h = 4.1) =>
    `svg:x="${cell(i).x}cm" svg:y="${cell(i).y}cm" svg:width="${w}cm" svg:height="${h}cm"`;
  const named = (i: number, style: string) =>
    `draw:name="fill ${i + 1}" draw:style-name="${style}" xml:id="slfill-${i + 1}" draw:id="slfill-${i + 1}"`;
  const geometry = (type: string) =>
    `<draw:enhanced-geometry draw:type="${type}" svg:viewBox="0 0 21600 21600"/>`;
  const shapes = [
    `<draw:custom-shape ${named(0, 'fill-tiled')} ${box(0)}>${geometry('rectangle')}</draw:custom-shape>`,
    `<draw:custom-shape ${named(1, 'fill-top-left')} ${box(1)}>${geometry('rectangle')}</draw:custom-shape>`,
    `<draw:custom-shape ${named(2, 'fill-moved')} ${box(2)}>${geometry('ellipse')}</draw:custom-shape>`,
    `<draw:custom-shape ${named(3, 'fill-dots')} ${box(3, 3, 3)}>${geometry('ellipse')}</draw:custom-shape>`,
    `<draw:custom-shape ${named(4, 'fill-dots')} ${box(4, 0.508, 0.508)}>${geometry('ellipse')}</draw:custom-shape>`,
    `<draw:polygon ${named(5, 'fill-stretched')} ${box(5)} svg:viewBox="0 0 1000 1000" draw:points="0,1000 500,0 1000,1000 500,700"/>`,
    `<draw:path ${named(6, 'fill-lined')} ${box(6)} svg:viewBox="0 0 1000 800" svg:d="M100 0h800c55 0 100 45 100 100v600c0 55-45 100-100 100H100C45 800 0 755 0 700V100C0 45 45 0 100 0z"/>`,
    `<draw:rect ${named(7, 'fill-wide')} ${box(7)} draw:corner-radius="0.8cm"/>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="picture fills" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/** A slide of lines with the file's own ends (`ElementPaint.markers`), on lines, polylines and curves. */
function markersSlide(document: OdpDocument) {
  const circle =
    'M462 1118l-102-29-102-51-93-72-72-93-51-102-29-102-13-105 13-102 29-106 51-102 72-89 93-72 102-50 102-34 106-9 101 9 106 34 98 50 93 72 72 89 51 102 29 106 13 102-13 105-29 102-51 102-72 93-93 72-98 51-106 29-101 13z';
  const line = (
    name: string,
    {
      start,
      end,
      width = '0.06cm',
      size = '0.4cm',
      center = false,
      dash = false,
    }: {
      start?: string;
      end?: string;
      width?: string;
      size?: string;
      center?: boolean;
      dash?: boolean;
    },
  ) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="${dash ? 'dash' : 'solid'}"${dash ? ' draw:stroke-dash="marker-dash"' : ''} svg:stroke-width="${width}" svg:stroke-color="#1f2937" draw:fill="none"${start ? ` draw:marker-start="${start}" draw:marker-start-width="${size}" draw:marker-start-center="${center}"` : ''}${end ? ` draw:marker-end="${end}" draw:marker-end-width="${size}" draw:marker-end-center="${center}"` : ''}/></style:style>`;
  document.addStyles(
    [
      '<draw:marker draw:name="Arrowheads_20_2" draw:display-name="Arrowheads 2" svg:viewBox="0 0 20 20" svg:d="M0 20l10-20 10 20z"/>',
      `<draw:marker draw:name="Own_20_Circle" draw:display-name="Own Circle" svg:viewBox="0 0 1131 1131" svg:d="${circle}"/>`,
      '<draw:marker draw:name="Square_20_45" draw:display-name="Square 45" svg:viewBox="0 0 1131 1131" svg:d="M0 564l564 567 567-567-567-564z"/>',
      '<draw:stroke-dash draw:name="marker-dash" draw:style="rect" draw:dots1="1" draw:dots1-length="0.3cm" draw:distance="0.15cm"/>',
      line('mark-arrow', { end: 'Arrowheads_20_2' }),
      line('mark-circle', { start: 'Circle', end: 'Arrowheads_20_2', size: '0.35cm' }),
      line('mark-center', {
        start: 'Own_20_Circle',
        end: 'Square_20_45',
        center: true,
        size: '0.5cm',
      }),
      line('mark-wide', {
        start: 'Arrowheads_20_2',
        end: 'Arrowheads_20_2',
        width: '0.15cm',
        size: '0.6cm',
      }),
      line('mark-dash', { end: 'Arrowheads_20_2', dash: true }),
      line('mark-hair', { start: 'Circle', end: 'Arrowheads_20_2', width: '0cm', size: '0.3cm' }),
    ].join(''),
  );
  const named = (i: number, style: string) =>
    `draw:name="marker ${i + 1}" draw:style-name="${style}" xml:id="slmarker-${i + 1}" draw:id="slmarker-${i + 1}"`;
  const shapes = [
    `<draw:line ${named(0, 'mark-arrow')} svg:x1="1cm" svg:y1="1.5cm" svg:x2="8cm" svg:y2="1.5cm"/>`,
    `<draw:line ${named(1, 'mark-circle')} svg:x1="9cm" svg:y1="4cm" svg:x2="15cm" svg:y2="1.2cm"/>`,
    `<draw:line ${named(2, 'mark-center')} svg:x1="17cm" svg:y1="1.5cm" svg:x2="24cm" svg:y2="3.5cm"/>`,
    `<draw:line ${named(3, 'mark-wide')} svg:x1="26cm" svg:y1="4cm" svg:x2="32cm" svg:y2="1.2cm"/>`,
    `<draw:polyline ${named(4, 'mark-circle')} svg:x="1cm" svg:y="6cm" svg:width="7cm" svg:height="4cm" svg:viewBox="0 0 7000 4000" draw:points="0,4000 2500,0 4500,4000 7000,500"/>`,
    `<draw:polyline ${named(5, 'mark-center')} svg:x="9cm" svg:y="6cm" svg:width="7cm" svg:height="4cm" svg:viewBox="0 0 7000 4000" draw:points="0,0 0,4000 7000,4000"/>`,
    `<draw:path ${named(6, 'mark-arrow')} svg:x="17cm" svg:y="6cm" svg:width="7cm" svg:height="4cm" svg:viewBox="0 0 7000 4000" svg:d="M0 4000C2000 1500 5000 1500 7000 3000"/>`,
    `<draw:path ${named(7, 'mark-wide')} svg:x="26cm" svg:y="6cm" svg:width="6cm" svg:height="4cm" svg:viewBox="0 0 6000 4000" svg:d="M0 3000Q3000 1000 6000 3000"/>`,
    `<draw:line ${named(8, 'mark-dash')} svg:x1="1cm" svg:y1="13cm" svg:x2="12cm" svg:y2="13cm"/>`,
    `<draw:line ${named(9, 'mark-hair')} svg:x1="14cm" svg:y1="12cm" svg:x2="22cm" svg:y2="14cm"/>`,
    `<draw:polyline ${named(10, 'mark-arrow')} svg:x="24cm" svg:y="11.5cm" svg:width="8cm" svg:height="4cm" svg:viewBox="0 0 8000 4000" draw:points="0,0 4000,4000 8000,0"/>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="markers" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * `picture` filling a page of `page` (cm) with its part `focus`, as `bakeFills` draws it: 1600 px
 * along its longer side, a JPEG.
 */
async function bakedCrop(
  picture: ReturnType<typeof testPicture>,
  focus: { x: number; y: number; zoom: number },
  page: { width: number; height: number },
) {
  const scale = 1600 / Math.max(page.width, page.height);
  const [width, height] = [Math.round(page.width * scale), Math.round(page.height * scale)];
  const crop = coverCrop(picture.width / picture.height, width / height, focus);
  const source = await loadImage(Buffer.from(picture.bytes));
  const canvas = createCanvas(width, height);
  canvas
    .getContext('2d')
    .drawImage(
      source,
      crop.x * picture.width,
      crop.y * picture.height,
      crop.w * picture.width,
      crop.h * picture.height,
      0,
      0,
      width,
      height,
    );
  return {
    bytes: new Uint8Array(canvas.toBuffer('image/jpeg', 90)),
    mediaType: 'image/jpeg' as const,
    width,
    height,
  };
}

/** A small picture of colour blocks and a gradient, its edges sharp: a PNG or a JPEG. */
/**
 * Pictures with a fill behind them in their frame (`ElementPaint.behind`), see-through PNGs so it
 * shows: over one colour, over a colour at 60 % (`draw:opacity`, the picture stays opaque), over
 * a picture stretched over the frame at 60 % (as a converter writes picture placeholders), and an
 * opaque picture over a fill, mirrored.
 */
function behindSlide(document: OdpDocument) {
  const see = document.addPicture(seeThroughPicture(), 'image/png');
  const opaque = testPicture('image/png');
  const filler = document.addPicture(opaque.bytes, opaque.mediaType);
  const style = (name: string, fill: string) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" ${fill}/></style:style>`;
  document.addStyles(
    [
      `<draw:fill-image draw:name="sl-behind-picture" xlink:href="${filler}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`,
      style('behind-solid', 'draw:fill="solid" draw:fill-color="#c2410c"'),
      style('behind-faint', 'draw:fill="solid" draw:fill-color="#1d4ed8" draw:opacity="60%"'),
      style(
        'behind-picture',
        'draw:fill="bitmap" draw:fill-image-name="sl-behind-picture" style:repeat="stretch" draw:opacity="60%"',
      ),
      style(
        'behind-mirrored',
        'draw:fill="solid" draw:fill-color="#15803d" style:mirror="horizontal"',
      ),
    ].join(''),
  );
  const frame = (i: number, name: string, href: string, x: number, y: number) =>
    `<draw:frame draw:name="behind ${i}" draw:style-name="${name}" xml:id="slbehind-${i}" draw:id="slbehind-${i}" svg:x="${x}cm" svg:y="${y}cm" svg:width="9cm" svg:height="6.5cm"><draw:image xlink:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="behind" draw:master-page-name="Title_20_and_20_Content">${[
      frame(1, 'behind-solid', see, 1.5, 1.5),
      frame(2, 'behind-faint', see, 12, 1.5),
      frame(3, 'behind-picture', see, 1.5, 10),
      frame(4, 'behind-mirrored', filler, 12, 10),
    ].join('')}</draw:page>`,
  );
}

/** A PNG with see-through parts: a clear field, a half-clear band, an opaque disc. */
function seeThroughPicture(): Uint8Array {
  const canvas = createCanvas(300, 220);
  const g = canvas.getContext('2d');
  g.fillStyle = 'rgba(17, 24, 39, 0.5)';
  g.fillRect(0, 150, 300, 40);
  g.fillStyle = '#facc15';
  g.beginPath();
  g.arc(110, 90, 60, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111827';
  g.fillRect(200, 20, 80, 50);
  return new Uint8Array(canvas.toBuffer('image/png'));
}

function testPicture(type: 'image/png' | 'image/jpeg') {
  const [width, height] = [320, 240];
  const canvas = createCanvas(width, height);
  const g = canvas.getContext('2d');
  const gradient = g.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#0ea5e9');
  gradient.addColorStop(1, '#f97316');
  g.fillStyle = gradient;
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#111827';
  g.fillRect(20, 20, 120, 60);
  g.fillStyle = '#ffffff';
  g.fillRect(180, 140, 110, 70);
  const bytes = new Uint8Array(
    type === 'image/png' ? canvas.toBuffer('image/png') : canvas.toBuffer('image/jpeg', 90),
  );
  return { bytes, mediaType: type, width, height };
}

/**
 * A table drawn by the browser (`ElementPaint.table`): cells merged across columns and rows,
 * filled, with lines of their own per side, padding, every vertical alignment, and a row grown by
 * its text past its share of the frame.
 */
function tableSlide(document: OdpDocument) {
  const cell = (
    name: string,
    { fill, border, align = 'top' }: { fill?: string; border: string; align?: string },
  ) =>
    `<style:style style:name="${name}" style:family="table-cell"><style:graphic-properties draw:fill="${fill ? 'solid' : 'none'}"${fill ? ` draw:fill-color="${fill}"` : ''} draw:textarea-vertical-align="${align}" fo:padding-top="0.15cm" fo:padding-bottom="0.15cm" fo:padding-left="0.3cm" fo:padding-right="0.3cm"/><style:paragraph-properties ${border}/><style:text-properties fo:font-size="16pt" fo:color="#1f2937" style:font-name="Calibri"/></style:style>`;
  document.addStyles(
    [
      cell('sltab-head', {
        fill: '#1e3a8a',
        border: 'fo:border="0.5pt solid #1e3a8a"',
        align: 'middle',
      }).replace('#1f2937', '#ffffff'),
      // Every row the frame's quarter high – the last grows with its text.
      '<style:style style:name="sltab-row" style:family="table-row"><style:table-row-properties style:row-height="2cm"/></style:style>',
      cell('sltab-body', { border: 'fo:border-bottom="0.75pt solid #94a3b8"' }),
      cell('sltab-band', {
        fill: '#e0e7ff',
        border: 'fo:border-bottom="0.75pt solid #94a3b8"',
        align: 'bottom',
      }),
      cell('sltab-merged', {
        fill: '#fef3c7',
        border: 'fo:border="1.5pt solid #b45309"',
        align: 'middle',
      }),
    ].join(''),
  );
  const p = (text: string) => `<text:p>${text}</text:p>`;
  const td = (style: string, text: string, span = '') =>
    `<table:table-cell table:style-name="${style}"${span}>${p(text)}</table:table-cell>`;
  const covered = '<table:covered-table-cell/>';
  const rows = [
    [
      td('sltab-head', 'Region'),
      td('sltab-head', 'Q3'),
      td('sltab-head', 'Q4'),
      td('sltab-head', 'Notiz'),
    ],
    [
      td('sltab-body', 'Nord'),
      td('sltab-body', '12,4'),
      td('sltab-body', '13,8'),
      td('sltab-merged', 'Zusammengelegt über zwei Zeilen', ' table:number-rows-spanned="2"'),
    ],
    [td('sltab-band', 'Süd'), td('sltab-band', '4,7'), td('sltab-band', '4,9'), covered],
    [
      td('sltab-body', 'Eine Zeile, die mit ihrem Text höher wird als ihr Anteil am Rahmen'),
      td('sltab-merged', 'Über zwei Spalten', ' table:number-columns-spanned="2"'),
      covered,
      td('sltab-body', '+10 %'),
    ],
  ];
  const table = `<table:table><table:table-column/><table:table-column/><table:table-column/><table:table-column/>${rows
    .map((row) => `<table:table-row table:style-name="sltab-row">${row.join('')}</table:table-row>`)
    .join('')}</table:table>`;
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="table" draw:master-page-name="Title_20_and_20_Content"><draw:frame draw:name="Tabelle Probe" xml:id="sltable-1" draw:id="sltable-1" svg:x="2cm" svg:y="2cm" svg:width="26cm" svg:height="8cm">${table}</draw:frame></draw:page>`,
  );
}

/**
 * A slide of connectors glued to shapes, as LibreOffice lays them (`connectors.ts`): standard
 * with a bend, a curve between ellipses, dashed lines with heads at both ends, a straight one,
 * one from a glue point of the shape's own, one with its middle line moved, one end free, one
 * glued to nothing (its own path) and one to the best points of both shapes. Appended last; the
 * arrow head is `markersSlide`'s.
 */
function connectorsSlide(document: OdpDocument) {
  const style = (name: string, props: string) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties ${props}/></style:style>`;
  const ink = 'draw:stroke="solid" svg:stroke-color="#1f2937" draw:fill="none"';
  const head = (end: string, width: string) =>
    `draw:marker-${end}="Arrowheads_20_2" draw:marker-${end}-width="${width}"`;
  document.addStyles(
    [
      '<draw:stroke-dash draw:name="conn-dash" draw:style="rect" draw:dots1="1" draw:dots1-length="0.25cm" draw:distance="0.12cm"/>',
      style(
        'conn-box',
        'draw:stroke="solid" svg:stroke-width="0.03cm" svg:stroke-color="#2563eb" draw:fill="solid" draw:fill-color="#dbeafe"',
      ),
      style(
        'conn-thick',
        'draw:stroke="solid" svg:stroke-width="0.1cm" svg:stroke-color="#b45309" draw:fill="solid" draw:fill-color="#fef3c7"',
      ),
      style('conn-none', 'draw:stroke="none" draw:fill="solid" draw:fill-color="#d1fae5"'),
      style('conn-plain', `${ink} svg:stroke-width="0.05cm"`),
      style('conn-arrow', `${ink} svg:stroke-width="0.05cm" ${head('end', '0.3cm')}`),
      style(
        'conn-curve',
        `draw:stroke="solid" svg:stroke-color="#b45309" svg:stroke-width="0.08cm" draw:fill="none" ${head('end', '0.35cm')}`,
      ),
      style(
        'conn-dash',
        `draw:stroke="dash" draw:stroke-dash="conn-dash" svg:stroke-color="#2563eb" svg:stroke-width="0.04cm" draw:fill="none" ${head('start', '0.3cm')} ${head('end', '0.3cm')}`,
      ),
      style(
        'conn-wide',
        `${ink} svg:stroke-width="0.04cm" draw:start-line-spacing-horizontal="0.8cm" draw:start-line-spacing-vertical="0.8cm" draw:end-line-spacing-horizontal="0.2cm" draw:end-line-spacing-vertical="0.2cm"`,
      ),
    ].join(''),
  );
  const id = (name: string) =>
    `draw:name="${name}" xml:id="slconn-${name}" draw:id="slconn-${name}"`;
  const at = (x: number, y: number, w: number, h: number) =>
    `svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm"`;
  const glue = (y: string) =>
    `<draw:glue-point draw:id="4" svg:x="0.75cm" svg:y="${y}" draw:escape-direction="up"/>`;
  const rectGeometry =
    '<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/>';
  const rect = (name: string, x: number, y: number, w = 3, h = 2, look = 'conn-box', inner = '') =>
    `<draw:custom-shape ${id(name)} draw:style-name="${look}" ${at(x, y, w, h)}>${rectGeometry}${inner}</draw:custom-shape>`;
  const ellipse = (name: string, x: number, y: number, look = 'conn-box') =>
    `<draw:custom-shape ${id(name)} draw:style-name="${look}" ${at(x, y, 3, 2)}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="ellipse" draw:glue-points="10800 0 3163 3163 0 10800 3163 18437 10800 21600 18437 18437 21600 10800 18437 3163" draw:enhanced-path="U 10800 10800 10800 10800 0 360 Z N"/></draw:custom-shape>`;
  const end = (side: string, [shape, point]: [string, number?]) =>
    ` draw:${side}-shape="slconn-${shape}"${point === undefined ? '' : ` draw:${side}-glue-point="${point}"`}`;
  const connector = (
    name: string,
    look: string,
    type: string,
    [x1, y1, x2, y2]: number[],
    start?: [string, number?],
    stop?: [string, number?],
    extra = '',
  ) =>
    `<draw:connector draw:name="${name}" xml:id="slconn-${name}" draw:style-name="${look}" draw:type="${type}" svg:x1="${x1}cm" svg:y1="${y1}cm" svg:x2="${x2}cm" svg:y2="${y2}cm"${start ? end('start', start) : ''}${stop ? end('end', stop) : ''}${extra}><text:p/></draw:connector>`;
  const shapes = [
    rect('a', 1, 1.2),
    `<draw:rect ${id('b')} draw:style-name="conn-box" ${at(6.5, 3.8, 3, 2)}/>`,
    connector('ab', 'conn-arrow', 'standard', [2.5, 3.2, 6.5, 4.8], ['a', 2], ['b', 3]),
    ellipse('c', 12, 1, 'conn-thick'),
    `<draw:ellipse ${id('d')} draw:style-name="conn-thick" ${at(18, 3.8, 3, 2)}/>`,
    connector('cd', 'conn-curve', 'curve', [15, 2, 18, 4.8], ['c'], ['d']),
    `<draw:frame ${id('e')} draw:style-name="conn-box" ${at(23, 1.2, 3.5, 1.6)}><draw:text-box><text:p/></draw:text-box></draw:frame>`,
    rect('f', 29.5, 3.8, 3.5, 1.6, 'conn-none'),
    connector('ef', 'conn-dash', 'lines', [26.5, 2, 29.5, 4.6], ['e', 1], ['f', 3]),
    rect('g', 1, 7.5),
    rect('h', 6.5, 8.5),
    connector('gh', 'conn-arrow', 'line', [4, 8.5, 6.5, 9.5], ['g', 1], ['h', 3]),
    rect('i', 12, 8, 3, 2, 'conn-box', glue('-1cm')),
    `<draw:rect ${id('i2')} draw:style-name="conn-box" ${at(12, 12.5, 3, 1)}>${glue('-0.5cm')}</draw:rect>`,
    rect('i3', 16, 12.5, 3, 1, 'conn-box', glue('-1cm')),
    ellipse('j', 18, 9.8),
    connector('ij', 'conn-plain', 'standard', [14.25, 8, 18, 10.8], ['i', 4], ['j', 3]),
    connector('i2j', 'conn-plain', 'standard', [0, 0, 0, 0], ['i2', 4], ['j', 2]),
    connector('i3j', 'conn-plain', 'standard', [0, 0, 0, 0], ['i3', 4], ['j', 2]),
    rect('k', 23, 7, 3, 2, 'conn-thick'),
    rect('l', 29.5, 10.5, 3, 2),
    connector(
      'kl',
      'conn-wide',
      'standard',
      [24.5, 9, 31, 10.5],
      ['k', 2],
      ['l', 0],
      ' draw:line-skew="0.6cm"',
    ),
    rect('m', 1, 13.5),
    connector('mfree', 'conn-arrow', 'standard', [4, 14.5, 9, 17.8], ['m', 1]),
    connector(
      'free',
      'conn-curve',
      'curve',
      [12, 14, 20, 17.5],
      undefined,
      undefined,
      ' svg:viewBox="0 0 8001 3501" svg:d="M12000 14000c4000 0 0 3500 8000 3500"',
    ),
    rect('n', 29.5, 13.2),
    ellipse('o', 23.5, 16),
    connector('no', 'conn-plain', 'standard', [29.5, 14.2, 26.5, 17], ['n'], ['o']),
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="connectors" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * Gradients as LibreOffice's files hold them (the editor writes none of these): a border, axial,
 * radial, ellipsoid, square and rectangular ones out of their centre, intensities, bands
 * (`draw:gradient-step-count`) and stops of their own – drawn by the browser (`gradientLayer`).
 */
function gradientsSlide(document: OdpDocument) {
  const gradient = (name: string, style: string, extra = '', stops = '') =>
    `<draw:gradient draw:name="${name}" draw:style="${style}" draw:start-color="#dc2626" draw:end-color="#1d4ed8"${extra.includes('start-intensity') ? '' : ' draw:start-intensity="100%"'}${extra.includes('end-intensity') ? '' : ' draw:end-intensity="100%"'} ${extra}>${stops}</draw:gradient>`;
  const graphic = (name: string, fillGradient: string, extra = '') =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="gradient" draw:fill-gradient-name="${fillGradient}" draw:shadow="hidden"${extra}/></style:style>`;
  const kinds: [string, string, string, string?][] = [
    ['gl-border', 'linear', 'draw:angle="30deg" draw:border="30%"'],
    ['gl-axial', 'axial', 'draw:angle="30deg" draw:border="30%"'],
    ['gl-radial', 'radial', 'draw:cx="30%" draw:cy="40%" draw:border="30%"'],
    [
      'gl-ellipsoid',
      'ellipsoid',
      'draw:cx="50%" draw:cy="50%" draw:angle="20deg" draw:border="25%"',
    ],
    ['gl-square', 'square', 'draw:cx="40%" draw:cy="50%" draw:angle="15deg" draw:border="20%"'],
    ['gl-rect', 'rectangular', 'draw:cx="50%" draw:cy="60%" draw:angle="0deg" draw:border="20%"'],
    [
      'gl-intensity',
      'linear',
      'draw:angle="0deg" draw:border="0%" draw:start-intensity="50%" draw:end-intensity="80%"',
    ],
    [
      'gl-radial-intensity',
      'radial',
      'draw:cx="50%" draw:cy="50%" draw:border="10%" draw:start-intensity="70%"',
    ],
    ['gl-steps3', 'linear', 'draw:angle="90deg" draw:border="0%"'],
    ['gl-steps8', 'axial', 'draw:angle="0deg" draw:border="0%"'],
    ['gl-piano', 'linear', 'draw:angle="270deg" draw:border="50%"'],
    [
      'gl-stops',
      'linear',
      'draw:angle="45deg" draw:border="20%"',
      '<loext:gradient-stop svg:offset="0" loext:color-type="rgb" loext:color-value="#dc2626"/><loext:gradient-stop svg:offset="0.5" loext:color-type="rgb" loext:color-value="#facc15"/><loext:gradient-stop svg:offset="1" loext:color-type="rgb" loext:color-value="#1d4ed8"/>',
    ],
  ];
  document.addStyles(
    [
      ...kinds.map(([name, style, extra, stops]) => gradient(name, style, extra, stops)),
      ...kinds.map(([name]) =>
        graphic(
          `${name}-g`,
          name,
          name === 'gl-steps3'
            ? ' draw:gradient-step-count="3"'
            : name === 'gl-steps8'
              ? ' draw:gradient-step-count="8"'
              : '',
        ),
      ),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 0.8 + (i % 4) * 8.2, y: 1 + Math.floor(i / 4) * 6 });
  const shapes = kinds.map(([name], i) => {
    const { x, y } = cell(i);
    const place = `svg:x="${x}cm" svg:y="${y}cm" svg:width="7.4cm" svg:height="${i % 2 ? 5.2 : 4.4}cm"`;
    return i % 3 === 2
      ? `<draw:custom-shape draw:style-name="${name}-g" ${place}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/></draw:custom-shape>`
      : `<draw:rect draw:style-name="${name}-g" ${place}/>`;
  });
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="gradients" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/** `draw:transform` and size of a box (cm) turned clockwise by `degrees` around its centre. */

/** `draw:transform` and size of a box (cm) turned clockwise by `degrees` around its centre. */
function turnedBox(x: number, y: number, w: number, h: number, degrees: number) {
  const phi = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(phi), Math.sin(phi)];
  const tx = x + w / 2 - (c * w) / 2 + (s * h) / 2;
  const ty = y + h / 2 - (s * w) / 2 - (c * h) / 2;
  return `svg:width="${w}cm" svg:height="${h}cm" draw:transform="rotate (${(-phi).toFixed(6)}) translate (${tx.toFixed(4)}cm ${ty.toFixed(4)}cm)"`;
}

/**
 * Turned shapes with a gradient or a picture fill, some casting a shadow: LibreOffice lays the
 * fill over the turned outline's upright bounds (`TurnedGradient`).
 */
function turnedSlide(document: OdpDocument) {
  const picture = testPicture('image/png');
  const href = document.addPicture(picture.bytes, picture.mediaType);
  const shadow = (x = '0.2cm', y = '0.2cm', opacity = '50%') =>
    ` draw:shadow="visible" draw:shadow-offset-x="${x}" draw:shadow-offset-y="${y}" draw:shadow-color="#000000" draw:shadow-opacity="${opacity}"`;
  const style = (name: string, props: string) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none"${props.includes('draw:shadow=') ? '' : ' draw:shadow="hidden"'} ${props}/></style:style>`;
  const grad = (gradient: string, extra = '') =>
    `draw:fill="gradient" draw:fill-gradient-name="${gradient}"${extra}`;
  document.addStyles(
    [
      '<draw:gradient draw:name="tg-linear" draw:style="linear" draw:start-color="#dc2626" draw:end-color="#1d4ed8" draw:start-intensity="100%" draw:end-intensity="100%" draw:angle="0deg" draw:border="0%"/>',
      '<draw:gradient draw:name="tg-angled" draw:style="linear" draw:start-color="#f59e0b" draw:end-color="#4f3626" draw:start-intensity="100%" draw:end-intensity="100%" draw:angle="40deg" draw:border="0%"/>',
      '<draw:gradient draw:name="tg-radial" draw:style="radial" draw:cx="30%" draw:cy="30%" draw:start-color="#1d4ed8" draw:end-color="#facc15" draw:start-intensity="100%" draw:end-intensity="100%" draw:border="0%"/>',
      `<draw:fill-image draw:name="tg-picture" xlink:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`,
      style('tg-ellipse', grad('tg-linear')),
      style('tg-ellipse-radial', grad('tg-radial')),
      style('tg-round', grad('tg-angled', shadow('0.1cm', '0.15cm', '45%'))),
      style('tg-box-shadow', grad('tg-linear', shadow())),
      style('tg-path', grad('tg-angled')),
      style('tg-ellipse-shadow', grad('tg-linear', shadow('0.15cm', '0.3cm'))),
      style(
        'tg-picture',
        `draw:fill="bitmap" draw:fill-image-name="tg-picture" draw:fill-image-width="0.6cm" draw:fill-image-height="0.6cm" style:repeat="repeat"${shadow('0.203cm', '0.203cm', '65%')}`,
      ),
      style(
        'tg-picture-stretch',
        `draw:fill="bitmap" draw:fill-image-name="tg-picture" style:repeat="stretch"${shadow('0.203cm', '0.203cm', '35%')}`,
      ),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 1.2 + (i % 4) * 8.2, y: 1.5 + Math.floor(i / 4) * 6 });
  const custom = (
    i: number,
    styleName: string,
    type: string,
    deg: number,
    w = 6,
    h = 3.6,
    extra = '',
  ) => {
    const { x, y } = cell(i);
    return `<draw:custom-shape draw:style-name="${styleName}" ${turnedBox(x, y, w, h, deg)}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="${type}"${extra}/></draw:custom-shape>`;
  };
  const shapes = [
    (() => {
      const { x, y } = cell(0);
      return `<draw:ellipse draw:style-name="tg-ellipse" ${turnedBox(x, y, 6, 3.4, 346)}/>`;
    })(),
    (() => {
      const { x, y } = cell(1);
      return `<draw:ellipse draw:style-name="tg-ellipse-radial" ${turnedBox(x, y, 6, 3.4, 30)}/>`;
    })(),
    (() => {
      const { x, y } = cell(2);
      return `<draw:rect draw:style-name="tg-round" draw:corner-radius="0.6cm" ${turnedBox(x, y, 6, 3.6, 332)}/>`;
    })(),
    (() => {
      const { x, y } = cell(3);
      return `<draw:rect draw:style-name="tg-box-shadow" ${turnedBox(x, y, 6, 3.6, 357)}/>`;
    })(),
    custom(4, 'tg-path', 'right-arrow', 40),
    custom(5, 'tg-ellipse-shadow', 'ellipse', 20),
    custom(6, 'tg-picture', 'ellipse', 270.07, 4, 2.4, ' draw:mirror-vertical="true"'),
    custom(7, 'tg-picture', 'puzzle', 90, 4, 3),
    custom(8, 'tg-picture-stretch', 'ellipse', 25, 5, 3),
    custom(9, 'tg-path', 'round-rectangle', 15, 6, 3.4),
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="turned fills" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * Hatches (`draw:hatch`): single, double, triple, fine, over the fill colour, on a turned shape,
 * moved by parts of a millimetre – drawn by the browser as LibreOffice's PDF export lays them
 * (`hatchPath`); one over the fill colour casting a shadow casts the outline's.
 */
function hatchSlide(document: OdpDocument) {
  const hatches: [string, string, string, number, number][] = [
    ['hz-0', 'single', '#111111', 0.2, 0],
    ['hz-45', 'single', '#1e3a8a', 0.15, 450],
    ['hz-60', 'single', '#5e5e5e', 0.09, 600],
    ['hz-double', 'double', '#6e6e6e', 0.15, 450],
    ['hz-triple', 'triple', '#b91c1c', 0.25, 300],
    ['hz-fine', 'single', '#3465a4', 0.02, 0],
    ['hz-solid', 'single', '#5f564b', 0.053, 0],
    ['hz-370', 'single', '#000000', 0.102, 370],
  ];
  const style = (name: string, hatch: string, attrs: Record<string, string> = {}) => {
    const all: Record<string, string> = {
      'draw:stroke': 'none',
      'draw:fill': 'hatch',
      'draw:fill-hatch-name': hatch,
      'draw:fill-color': '#f6d365',
      'draw:fill-hatch-solid': 'false',
      'draw:shadow': 'hidden',
      ...attrs,
    };
    const list = Object.entries(all)
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    return `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties ${list}/></style:style>`;
  };
  document.addStyles(
    [
      ...hatches.map(
        ([n, s, c, d, r]) =>
          `<draw:hatch draw:name="${n}" draw:style="${s}" draw:color="${c}" draw:distance="${d}cm" draw:rotation="${r}"/>`,
      ),
      style('hs-0', 'hz-0'),
      style('hs-45', 'hz-45'),
      style('hs-60', 'hz-60'),
      style('hs-double', 'hz-double'),
      style('hs-triple', 'hz-triple'),
      style('hs-fine', 'hz-fine'),
      style('hs-solid', 'hz-solid', { 'draw:fill-hatch-solid': 'true' }),
      style('hs-370', 'hz-370', {
        'draw:stroke': 'solid',
        'svg:stroke-width': '0.03cm',
        'svg:stroke-color': '#1b1a18',
      }),
      style('hs-shadow', 'hz-45', {
        'draw:fill-hatch-solid': 'true',
        'draw:shadow': 'visible',
        'draw:shadow-offset-x': '0.1cm',
        'draw:shadow-offset-y': '0.1cm',
        'draw:shadow-color': '#000000',
        'draw:shadow-opacity': '50%',
      }),
    ].join(''),
  );
  const cell = (i: number) => ({ x: 1.1 + (i % 4) * 8.2, y: 1.3 + Math.floor(i / 4) * 5.9 });
  const at = (i: number, dx = 0, dy = 0, w = 6.3, h = 4.1) =>
    `svg:x="${(cell(i).x + dx).toFixed(3)}cm" svg:y="${(cell(i).y + dy).toFixed(3)}cm" svg:width="${w}cm" svg:height="${h}cm"`;
  const shapes = [
    `<draw:rect draw:style-name="hs-0" ${at(0)}/>`,
    `<draw:rect draw:style-name="hs-0" ${at(1, 0.037, 0.071)}/>`,
    `<draw:rect draw:style-name="hs-45" ${at(2)}/>`,
    `<draw:ellipse draw:style-name="hs-60" ${at(3)}/>`,
    `<draw:rect draw:style-name="hs-double" ${at(4, 0.013, 0.029)}/>`,
    `<draw:rect draw:style-name="hs-triple" ${at(5)}/>`,
    `<draw:rect draw:style-name="hs-fine" ${at(6, 0, 0, 6.3, 2)}/>`,
    `<draw:polygon draw:style-name="hs-solid" ${at(7)} svg:viewBox="0 0 1000 1000" draw:points="0,1000 400,0 1000,300 800,1000"/>`,
    `<draw:custom-shape draw:style-name="hs-shadow" ${at(8)}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:mirror-vertical="true" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/></draw:custom-shape>`,
    `<draw:rect draw:style-name="hs-370" ${at(9)}/>`,
    `<draw:rect draw:style-name="hs-45" ${turnedBox(cell(10).x, cell(10).y, 6, 3.6, 30)}/>`,
    `<draw:rect draw:style-name="hs-double" ${at(11, 0.5, -0.4, 7, 5)}/>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="hatches" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * Colours see-through along a transparency gradient (`draw:opacity-name`): linear, radial,
 * ellipsoid, turned, mirrored – drawn by the browser as a gradient of the colour (`fadeLayer`);
 * beside `draw:opacity` below 100 % LibreOffice draws that alone, flat; an axial one stays
 * LibreOffice's.
 */
function fadeSlide(document: OdpDocument) {
  const op = (name: string, attrs: string, stops = '') =>
    `<draw:opacity draw:name="${name}" ${attrs}>${stops}</draw:opacity>`;
  const st = (name: string, attrs: string) =>
    `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:shadow="hidden" draw:fill="solid" ${attrs}/></style:style>`;
  document.addStyles(
    [
      op(
        'f-lin',
        'draw:style="linear" draw:angle="0deg" draw:start="0%" draw:end="100%" draw:border="0%"',
      ),
      op(
        'f-lin2',
        'draw:style="linear" draw:angle="0deg" draw:start="80%" draw:end="5%" draw:border="0%"',
      ),
      op(
        'f-45',
        'draw:style="linear" draw:angle="45deg" draw:start="100%" draw:end="0%" draw:border="20%"',
      ),
      op(
        'f-ax',
        // Without a unit, in a file of ODF 1.4: degrees, 900° (`unitAngles`).
        'draw:style="axial" draw:angle="900" draw:start="0%" draw:end="100%" draw:border="0%"',
      ),
      op(
        'f-rad',
        'draw:style="radial" draw:cx="50%" draw:cy="90%" draw:start="0%" draw:end="60%" draw:border="30%"',
        '<loext:opacity-stop svg:offset="0" svg:stop-opacity="0"/><loext:opacity-stop svg:offset="1" svg:stop-opacity="0.6"/>',
      ),
      op(
        'f-ell',
        'draw:style="ellipsoid" draw:cx="50%" draw:cy="85%" draw:start="20%" draw:end="90%" draw:angle="0" draw:border="25%"',
      ),
      st('fd-a', 'draw:fill-color="#000000" draw:opacity="22%" draw:opacity-name="f-lin"'),
      st('fd-b', 'draw:fill-color="#c9211e" draw:opacity-name="f-lin2"'),
      st('fd-c', 'draw:fill-color="#2a6099" draw:opacity-name="f-45"'),
      st('fd-d', 'draw:fill-color="#000000" draw:opacity-name="f-ax"'),
      st('fd-e', 'draw:fill-color="#ffbf00" draw:opacity-name="f-rad"'),
      st('fd-f', 'draw:fill-color="#2a6099" draw:opacity-name="f-ell"'),
      '<draw:gradient draw:name="g-45" draw:style="linear" draw:angle="45deg" draw:start-color="#c9211e" draw:end-color="#2a6099" draw:start-intensity="100%" draw:end-intensity="100%" draw:border="0%"/>',
      '<draw:gradient draw:name="g-el" draw:style="ellipsoid" draw:cx="30%" draw:cy="20%" draw:angle="0" draw:start-color="#c9211e" draw:end-color="#ffffff" draw:start-intensity="100%" draw:end-intensity="100%" draw:border="0%"/>',
      `<style:style style:name="fd-g" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:shadow="hidden" draw:fill="gradient" draw:fill-gradient-name="g-45"/></style:style>`,
      `<style:style style:name="fd-h" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:shadow="hidden" draw:fill="gradient" draw:fill-gradient-name="g-el"/></style:style>`,
    ].join(''),
  );
  const cs = (
    style: string,
    type: string,
    x: number,
    y: number,
    w: number,
    h: number,
    extra = '',
  ) =>
    `<draw:custom-shape draw:style-name="${style}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm" ${extra}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="${type}"/></draw:custom-shape>`;
  const shapes = [
    `<draw:rect draw:style-name="fd-a" svg:x="1cm" svg:y="1cm" svg:width="14cm" svg:height="1.5cm"/>`,
    `<draw:ellipse draw:style-name="fd-b" svg:x="17cm" svg:y="1cm" svg:width="8cm" svg:height="4cm"/>`,
    cs('fd-c', 'rectangle', 1, 4, 7, 5),
    cs('fd-d', 'round-rectangle', 9.5, 4, 6, 4),
    cs('fd-e', 'ellipse', 17, 6, 8, 5),
    cs('fd-f', 'rectangle', 1, 10.5, 9, 4),
    `<draw:rect draw:style-name="fd-c" svg:width="6cm" svg:height="3cm" draw:transform="rotate (0.5236) translate (11cm 12cm)"/>`,
    // Mirrored: LibreOffice lays a gradient or a transparency gradient as on the shape not
    // mirrored – each beside its copy not mirrored.
    ...['fd-c', 'fd-f', 'fd-g', 'fd-h'].flatMap((style, i) => {
      const mirror = i % 2 ? 'draw:mirror-vertical="true"' : 'draw:mirror-horizontal="true"';
      return [
        cs(style, 'rectangle', 27, 1 + i * 2.6, 2.8, 2.1).replace(
          'draw:type',
          `${mirror} draw:type`,
        ),
        cs(style, 'rectangle', 30.5, 1 + i * 2.6, 2.8, 2.1),
      ];
    }),
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="fades" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
  fadeOverSlide(document);
}

/**
 * Transparency gradients over what else fills a shape (`ElementPaint.fade`, a mask apart from
 * the fill's own geometry): a gradient, a picture, a square and a rectangular one turned, a line
 * (it stays opaque), shadows (faded with the area, the line's not), a box growing with its text
 * and the fill behind a see-through picture.
 */
function fadeOverSlide(document: OdpDocument) {
  const href = document.addPicture(testPicture('image/png').bytes, 'image/png');
  const see = document.addPicture(seeThroughPicture(), 'image/png');
  // No line and no shadow unless said.
  const style = (name: string, attrs: string) => {
    const plain = ['draw:stroke="none"', 'draw:shadow="hidden"'].filter(
      (fallback) => !attrs.includes(fallback.split('=')[0]!),
    );
    return `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties ${[...plain, attrs].join(' ')}/></style:style>`;
  };
  const shadow = (x: number, color: string, opacity: number, blur = 0) =>
    `draw:shadow="visible" draw:shadow-offset-x="${x}cm" draw:shadow-offset-y="${x}cm" draw:shadow-color="${color}" draw:shadow-opacity="${opacity}%" loext:shadow-blur="${blur}cm"`;
  document.addStyles(
    [
      '<draw:opacity draw:name="fo-lin" draw:style="linear" draw:angle="0deg" draw:start="0%" draw:end="100%" draw:border="0%"/>',
      '<draw:opacity draw:name="fo-lin90" draw:style="linear" draw:angle="90deg" draw:start="100%" draw:end="10%" draw:border="10%"/>',
      '<draw:opacity draw:name="fo-rad" draw:style="radial" draw:cx="30%" draw:cy="40%" draw:start="100%" draw:end="0%" draw:border="0%"/>',
      '<draw:opacity draw:name="fo-ax" draw:style="axial" draw:angle="30deg" draw:start="100%" draw:end="0%" draw:border="0%"/>',
      '<draw:opacity draw:name="fo-sq" draw:style="square" draw:cx="60%" draw:cy="40%" draw:angle="30deg" draw:start="0%" draw:end="100%" draw:border="10%"/>',
      '<draw:opacity draw:name="fo-rc" draw:style="rectangular" draw:cx="50%" draw:cy="50%" draw:angle="0deg" draw:start="0%" draw:end="100%" draw:border="0%"/>',
      '<draw:gradient draw:name="fo-g" draw:style="linear" draw:angle="90deg" draw:start-color="#c9211e" draw:end-color="#2a6099" draw:start-intensity="100%" draw:end-intensity="100%" draw:border="0%"/>',
      `<draw:fill-image draw:name="fo-picture" xlink:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`,
      style(
        'fo-a',
        'draw:fill="gradient" draw:fill-gradient-name="fo-g" draw:opacity-name="fo-rad"',
      ),
      style(
        'fo-b',
        'draw:fill="bitmap" draw:fill-image-name="fo-picture" style:repeat="stretch" draw:opacity-name="fo-lin90"',
      ),
      style('fo-c', 'draw:fill="solid" draw:fill-color="#2a6099" draw:opacity-name="fo-sq"'),
      style('fo-d', 'draw:fill="solid" draw:fill-color="#000000" draw:opacity-name="fo-rc"'),
      style(
        'fo-e',
        'draw:fill="solid" draw:fill-color="#2a6099" draw:opacity-name="fo-lin" draw:stroke="solid" svg:stroke-width="0.3cm" svg:stroke-color="#111111"',
      ),
      style(
        'fo-f',
        `draw:fill="solid" draw:fill-color="#c9211e" draw:opacity-name="fo-lin" ${shadow(0.4, '#000000', 100)}`,
      ),
      style(
        'fo-g',
        `draw:fill="solid" draw:fill-color="#ffbf00" draw:opacity-name="fo-rad" draw:stroke="solid" svg:stroke-width="0.15cm" svg:stroke-color="#111111" ${shadow(0.4, '#1d4ed8', 60, 0.2)}`,
      ),
      style(
        'fo-h',
        `draw:fill="gradient" draw:fill-gradient-name="fo-g" draw:opacity-name="fo-ax" ${shadow(0.3, '#000000', 100)}`,
      ),
      style(
        'fo-i',
        'draw:fill="solid" draw:fill-color="#ffbf00" draw:opacity-name="fo-lin90" draw:auto-grow-height="true" draw:textarea-vertical-align="top" fo:padding-top="0.2cm" fo:padding-left="0.2cm"',
      ),
      style('fo-j', 'draw:fill="solid" draw:fill-color="#c2410c" draw:opacity-name="fo-lin"'),
    ].join(''),
  );
  const rect = (name: string, x: number, y: number, w: number, h: number) =>
    `<draw:rect draw:style-name="${name}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm"/>`;
  const shapes = [
    rect('fo-a', 1, 1, 7, 4),
    rect('fo-b', 9, 1, 7, 4),
    rect('fo-c', 17, 1, 7, 4),
    rect('fo-d', 25, 1, 8, 4),
    rect('fo-e', 1.3, 6.3, 6.4, 3.4),
    rect('fo-f', 9, 6, 7, 3.4),
    `<draw:ellipse draw:style-name="fo-g" svg:x="17cm" svg:y="6cm" svg:width="7cm" svg:height="3.6cm"/>`,
    `<draw:rect draw:style-name="fo-c" svg:width="5cm" svg:height="3cm" draw:transform="rotate (0.5236) translate (26cm 7.5cm)"/>`,
    `<draw:custom-shape draw:style-name="fo-h" svg:x="1cm" svg:y="11.5cm" svg:width="7cm" svg:height="3.6cm"><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="round-rectangle"/></draw:custom-shape>`,
    `<draw:rect draw:style-name="fo-f" svg:width="5cm" svg:height="2.5cm" draw:transform="rotate (0.5236) translate (10cm 11cm)"/>`,
    `<draw:frame draw:style-name="fo-i" svg:x="17cm" svg:y="11.5cm" svg:width="7cm" svg:height="1cm"><draw:text-box><text:p>Wächst mit dem Text</text:p><text:p>und blendet aus</text:p></draw:text-box></draw:frame>`,
    `<draw:frame draw:style-name="fo-j" svg:x="25.5cm" svg:y="11cm" svg:width="6cm" svg:height="4.4cm"><draw:image xlink:href="${see}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`,
  ];
  document.insertSlide(
    document.slides().length,
    `<draw:page draw:name="fades over" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
  );
}

/**
 * What the format bar puts on a shape, written by the editor's own operations at its usual
 * values and one larger each: soft edge, glow, a shadow on a box growing with its text, dashes on
 * a star, dots and rounded corners, mirrored text, a tiled and a layered picture fill (the
 * client's baked picture, `composite`) – each drawn by the browser with LibreOffice off.
 */
function editorEffectsSlide(document: OdpDocument) {
  const pageId = document.insertSlide(
    document.slides().length,
    '<draw:page draw:name="editor effects" draw:master-page-name="Title_20_and_20_Content"/>',
  );
  const text = (words: string) => [
    {
      align: 'center' as const,
      runs: [
        {
          font: 'Calibri',
          size: 18,
          color: '#111827',
          bold: false,
          italic: false,
          underline: false,
          text: words,
        },
      ],
    },
  ];
  const cell = (i: number) => ({
    x: 0.025 + (i % 7) * 0.14,
    y: 0.06 + Math.floor(i / 7) * 0.235,
    w: 0.115,
    h: 0.165,
  });
  const line = { color: '#111111', width: 2 };
  const effects = (over: object) => ({
    shadow: null,
    blur: null,
    glow: null,
    backdrop: null,
    ...over,
  });
  const shadow = { x: 0, y: 4, blur: 12, color: '#000000', opacity: 0.25 };
  const glow = { radius: 8, color: '#ffcc00', opacity: 0.6 };
  // The fills as the client bakes them: one picture of the element's proportions.
  const baked = (
    aspect: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ) => {
    const w = 600;
    const h = Math.round(w / aspect);
    const canvas = createCanvas(w, h);
    draw(canvas.getContext('2d') as unknown as CanvasRenderingContext2D, w, h);
    return {
      bytes: new Uint8Array(canvas.toBuffer('image/png')),
      mediaType: 'image/png',
      width: w,
      height: h,
    };
  };
  const size = document.pageSize();
  const aspect = (i: number) => (cell(i).w * size.width) / (cell(i).h * size.height);
  // Tiles as a picture tiled shows them: soft dots on a ground (hard tile edges would measure the
  // two rasterisers' smoothing of a picture, not its fill).
  const tiles = baked(aspect(15), (ctx, w, h) => {
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, 0, w, h);
    for (let y = 30; y < h + 30; y += 60)
      for (let x = 30; x < w + 30; x += 60) {
        const dot = ctx.createRadialGradient(x, y, 0, x, y, 26);
        dot.addColorStop(0, '#f97316');
        dot.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = dot;
        ctx.fillRect(x - 30, y - 30, 60, 60);
      }
  });
  const layered = baked(aspect(16), (ctx, w, h) => {
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h / 3, 0, Math.PI * 2);
    ctx.fill();
  });
  const images = new Map([
    ['editor-tiles', tiles],
    ['editor-layered', layered],
  ]);
  const picture = (src: string, fit: 'tile' | 'fit') => ({
    type: 'image' as const,
    src,
    fit,
    opacity: 1,
    visible: true,
  });
  type Item = {
    shape?: NewShape;
    kind?: 'text';
    words?: string;
    fill?: string | null;
    stroke?: typeof line | null;
    then?: (id: string) => SlideOperation[];
  };
  const style =
    (over: Omit<Extract<SlideOperation, { type: 'setShapeStyle' }>, 'type' | 'elementId'>) =>
    (id: string): SlideOperation[] => [{ type: 'setShapeStyle', elementId: id, ...over }];
  const items: Item[] = [
    { shape: 'rectangle', then: style({ effects: effects({ blur: 6 }) }) },
    { shape: 'ellipse', stroke: null, then: style({ effects: effects({ blur: 16 }) }) },
    { kind: 'text', words: 'Weiche Kante', then: style({ effects: effects({ blur: 6 }) }) },
    { shape: 'star5', stroke: null, then: style({ effects: effects({ glow }) }) },
    {
      shape: 'rectangle',
      then: style({ effects: effects({ glow: { radius: 18, color: '#22c55e', opacity: 0.8 } }) }),
    },
    { shape: 'hexagon', then: style({ effects: effects({ shadow, glow, blur: 6 }) }) },
    { kind: 'text', words: 'Schatten wächst mit', then: style({ effects: effects({ shadow }) }) },
    { kind: 'text', words: 'Glühen', then: style({ effects: effects({ glow }) }) },
    { shape: 'star5', then: style({ stroke: { ...line, dash: 'dash' } }) },
    {
      shape: 'round-rectangle',
      then: style({ stroke: { color: '#111111', width: 3, dash: 'dot' } }),
    },
    { shape: 'rectangle', then: style({ stroke: { ...line, dash: 'dot' } }) },
    {
      shape: 'rectangle',
      then: (id) => [
        { type: 'setCornerRadius', elementId: id, radius: 14 },
        { type: 'setShapeStyle', elementId: id, stroke: { ...line, dash: 'dash' } },
      ],
    },
    {
      shape: 'right-arrow',
      words: 'Gespiegelt',
      then: (id) => [{ type: 'setBox', elementId: id, box: cell(12), flip: { x: true, y: false } }],
    },
    {
      shape: 'isosceles-triangle',
      words: 'Kopf',
      then: (id) => [{ type: 'setBox', elementId: id, box: cell(13), flip: { x: false, y: true } }],
    },
    {
      kind: 'text',
      words: 'Verlauf gestrichelt',
      then: style({
        fills: [
          {
            type: 'gradient',
            kind: 'linear',
            angle: 90,
            stops: [
              { color: '#fde68a', at: 0 },
              { color: '#f472b6', at: 1 },
            ],
            opacity: 1,
            visible: true,
          },
        ],
        stroke: { ...line, dash: 'dash' },
      }),
    },
    {
      shape: 'ellipse',
      then: style({
        fills: [picture('editor-tiles', 'tile')],
        composite: { imageId: 'editor-tiles', aspect: aspect(15) },
        effects: effects({ shadow }),
      }),
    },
    {
      shape: 'rectangle',
      words: 'Zwei Füllungen',
      then: style({
        fills: [
          { type: 'solid', color: '#7c3aed', opacity: 1, visible: true },
          picture('editor-layered', 'fit'),
        ],
        composite: { imageId: 'editor-layered', aspect: aspect(16) },
        effects: effects({ glow: { radius: 6, color: '#7c3aed', opacity: 0.5 } }),
      }),
    },
    {
      kind: 'text',
      words: 'Linie mit Glühen',
      then: style({ stroke: line, effects: effects({ glow }) }),
    },
    {
      shape: 'star5',
      then: style({ effects: effects({ glow: { radius: 12, color: '#ef4444', opacity: 0.7 } }) }),
    },
    { shape: 'rectangle', stroke: null, then: style({ effects: effects({ glow }) }) },
    { shape: 'ellipse', then: style({ effects: effects({ glow }) }) },
    { shape: 'hexagon', then: style({ effects: effects({ glow }) }) },
    { shape: 'round-rectangle', then: style({ effects: effects({ glow }) }) },
    { shape: 'isosceles-triangle', then: style({ effects: effects({ blur: 10 }) }) },
    { shape: 'rectangle', stroke: null, then: style({ effects: effects({ blur: 10 }) }) },
    { shape: 'diamond', stroke: null, then: style({ effects: effects({ shadow, blur: 8 }) }) },
  ];
  document.apply(
    items.flatMap((item, i): SlideOperation[] => {
      const elementId = `sleditor-${i + 1}`;
      return [
        {
          type: 'addElement',
          pageId,
          elementId,
          kind: item.kind ?? 'rect',
          ...(item.shape && { shape: item.shape }),
          box: cell(i),
          fill: item.fill === undefined ? '#60a5fa' : item.fill,
          stroke: item.kind === 'text' ? null : item.stroke === undefined ? line : item.stroke,
          paragraphs: item.words ? text(item.words) : [],
        },
        ...(item.then?.(elementId) ?? []),
      ];
    }),
    images,
  );
}
