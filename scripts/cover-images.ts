/**
 * Draws the banners a mailbox's or an area's head can wear (`MailboxCover`), each in the light of
 * the hour (`<motif>-tag`): the ones in their own art styles from `cover-art.ts`, and ten motifs
 * drawn here, two fixed colourings each – of these the menu still offers `strom` and `seide`, the
 * others stay for whoever picked them (their `-tag` drawn anew where `ART` has the motif). Every one as a light and a dark picture of the same composition (same seed) – the head crosses
 * from one to the other with the theme. Wide, calm at the top right (the head's button), and run
 * out at the bottom by the app itself: to white in the light, to the dark ground in the dark.
 *
 * The motifs borrow techniques, not works: Tyler Hobbs' flow fields and watercolour layering,
 * Anders Hoff's sand splines, the Impressionists' dabs (Monet's ponds and poppy fields, Turner's
 * skies), woodcut ranges in haze; the sea, grass and rain on water drawn in code. Seeded: run it
 * again, the same pictures; another SEED, other ones. Renders in the installed Chrome
 * (Playwright); from the repository root:
 *
 *   bun scripts/cover-images.ts                 # all into apps/web/public/covers/
 *   MOTIFS=stern,welle bun scripts/cover-images.ts
 *   SEED=7 MOTIFS=meer,berge bun scripts/cover-images.ts
 *
 * Writes `<motif>-<colouring>-hell.webp` / `-dunkel.webp`, their previews in `klein/`, and
 * brand/covers/index.html to compare them all (light on white, dark on the dark ground).
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { ART, ART_SIZE, SKIES, drawArt, type ArtPalette, type Mode } from './cover-art';

const OUT = 'apps/web/public/covers';
const SHEET = 'brand/covers';
const WIDTH = 2400;
const HEIGHT = 520;
const SEED = Number(process.env.SEED ?? 1);

/** Colours of one picture: a ground and the colours drawn on it (their roles kept light ↔ dark). */
interface Palette {
  ground: string;
  colors: string[];
  dark?: boolean;
}

