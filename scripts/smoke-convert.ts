/**
 * The default slide renderer of the container, end to end: a deck through the real LibreOffice
 * (ODP → PDF), then pdf.js + @napi-rs/canvas on Bun (PDF → WebP per page) – exactly the code an
 * upload runs (apps/api/src/import/libreoffice.ts, pdf-pages.ts). Run by scripts/smoke-image.sh
 * inside the image, from /app/apps/api; works the same from a checkout:
 *
 *   cd apps/api && bun ../../scripts/smoke-convert.ts ../../e2e/fixtures/slider-demo.odp
 *
 * Fails unless every visible slide (LibreOffice leaves hidden ones out) became one WebP page.
 * Modules are loaded relative to the working directory, so the script can be copied anywhere.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as LibreOffice from '../apps/api/src/import/libreoffice';
import type * as PdfPages from '../apps/api/src/import/pdf-pages';
import type * as Logger from '../apps/api/src/logger';
import type * as Odp from '../packages/odp/src/index';

const load = <T>(file: string) => import(pathToFileURL(path.resolve(file)).href) as Promise<T>;

const deckFile = process.argv[2];
if (!deckFile) throw new Error('usage: bun smoke-convert.ts <deck.odp>');
// Generous: under emulation (the arm64 image on an amd64 runner) LibreOffice is many times slower.
const timeoutMs = Number(process.env.SMOKE_CONVERT_TIMEOUT_MS ?? 600_000);

const { createLibreOfficePdf, findSoffice } = await load<typeof LibreOffice>(
  'src/import/libreoffice.ts',
);
const { rasterizePdf } = await load<typeof PdfPages>('src/import/pdf-pages.ts');
const { OdpDocument } = await load<typeof Odp>('../../packages/odp/src/index.ts');
const { silentLogger } = await load<typeof Logger>('src/logger.ts');

const deck = new Uint8Array(await readFile(deckFile));
const visible = (await OdpDocument.open(deck)).slides().filter((s) => !s.hidden).length;

const binary = await findSoffice({ configured: process.env.LIBREOFFICE_PATH || null });
if (!binary) throw new Error('soffice not found');

const started = Date.now();
const pdf = await createLibreOfficePdf({ binary, log: silentLogger, timeoutMs })(deck);
const ascii = (bytes: Uint8Array, from: number, to: number) =>
  new TextDecoder().decode(bytes.subarray(from, to));
const isWebp = (bytes: Uint8Array) =>
  bytes.length > 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP';

const pages = await rasterizePdf(pdf, async (page, i) => {
  if (!isWebp(page.image) || !isWebp(page.thumbnail)) throw new Error(`page ${i + 1} is no WebP`);
});
if (pages !== visible) {
  throw new Error(`${pages} page images for ${visible} visible slides`);
}
console.info(`${pages} slides → WebP in ${Math.round((Date.now() - started) / 1000)} s`);
