import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PdfFileError } from './pdf-error';

/*
 * The text of a PDF (a file in Cloud, an attachment) and pictures of its pages – in the PDF worker
 * like every pdf.js run (`pdf-jobs.ts`), never on the server's main thread.
 */

/** Tallest page drawn, in pixels (a 1:4 page at 3840): a sliver-thin page would ask for gigabytes. */
const MAX_PAGE_HEIGHT = 4 * 3840;
/**
 * Pictures inside the PDF with more pixels than this are left out of the page instead of decoded
 * (pdf.js decodes them whole): a small, highly compressed picture of huge dimensions must not
 * exhaust the server's memory. Covers 50 MP camera photos.
 */
const MAX_PDF_IMAGE_PIXELS = 64_000_000;
// Office PDFs embed their fonts; the standard fonts only back up the rare page that does not.
const STANDARD_FONTS = `${join(
  dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
  'standard_fonts',
)}/`;

/** Pages read at most: a longer PDF is read as far as this. */
const MAX_TEXT_PAGES = 2000;
/** Width of a card's picture of the first page. */
const PREVIEW_WIDTH = 480;

type RenderParameters = Parameters<PDFPageProxy['render']>[0];

/** What {@link readPdfText} found: the text of each page and a small picture of the first. */
export interface PdfText {
  pages: string[];
  /** All pages of the file, also those past {@link MAX_TEXT_PAGES}. */
  pageCount: number;
  preview: Uint8Array | null;
}

const open = (bytes: Uint8Array) =>
  getDocument({
    data: bytes,
    standardFontDataUrl: STANDARD_FONTS,
    maxImageSize: MAX_PDF_IMAGE_PIXELS,
    verbosity: 0,
  });

async function openDocument(loading: ReturnType<typeof open>) {
  return loading.promise.catch((error: unknown) => {
    throw (error as { name?: string } | null)?.name === 'PasswordException'
      ? new PdfFileError('encrypted', 'PDF is password protected')
      : new PdfFileError('corrupt', 'PDF could not be read');
  });
}

/** A page's text in reading order as pdf.js gives it, lines kept. */
async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str;
    if (item.hasEOL) text += '\n';
  }
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function drawPage(page: PDFPageProxy, width: number): Promise<Uint8Array> {
  const viewport = page.getViewport({ scale: 1 });
  const scaled = page.getViewport({ scale: width / viewport.width });
  const height = Math.max(1, Math.min(MAX_PAGE_HEIGHT, Math.round(scaled.height)));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  await page.render({
    canvas: canvas as unknown as RenderParameters['canvas'],
    canvasContext: context as unknown as RenderParameters['canvasContext'],
    viewport: scaled,
  }).promise;
  return new Uint8Array(await canvas.encode('jpeg', 85));
}

/** Every page's text (up to {@link MAX_TEXT_PAGES}) and the first page drawn small. */
export async function readPdfText(
  bytes: Uint8Array,
  onOpened: (pages: number) => void = () => {},
): Promise<PdfText> {
  const loading = open(bytes);
  try {
    const document = await openDocument(loading);
    const count = Math.min(document.numPages, MAX_TEXT_PAGES);
    onOpened(count);
    const pages: string[] = [];
    let preview: Uint8Array | null = null;
    for (let number = 1; number <= count; number++) {
      const page = await document.getPage(number);
      pages.push(await pageText(page));
      if (number === 1) preview = await drawPage(page, PREVIEW_WIDTH).catch(() => null);
      page.cleanup();
    }
    return { pages, pageCount: document.numPages, preview };
  } finally {
    await loading.destroy();
  }
}

/** Page `number` (1-based) drawn `width` px wide as a JPEG – for the AI to look at. */
export async function drawPdfPage(
  bytes: Uint8Array,
  number: number,
  width: number,
): Promise<Uint8Array> {
  const loading = open(bytes);
  try {
    const document = await openDocument(loading);
    if (number < 1 || number > document.numPages) {
      throw new RangeError(`The PDF has ${document.numPages} pages`);
    }
    const page = await document.getPage(number);
    try {
      return await drawPage(page, width);
    } finally {
      page.cleanup();
    }
  } finally {
    await loading.destroy();
  }
}
