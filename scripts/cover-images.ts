/**
 * Draws the banners a head can wear (`MailboxCover`) and the pages' own pictures, each in the light
 * of the hour (`<motif>-tag`): all in their own art styles from `cover-art.ts`, but `strom`, drawn
 * here, and Eigen's own three, laid out in `cover-design.ts`. Every one as a light and a dark picture of the same composition (same seed) – the head
 * crosses from one to the other with the theme. Wide, and run out at the bottom by the app itself:
 * to white in the light, to the dark ground in the dark.
 *
 * `strom` borrows a technique, not a work: Tyler Hobbs' flow fields. Seeded: run it again, the same
 * pictures; another SEED, another one. Renders in the installed Chrome (Playwright); from the
 * repository root:
 *
 *   bun scripts/cover-images.ts                 # all into apps/web/public/covers/
 *   MOTIFS=stern,wal bun scripts/cover-images.ts
 *   SEED=7 MOTIFS=strom bun scripts/cover-images.ts
 *
 * Writes `<motif>-tag-<part of day>-hell.webp` / `-dunkel.webp`, their previews in `klein/`, and
 * brand/covers/index.html to compare them all (light on white, dark on the dark ground).
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { ART, ART_SIZE, SKIES, drawArt, type ArtPalette, type Mode } from './cover-art';
import { DESIGNS, DESIGN_SIZE } from './cover-design';

const OUT = 'apps/web/public/covers';
const SHEET = 'brand/covers';
const WIDTH = 2400;
const HEIGHT = 520;
const SEED = Number(process.env.SEED ?? 1);

/** Colours of `strom`: a ground and the colours drawn on it (their roles kept light ↔ dark). */
interface Palette {
  ground: string;
  colors: string[];
}

/** By day and by night, the same roles in the same order. */
const STROM: { hell: Palette; dunkel: Palette } = {
  hell: { ground: '#f7f1e6', colors: ['#e63946', '#f4a261', '#1d3557', '#e9c46a', '#c1121f'] },
  dunkel: {
    ground: '#14100f',
    colors: ['#ff5a5f', '#ffb470', '#5b7fb5', '#f2d06b', '#ff2e3b'],
  },
};

/**
 * The motifs through the day: their colours drawn towards the hour's tint (rosé at dawn, fresh in
 * the forenoon, as they are at noon, golden in the afternoon, glowing at evening, blue by night),
 * and the ground with them.
 */
const PART_LIGHT: Record<
  string,
  { tint: string; amount: number; light: number; hell: string; dunkel: string }
> = {
  morgen: { tint: '#ff8f80', amount: 0.3, light: 1.04, hell: '#fbede8', dunkel: '#160f18' },
  vormittag: { tint: '#a8dde8', amount: 0.2, light: 1.08, hell: '#f0f7f8', dunkel: '#0a1417' },
  mittag: { tint: '#ffffff', amount: 0, light: 1, hell: '#f4f6f8', dunkel: '#0b0f15' },
  nachmittag: { tint: '#f2bf5e', amount: 0.25, light: 1, hell: '#f7f1e2', dunkel: '#14110b' },
  abend: { tint: '#ff6a3d', amount: 0.32, light: 0.98, hell: '#f9ebe0', dunkel: '#170e12' },
  nacht: { tint: '#3e4c92', amount: 0.48, light: 0.82, hell: '#eceef5', dunkel: '#070912' },
};
const rgbOf = (c: string) => [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16));
const hexOf = (c: number[]) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const towards = (a: string, b: string, t: number) => {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return hexOf(x.map((v, i) => v + (y[i]! - v) * t));
};
function inLight(base: Palette, part: string, mode: 'hell' | 'dunkel'): Palette {
  const at = PART_LIGHT[part]!;
  return {
    ...base,
    ground: towards(base.ground, at[mode], 0.7),
    colors: base.colors.map((c) =>
      hexOf(rgbOf(towards(c, at.tint, at.amount)).map((v) => v * at.light)),
    ),
  };
}
/**
 * An art motif's own colours at a part of the day: a touch of the hour's light, no more – its inks
 * stay its own, its lights (paper white, gold) clear, never greyed.
 */
