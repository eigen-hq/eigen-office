/**
 * Renders every SVG in brand/logo/'s layout folders (scripts/logo-files.ts writes them) to a PNG
 * next to it, with a transparent background: wide layouts 4000 px wide, the mark and the stacked
 * logo 2048 px wide, the tiles 1024 – and the site's `favicon.ico`. The app icon and the web app's and desktop app's icons come
 * from `app-icons.ts`. Run from the repository root:
 *
 *   bun scripts/logo-png.ts
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const DIR = 'brand/logo';
// Google Chrome, as the e2e run it (Playwright's own Chromium need not be there).
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const files = (await readdir(DIR, { recursive: true }))
  .filter((f) => f.endsWith('.svg') && !f.includes('.icon/'))
  .sort();
for (const file of files) {
  const svg = await readFile(`${DIR}/${file}`, 'utf8');
  const [, w = '0', h = '0'] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
  const width = file.startsWith('icon/') ? 1024 : /^(mark|stacked)\//.test(file) ? 2048 : 4000;
  const height = Math.round((width * Number(h)) / Number(w));
  await page.setViewportSize({ width, height });
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  await page.setContent(
    `<body style="margin:0;background:transparent"><img src="${src}" width="${width}" height="${height}" style="display:block"></body>`,
  );
  await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  const png = file.replace(/\.svg$/, '.png');
  await writeFile(`${DIR}/${png}`, await page.screenshot({ type: 'png', omitBackground: true }));
  console.info(`wrote ${png} (${width} × ${height})`);
}

// The site's `/favicon.ico` (asked for by clients that read no <link>): the mark on the black
// tile at 16, 32 and 48 px, as PNGs in an ICO container.
const tile = await readFile(`${DIR}/icon/eigen-black.svg`, 'utf8');
const pngs: [size: number, png: Buffer][] = [];
for (const size of [16, 32, 48]) {
  await page.setViewportSize({ width: size, height: size });
  const src = `data:image/svg+xml;base64,${Buffer.from(tile).toString('base64')}`;
  await page.setContent(
    `<body style="margin:0"><img src="${src}" width="${size}" height="${size}" style="display:block"></body>`,
  );
  await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  pngs.push([size, await page.screenshot({ type: 'png' })]);
}
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(pngs.length, 4);
let offset = head.length;
pngs.forEach(([size, png], i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(size, at);
  head.writeUInt8(size, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
await writeFile(
  'apps/web/public/favicon.ico',
  Buffer.concat([head, ...pngs.map(([, png]) => png)]),
);
console.info('wrote apps/web/public/favicon.ico (16, 32, 48)');
await browser.close();
