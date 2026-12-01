/**
 * The server Chrome of the container, end to end – what draws slides and documents: Chrome
 * starts, the sample deck's slides are drawn by the render bundle (as Prüfen composes them, a
 * stand-in where the browser draws a part not itself) into WebP pictures, and a text document is printed as Writer prints it (Cloud's preview of text files and sheets) – exactly
 * the code an upload runs (apps/api/src/services/eigen-slides.ts, document-pages.ts). Run by
 * scripts/smoke-image.sh inside the image, from /app/apps/api; works the same from a checkout:
 *
 *   cd apps/api && bun ../../scripts/smoke-render.ts ../../e2e/fixtures/slider-demo.odp
 *
 * With RENDER_ELECTRON_PATH (and RENDER_ELECTRON_APP, the `desktop` folder) it draws with the
 * desktop app's Electron instead, as the app's service does (render/electron.ts).
 *
 * Fails unless every slide became a WebP picture and the document a PDF of at least one page.
 * Modules are loaded relative to the working directory, so the script can be copied anywhere.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as Render from '../apps/api/src/render/index';
import type * as EigenSlides from '../apps/api/src/services/eigen-slides';
import type * as DocumentPages from '../apps/api/src/services/document-pages';
import type * as FsBlobs from '../apps/api/src/storage/fs-blob-storage';
import type * as FileUrls from '../apps/api/src/storage/file-urls';
import type * as Logger from '../apps/api/src/logger';
import type * as Odt from '../packages/odt/src/index';

const load = <T>(file: string) => import(pathToFileURL(path.resolve(file)).href) as Promise<T>;

const deckFile = process.argv[2];
if (!deckFile) throw new Error('usage: bun smoke-render.ts <deck.odp>');

const { allowOwn, createRenderer, findRenderChrome } =
  await load<typeof Render>('src/render/index.ts');
const { eigenFilePictures, serveRender } = await load<typeof EigenSlides>(
  'src/services/eigen-slides.ts',
);
const { documentPdf, serveDocumentRender } = await load<typeof DocumentPages>(
  'src/services/document-pages.ts',
);
const { FsBlobStorage } = await load<typeof FsBlobs>('src/storage/fs-blob-storage.ts');
const { configureFileUrls } = await load<typeof FileUrls>('src/storage/file-urls.ts');
const { consoleLogger: log } = await load<typeof Logger>('src/logger.ts');
const { textOdt } = await load<typeof Odt>('../../packages/odt/src/index.ts');

const blobs = await mkdtemp(path.join(tmpdir(), 'smoke-render-'));
const storage = new FsBlobStorage(blobs);
const config = { secret: 'smoke-render-secret-smoke-render-secret' };
// The stand-ins' and grounds' pictures are handed to the page as signed links, as by the server.
configureFileUrls(config.secret);
const renderer = createRenderer({
  size: 1,
  executablePath: findRenderChrome(process.env.RENDER_CHROME_PATH || undefined),
  // The desktop app's Electron instead, as its service has it (desktop/main.mjs `serviceEnv`).
  electron: process.env.RENDER_ELECTRON_PATH
    ? {
        executable: process.env.RENDER_ELECTRON_PATH,
        app: process.env.RENDER_ELECTRON_APP || null,
      }
    : null,
  network: {
    allow: allowOwn('http://127.0.0.1:1', ['/fonts/']),
    serve: async (url) =>
      (await serveDocumentRender(url)) ?? serveRender({ storage, config } as never, url),
  },
  log,
});
// A workspace without fonts of its own: the one query the slides make of the database.
const db = {
  select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }),
};
const deps = { renderer, storage, config, log, db } as never;

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  new TextDecoder().decode(bytes.subarray(from, to));
const isWebp = (bytes: Uint8Array) =>
  bytes.length > 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP';

const started = Date.now();
try {
  const deck = new Uint8Array(await readFile(deckFile));
  const target = { deck: { id: 'smoke-render', workspaceId: 'smoke' }, revision: { id: 'file' } };
  const pictures = await eigenFilePictures(deps, target, deck);
  if (!pictures || pictures.length === 0) throw new Error('the slides were not drawn whole');
  pictures.forEach(({ image, thumbnail }, i) => {
    if (!isWebp(image) || !isWebp(thumbnail)) throw new Error(`slide ${i + 1} is no WebP`);
  });
  const pdf = await documentPdf({ renderer, log }, await textOdt('Eigen Office\nSmoke test'));
  if (!pdf || ascii(pdf, 0, 5) !== '%PDF-') throw new Error('the document was not printed');
  console.info(
    `${pictures.length} slides → WebP, a document → PDF in ${Math.round((Date.now() - started) / 1000)} s (Chrome ${renderer.version()})`,
  );
} finally {
  await renderer.close();
  await rm(blobs, { recursive: true, force: true });
}
process.exit(0);