function artInLight(base: ArtPalette, part: string, mode: Mode): ArtPalette {
  const at = PART_LIGHT[part]!;
  const lit = Object.fromEntries(
    Object.entries(base).map(([role, c]) => {
      const clear = role === 'pale' || role === 'sun';
      return [
        role,
        hexOf(
          rgbOf(towards(c, at.tint, at.amount * (clear ? 0.12 : 0.42))).map(
            (v) => v * (clear ? 1 : 1 + (at.light - 1) * 0.5),
          ),
        ),
      ];
    }),
  ) as unknown as ArtPalette;
  return { ...lit, ground: towards(base.ground, at[mode], 0.7) };
}
const ONLY = process.env.MOTIFS?.split(',');

/** In the page: draws `strom` on a canvas – its WebP and a small preview. */
function drawStrom({
  palette,
  seed,
  width,
  height,
}: {
  palette: Palette;
  seed: number;
  width: number;
  height: number;
}): [string, string] {
  // mulberry32: the same seed, the same banner.
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Smooth value noise.
  const lattice = Array.from({ length: 256 }, () => rand());
  const hash = (x: number, y: number) => lattice[(x * 73 + y * 151) & 255]!;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const top = hash(x0, y0) * (1 - fx) + hash(x0 + 1, y0) * fx;
    const bottom = hash(x0, y0 + 1) * (1 - fx) + hash(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  const fbm = (x: number, y: number) =>
    noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, width, height);

  // After Tyler Hobbs' flow fields: an angle from noise at every point (bent round a few
  // whirls), many curves following it, kept off each other (a grid of taken cells). One colour
  // leads, the others accent; strokes break into segments, a few run as wide striped ribbons.
  const zoom = 600 + rand() * 900;
  const turn = 2 + rand() * 2.5;
  const whirls = Array.from({ length: 2 + Math.floor(rand() * 3) }, () => ({
    x: rand() * width,
    y: rand() * height,
    r: height * (0.5 + rand()),
    spin: (rand() < 0.5 ? -1 : 1) * (0.8 + rand()),
  }));
  const angle = (x: number, y: number) => {
    let a = fbm(x / zoom + 11, y / zoom + 3) * Math.PI * turn;
    for (const w of whirls) {
      const d = Math.hypot(x - w.x, y - w.y);
      const pull = Math.exp(-((d / w.r) ** 2));
      a += pull * (Math.atan2(y - w.y, x - w.x) + (Math.PI / 2) * w.spin - a);
    }
    return a;
  };
  // Weighted: the first colour leads, the rest share the remainder.
  const weights = palette.colors.map((_, i) => (i === 0 ? 3.5 : 1 / (i + 0.5)));
  const total = weights.reduce((a, b) => a + b, 0);
  const colour = () => {
    let r = rand() * total;
    for (const [i, w] of weights.entries()) if ((r -= w) <= 0) return palette.colors[i]!;
    return palette.colors[0]!;
  };
  const cell = 5;
  const cols = Math.ceil(width / cell);
  const taken = new Uint8Array(cols * Math.ceil(height / cell));
  const free = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < width &&
    y < height &&
    !taken[Math.floor(y / cell) * cols + Math.floor(x / cell)];
  const mark = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy += cell)
      for (let dx = -r; dx <= r; dx += cell) {
        const cx = Math.floor((x + dx) / cell);
        const cy = Math.floor((y + dy) / cell);
        if (cx >= 0 && cy >= 0 && cx < cols) taken[cy * cols + cx] = 1;
      }
  };
  const gap = 2 + rand() * 4;
  // Wide ones first, so they get their room.
  const sizes = Array.from({ length: 3200 }, (_, i) =>
    i < 14 ? 26 + rand() * 30 : i < 260 ? 8 + rand() * 12 : 1.5 + rand() * 4,
  );
  for (const thick of sizes) {
    let x = rand() * width;
    let y = rand() * height;
    const points: [number, number][] = [];
    for (let step = 0; step < 260; step++) {
      if (!free(x, y)) break;
      points.push([x, y]);
      const a = angle(x, y);
      x += Math.cos(a) * 3;
      y += Math.sin(a) * 3;
    }
    if (points.length < 14) continue;
    for (const [px, py] of points) mark(px, py, thick / 2 + gap);
    ctx.lineCap = rand() < 0.7 ? 'round' : 'butt';
    ctx.lineJoin = 'round';
    const path = (from: number, to: number, w: number, offset = 0) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let k = from; k < to; k++) {
        const [px, py] = points[k]!;
        const [qx, qy] = points[Math.min(k + 1, points.length - 1)]!;
        const nx = -(qy - py) / 3;
        const ny = (qx - px) / 3;
        const at: [number, number] = [px + nx * offset, py + ny * offset];
        if (k === from) ctx.moveTo(...at);
        else ctx.lineTo(...at);
      }
      ctx.stroke();
    };
    if (thick > 24) {
      // A ribbon: its ground, then stripes along it.
      ctx.strokeStyle = colour();
      path(0, points.length, thick);
      const stripes = 3 + Math.floor(rand() * 4);
      for (let s = 0; s < stripes; s++) {
        ctx.strokeStyle = rand() < 0.5 ? palette.ground : colour();
        path(0, points.length, thick / (stripes * 2.4), (s / (stripes - 1) - 0.5) * thick * 0.7);
      }
      continue;
    }
    // Broken into segments, each its own colour now and then.
    let k = 0;
    let c = colour();
    while (k < points.length - 2) {
      const len = 8 + Math.floor(rand() * 50);
      if (rand() < 0.35) c = colour();
      ctx.strokeStyle = c;
      path(k, Math.min(points.length, k + len), thick);
      k += len + (rand() < 0.5 ? 2 : 0);
    }
  }

  // Calm at the top right, where the head's button stands: the ground's colour washed over it.
  const groundRgb = [1, 3, 5].map((at) => parseInt(palette.ground.slice(at, at + 2), 16)).join(' ');
  const wash = ctx.createRadialGradient(width, 0, 0, width, 0, height * 1.2);
  wash.addColorStop(0, `rgb(${groundRgb} / 0.9)`);
  wash.addColorStop(0.5, `rgb(${groundRgb} / 0.5)`);
  wash.addColorStop(1, `rgb(${groundRgb} / 0)`);
  ctx.globalAlpha = 1;
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;

  // Film grain: no banding in the soft parts, a print's feel.
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    image.data[i] += n;
    image.data[i + 1] += n;
    image.data[i + 2] += n;
  }
  ctx.putImageData(image, 0, 0);

  // A small one for the menu's preview.
  const thumb = document.createElement('canvas');
  thumb.width = 480;
  thumb.height = Math.round((480 * height) / width);
  thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return [canvas.toDataURL('image/webp', 0.82), thumb.toDataURL('image/webp', 0.8)];
}

