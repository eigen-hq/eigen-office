import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OdtDocument } from '@slider/odt';
import type { WriterBlock, WriterPage } from '@slider/shared';
import type { AppDeps } from '../deps';
import type { Logger } from '../logger';
import { RenderBusy, RenderUnavailable } from '../render/pool';
import { writerPrintBundle } from '../render/bundle';
import { RENDER_ORIGIN } from './eigen-slides';

/*
 * A text document's pages from the server Chrome (W1 of docs/plan-eigenes-format.md): Writer's
 * read view – its flow, page breaks, head, foot and page number (`features/writer/print`) –
 * printed as a PDF at the document's page size. Cloud's preview and page view, „Als PDF
 * ablegen“ and Writer's PDF are drawn from it (`cloud/pictures.ts`); its words come straight
 * from the file ({@link documentTexts}), no PDF.
 *
 * Everything the page loads is answered in-process ({@link serveDocumentRender}, beside
 * `serveRender` on the same origin, which answers the office fonts): the page with Writer's CSS,
 * its bundle and the file's pictures, lent by token while the job runs – no cookie, no request
 * over the network. Without a server Chrome, or where it cannot draw the document whole, the
 * caller draws it as before (LibreOffice, if there is one).
 */

const REPO_ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
/** Writer's sheet and text CSS: the source's, else what the image's build put beside the bundle. */
const CSS_SOURCE = path.join(REPO_ROOT, 'apps/web/src/features/writer/editor/writer.css');
const CSS_PREBUILT = path.join(REPO_ROOT, 'packages/render/dist/writer-print.css');

const PX_PER_PT = 96 / 72;

/** The print page: its CSS inline, its bundle by hash – a page keeps it until either changes. */
async function printPage(): Promise<{ hash: string; js: Uint8Array; html: Uint8Array }> {
  const { js, hash: jsHash } = await writerPrintBundle();
  const css = await readFile(existsSync(CSS_SOURCE) ? CSS_SOURCE : CSS_PREBUILT, 'utf8');
  const hash = createHash('sha256').update(jsHash).update(css).digest('hex').slice(0, 16);
  const html = new TextEncoder().encode(
    `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>${css.replace(
      /<\/style/gi,
      '',
    )}</style></head><body><script src="/__writer/bundle-${jsHash}.js"></script></body></html>`,
  );
  return { hash, js, html };
}

/** Documents whose pictures the print pages may read, by token. */
const lent = new Map<string, { document: OdtDocument; users: number }>();

async function withDocument<T>(
  bytes: Uint8Array,
  document: OdtDocument,
  work: (token: string) => Promise<T>,
): Promise<T> {
  const token = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  const entry = lent.get(token) ?? { document, users: 0 };
  entry.users++;
  lent.set(token, entry);
  try {
    return await work(token);
  } finally {
    if (--entry.users === 0) lent.delete(token);
  }
}

const answer = (body: Uint8Array, type: string) =>
  new Response(body, {
    headers: { 'content-type': type, 'cache-control': 'max-age=86400, immutable' },
  });

/**
 * The print pages' requests answered in-process (chained before `serveRender`): the page, its
 * bundle, a lent document's pictures. Anything else: `null`.
 */
export async function serveDocumentRender(url: URL): Promise<Response | null> {
  if (url.origin !== RENDER_ORIGIN || !url.pathname.startsWith('/__writer/')) return null;
  const { pathname } = url;
  if (pathname.startsWith('/__writer/page-')) {
    return answer((await printPage()).html, 'text/html; charset=utf-8');
  }
  if (pathname.startsWith('/__writer/bundle-')) {
    return answer((await writerPrintBundle()).js, 'text/javascript; charset=utf-8');
  }
  const picture = /^\/__writer\/file\/([0-9a-f]{32})\/picture$/.exec(pathname);
  if (picture) {
    const entry = lent.get(picture[1] as string);
    const found = entry && (await entry.document.picture(url.searchParams.get('path') ?? ''));
    return found ? answer(found.bytes, found.mimeType) : null;
  }
  return null;
}

/** Every picture the blocks show (alone, in a line, in the cells). */
function picturePaths(blocks: readonly WriterBlock[], into = new Set<string>()): Set<string> {
  for (const block of blocks) {
    if (block.type === 'table') {
      for (const row of block.rows) for (const cell of row) picturePaths(cell.blocks, into);
      continue;
    }
    for (const picture of block.pictures ?? []) into.add(picture.path);
    for (const run of block.runs) if (run.picture) into.add(run.picture.path);
  }
  return into;
}

