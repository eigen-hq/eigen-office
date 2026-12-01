import { officeFontFor, type WriterBlock, type WriterPage } from '@slider/shared';
import { cssFamily, registerOfficeFonts } from '@slider/render';
import { markers } from '../lib/model';
import { metricsOf, paginate } from '../lib/paginate';
import { family, FlowView, forgetLineRatios } from '../lib/view';

/*
 * A text document's pages drawn without the app – what the server's Chrome prints for Cloud's
 * preview, „Als PDF ablegen“ and Writer's PDF (W1 of docs/plan-eigenes-format.md). The same
 * flow (`FlowView`), the same page breaks (`paginate`) and the same head, foot and page number
 * as the editor draws them (`Editor.tsx`), at 100 % and without the grey between sheets. Bundled
 * on its own (`apps/api/src/render/bundle.ts`, `writerPrintBundle`): no React, no app.
 *
 * The server's contract (`apps/api/src/render/index.ts`): `window.eigenRender({ model, size })`
 * draws, `size` being one printed page in CSS px; the flow runs down one page after another, so
 * Chrome's pages fall exactly where `paginate` put the sheets.
 */

export interface WriterPrintModel {
  blocks: readonly WriterBlock[];
  page: WriterPage;
  /** Each picture of the file (`Pictures/…`) by its path: where it is read. */
  pictures: Readonly<Record<string, string>>;
  /** Where the office fonts' files lie (`/fonts/office`). */
  officeFonts?: string;
}

export interface WriterPrintInput {
  model: WriterPrintModel;
  size: { width: number; height: number };
}

/** Every font the blocks name (looks, runs, the cells' paragraphs). */
function fontsOf(blocks: readonly WriterBlock[], into = new Set<string>()): Set<string> {
  for (const block of blocks) {
    if (block.type === 'table') {
      for (const row of block.rows) for (const cell of row) fontsOf(cell.blocks, into);
      continue;
    }
    into.add(block.look.font);
    for (const run of block.runs) if (run.font) into.add(run.font);
  }
  return into;
}

const FACES = ['400 normal', '700 normal', '400 italic', '700 italic'];

/** The office faces the document is drawn in, loaded before anything is measured. */
async function loadFonts(blocks: readonly WriterBlock[]): Promise<void> {
  const twins = new Set<string>(['Liberation Serif']);
  for (const font of fontsOf(blocks)) {
    const twin = officeFontFor(font);
    if (twin) twins.add(twin);
  }
  const loads: Promise<unknown>[] = [];
  for (const twin of twins) {
    for (const face of FACES) {
      const [weight, style] = face.split(' ');
      loads.push(
        document.fonts.load(`${style} ${weight} 16px ${cssFamily(twin as never)}`).catch(() => []),
      );
    }
  }
  await Promise.all(loads);
}

/** Resolves once every picture in `root` is decoded; the ones that failed, by their URL. */
async function pictures(root: HTMLElement): Promise<string[]> {
  const images = [...root.querySelectorAll('img')];
  await Promise.allSettled(images.map((image) => image.decode()));
  return images
    .filter((image) => !image.complete || image.naturalWidth === 0)
    .map((image) => image.currentSrc || image.src);
}

const px = (value: number) => `${value}px`;

/** The pages drawn into the document's body; rejects when a picture did not load. */
export async function eigenRender({ model, size }: WriterPrintInput): Promise<void> {
  const body = document.body;
  body.replaceChildren();
  Object.assign(body.style, { margin: '0', background: 'white' });
  registerOfficeFonts(model.officeFonts);
  await loadFonts(model.blocks);
  // Lines measured with fonts that arrived since would be off: measured anew for this job.
  forgetLineRatios();

  const { page } = model;
  // One sheet a printed page: what Chrome's page is taller than the sheet is the gap. Chrome
  // breaks the flow every whole CSS pixel, however long the page it prints is.
  const sheet = metricsOf(page, 0);
  // (A4 prints 1122.56 px long, its pages fall every 1123 px: 46 pages drifted 15 pt without.)
  const metrics = metricsOf(page, Math.max(0, Math.ceil(size.height) - sheet.height));

  const stack = document.createElement('div');
  stack.className = 'writer-stack';
  Object.assign(stack.style, { position: 'relative', width: px(size.width), overflow: 'hidden' });
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'absolute', inset: '0' });
  const view = new FlowView({
    pictureUrl: (path) => model.pictures[path] ?? `about:invalid#${encodeURIComponent(path)}`,
  });
  const root = view.root;
  root.spellcheck = false;
  Object.assign(root.style, {
    left: px(metrics.left),
    top: px(metrics.top),
    width: px(Math.max(40, metrics.width - metrics.left - metrics.right)),
  });
  host.append(root);
  stack.append(host);
  body.append(stack);

  view.render(model.blocks, markers(model.blocks));
  const failed = await pictures(root);
  if (failed.length > 0) throw new Error(`Document not whole, failed: ${failed.join(' ')}`);
  // Fonts the layout asked for beyond the office faces (a family the file names itself).
  await document.fonts.ready;
  const { pages } = paginate(root, model.blocks, metrics, 1);

  for (let index = 0; index < pages; index += 1) {
    const sheetNode = document.createElement('div');
    sheetNode.className = 'writer-sheet';
    Object.assign(sheetNode.style, {
      top: px(index * metrics.pitch),
      width: px(metrics.width),
      height: px(metrics.height),
      boxShadow: 'none',
      borderRadius: '0',
    });
    const line = (text: string) => {
      const span = document.createElement('span');
      span.className = 'block';
      span.style.display = 'block';
      span.textContent = text;
      return span;
    };
    const edge = (place: 'top' | 'bottom', value: number, lines: string[]) => {
      const span = document.createElement('span');
      span.className = 'writer-sheet-number';
      span.style[place] = px(value);
      span.style.fontFamily = family('Liberation Serif');
      span.append(...lines.map(line));
      sheetNode.append(span);
    };
    if (page.header) edge('top', metrics.top - metrics.head, [page.header]);
    const foot = [...(page.footer ? [page.footer] : []), ...(page.numbers ? [`${index + 1}`] : [])];
    if (foot.length > 0) edge('bottom', metrics.bottom, foot);
    stack.insertBefore(sheetNode, host);
  }
  // A hair short of the last page's end: no empty page after it.
  stack.style.height = px(pages * metrics.pitch - 1);
  await document.fonts.ready;
}

declare global {
  interface Window {
    /** The server Chrome's entry (`apps/api/src/render`). */
    eigenRender?: typeof eigenRender;
  }
}

if (typeof window !== 'undefined') window.eigenRender = eigenRender;