await mkdir(`${OUT}/klein`, { recursive: true });
await mkdir(SHEET, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const made: string[] = [];
if (!ONLY || ONLY.includes('strom')) {
  for (const part of Object.keys(PART_LIGHT))
    for (const mode of ['hell', 'dunkel'] as const) {
      const [full, small] = await page.evaluate(drawStrom, {
        palette: inLight(STROM[mode], part, mode),
        seed: SEED * 1000 + 1,
        width: WIDTH,
        height: HEIGHT,
      });
      const file = `strom-tag-${part}-${mode}.webp`;
      await writeFile(`${OUT}/${file}`, Buffer.from(full.split(',')[1]!, 'base64'));
      await writeFile(`${OUT}/klein/${file}`, Buffer.from(small.split(',')[1]!, 'base64'));
    }
  made.push('strom-tag');
  console.log('strom-tag');
}
for (const [motif, { seed: artSeed, colors }] of Object.entries(ART)) {
  if (ONLY && !ONLY.includes(motif)) continue;
  for (const part of Object.keys(PART_LIGHT))
    for (const mode of ['hell', 'dunkel'] as const) {
      const [full, small] = await page.evaluate(drawArt, {
        style: motif,
        colors: colors ? artInLight(colors[mode], part, mode) : SKIES[part]![mode],
        dark: mode === 'dunkel',
        part,
        seed: artSeed,
        ...ART_SIZE,
      });
      const file = `${motif}-tag-${part}-${mode}.webp`;
      await writeFile(`${OUT}/${file}`, Buffer.from(full.split(',')[1]!, 'base64'));
      await writeFile(`${OUT}/klein/${file}`, Buffer.from(small.split(',')[1]!, 'base64'));
    }
  made.push(`${motif}-tag`);
  console.log(`${motif}-tag`);
}
// Eigen's own: photographed at twice their size, then made WebP in the page.
const table = await browser.newPage({ viewport: DESIGN_SIZE, deviceScaleFactor: 2 });
for (const [motif, design] of Object.entries(DESIGNS)) {
  if (ONLY && !ONLY.includes(motif)) continue;
  for (const part of Object.keys(PART_LIGHT))
    for (const mode of ['hell', 'dunkel'] as const) {
      await table.setContent(design(mode, part));
      const shot = (await table.screenshot()).toString('base64');
      const [full, small] = await page.evaluate(async (png) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const webp = (width: number, quality: number) => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = Math.round((width * image.height) / image.width);
          const ctx = canvas.getContext('2d')!;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/webp', quality);
        };
        return [webp(image.width, 0.9), webp(480, 0.85)];
      }, shot);
      const file = `${motif}-tag-${part}-${mode}.webp`;
      await writeFile(`${OUT}/${file}`, Buffer.from(full!.split(',')[1]!, 'base64'));
      await writeFile(`${OUT}/klein/${file}`, Buffer.from(small!.split(',')[1]!, 'base64'));
    }
  made.push(`${motif}-tag`);
  console.log(`${motif}-tag`);
}
await browser.close();