/** Each colouring as a pair: by day and by night, the same roles in the same order. */
const COLOURINGS: Record<string, { hell: Palette; dunkel: Palette }> = {
  glut: {
    hell: { ground: '#f7f1e6', colors: ['#e63946', '#f4a261', '#1d3557', '#e9c46a', '#c1121f'] },
    dunkel: {
      ground: '#14100f',
      colors: ['#ff5a5f', '#ffb470', '#5b7fb5', '#f2d06b', '#ff2e3b'],
      dark: true,
    },
  },
  ozean: {
    hell: { ground: '#eef4f7', colors: ['#0b4f6c', '#01baef', '#20bf55', '#9fd8ef', '#0d3b66'] },
    dunkel: {
      ground: '#0a121a',
      colors: ['#1e90c8', '#4fd4ff', '#2fe07a', '#3a6f8f', '#7fb8ff'],
      dark: true,
    },
  },
  wald: {
    hell: { ground: '#f3f1e8', colors: ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#3a5a40'] },
    dunkel: {
      ground: '#0e1512',
      colors: ['#3f8a7e', '#52c9b8', '#6f9f63', '#e9c46a', '#a7c99a'],
      dark: true,
    },
  },
  rose: {
    hell: { ground: '#fbf5f3', colors: ['#e5989b', '#9d8189', '#f4acb7', '#d8a7b1', '#ffcad4'] },
    dunkel: {
      ground: '#171114',
      colors: ['#ff8fab', '#c49aa6', '#ff6f91', '#8e6c88', '#ffb3c6'],
      dark: true,
    },
  },
  giverny: {
    hell: { ground: '#eef3ef', colors: ['#e88fa6', '#2f5d7c', '#6f9a5a', '#a8c7a0', '#9cc3d5'] },
    dunkel: {
      ground: '#0d1416',
      colors: ['#ff9fbb', '#2d5f78', '#5f9a4f', '#466f5a', '#1c3f55'],
      dark: true,
    },
  },
  abend: {
    hell: { ground: '#f8f1ea', colors: ['#ff7b54', '#ffb26b', '#939b62', '#ffd56f', '#6b4f4f'] },
    dunkel: {
      ground: '#120d16',
      colors: ['#ff6b6b', '#c06c84', '#4f6a5a', '#f8b195', '#355c7d'],
      dark: true,
    },
  },
  tinte: {
    hell: { ground: '#f5f5f2', colors: ['#111111', '#3a3a3a', '#7a7a7a', '#d62828', '#bdbdbd'] },
    dunkel: {
      ground: '#0f0f10',
      colors: ['#f2f2f2', '#b0b0b0', '#6a6a6a', '#ff4d4d', '#3a3a3a'],
      dark: true,
    },
  },
  polar: {
    hell: { ground: '#f2f4fb', colors: ['#5e60ce', '#48bfe3', '#64dfdf', '#ff6b9a', '#7400b8'] },
    dunkel: {
      ground: '#0e1117',
      colors: ['#5e60ce', '#48bfe3', '#64dfdf', '#ff6b9a', '#7400b8'],
      dark: true,
    },
  },
};

/**
 * The clouds through the day (`wolken-tag`, the user, 2026-12-20): one sky in six lights, each by
 * day and by night – the head shows the one of the hour (`lib/cover-banner.ts`). Roles as the
 * clouds read them: 0 the sky low, 1 the glow under the clouds, 3 their pale tops, 4 the sky high.
 */
const DAY_PARTS: Record<string, { hell: Palette; dunkel: Palette }> = {
  morgen: {
    hell: { ground: '#faf0ec', colors: ['#f2897a', '#ffb085', '#c9b8d8', '#ffe4c2', '#b7a3d6'] },
    dunkel: {
      ground: '#130f18',
      colors: ['#d9707a', '#ff9e78', '#6a5a8a', '#ffd3ae', '#3a2f6a'],
      dark: true,
    },
  },
  vormittag: {
    hell: { ground: '#f0f6f7', colors: ['#9fd6e4', '#fbf1d8', '#b8e0e6', '#ffffff', '#7fb2d6'] },
    dunkel: {
      ground: '#0a1316',
      colors: ['#3f8ea0', '#b9c9b4', '#2c5f6a', '#d8e8ea', '#1f4a5e'],
      dark: true,
    },
  },
  mittag: {
    hell: { ground: '#e8f1fb', colors: ['#3a8ce8', '#ffffff', '#6fb0f2', '#ffffff', '#1858bd'] },
    dunkel: {
      ground: '#08101c',
      colors: ['#2a6fd0', '#d2e3f8', '#2358a8', '#f0f5fb', '#0e2c6a'],
      dark: true,
    },
  },
  nachmittag: {
    hell: { ground: '#f4f2ea', colors: ['#93b6d8', '#f4d7a0', '#c3cfa0', '#fff5df', '#5a86b8'] },
    dunkel: {
      ground: '#100f0e',
      colors: ['#4d6f96', '#d9a85e', '#6c6a4a', '#f0d8a8', '#23375a'],
      dark: true,
    },
  },
  abend: COLOURINGS.abend!,
  nacht: {
    hell: { ground: '#eceef5', colors: ['#5a6698', '#9197c9', '#7a82b0', '#e1e5f4', '#2d3766'] },
    dunkel: {
      ground: '#080a12',
      colors: ['#1f2a52', '#575d98', '#2a3260', '#a9b2df', '#0e1330'],
      dark: true,
    },
  },
};
/**
 * The other motifs through the day: their first colouring (the ranges their blue one, so the
 * day is not all evening; at evening their warm one, where they have it) in each part's light – its colours
 * drawn towards the hour's tint (rosé at dawn, fresh in the forenoon, as they are at noon, golden
 * in the afternoon, glowing at evening, blue by night), and the ground with them.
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
/** Each motif's banner of the hour (`<motif>-tag`): its parts of the day, light and dark. */
const timedParts = (motif: Motif) =>
  motif === 'wolken'
    ? DAY_PARTS
    : Object.fromEntries(
        Object.keys(PART_LIGHT).map((part) => {
          const warm = MOTIFS[motif].find((c) => c === 'abend' || c === 'glut');
          const name =
            part === 'abend' && warm ? warm : motif === 'berge' ? 'ozean' : MOTIFS[motif][0];
          const base = COLOURINGS[name]!;
          return [
            part,
            {
              hell: inLight(base.hell, part, 'hell'),
              dunkel: inLight(base.dunkel, part, 'dunkel'),
            },
          ];
        }),
      );

type Motif =
  | 'strom'
  | 'aquarell'
  | 'seerosen'
  | 'seide'
  | 'berge'
  | 'meer'
  | 'mohn'
  | 'wolken'
  | 'graeser'
  | 'kreise';
/** Ten motifs, two colourings each. */
const MOTIFS: Record<Motif, [string, string]> = {
  strom: ['glut', 'polar'],
  aquarell: ['wald', 'abend'],
  seerosen: ['giverny', 'ozean'],
  seide: ['tinte', 'rose'],
  berge: ['abend', 'ozean'],
  meer: ['ozean', 'glut'],
  mohn: ['wald', 'abend'],
  wolken: ['abend', 'polar'],
  graeser: ['wald', 'giverny'],
  kreise: ['ozean', 'tinte'],
};
const ONLY = process.env.MOTIFS?.split(',');

/** In the page: draws one picture on a canvas – its WebP and a small preview. */
function draw({
  style,
  palette,
  seed,
  width,
  height,
}: {
  style: Motif;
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
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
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
  const dark = !!palette.dark;
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, width, height);

  const blob = (x: number, y: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, `${color}00`);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };

  // Colour helpers for the painted scenes.
  const hex = (c: string) => [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16));
  const mix = (a: number[], b: number[], t: number) =>
    a.map((v, i) => v + (b[i]! - v) * Math.max(0, Math.min(1, t)));
  const [k0, k1, k2, k3, k4] = palette.colors.map(hex) as number[][];
  const kg = hex(palette.ground);
  /**
   * The Impressionists' way: no shapes, only short dabs, each tinted from a scene beneath and laid
   * along a direction (`angleAt`) – near, brush; whole, a picture.
   */
  const paint = (
    scene: (x: number, y: number) => number[],
    angleAt: (x: number, y: number) => number,
    dabs: number,
    size: number,
  ) => {
    // Underpainting: the scene blurred, so no ground shows between the dabs.
    ctx.filter = 'blur(10px)';
    for (let y = -16; y < height + 16; y += 16)
      for (let x = -16; x < width + 16; x += 16) {
        ctx.fillStyle = `rgb(${scene(x, y).join(' ')})`;
        ctx.fillRect(x, y, 17, 17);
      }
    ctx.filter = 'none';
    for (let i = 0; i < dabs; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const [r, g, b] = scene(x, y).map((v) => v + (rand() - 0.5) * 22);
      ctx.fillStyle = `rgb(${r} ${g} ${b})`;
      ctx.globalAlpha = 0.8 + rand() * 0.2;
      ctx.beginPath();
      ctx.ellipse(
        x,
        y,
        size * (0.7 + rand()),
        size * (0.2 + rand() * 0.25),
        angleAt(x, y),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  if (style === 'mohn') {
    // A poppy field in summer (after Monet's fields): sky, a line of trees, the meadow falling
    // towards us; then the poppies, small and many far off, big and few near.
    const poppy = dark ? [255, 77, 90] : [214, 40, 57];
    const hillAt = (x: number) => 0.4 + (fbm(x / 700, 1) - 0.5) * 0.16;
    const scene = (x: number, y: number) => {
      const v = y / height;
      const hill = hillAt(x);
      if (v < hill - 0.1) return mix(mix(kg, k3!, 0.35), k4!, fbm(x / 400, y / 200) * 0.5);
      if (v < hill) return mix(k0!, k1!, fbm(x / 120, y / 60));
      return mix(k2!, k1!, fbm(x / 300, y / 200) * 0.7);
    };
    paint(
      scene,
      (x, y) => (y / height < 0.45 ? 0 : (fbm(x / 200, y / 200) - 0.5) * 1.4),
      18000,
      14,
    );
    for (let i = 0; i < 2200; i++) {
      const x = rand() * width;
      const v = hillAt(x) + 0.03 + rand() ** 0.7 * (1 - hillAt(x));
      if (fbm(x / 260, v * 4) < 0.42) continue;
      const r = 2 + (v - 0.4) * 22 * (0.6 + rand() * 0.6);
      const [cr, cg, cb] = poppy.map((c) => c + (rand() - 0.5) * 40);
      ctx.fillStyle = `rgb(${cr} ${cg} ${cb})`;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.ellipse(x, v * height, r * 1.3, r, (rand() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'wolken') {
    // Evening clouds (after Turner and Constable's skies): a sky deepening upwards, big soft
    // cloud banks brighter than the sky – lit warm at their underside, pale on top – all as brush.
    const light = dark ? mix(k3!, [255, 255, 255], 0.15) : mix([255, 255, 255], k3!, 0.3);
    const sky = (v: number) => mix(mix(k4!, kg, dark ? 0.35 : 0.55), k0!, v * 1.1);
    const scene = (x: number, y: number) => {
      const v = y / height;
      const c = sky(v);
      const cloud = fbm(x / 700 + 3, y / 190) - 0.42 - Math.abs(v - 0.42) * 0.3;
      if (cloud <= 0) return c;
      // Inside: pale above, glowing in the sky's warm colour below.
      const below = Math.max(0, Math.min(1, (fbm(x / 160, y / 70 + 5) - 0.4) * 2 + (v - 0.3)));
      const lit = mix(light, mix(k1!, k0!, 0.4), below * 0.75);
      return mix(c, lit, Math.min(1, cloud * 5));
    };
    paint(scene, (x, y) => (fbm(x / 400, y / 400) - 0.5) * 0.5, 17000, 18);
  }

  if (style === 'berge') {
    // Ranges one behind the other in haze (after the woodcut landscapes): sharp ridges, the far
    // ones pale into the air, the near ones deep; a low sun.
    ctx.filter = 'blur(40px)';
    blob(width * (0.15 + rand() * 0.4), height * 0.35, height * 0.5, palette.colors[3]!, 0.7);
    ctx.filter = 'none';
    const layers = 6;
    for (let layer = 0; layer < layers; layer++) {
      const far = 1 - layer / (layers - 1);
      const y0 = height * (0.3 + layer * 0.11);
      const amp = height * (0.22 - layer * 0.02);
      const off = rand() * 100;
      const ridge = (x: number) => {
        const n = fbm(off + x / (900 - layer * 90), layer);
        return y0 - (1 - Math.abs(n * 2 - 1)) * amp * 1.6 + amp * 0.4;
      };
      const color = mix(hex(palette.colors[layer % 2 === 0 ? 1 : 0]!), kg, far * 0.7);
      const g = ctx.createLinearGradient(0, y0 - amp, 0, height);
      g.addColorStop(0, `rgb(${color.join(' ')})`);
      g.addColorStop(1, `rgb(${mix(color, kg, 0.5).join(' ')})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 4) ctx.lineTo(x, ridge(x));
      ctx.lineTo(width, height);
      ctx.fill();
      // Haze rising between the ranges.
      const haze = ctx.createLinearGradient(0, y0, 0, y0 + height * 0.18);
      haze.addColorStop(0, `rgb(${kg.join(' ')} / 0)`);
      haze.addColorStop(1, `rgb(${kg.join(' ')} / ${0.35 * far + 0.1})`);
      ctx.fillStyle = haze;
      ctx.fillRect(0, y0, width, height);
    }
  }

  if (style === 'meer') {
    // The sea's surface: rows of swell as lines, close and dark below, wide and pale above, foam
    // on their crests.
    let y = height * 0.12;
    let row = 0;
    while (y < height + 20) {
      const depth = y / height;
      const off = rand() * 100;
      const color = mix(mix(mix(k3!, kg, 0.3), k1!, fbm(row, 3)), k0!, depth * 1.1);
      ctx.strokeStyle = `rgb(${color.join(' ')})`;
      ctx.lineWidth = 1.5 + depth * 7;
      ctx.globalAlpha = 0.5 + depth * 0.5;
      ctx.beginPath();
      const crest: [number, number][] = [];
      for (let x = 0; x <= width; x += 6) {
        const wave =
          Math.sin(x / (40 + 120 * depth) + off) * (2 + depth * 9) +
          (fbm(off + x / 500, row) - 0.5) * 40 * depth;
        const yy = y + wave;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
        if (Math.sin(x / (40 + 120 * depth) + off) > 0.93 && fbm(x / 160, row) > 0.55)
          crest.push([x, yy]);
      }
      ctx.stroke();
      ctx.fillStyle = `rgb(${mix(kg, [255, 255, 255], dark ? 0.6 : 0.2).join(' ')})`;
      for (const [cx, cy] of crest) {
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 1, 6 + depth * 14, 1.2 + depth * 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      y += 5 + depth * depth * 34;
      row += 1;
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'graeser') {
    // Tall grass in wind: thousands of blades rising from below, bent by a slow gust, a few seed
    // heads; denser and darker at the foot.
    for (let i = 0; i < 2600; i++) {
      const x = rand() * width;
      const tall = height * (0.35 + rand() * 0.6);
      const lean = (fbm(x / 600, 2) - 0.5) * tall * 1.4 + (rand() - 0.5) * 40;
      const color = pick(palette.colors);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35 + rand() * 0.55;
      const base = height + 10;
      const tipX = x + lean;
      const tipY = base - tall;
      for (let w = 3; w >= 1; w -= 1) {
        ctx.lineWidth = w * (0.6 + rand() * 0.5);
        ctx.beginPath();
        ctx.moveTo(x, base);
        const t = (3 - w) / 3;
        ctx.quadraticCurveTo(
          x + lean * 0.1,
          base - tall * 0.6,
          x + (tipX - x) * (1 - t * 0.3),
          base - tall * (1 - t * 0.3),
        );
        ctx.stroke();
      }
      if (rand() < 0.08) {
        ctx.fillStyle = palette.colors[3]!;
        ctx.beginPath();
        ctx.ellipse(tipX, tipY, 3, 12, Math.atan2(lean, tall), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'kreise') {
    // Rain on still water: rings spreading from where drops fell, crossing each other, fading.
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
    for (let d = 0; d < 13; d++) {
      const cx = rand() * width;
      const cy = height * (0.15 + rand() * 0.9);
      const reach = height * (0.2 + rand() * 0.9);
      ctx.strokeStyle = pick(palette.colors);
      for (let r = 4; r < reach; r += 7 + rand() * 4) {
        ctx.globalAlpha = 0.85 * (1 - r / reach) ** 0.7;
        ctx.lineWidth = 1.5 + (1 - r / reach) * 4;
        ctx.beginPath();
        // Water seen at a slant: the rings flattened.
        ctx.ellipse(cx, cy, r * 1.6, r * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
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
        out.push(
          [ax, ay, av],
          [(ax + bx) / 2 + g(), (ay + by) / 2 + g(), v * (0.7 + rand() * 0.6)],
        );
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

  if (style === 'seide') {
    // After Anders Hoff's sand splines: a smooth curve through a few nodes, the nodes walking a
    // little further every pass (the more to the right, the wilder); every pass laid down as fine
    // grains, so the curve's whole history stays – sheets of sand, dense where it lingered.
    const strands = 5 + Math.floor(rand() * 3);
    for (let s = 0; s < strands; s++) {
      const y = height * (0.25 + (s / strands) * 0.6 + rand() * 0.1);
      const count = 10;
      const nodes = Array.from({ length: count }, (_, k) => [
        (k / (count - 1)) * width * 1.5 - width * 0.25,
        y + (rand() - 0.5) * height * 0.15,
      ]);
      const vel = nodes.map(() => 0);
      ctx.fillStyle = palette.colors[s % palette.colors.length]!;
      ctx.globalAlpha = dark ? 0.11 : 0.08;
      for (let pass = 0; pass < 420; pass++) {
        for (const [k, node] of nodes.entries()) {
          // A walk with momentum: smooth drifts, not jitter.
          vel[k] = vel[k]! * 0.92 + (rand() - 0.5) * (0.6 + (k / count) * 2.6);
          node[1] += vel[k]!;
        }
        for (let g = 0; g < 1400; g++) {
          const t = rand() * (nodes.length - 3);
          const i = Math.floor(t);
          const u = t - i;
          const [p0, p1, p2, p3] = [nodes[i]!, nodes[i + 1]!, nodes[i + 2]!, nodes[i + 3]!];
          const cr = (a: number, b: number, c: number, d: number) =>
            0.5 *
            (2 * b +
              (-a + c) * u +
              (2 * a - 5 * b + 4 * c - d) * u * u +
              (-a + 3 * b - 3 * c + d) * u * u * u);
          ctx.fillRect(
            cr(p0[0]!, p1[0]!, p2[0]!, p3[0]!),
            cr(p0[1]!, p1[1]!, p2[1]!, p3[1]!),
            1.2,
            1.2,
          );
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  if (style === 'seerosen') {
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
    // Water's strokes lie flat, wobbling a little.
    paint(scene, (x, y) => (fbm(x / 300, y / 300) - 0.5) * 0.9, 16000, 20);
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
let seed = SEED * 1000;
for (const [motif, colourings] of Object.entries(MOTIFS) as [Motif, [string, string]][]) {
  for (const colouring of colourings) {
    seed += 1;
    if (ONLY && !ONLY.includes(motif)) continue;
    const name = `${motif}-${colouring}`;
    for (const mode of ['hell', 'dunkel'] as const) {
      const palette = COLOURINGS[colouring]![mode];
      const [full, small] = await page.evaluate(draw, {
        style: motif,
        palette,
        seed,
        width: WIDTH,
        height: HEIGHT,
      });
      await writeFile(`${OUT}/${name}-${mode}.webp`, Buffer.from(full.split(',')[1]!, 'base64'));
      await writeFile(
        `${OUT}/klein/${name}-${mode}.webp`,
        Buffer.from(small.split(',')[1]!, 'base64'),
      );
    }
    made.push(name);
    console.log(name);
  }
}
// The banners of the hour: the same composition as their motif's first, in each part's light.
let motifSeed = SEED * 1000;
const firstSeed: Partial<Record<Motif, number>> = {};
for (const [motif, colourings] of Object.entries(MOTIFS) as [Motif, [string, string]][]) {
  firstSeed[motif] = motifSeed + 1;
  motifSeed += colourings.length;
}
for (const motif of Object.keys(MOTIFS) as Motif[]) {
  if ((ONLY && !ONLY.includes(motif)) || ART[motif]) continue;
  for (const [part, pair] of Object.entries(timedParts(motif))) {
    const name = `${motif}-tag-${part}`;
    for (const mode of ['hell', 'dunkel'] as const) {
      const [full, small] = await page.evaluate(draw, {
        style: motif,
        palette: pair[mode],
        seed: firstSeed[motif]!,
        width: WIDTH,
        height: HEIGHT,
      });
      await writeFile(`${OUT}/${name}-${mode}.webp`, Buffer.from(full.split(',')[1]!, 'base64'));
      await writeFile(
        `${OUT}/klein/${name}-${mode}.webp`,
        Buffer.from(small.split(',')[1]!, 'base64'),
      );
    }
    made.push(name);
    console.log(name);
  }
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