/** A sheet's size in CSS px: what Chrome prints a page at. */
export const sheetSize = (page: WriterPage) => ({
  width: page.width * PX_PER_PT,
  height: page.height * PX_PER_PT,
});

/** The server Chrome is there to draw documents. */
export const documentPagesAvailable = (deps: Partial<Pick<AppDeps, 'renderer'>>): boolean =>
  !!deps.renderer;

/**
 * The server Chrome could not draw a document just now – its line full, it ran out of time or
 * crashed, it or its bundle did not start: no verdict on the document. Its PDF is asked for again
 * later, never remembered as failed for that.
 */
export class DocumentPagesLater extends Error {
  constructor(cause: unknown) {
    super(
      `The server Chrome could not draw the document just now: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      { cause },
    );
    this.name = 'DocumentPagesLater';
  }
}

/**
 * A text document (.odt) as a PDF from the server Chrome, a page a sheet at the document's page
 * size – or `null` without one, for a file it cannot read, or when a picture did not load (the
 * same next time): the caller draws it as before. Anything else the drawing ends in – the line
 * full, a time limit, a crash, the bundle not built – is {@link DocumentPagesLater}.
 */
export async function documentPdf(
  deps: Partial<Pick<AppDeps, 'renderer'>> & { log: Logger },
  bytes: Uint8Array,
): Promise<Uint8Array | null> {
  const renderer = deps.renderer;
  if (!renderer) return null;
  let document: OdtDocument;
  let blocks: WriterBlock[];
  let page: WriterPage;
  try {
    document = await OdtDocument.open(bytes);
    blocks = document.blocks();
    page = document.page();
  } catch (error) {
    deps.log.warn('Server Chrome: a text document that cannot be read – drawn as before', error);
    return null;
  }
  try {
    // Its print page not built is the server's state, not the document's: as no Chrome at all.
    const print = await printPage().catch((error: unknown) => {
      throw new RenderUnavailable("Writer's print page could not be built", { cause: error });
    });
    return await withDocument(bytes, document, async (token) => {
      const pictures = Object.fromEntries(
        [...picturePaths(blocks)].map((at) => [
          at,
          `${RENDER_ORIGIN}/__writer/file/${token}/picture?path=${encodeURIComponent(at)}`,
        ]),
      );
      const result = await renderer.renderPdf({
        bundle: `${RENDER_ORIGIN}/__writer/page-${print.hash}.html`,
        model: { blocks, page, pictures, officeFonts: '/fonts/office' },
        layerUrls: {},
        size: sheetSize(page),
      });
      if (result.refused.length === 0 && result.broken.length === 0) return result.pdf;
      deps.log.warn('Server Chrome: a text document not whole – drawn as before', {
        refused: result.refused,
        broken: result.broken,
      });
      return null;
    });
  } catch (error) {
    // Whatever the drawing ended in is no verdict on the document: asked again later.
    if (!(error instanceof RenderBusy)) {
      deps.log.warn('Server Chrome could not draw a text document now – asked again later', error);
    }
    throw new DocumentPagesLater(error);
  }
}

/** Characters of a document's text a part holds at most (`read_file` reads part by part). */
const PART_CHARS = 8_000;

/**
 * A text document's words straight from the file – head, paragraphs (tables' too), foot – in
 * parts of whole paragraphs, for the search and `read_file`; `null` for a file it cannot read.
 */
export async function documentTexts(bytes: Uint8Array): Promise<string[] | null> {
  let document: OdtDocument;
  try {
    document = await OdtDocument.open(bytes);
  } catch {
    return null;
  }
  const page = document.page();
  const lines = [page.header ?? '', ...document.text().split('\n'), page.footer ?? ''].filter(
    (line) => line.trim() !== '',
  );
  const parts: string[] = [];
  let part = '';
  for (const line of lines) {
    if (part && part.length + line.length + 1 > PART_CHARS) {
      parts.push(part);
      part = '';
    }
    part = part ? `${part}\n${line}` : line;
  }
  if (part) parts.push(part);
  // An empty document is one empty part, as a PDF of it is one empty page.
  return parts.length > 0 ? parts : [''];
}