// The sheet: all there are, also those not drawn this time; each banner light on white and dark on the dark ground, run out as in the head
// (the picture fades early onto its own blurred, lighter – darker by night – glow).
const eased = (from: number, to: number) =>
  `linear-gradient(to bottom, ${[
    [0, 1],
    [0, 1],
    [0.17, 0.9],
    [0.34, 0.7],
    [0.5, 0.45],
    [0.67, 0.22],
    [0.84, 0.07],
    [1, 0],
  ]
    .map(([at, a], i) => `rgb(0 0 0/${a}) ${i === 0 ? 0 : from + at! * (to - from)}%`)
    .join(',')})`;
const head = (src: string, night: boolean) =>
  `<div class="c"><img src="${src}" style="transform:scale(1.1);filter:blur(40px) brightness(${night ? 0.75 : 1.25}) saturate(1.5);mask-image:${eased(45, 100)}"><img src="${src}" style="mask-image:${eased(20, 80)}"></div>`;
const rel = '../../apps/web/public/covers';
const all = (await readdir(OUT))
  .filter((file) => file.endsWith('-hell.webp'))
  .map((file) => file.replace('-hell.webp', ''))
  .sort();
await writeFile(
  `${SHEET}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>Banner</title>
<style>body{margin:0;font:13px system-ui;display:grid;grid-template-columns:1fr 1fr}
.d{background:#0a0a0a;color:#999}.l{background:#fff;color:#666}section{padding:14px 18px}
.c{position:relative;aspect-ratio:10;overflow:hidden;border-radius:10px 10px 0 0}
.c img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}p{margin:4px 0 0}</style>
${all.map((n) => `<section class="l">${head(`${rel}/${n}-hell.webp`, false)}<p>${n} hell</p></section><section class="d">${head(`${rel}/${n}-dunkel.webp`, true)}<p>${n} dunkel</p></section>`).join('\n')}`,
);
console.log(`${made.length} banners, light and dark, in ${OUT}/`);
