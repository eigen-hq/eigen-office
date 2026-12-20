/**
 * Draws banner pictures for a mailbox's head (`MailboxCover`): wide, calm at the top right (where
 * the head's settings button stands), running out at the bottom anyway. Every picture comes from
 * seeded randomness – run it again with another SEED for other ones, no stock photo involved.
 * Renders on a canvas in the installed Chrome (Playwright), saves WebP; run from the repo root:
 *
 *   bun scripts/cover-images.ts            # all styles × palettes into brand/covers/
 *   SEED=7 bun scripts/cover-images.ts     # another draw
 *
 * Also writes brand/covers/index.html: every banner under the other, as in the head, to compare.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = 'brand/covers';
const WIDTH = 2400;
const HEIGHT = 520;
const SEED = Number(process.env.SEED ?? 1);

/** Colours of one banner: a ground and the colours drawn on it, light to deep. */
interface Palette {
  name: string;
  ground: string;
  colors: string[];
}

const PALETTES: Palette[] = [
  // Warm reds on paper (Fidenza-like warmth, own colours).
  { name: 'glut', ground: '#f7f1e6', colors: ['#e63946', '#f4a261', '#1d3557', '#e9c46a', '#c1121f'] },
  { name: 'ozean', ground: '#f2f5f7', colors: ['#0b4f6c', '#01baef', '#20bf55', '#fbfbff', '#0d3b66'] },
  { name: 'pastell', ground: '#fbf7f2', colors: ['#f4acb7', '#9d8189', '#ffcad4', '#d8e2dc', '#ffe5d9'] },
  { name: 'wald', ground: '#f3f1e8', colors: ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#3a5a40'] },
  { name: 'tinte', ground: '#f5f5f2', colors: ['#111111', '#3a3a3a', '#7a7a7a', '#d62828', '#bdbdbd'] },
  // Giverny: pond blues, willow green, lily pink.
  { name: 'giverny', ground: '#eef3ef', colors: ['#e88fa6', '#2f5d7c', '#6f9a5a', '#a8c7a0', '#9cc3d5'] },
  { name: 'nacht', ground: '#0e1117', colors: ['#5e60ce', '#48bfe3', '#64dfdf', '#ff6b9a', '#7400b8'] },
];

const STYLES = (process.env.STYLES?.split(',') ?? ['strom', 'aquarell', 'sand', 'monet', 'teilung', 'linien', 'duenen']) as Style[];
type Style = 'strom' | 'aquarell' | 'sand' | 'monet' | 'teilung' | 'linien' | 'duenen';

/** In the page: draws one banner on the canvas and returns it as WebP data. */
function draw({ style, palette, seed, width, height }: {
  style: Style;
  palette: Palette;
  seed: number;
  width: number;
  height: number;
}): string {
  // mulberry32: the same seed, the same banner.
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  // Smooth value noise, for lines and ridges.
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
  const dark = palette.name === 'nacht';
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, width, height);

  const blob = (x: number, y: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };

  if (style === 'linien') {
    // Contour lines of a noise field, coloured from left to right.
    ctx.filter = 'blur(70px)';
    blob(width * 0.2, height, height * 1.2, palette.colors[0]!, 0.5);
    blob(width * 0.6, height * 1.1, height, palette.colors[2]!, 0.5);
    ctx.filter = 'none';
    const step = 6;
    const levels = 22;
    const ox = rand() * 50;
    const oy = rand() * 50;
    const field = (x: number, y: number) => fbm(ox + x / 520, oy + y / 520);
    ctx.lineWidth = 1.6;
    for (let level = 0; level < levels; level++) {
      const at = 0.25 + (level / levels) * 0.55;
      ctx.strokeStyle = palette.colors[level % palette.colors.length]!;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      // Marching squares, one segment per crossing cell.
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const a = field(x, y) - at;
          const b = field(x + step, y) - at;
          const c = field(x + step, y + step) - at;
          const d = field(x, y + step) - at;
          const points: [number, number][] = [];
          if (a * b < 0) points.push([x + (step * a) / (a - b), y]);
          if (b * c < 0) points.push([x + step, y + (step * b) / (b - c)]);
          if (c * d < 0) points.push([x + step - (step * c) / (c - d), y + step]);
          if (d * a < 0) points.push([x, y + step - (step * d) / (d - a)]);
          if (points.length >= 2) {
            ctx.moveTo(points[0]![0], points[0]![1]);
            ctx.lineTo(points[1]![0], points[1]![1]);
          }
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'duenen') {
    // Layered soft ridges, the far ones pale, the near ones deep.
    const layers = 5;
    for (let layer = 0; layer < layers; layer++) {
      const y0 = height * (0.3 + layer * 0.14);
      const amp = height * (0.12 + layer * 0.03);
      const off = rand() * 100;
      const g = ctx.createLinearGradient(0, y0 - amp, 0, height);
      const color = palette.colors[(layer + 2) % palette.colors.length]!;
      g.addColorStop(0, color);
      g.addColorStop(1, palette.ground);
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.35 + layer * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 8) {
        ctx.lineTo(x, y0 - fbm(off + x / 700, layer) * amp * 2 + amp);
      }
      ctx.lineTo(width, height);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'strom') {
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
      x >= 0 && y >= 0 && x < width && y < height && !taken[Math.floor(y / cell) * cols + Math.floor(x / cell)];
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
  }

  if (style === 'aquarell') {
    // After Hobbs' watercolour essay: a polygon whose edges are split at jittered midpoints, again
    // and again (each vertex with its own unrest); laid in many faint layers, each layer a fresh
    // deformation of the same base – the edge bleeds, the middle deepens.
    type Pt = [number, number, number];
    const deform = (poly: Pt[], depth: number): Pt[] => {
      if (depth === 0) return poly;
      const out: Pt[] = [];
      for (let i = 0; i < poly.length; i++) {
        const [ax, ay, av] = poly[i]!;
        const [bx, by, bv] = poly[(i + 1) % poly.length]!;
        const len = Math.hypot(bx - ax, by - ay);
        const v = (av + bv) / 2;
        const g = () => (rand() + rand() + rand() - 1.5) * len * v;
        out.push([ax, ay, av], [(ax + bx) / 2 + g(), (ay + by) / 2 + g(), v * (0.7 + rand() * 0.6)]);
      }
      return deform(out, depth - 1);
    };
    const washes = 5 + Math.floor(rand() * 3);
    for (let b = 0; b < washes; b++) {
      // Long flat washes across the banner, as a brush pulled sideways.
      const cx = width * (rand() * 0.85);
      const cy = height * (0.35 + rand() * 0.6);
      const rx = height * (0.9 + rand() * 1.4);
      const ry = height * (0.18 + rand() * 0.25);
      const base: Pt[] = Array.from({ length: 12 }, (_, k) => {
        const a = (k / 12) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0.15 + rand() * 0.5];
      });
      const shape = deform(base, 3);
      ctx.fillStyle = palette.colors[b % palette.colors.length]!;
      for (let layer = 0; layer < 70; layer++) {
        const poly = deform(shape, 3);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(poly[0]![0], poly[0]![1]);
        for (const [px, py] of poly) ctx.lineTo(px, py);
        ctx.clip();
        ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
        ctx.globalAlpha = 0.022;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // Paper: faint fibres.
    ctx.strokeStyle = dark ? '#ffffff' : '#000000';
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = 0.025;
    for (let f = 0; f < 4000; f++) {
      const x = rand() * width;
      const y = rand() * height;
      const a = rand() * Math.PI;
      const l = 4 + rand() * 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'sand') {
    // After Anders Hoff's sand splines: a smooth curve through a few nodes, the nodes walking a
    // little further every pass (the more to the right, the wilder); every pass laid down as fine
    // grains, so the curve's whole history stays – sheets of sand, dense where it lingered.
    const strands = 3 + Math.floor(rand() * 3);
    for (let s = 0; s < strands; s++) {
      const y = height * (0.25 + (s / strands) * 0.6 + rand() * 0.1);
      const count = 10;
      const nodes = Array.from({ length: count }, (_, k) => [
        (k / (count - 1)) * width * 1.5 - width * 0.25,
        y + (rand() - 0.5) * height * 0.15,
      ]);
      const vel = nodes.map(() => 0);
      ctx.fillStyle = palette.colors[s % palette.colors.length]!;
      ctx.globalAlpha = dark ? 0.06 : 0.045;
      for (let pass = 0; pass < 420; pass++) {
        for (const [k, node] of nodes.entries()) {
          // A walk with momentum: smooth drifts, not jitter.
          vel[k] = vel[k]! * 0.92 + (rand() - 0.5) * (0.6 + (k / count) * 2.6);
          node[1] += vel[k]!;
        }
        for (let g = 0; g < 900; g++) {
          const t = rand() * (nodes.length - 3);
          const i = Math.floor(t);
          const u = t - i;
          const [p0, p1, p2, p3] = [nodes[i]!, nodes[i + 1]!, nodes[i + 2]!, nodes[i + 3]!];
          const cr = (a: number, b: number, c: number, d: number) =>
            0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
          ctx.fillRect(cr(p0[0]!, p1[0]!, p2[0]!, p3[0]!), cr(p0[1]!, p1[1]!, p2[1]!, p3[1]!), 1.2, 1.2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'monet') {
    // After the Impressionists (Monet's water lilies): no shapes drawn, only short brush dabs, each
    // tinted from a scene beneath – water with willow reflections running down, pads in drifting
    // clusters, a flower here and there. Seen near: dabs; seen whole: a pond.
    const hex = (c: string) => [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16));
    const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
    const [c0, c1, c2, c3, c4] = palette.colors.map(hex) as number[][];
    const pads = Array.from({ length: 26 }, () => ({
      x: rand() * width * 0.9,
      y: height * (0.3 + rand() * 0.7),
      r: 30 + rand() * 70,
    }));
    const scene = (x: number, y: number) => {
      // Water: deep to light by a slow field, the willows' reflections as vertical streaks.
      const deep = fbm(x / 500, y / 260);
      const streak = Math.max(0, fbm(x / 90, 7) * 1.8 - 0.75) * (1.1 - y / height);
      let c = mix(c4!, c1!, deep);
      c = mix(c, c3!, streak * 0.7);
      for (const p of pads) {
        const d = Math.hypot((x - p.x) / 1.8, y - p.y) / p.r;
        if (d < 1) {
          c = mix(mix(c2!, [255, 255, 240], 0.25 * (1 - d)), c, d * d * 0.6);
          if (d < 0.25 && fbm(p.x, p.y) > 0.45) c = mix(c, c0!, 0.85);
        }
      }
      return c;
    };
    const dabs = 16000;
    for (let i = 0; i < dabs; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const [r, g, b] = scene(x, y).map((v) => v + (rand() - 0.5) * 22);
      // Water's strokes lie flat, wobbling a little; dabs grow smaller towards the far top.
      const a = (fbm(x / 300, y / 300) - 0.5) * 0.9;
      const len = 14 + rand() * 26 * (0.5 + y / height);
      ctx.fillStyle = `rgb(${r} ${g} ${b})`;
      ctx.globalAlpha = 0.8 + rand() * 0.2;
      ctx.beginPath();
      ctx.ellipse(x, y, len, 4 + rand() * 5, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'teilung') {
    // Recursive cuts of the field into panes, each with its own soft gradient and a thin line
    // between – mostly left, the right stays open.
    const cut = (x: number, y: number, w: number, h: number, depth: number) => {
      if (depth > 0 && (w > 140 || h > 140) && rand() < 0.9) {
        if (w > h * 1.2 || (w > 140 && rand() < 0.5)) {
          const at = w * (0.3 + rand() * 0.4);
          cut(x, y, at, h, depth - 1);
          cut(x + at, y, w - at, h, depth - 1);
        } else {
          const at = h * (0.3 + rand() * 0.4);
          cut(x, y, w, at, depth - 1);
          cut(x, y + at, w, h - at, depth - 1);
        }
        return;
      }
      const g = ctx.createLinearGradient(x, y, x + w * rand(), y + h);
      g.addColorStop(0, pick(palette.colors));
      g.addColorStop(1, rand() < 0.5 ? palette.ground : pick(palette.colors));
      ctx.globalAlpha = 0.25 + rand() * 0.6;
      ctx.fillStyle = g;
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    };
    cut(0, 0, width * 0.8, height, 6);
    ctx.globalAlpha = 1;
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

  return canvas.toDataURL('image/webp', 0.86);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const names: string[] = [];
let seed = SEED * 1000;
for (const style of STYLES) {
  for (const palette of PALETTES) {
    seed += 1;
    const data = await page.evaluate(draw, { style, palette, seed, width: WIDTH, height: HEIGHT });
    const name = `${style}-${palette.name}.webp`;
    await writeFile(`${OUT}/${name}`, Buffer.from(data.split(',')[1]!, 'base64'));
    names.push(name);
  }
}
await browser.close();

// Every banner as in the head: rounded at the top, running out at the bottom (`COVER_FADE`).
const fade =
  'linear-gradient(to bottom, #000 25%, rgb(0 0 0/.9) 37%, rgb(0 0 0/.7) 49%, rgb(0 0 0/.45) 60%, rgb(0 0 0/.22) 72%, rgb(0 0 0/.07) 84%, transparent 96%)';
await writeFile(
  `${OUT}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>Banner</title>
<style>body{font:14px system-ui;margin:24px;background:#fff;display:grid;grid-template-columns:1fr 1fr;gap:28px 24px}
figure{margin:0}img{width:100%;aspect-ratio:${WIDTH}/${HEIGHT};object-fit:cover;border-radius:10px 10px 0 0;-webkit-mask-image:${fade};mask-image:${fade}}
figcaption{color:#666;margin-top:-6px}</style>
${names.map((n) => `<figure><img src="${n}"><figcaption>${n.replace('.webp', '')}</figcaption></figure>`).join('\n')}`,
);
console.log(`${names.length} banners in ${OUT}/`);
