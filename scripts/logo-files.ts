/**
 * Writes Eigen Office's logo files into brand/logo/, one folder per layout: Eigen's mark (three
 * blocks, `LogoMark` in apps/web/src/components/logo.tsx) beside the word „Eigen Office“, above it, alone,
 * the word alone, for light and dark backgrounds, plus the square tiles in `icon/`. The SVGs carry
 * the word as outlines (Inter at weight 600, as the app's Logo draws it), so they look the same
 * everywhere; scripts/logo-png.ts renders the PNGs from them. The app icon is `app-icons.ts`'s.
 *
 * The word is drawn by Skia (@napi-rs/canvas, the API's) into an SVG with its text as paths.
 * Run from the repository root (after `bun install`):
 *
 *   bun scripts/logo-files.ts
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const OUT = 'brand/logo';
/** The web app's own copy of Inter (bun install puts it there). */
const FONT = 'apps/web/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2';
const WORD = 'Eigen Office';

// The app's word mark four times over: a 22 px mark, 6 px gap, 18 px Inter Semi Bold, tracking −2.5 %.
const SIZE = 72;
const MARK = 88;
const GAP = 24;
const TRACKING = -0.025;
// Above the word, the mark is drawn this much larger and this far (px) from the word's cap top.
const STACK_SCALE = 1.6;
const STACK_GAP = 48;
/** In the square tiles, the mark is this much of the tile's width (as the app icons' motifs). */
const TILE = 256;
const TILE_MARK = 0.58;

/** The mark's three blocks in its 32 × 32 box (`LogoMark`). */
const MARK_PATHS = [
  'M1 0h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V1a1 1 0 0 1 1-1Z',
  'M0 11a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1Z',
  'M32 31a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 0 1-1V9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1Z',
];

const VARIANTS = {
  light: 'fill="#141414"',
  dark: 'fill="#ffffff" fill-opacity=".9"',
} as const;

const num = (v: number) => String(Math.round(v * 1e4) / 1e4);

const canvas = createRequire(path.resolve('apps/api/package.json'))('@napi-rs/canvas');
canvas.GlobalFonts.registerFromPath(FONT, 'InterLogo');

/** `text` as outlines at the origin's baseline: its path and its tight bounds. */
function outline(text: string) {
  const surface = canvas.createCanvas(2000, 400, canvas.SvgExportFlag.ConvertTextToPaths);
  const ctx = surface.getContext('2d');
  ctx.font = `${SIZE}px InterLogo`;
  ctx.fontVariationSettings = '"wght" 600';
  ctx.letterSpacing = `${TRACKING * SIZE}px`;
  ctx.fillText(text, 0, 200);
  const svg: string = surface.getContent().toString();
  const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');
  const shifted = new canvas.Path2D(d);
  // Back to the baseline at y 0.
  const moved = new canvas.Path2D();
  moved.addPath(shifted, { a: 1, b: 0, c: 0, d: 1, e: 0, f: -200 });
  const [left, top, right, bottom] = moved.computeTightBounds();
  return { d: moved.toSVGString() as string, left, top, right, bottom };
}

const word = outline(WORD);
/** The cap height: the „E“'s top. */
const capTop = outline('E').top;

const mark = (x: number, y: number, size: number, paint: string) =>
  `<g transform="translate(${num(x)} ${num(y)}) scale(${num(size / 32)})" ${paint}>${MARK_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g>`;
const wordAt = (x: number, baseline: number, paint: string) =>
  `<path transform="translate(${num(x - word.left)} ${num(baseline)})" d="${word.d}" ${paint}/>`;
const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}" height="${num(h)}" viewBox="0 0 ${num(w)} ${num(h)}" fill="none">${body}</svg>\n`;

const wordW = word.right - word.left;
const files: Record<string, string> = {};
for (const [variant, paint] of Object.entries(VARIANTS)) {
  const name = `eigen-${variant}`;
  files[`mark/${name}.svg`] = svg(MARK, MARK, mark(0, 0, MARK, paint));
  files[`word/${name}.svg`] = svg(wordW, word.bottom - word.top, wordAt(0, -word.top, paint));
  // Beside the word, the mark stands centred on the capitals.
  {
    const top = Math.min(word.top, capTop / 2 - MARK / 2);
    const bottom = Math.max(word.bottom, capTop / 2 + MARK / 2);
    files[`horizontal/${name}.svg`] = svg(
      MARK + GAP + wordW,
      bottom - top,
      mark(0, capTop / 2 - MARK / 2 - top, MARK, paint) + wordAt(MARK + GAP, -top, paint),
    );
  }
  // Above the word, centred.
  {
    const size = MARK * STACK_SCALE;
    const w = Math.max(size, wordW);
    const baseline = size + STACK_GAP - capTop;
    files[`stacked/${name}.svg`] = svg(
      w,
      baseline + word.bottom,
      mark((w - size) / 2, 0, size, paint) + wordAt((w - wordW) / 2, baseline, paint),
    );
  }
}
// The mark on a white and a black tile.
const size = TILE * TILE_MARK;
const at = (TILE - size) / 2;
files['icon/eigen-white.svg'] = svg(
  TILE,
  TILE,
  `<rect width="${TILE}" height="${TILE}" fill="#ffffff"/>${mark(at, at, size, VARIANTS.light)}`,
);
files['icon/eigen-black.svg'] = svg(
  TILE,
  TILE,
  `<rect width="${TILE}" height="${TILE}" fill="#000000"/>${mark(at, at, size, 'fill="#ffffff"')}`,
);

for (const folder of ['mark', 'word', 'horizontal', 'stacked']) {
  mkdirSync(`${OUT}/${folder}`, { recursive: true });
  // What this script no longer writes goes – and the PNGs beside it: run `logo-png.ts` afterwards.
  for (const old of readdirSync(`${OUT}/${folder}`)) rmSync(`${OUT}/${folder}/${old}`);
}
for (const [file, content] of Object.entries(files)) {
  writeFileSync(`${OUT}/${file}`, content);
  console.info(`wrote ${OUT}/${file}`);
}
