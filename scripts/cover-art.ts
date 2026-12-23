/**
 * The banners of the hour in their own art styles (`cover-images.ts` renders them): each motif its
 * own technique – oil in long strokes, woodcut, cut paper, ink wash, stained glass, risograph,
 * pixels … – not one brush in other colours. They borrow techniques, not works.
 *
 * The head is about ten times as wide as high (the user, 2026-12-22) and runs out from the middle
 * down: the pictures are long (`ART_SIZE`), what a motif is about stands in the middle and in the
 * upper half. None goes for the look of a photograph. The sun stands where the hour has it.
 */

/** Long as the head: a narrower one cuts its sides, never the thing in the middle. */
export const ART_SIZE = { width: 3600, height: 450 };

/** A picture's colours by their role; the same roles in every light. */
export interface ArtPalette {
  top: string;
  low: string;
  sun: string;
  far: string;
  mid: string;
  near: string;
  deep: string;
  accent: string;
  pale: string;
  ground: string;
}
export type Mode = 'hell' | 'dunkel';
type Pair = Record<Mode, ArtPalette>;

const palette = (colors: string): ArtPalette => {
  const [top, low, sun, far, mid, near, deep, accent, pale, ground] = colors
    .split(' ')
    .map((c) => `#${c}`) as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  return { top, low, sun, far, mid, near, deep, accent, pale, ground };
};
const pair = (hell: string, dunkel: string): Pair => ({
  hell: palette(hell),
  dunkel: palette(dunkel),
});

/** The landscapes' colours, set by hand for each part of the day (top low sun far mid near deep accent pale ground). */
export const SKIES: Record<string, Pair> = {
  morgen: pair(
    '9db4e0 ffd0bd fff1d6 d9a9bf a97fa8 6b5a8e 3b3a66 ff7d6b fff3ea fbede8',
    '1e1d44 c9687a ffd9b0 7d4a72 533a68 33294f 1a1730 ff8a70 ffe3d2 130f18',
  ),
  vormittag: pair(
    '6db7e0 d7f0ec fff6cf 9fcfd0 5fa7a3 2f7d7c 17505a ff8a5c ffffff f0f7f8',
    '0d3346 5fa8a8 f2ecc0 3a7a80 235a62 163f48 0b242b ff9a66 e2f2ee 0a1316',
  ),
  mittag: pair(
    '2f86e6 bfe2fb fff3b0 8dbbe6 4a8fd0 1f62ab 0e3a74 f0483e ffffff f1f6fb',
    '0b2a66 4b93dc fff0b0 2f69b0 1f4d8c 143566 0a1c3a ff5a4d e8f1fb 08101c',
  ),
  nachmittag: pair(
    '6fa3c8 fbe3ae fff0b8 d8bd86 a99a55 6b7a3e 37502f e2703a fffaf0 f7f1e2',
    '233c58 d0964e ffe2a0 8a6f45 5c5a36 3a4429 1d2718 ef7f45 f5e8cc 12100c',
  ),
  abend: pair(
    '5a5fa6 ffb27a ffe08a e88a7a b8557a 6f3c70 37265a ff4d4d fff0e0 f9ebe0',
    '1d1640 e0604f ffc870 8e3a5c 5c2a57 3a1d47 1e1029 ff5f57 ffdcc0 140d16',
  ),
  nacht: pair(
    '2c3a78 a9b6e6 fffbe6 8391c9 5664a8 36427f 1c2554 ffb84d f3f5ff eceef5',
    '070b22 2f3f86 f7f0d0 28346e 1b2553 121a3c 090d20 ffc25e cfd8ff 070912',
  ),
};

/** Every motif's seed – pinned, so one more or less never redraws the others – and its own colours; none: `SKIES`. */
export const ART: Record<string, { seed: number; colors?: Pair }> = {
  mohn: {
    seed: 9,
    colors: pair(
      '7db4e2 f3ead2 fff2c0 9db7c4 7fa35a 4f7f3c 2c4f35 e0332f fffaf0 f5f3ea',
      '14284a 7a86a0 ffe2a0 3f5a70 3f5f38 28452a 12241a ff4a3e e8e4d8 0c100f',
    ),
  },
  seerosen: {
    seed: 6,
    colors: pair(
      '9cc3e0 cfe0e8 fff3c4 7fae9c 5f97b8 5a9150 2f5a6a f08fb0 fff6f4 eef3ef',
      '1c3f63 3f6f8c ffe6a8 2f6a62 1f4c6c 3a7044 0d2536 ff93b8 ffe9ee 0b1216',
    ),
  },
  stern: { seed: 2 },
  tusche: {
    seed: 15,
    colors: pair(
      'dcdad2 f1eee6 d63a2a 9a9c9a 6b6e6e 3c4042 17191b d63a2a fbfaf5 f6f4ee',
      '16181a 26292b e0503c 565c5e 868c8d b4b8b7 e9e8e2 e0503c f6f4ee 0e0f10',
    ),
  },
  glas: {
    seed: 21,
    colors: pair(
      '3d7fd0 9fd4ee ffd24a 5cc0a8 2c9a7a 7a4fb0 1d2030 e8453c fff0c4 f4f4f0',
      '173f8c 2f86b8 ffc02e 1f8a74 156a56 55308c 07080e d42f38 ffdf9a 0b0c12',
    ),
  },
  riso: {
    seed: 14,
    colors: pair(
      'ffb3c7 ffe3a8 ffc628 ff9db5 3a67d8 2747b0 1c2c70 ff4f78 fffaf0 fbf6ea',
      '3a1c3a 5a3a2a f0b020 b03a68 3f6cf0 2c4cc0 0d1330 ff4f78 fff0dc 0f0e14',
    ),
  },
  bauhaus: {
    seed: 18,
    colors: pair(
      '9cc4d8 f2e4c8 f4b52e e9a48c 2f6db5 1f4a86 1c1f26 dc3d2a f7efdd f5f0e4',
      '28506a 4a4236 e0a020 b0604a 2a62a8 1a3c70 0a0b0f d03c2a e8dcc2 101114',
    ),
  },
  blatt: {
    seed: 23,
    colors: pair(
      'f7a8b8 ffd9a0 ffc22e 7ac7a8 2456c8 128a62 1b2050 f2502c fff9ee fbf6ec',
      'a04a68 b87a3a e8a81e 2f8068 2a56c0 0f6a4c 0c1030 e04a2a f4e8d4 0f0f14',
    ),
  },
  marmor: {
    seed: 17,
    colors: pair(
      'cfe4dc eef5f0 d9a441 8fc4b4 3f9484 176657 0a3a36 b87a24 ffffff f3f7f4',
      '0c2b2a 1a4a44 e8b858 1f6e60 124e46 0b332f 041614 c88a30 cfe8de 080f0e',
    ),
  },
  deco: {
    seed: 19,
    colors: pair(
      'e8d9b8 f3e7cc e3b75c 3f7f86 1f5f6c 134552 0b2a36 b9822f fff6de f6f0e2',
      '20303a 2c3f48 e8bf66 1f5560 123e4a 0b2833 050f16 b07a2c ffeec4 0a0d10',
    ),
  },
  opart: {
    seed: 16,
    colors: pair(
      'f4f2ee f4f2ee ffb03a f26a8d 7a4fe0 2f3fb8 15161c ff5a3c fbfaf6 f6f5f1',
      '0c0d12 0c0d12 ffb84a ff6f95 8a62f5 4a5cf0 0b0c11 ff6a4a f3f1ea 0b0c10',
    ),
  },
  pixel: { seed: 13 },
  // One long thing on one colour: top the field, low its lighter disc, the rest the thing's.
  concorde: {
    seed: 31,
    colors: pair(
      'f07c55 f79a75 ffd9a0 d9cbb4 b9a98f 2b3a67 1a2342 d8352a fff6e6 fbf3ee',
      '8c301d a5422b f2b56a c9b799 9c8a70 2b3a67 10162c e8503c f7ead4 140d0b',
    ),
  },
  zeppelin: {
    seed: 32,
    colors: pair(
      'ecbd58 f5d07e fff0c0 d9c7a0 b39c72 7a5a34 3d2a18 c8442c fbf2dc fbf6ea',
      '75511a 8c6526 f0cf80 c4b088 94805a 5a4020 21160b d9553a f0e4c8 120f0a',
    ),
  },
  wal: {
    seed: 33,
    colors: pair(
      '84c3cf a0d4dc f3e6c0 5b9ab8 2f6f98 1f4f78 12304e f08a5c eef4ee f0f7f8',
      '0e3d4e 1a5c72 e8d8a8 a4cfe2 5a9cc2 4489b4 071d2c f08a5c dcebe8 0a1214',
    ),
  },
  zug: {
    seed: 34,
    colors: pair(
      'a3d3b9 bfe2cd fff0c0 d8d2c0 a9a797 2f5d50 17322c e2482f fffaee f2f8f4',
      '1b4a3a 27604c f0dca0 bdb8a6 85847a 1c4038 08191a ee5a3f f4eedc 0b110f',
    ),
  },
  renner: {
    seed: 35,
    colors: pair(
      'a6c5ea c2d8f2 fff0b8 f59a4a f07a24 c4561a 1b2436 ffffff fffaf0 f2f6fb',
      '1b3a63 274c7c f4dc96 f2933f e87022 a94614 080e1a f6f1e4 f7f0e0 0a0e14',
    ),
  },
  kreuzer: {
    seed: 36,
    colors: pair(
      'f6b2bd fbc9d0 fff2c8 7fd0c6 36aaa2 1f7f7c 23272f e0403c fffaf4 fcf4f5',
      '7c3144 944258 f0d8a0 6cc0b6 2f9c95 17645f 0c0f14 ee5048 f6ecdf 140c0f',
    ),
  },
  achter: {
    seed: 37,
    colors: pair(
      'f3c9a2 f8dabd fff0c8 e3a878 b8683c 7a3a2a 2c1e2a d8412f fffaf0 fcf5ee',
      '6b3f26 835236 f0c890 a86c44 c87a4a d89a6a 1a1014 e8553f f8ecd8 130e0b',
    ),
  },
  rakete: {
    seed: 38,
    colors: pair(
      '98a5ea b4bdf2 ffd25a d6d4e0 a5a5bd 3c4690 1b2050 f2553c fffaf4 f4f5fc',
      '1c2460 2a3478 ffc84a c4c2d4 8a8aa8 2f3880 090c26 f4603f f6f0e8 0a0b14',
    ),
  },
  dackel: {
    seed: 39,
    colors: pair(
      'b9d49c cce0b6 fff0b0 c4814a 9a5528 6e3818 2c1810 e2432f fff8ea f5f9f0',
      '3a5a2c 4a6e3a f0dc98 bd7a44 94502a 623014 140a06 ee5540 f6ecd8 0d110a',
    ),
  },
  saturn: {
    seed: 40,
    colors: pair(
      'bba4e6 ccbaef fff0c4 f0a868 e88a5a b85a6a 3c2668 ffd27a fff6e8 f7f4fc',
      '2c1d54 3c2a6c ffe6a8 f0a060 d97a50 a04a62 100a24 ffca6a fdf0dc 0d0a14',
    ),
  },
  stift: {
    seed: 41,
    colors: pair(
      '8db2f0 a9c6f6 ffd44e f7bd2c e09a14 c98a5c 1c2540 ee6f7c fbe3c0 f1f5fc',
      '1c3d86 294e9e ffd048 f2b524 c98610 b87a4c 0a1024 e8647a f6dcb4 0a0d15',
    ),
  },
  bruecke: {
    seed: 42,
    colors: pair(
      'cfdcd9 dfe8e5 fff2d0 e0694a cf4a2e a03420 5c1f18 a8bfbd f6faf8 f4f8f7',
      '263c44 34505a f0dcb0 f58a68 e4593c a83a26 2a0f0c 466a74 d8e4e2 0b1012',
    ),
  },
  // Eigen's own three: the company and its two products, each in its colour on the website.
  eigen: {
    seed: 54,
    colors: pair(
      'f2c766 f9de9c ffd968 b7c07c 86a955 4c7d45 22392f e0483a fffaf0 fbf6e9',
      '5e3468 7d4c84 ffd05c 6f7a52 47703c 2d5437 0f1b1c e4543f f6ecd6 100b12',
    ),
  },
  workspace: {
    seed: 55,
    colors: pair(
      '7398f2 98b5f7 ffd257 f3bd84 cf8247 2f9a7c 18213f f2604c fffaf0 f1f4fd',
      '2440a6 3354bf ffcc4c e8ae74 b06c3a 34957a 0a1026 f0604e f6eeda 0a0c17',
    ),
  },
  platform: {
    seed: 56,
    colors: pair(
      '5cc096 a4e3c2 ffc93c ff8f70 4f7df0 1fae78 0c2b24 f0553c fffdf6 eef8f2',
      '052019 0c4435 ffcf5a ff8a6b 5b8cff 4dffb0 03100d ff5f4a eafff5 050d0a',
    ),
  },
  // „Alle“'s own (`PAGE_COVERS`), one for each page: not among those to pick.
  gesichter: {
    seed: 43,
    colors: pair(
      '8fdcc4 b4ebd8 ffd45c ffa9b4 7fb4f7 b79bf2 1b2333 ff7f66 fffdf7 f0faf6',
      '16564a 1f6a5b ffce52 f79dab 74a9ee ab8fea 0b1220 fb7a62 fbf5e8 09120f',
    ),
  },
  messer: {
    seed: 44,
    colors: pair(
      'f3cd62 f9df8c fff4cf cfd6da 9aa6ae 65727c 252b36 dc3a2c fffaf0 fcf7e8',
      '6f5210 8a6819 f2dc9a b9c2c8 8a969f 56626c 11141b dd4334 f6eedb 120f08',
    ),
  },
  zettel: {
    seed: 45,
    colors: pair(
      '9fc6ee bcd9f5 ffd95c f7a8ac 8fd0b0 c08a52 22304d e9604f fffcf4 f1f6fc',
      '1b3f6a 27527f f2c748 e08d94 6fb596 a5723f 0b1526 ea6655 f5eedd 0a0e15',
    ),
  },
  ordner: {
    seed: 46,
    colors: pair(
      'a9cda0 c0dcb6 f6c244 e98a6a 4d86b8 2d5f58 22302c dd4b38 fffaee f4f9f1',
      '2c4f2f 3a633c efb93c d87a5c 4479aa 28564f 0c1511 df5442 f4ecd9 0b110b',
    ),
  },
  wochenzug: {
    seed: 47,
    colors: pair(
      '9fb0f4 bcc8f9 ffd45c 8fe0c4 ffa3b8 4560c4 1f2650 ff7a5f fffdf6 f3f5fd',
      '262f74 333e8c f8cb52 7fd0b5 f293a8 5c78dc 0b0f2a f9735a f8f2e4 0a0c18',
    ),
  },
  flieger: {
    seed: 49,
    colors: pair(
      'cda9ec dfc4f6 ffd76a e6dcf2 b9a6d3 8a72b0 2c2145 ff7a66 fffdf8 f8f3fc',
      '62408a 75509f f6cb5c cfc2e0 a08cbe 71599a 120b1f f9735f f8f1e6 0f0a14',
    ),
  },
  telefon: {
    seed: 50,
    colors: pair(
      'f6a9c0 fbc6d5 ffd766 7fd3cb 2f9f9b 1f7476 1d2836 ec5548 fffaf3 fdf3f6',
      '78304a 8d3f5b f5c94f 74c6be 2f9894 1c686a 0b111a ee5f52 f7ecdf 130b0f',
    ),
  },
  haeuser: {
    seed: 58,
    colors: pair(
      '7ccbd6 a9e0e6 ffd25a f7a9b0 5fae8c 3f6fb8 1d2b40 ef6a4e fffaf0 f0f9fa',
      '17505e 226878 ffcf52 e58f9a 4d9a7a 4a7cc6 0a121c e9634a f6eedb 091214',
    ),
  },
  voegel: {
    seed: 57,
    colors: pair(
      '8f9ff2 b3bffa ffd45c 86dcc0 ffa3b8 4a5fc4 1c2448 ff7059 fffdf6 f2f4fd',
      '2a3580 37449a f8cb52 78cdb1 f293a8 5f77d8 0b0f28 f9684f f8f2e4 0a0c18',
    ),
  },
  diaprojektor: {
    seed: 53,
    colors: pair(
      'e8c79b f2dcb8 ffd35a 8cc7bd 4f8fa8 2f5f78 2a2430 e4553f fffaf0 fbf5ea',
      '6e4a31 825c3f f5c84f 7dbab0 5b9ab2 2c5a72 120d10 ea5f48 f8efdd 100c09',
    ),
  },
  jahresplan: {
    seed: 51,
    colors: pair(
      'c6cdd8 d8dde5 e9b949 aeb8c6 7f90a8 3d5575 1f2d42 e2513f fbfbf9 f5f6f8',
      '232b36 2e3744 e3b24a 46546a 6f84a3 a9bcd6 0d131b ea5b48 eef1f4 0b0e12',
    ),
  },
  jahreszeiten: {
    seed: 52,
    colors: pair(
      '8fbfe4 e6eef0 fff0c0 a9c3cf 7fa06a 5b7f48 4a3a34 e8742c ffffff f4f5f1',
      '16294a 5b6f8e ffe0a0 3b5268 3c5638 2b4030 17120f e8742c e9eef4 0b0f12',
    ),
  },
  luftpost: {
    seed: 48,
    colors: pair(
      'f4a283 f8b99e ffe0a8 f2dfcb d9b9a4 3f6fb0 38283a dc3f38 fffaf2 fcf3ee',
      '82402a 9a5038 f2cc90 dcc6b0 b8967f 4778bb 160d14 e04a42 f7ecdc 130c0a',
    ),
  },
};

/** In the page (self-contained): draws one picture on a canvas – its WebP and a small preview. */
export function drawArt({
  style,
  colors,
  dark,
  part,
  seed,
  width: W,
  height: H,
}: {
  style: string;
  colors: ArtPalette;
  dark: boolean;
  part: string;
  seed: number;
  width: number;
  height: number;
}): [string, string] {
  type C = number[];
  // mulberry32: the same seed, the same banner.
  let state = (seed * 7919) >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a: number, b: number) => a + rand() * (b - a);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const step = (a: number, b: number, v: number) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  // Gradient noise, 0 … 1 around 0.5.
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j]!, perm[i]!];
  }
  const P = new Uint8Array(512).map((_, i) => perm[i & 255]!);
  const GX = Float32Array.from({ length: 256 }, (_, i) => Math.cos((i / 256) * Math.PI * 2));
  const GY = Float32Array.from({ length: 256 }, (_, i) => Math.sin((i / 256) * Math.PI * 2));
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const at = (dx: number, dy: number) => {
      const g = P[P[(xi + dx) & 255]! + ((yi + dy) & 255)]!;
      return GX[g]! * (fx - dx) + GY[g]! * (fy - dy);
    };
    const a = at(0, 0) * (1 - u) + at(1, 0) * u;
    const b = at(0, 1) * (1 - u) + at(1, 1) * u;
    return clamp(0.5 + (a * (1 - v) + b * v) * 0.75);
  };
  const fbm = (x: number, y: number, octaves = 5) => {
    let sum = 0;
    let amp = 0.5;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x + o * 17.3, y + o * 9.1) * amp;
      total += amp;
      amp *= 0.5;
      x *= 2.03;
      y *= 2.03;
    }
    return sum / total;
  };
  /** Rounded heaps (clouds) – `ridged` turned over: sharp crests. */
  const billow = (x: number, y: number, octaves = 5) => {
    let sum = 0;
    let amp = 0.5;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      sum += Math.abs(noise(x + o * 11.7, y + o * 5.3) * 2 - 1) * amp;
      total += amp;
      amp *= 0.5;
      x *= 2.1;
      y *= 2.1;
    }
    return sum / total;
  };
  const ridged = (x: number, y: number, octaves = 5) => 1 - billow(x, y, octaves) * 1.6;

  const rgb = (c: string): C => [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16));
  const mix = (a: C, b: C, t: number): C => {
    const k = clamp(t);
    return [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k];
  };
  const css = (c: C, alpha = 1) =>
    `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(' ')} / ${alpha})`;
  const light = (c: C, by: number): C => c.map((v) => v * by);
  const top = rgb(colors.top);
  const low = rgb(colors.low);
  const sun = rgb(colors.sun);
  const far = rgb(colors.far);
  const mid = rgb(colors.mid);
  const near = rgb(colors.near);
  const deep = rgb(colors.deep);
  const accent = rgb(colors.accent);
  const pale = rgb(colors.pale);
  const ground = rgb(colors.ground);

  // Where the hour has the sun (by night the moon).
  const [sunU, sunV] = (
    {
      morgen: [0.24, 0.36],
      vormittag: [0.32, 0.24],
      mittag: [0.44, 0.18],
      nachmittag: [0.58, 0.24],
      abend: [0.68, 0.36],
      nacht: [0.6, 0.2],
    } as Record<string, [number, number]>
  )[part]!;
  const sunX = sunU * W;
  const sunY = sunV * H;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = css(ground);
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  /** Every pixel from a function of its place. */
  const pixels = (at: (x: number, y: number) => C) => {
    const image = ctx.createImageData(W, H);
    const d = image.data;
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i += 4) {
        const c = at(x, y);
        d[i] = c[0]!;
        d[i + 1] = c[1]!;
        d[i + 2] = c[2]!;
        d[i + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  };
  /** What is drawn, changed pixel by pixel. */
  const over = (at: (c: C, x: number, y: number) => C) => {
    const d = ctx.getImageData(0, 0, W, H).data;
    pixels((x, y) => {
      const i = (y * W + x) * 4;
      return at([d[i]!, d[i + 1]!, d[i + 2]!], x, y);
    });
  };
  const disc = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  /**
   * What is drawn, painted over in oil: strokes from broad to fine, each in the colour beneath
   * its start, following `angleAt` as long as the colour holds; the finer ones only where the
   * broad ones miss the picture. Bristles leave lighter and darker streaks.
   */
  const oil = (
    angleAt: (x: number, y: number) => number,
    sizes = [22, 11, 5],
    unrest = 16,
    long = 9,
  ) => {
    const src = ctx.getImageData(0, 0, W, H).data;
    const at = (d: Uint8ClampedArray, x: number, y: number): C => {
      const i = (clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 4;
      return [d[i]!, d[i + 1]!, d[i + 2]!];
    };
    const off = (a: C, b: C) =>
      Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!);
    for (const [layer, r] of sizes.entries()) {
      const now = ctx.getImageData(0, 0, W, H).data;
      const count = Math.round((W * H) / (r * r * 1.1));
      for (let i = 0; i < count; i++) {
        let x = rand() * W;
        let y = rand() * H;
        const c = at(src, x, y);
        if (layer > 0 && off(c, at(now, x, y)) < 34 && rand() > 0.12) continue;
        const tint = c.map((v) => v + (rand() - 0.5) * unrest) as C;
        const points: [number, number][] = [[x, y]];
        for (let s = 0; s < long; s++) {
          const a = angleAt(x, y);
          x += Math.cos(a) * r * 0.7;
          y += Math.sin(a) * r * 0.7;
          if (s > 1 && off(c, at(src, x, y)) > 60) break;
          points.push([x, y]);
        }
        const line = (shift: number, w: number, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.beginPath();
          for (const [k, [px, py]] of points.entries()) {
            const a = angleAt(px, py) + Math.PI / 2;
            const to: [number, number] = [px + Math.cos(a) * shift, py + Math.sin(a) * shift];
            if (k === 0) ctx.moveTo(...to);
            else ctx.lineTo(...to);
          }
          ctx.stroke();
        };
        line(0, r * 1.25, css(tint, 0.94));
        line(-r * 0.32, r * 0.16, css(light(tint, 1.13), 0.55));
        line(r * 0.3, r * 0.18, css(light(tint, 0.87), 0.5));
        if (r > 8) line(r * 0.05, r * 0.1, css(light(tint, rand() < 0.5 ? 1.08 : 0.93), 0.5));
      }
    }
  };
  let grain = 6;

  if (style === 'mohn') {
    // A poppy meadow in summer, in oil: high clouds, blue hills, poplars, the poppies thick
    // towards us.
    const meadow = Float32Array.from(
      { length: W },
      (_, x) => H * (0.25 + (fbm(x / 800, 1, 2) - 0.5) * 0.12),
    );
    pixels((x, y) => {
      const m = meadow[x]!;
      if (y < m) {
        const c = mix(top, low, step(0, 0.4, y / H));
        const cloud = step(0.5, 0.7, fbm(x / 380 + 2, y / 95, 5));
        const s = mix(
          mix(c, sun, Math.exp(-Math.hypot(x - sunX, y - sunY) / 260) * 0.6),
          pale,
          cloud * 0.85,
        );
        const hill = m - 26 - fbm(x / 300 + 8, 3, 4) * 62;
        return y > hill ? mix(far, low, (y - hill) / 150) : s;
      }
      const v = (y - m) / (H - m);
      const g = mix(
        mix(mid, sun, 0.42),
        near,
        step(0, 0.7, v) * 0.75 + (fbm(x / 190, y / 46, 4) - 0.5),
      );
      return mix(g, deep, step(0.56, 0.74, fbm(x / 120 + 4, y / 40, 4)) * v * 0.8);
    });
    for (let i = 0; i < 46; i++) {
      const group = pick([0.1, 0.16, 0.37, 0.41, 0.63, 0.86, 0.92]);
      const x = (group + between(-0.035, 0.035)) * W;
      const slim = rand() < 0.5;
      const h = slim ? between(38, 72) : between(18, 36);
      const w = slim ? h * 0.13 : h * 0.7;
      const y = meadow[clamp(Math.floor(x), 0, W - 1)]! + 6;
      ctx.fillStyle = css(mix(deep, near, rand() * 0.6));
      for (let k = 0; k < 26; k++) {
        // Leaves in heaps, narrower towards the top.
        const f = rand();
        ctx.fillStyle = css(
          mix(mix(deep, near, rand() * 0.8), sun, f > 0.6 && rand() < 0.4 ? 0.22 : 0),
        );
        disc(
          x + between(-1, 1) * w * Math.sin((0.15 + (1 - f) * 0.75) * Math.PI) ** 0.7,
          y - f * h,
          w * between(0.28, 0.5) + 2,
        );
      }
    }
    oil(
      (x, y) =>
        y < meadow[clamp(Math.floor(x), 0, W - 1)]!
          ? (fbm(x / 300, y / 200, 2) - 0.5) * 1.6
          : -Math.PI / 2 + (fbm(x / 260, y / 160, 2) - 0.5) * 2.6,
      [18, 8, 4],
      24,
      6,
    );
    const flowers = Array.from({ length: 4200 }, () => {
      const x = rand() * W;
      const m = meadow[Math.floor(x)]!;
      const v = rand() ** 1.15;
      return { x, y: m + 5 + v * (H - m), v };
    }).sort((a, b) => a.y - b.y);
    for (const { x, y, v } of flowers) {
      if (fbm(x / 340 + 5, v * 3.4, 3) < 0.44 - v * 0.03) continue;
      // Large already where the head still shows them, not only at the picture's foot.
      const r = 2.6 + Math.min(1, v * 2.4) * 11.5 * between(0.65, 1.2);
      const red = mix(accent, rand() < 0.3 ? sun : deep, rand() * 0.24);
      ctx.fillStyle = css(light(red, 0.78));
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.2, r * 1.25, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let p = 0; p < (r > 5 ? 4 : 1); p++) {
        ctx.fillStyle = css(light(red, between(0.92, 1.2)));
        ctx.beginPath();
        ctx.ellipse(
          x + between(-0.5, 0.5) * r,
          y + between(-0.45, 0.2) * r,
          r * between(0.6, 0.85),
          r * between(0.35, 0.6),
          between(-0.7, 0.7),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      if (r > 8) {
        ctx.fillStyle = css(light(deep, 0.6));
        disc(x, y, r * 0.2);
      }
    }
  }

  if (style === 'jahreszeiten') {
    // The year from January to December, in oil: a tree for each month in one long meadow.
    const twelve = (list: string) =>
      list.split(' ').map((c) => {
        const day = rgb(`#${c}`);
        return dark ? mix(light(day, 0.62), top, 0.16) : day;
      });
    const crowns = twelve(
      'e4ecf4 cdd9e2 bccb86 f6b3cd f3c9dc 7cb84e 4f9a45 6f9c3c dfb03a ea7a2c bb452f e9f0f7',
    );
    const grounds = twelve(
      'f0f5fa dfe8ee b9c98c 9dcc6e 8ac45c 93c255 e4ca5c e2b84c c7a94e bb8442 98795a edf2f8',
    );
    /** A colour of the year at `x`, one month running into the next. */
    const at = (list: C[], x: number) => {
      const m = clamp((x / W) * 12 - 0.5, 0, 11);
      const i = Math.min(10, Math.floor(m));
      return mix(list[i]!, list[i + 1]!, step(0.2, 0.8, m - i));
    };
    const meadow = Float32Array.from(
      { length: W },
      (_, x) => 196 + Math.sin(x / 330) * 9 + (fbm(x / 420, 4, 2) - 0.5) * 26,
    );
    pixels((x, y) => {
      const m = meadow[x]!;
      if (y >= m) {
        const g = at(grounds, x + (fbm(x / 90, y / 30, 3) - 0.5) * 260);
        return light(g, 1.04 - ((y - m) / H) * 0.35 + (fbm(x / 70, y / 16, 3) - 0.5) * 0.34);
      }
      const hill = m - 14 - fbm(x / 240 + 6, 2, 4) * 58;
      if (y > hill) return mix(mix(far, at(grounds, x), 0.42), low, (y - hill) / 130);
      const cloud = step(0.52, 0.72, fbm(x / 330 + 3, y / 80, 5));
      return mix(mix(top, low, step(0, 200, y)), pale, cloud * (dark ? 0.22 : 0.75));
    });
    const trees = Array.from({ length: 12 }, (_, i) => {
      // The first beside the page's name at the head's left.
      const x = 430 + i * ((W - 790) / 11) + between(-22, 22);
      return { i, x, foot: meadow[Math.round(x)]! + 12, r: between(43, 51) };
    });
    ctx.lineCap = 'round';
    /** Each tree's boughs: which way, how long, how thick. */
    const boughs = trees.map(() =>
      Array.from({ length: 11 }, (_, k) => ({
        a: -Math.PI / 2 + (k / 10 - 0.5) * 2.9 + between(-0.1, 0.1),
        long: between(0.7, 1.05),
        wide: between(3, 5),
      })),
    );
    const wood = (x: number, foot: number, r: number, list: (typeof boughs)[number]) => {
      const cy = foot - r * 2.02;
      ctx.fillStyle = css(deep);
      ctx.beginPath();
      ctx.moveTo(x - 9, foot + 2);
      ctx.quadraticCurveTo(x - 4, foot - r * 0.5, x - 4, cy + r * 0.4);
      ctx.lineTo(x + 4, cy + r * 0.4);
      ctx.quadraticCurveTo(x + 4, foot - r * 0.5, x + 10, foot + 2);
      ctx.fill();
      ctx.strokeStyle = css(deep);
      for (const { a, long, wide } of list) {
        const tip: [number, number] = [x + Math.cos(a) * long * r, cy + Math.sin(a) * long * r];
        ctx.lineWidth = wide;
        ctx.beginPath();
        ctx.moveTo(x, cy + r * 0.55);
        ctx.quadraticCurveTo(x + Math.cos(a) * long * r * 0.45, cy + r * 0.12, ...tip);
        ctx.stroke();
        ctx.lineWidth = wide * 0.5;
        ctx.beginPath();
        ctx.moveTo((x + tip[0]) / 2, (cy + r * 0.2 + tip[1]) / 2);
        ctx.lineTo(tip[0] + Math.cos(a + 1.2) * r * 0.26, tip[1] + Math.sin(a + 1.2) * r * 0.2);
        ctx.stroke();
      }
    };
    /** A crown in heaps, no ball: where they stand (in its radius), how large. */
    const heaps = trees.map(() => [
      [between(-0.12, 0.12), between(-0.42, -0.28), 0.66],
      [between(-0.62, -0.48), between(-0.02, 0.2), 0.58],
      [between(0.46, 0.62), between(-0.06, 0.18), 0.6],
      [between(-0.12, 0.12), between(0.1, 0.24), 0.62],
    ]);
    for (const { i, x, foot, r } of trees) {
      // Its shadow on the grass or the snow.
      ctx.fillStyle = css(light(grounds[i]!, 0.72), 0.7);
      ctx.beginPath();
      ctx.ellipse(x + 16, foot + 3, r * 1.15, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      // In leaf, its boughs stay inside the crown.
      const bare = i < 2 || i > 10;
      wood(
        x,
        foot,
        r,
        boughs[i]!.map((bough) => (bare ? bough : { ...bough, long: bough.long * 0.55 })),
      );
      const cy = foot - r * 2.02;
      // Bare in winter, thin at its ends, thick from April to October.
      const leaves = [0, 0, 70, 230, 240, 260, 260, 250, 230, 200, 90, 0][i]!;
      for (let k = 0; k < leaves; k++) {
        const heap = pick(heaps[i]!);
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * heap[2]!;
        const lit = -Math.sin(a) * (d / heap[2]!) - 0.2 * heap[1]!;
        ctx.fillStyle = css(light(crowns[i]!, 0.9 + lit * 0.2 + between(-0.08, 0.08)));
        disc(
          x + (heap[0]! + Math.cos(a) * d) * r * 1.12,
          cy + (heap[1]! + Math.sin(a) * d) * r * 0.94,
          between(5, 10),
        );
      }
    }
    oil(
      (x, y) => {
        const near12 = trees[clamp(Math.floor((x / W) * 12), 0, 11)]!;
        const dx = x - near12.x;
        const dy = y - (near12.foot - near12.r * 2.02);
        if (Math.hypot(dx, dy) < near12.r * 1.2)
          return Math.atan2(dy, dx) + Math.PI / 2 + (fbm(x / 26, y / 26, 2) - 0.5) * 5;
        return y < meadow[clamp(Math.floor(x), 0, W - 1)]!
          ? (fbm(x / 260, y / 150, 2) - 0.5) * 2
          : (fbm(x / 200, y / 90, 2) - 0.5) * 1.1;
      },
      [13, 7, 3.4],
      20,
      5,
    );
    // The bare ones clear again, snow along their boughs.
    for (const { i, x, foot, r } of trees) {
      if (i > 1 && i < 11) continue;
      wood(x, foot, r, boughs[i]!);
      const cy = foot - r * 2.02;
      for (const { a, long } of boughs[i]!)
        for (let k = 0; k < 7; k++) {
          const t = between(0.5, 1.02) * long * r;
          ctx.fillStyle = css(crowns[i]!);
          disc(x + Math.cos(a) * t, cy + Math.sin(a) * t - 3, between(2.4, 5.4));
        }
    }
    // What each month lets fall: snow, blossom, leaves – and what stands in its meadow.
    for (const { i, x, foot, r } of trees) {
      const snow = i === 0 || i === 1 || i === 11;
      const falls = snow ? 95 : i === 3 || i === 4 ? 46 : i > 7 ? 52 : 0;
      for (let k = 0; k < falls; k++) {
        ctx.fillStyle = css(snow ? pale : light(crowns[i]!, between(0.86, 1.14)), 0.95);
        disc(x + between(-150, 150), between(snow ? 20 : foot - r, foot + 34), between(1.8, 3.8));
      }
      if (i > 3 && i < 8)
        for (let k = 0; k < 60; k++) {
          ctx.fillStyle = css([accent, sun, pale][k % 3]!, 0.95);
          disc(x + between(-150, 150), foot + between(4, 60), between(2, 4));
        }
    }
    grain = 5;
  }

  if (style === 'seerosen') {
    // A lily pond in oil: the sky and the willows upside down in the water, pads lying flat on
    // it in drifts, their flowers open.
    const pads = Array.from({ length: 11 }, () => ({ x: rand() * W, y: H * between(0.12, 0.92) }))
      .flatMap((drift) =>
        Array.from({ length: 9 }, () => {
          const y = clamp(drift.y + between(-55, 55), 34, H);
          return {
            x: drift.x + between(-210, 210),
            y,
            r: (20 + (y / H) * 52) * between(0.7, 1.25),
          };
        }),
      )
      .sort((a, b) => a.y - b.y);
    pixels((x, y) => {
      const v = y / H;
      const cloud = step(0.42, 0.72, fbm(x / 330, y / 170 + 7, 4));
      let c = mix(mix(top, mid, v), pale, cloud * 0.62);
      const willow = step(0.5, 0.66, fbm(x / 130 + 3, y / 900, 4)) * (1.15 - v);
      c = mix(c, mix(far, deep, fbm(x / 34, y / 240, 3)), willow * 0.88);
      return mix(c, sun, Math.exp(-Math.abs(x - sunX) / 130) * 0.42 * (1 - v * 0.5));
    });
    for (const p of pads) {
      ctx.fillStyle = css(mix(deep, mid, 0.25), 0.75);
      ctx.beginPath();
      ctx.ellipse(p.x + 4, p.y + p.r * 0.16, p.r * 1.75, p.r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const notch = rand() * Math.PI * 2;
      const g = ctx.createLinearGradient(p.x, p.y - p.r * 0.5, p.x, p.y + p.r * 0.5);
      g.addColorStop(0, css(mix(near, sun, 0.5)));
      g.addColorStop(1, css(mix(near, deep, rand() * 0.45)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.ellipse(p.x, p.y, p.r * 1.7, p.r * 0.46, 0, notch, notch + Math.PI * 1.88);
      ctx.fill();
    }
    oil((x, y) => (fbm(x / 260, y / 160, 2) - 0.5) * 1.1, [17, 9, 4], 26, 7);
    for (const p of pads) {
      if (rand() > 0.36) continue;
      const r = p.r * 0.52;
      const tone = rand() < 0.45 ? pale : mix(accent, pale, rand() * 0.45);
      for (const ring of [1, 0.68, 0.4])
        for (let k = 0; k < 9; k++) {
          const a = Math.PI + (k / 8) * Math.PI + between(-0.1, 0.1);
          ctx.fillStyle = css(light(mix(accent, tone, 1.1 - ring * 0.55), between(0.9, 1.08)));
          ctx.beginPath();
          ctx.ellipse(
            p.x + Math.cos(a) * r * ring * 0.75,
            p.y - r * 0.18 + Math.sin(a) * r * ring * 0.62,
            r * 0.46,
            r * 0.17,
            a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      ctx.fillStyle = css(sun);
      disc(p.x, p.y - r * 0.24, r * 0.17);
    }
  }

  if (style === 'stern') {
    // The sky as one current, in long strokes: whirls, lights with rings around them, a village's
    // hills, a cypress.
    const whirls = [
      { x: 0.4 * W, y: 0.34 * H, r: 150, k: 1 },
      { x: 0.51 * W, y: 0.46 * H, r: 105, k: -1 },
      { x: 0.1 * W, y: 0.4 * H, r: 90, k: 1 },
      { x: 0.86 * W, y: 0.42 * H, r: 115, k: -1 },
    ];
    const lights = [
      { x: 0.72 * W, y: 0.27 * H, r: 46 },
      ...Array.from({ length: 12 }, (_, i) => ({
        x: ((i + between(0.2, 0.8)) / 12) * W,
        y: H * between(0.07, 0.5),
        r: between(9, 19),
      })),
    ].filter(
      (s, i, all) =>
        i === 0 ||
        (Math.hypot(s.x - all[0]!.x, s.y - all[0]!.y) > 170 &&
          !whirls.some((w) => Math.hypot(w.x - s.x, w.y - s.y) < w.r * 0.9)),
    );
    const hill = (x: number) => H * 0.72 - (fbm(x / 420 + 4, 2, 3) - 0.4) * 190;
    const flow = (x: number, y: number) => {
      if (y > hill(x)) return (fbm(x / 240, y / 160 + 3, 2) - 0.5) * 2.4 - 0.1;
      let ax = 1;
      let ay = Math.sin(x / 210 + fbm(x / 500, y / 300, 2) * 5) * 0.55;
      for (const w of whirls) {
        const d = Math.hypot(x - w.x, y - w.y);
        const pull = Math.exp(-((d / w.r) ** 2)) * 7;
        const inward = 0.22;
        ax += pull * ((-(y - w.y) / (d + 1)) * w.k - ((x - w.x) / (d + 1)) * inward);
        ay += pull * (((x - w.x) / (d + 1)) * w.k - ((y - w.y) / (d + 1)) * inward);
      }
      for (const s of lights) {
        const d = Math.hypot(x - s.x, y - s.y);
        const pull = Math.exp(-((d / (s.r * 3.1)) ** 2)) * 12;
        ax += pull * (-(y - s.y) / (d + 1));
        ay += pull * ((x - s.x) / (d + 1));
      }
      return Math.atan2(ay, ax);
    };
    pixels((x, y) => {
      if (y > hill(x)) {
        const n = fbm(x / 130, y / 60, 4);
        return mix(mix(near, deep, step(0.35, 0.65, n)), mid, step(0.6, 0.75, n) * 0.6);
      }
      const bands = fbm(x / 240, y / 40 + Math.sin(x / 210) * 1.4, 3);
      let c = mix(mix(top, near, dark ? 0.15 : 0.35), mix(far, low, y / H), step(0.3, 0.72, bands));
      for (const w of whirls) {
        const d = Math.hypot(x - w.x, y - w.y);
        const a = Math.atan2(y - w.y, x - w.x);
        const arm = 0.5 + 0.5 * Math.sin(a * w.k * -1 * 2 + d / 15);
        c = mix(c, mix(pale, low, 0.3), Math.exp(-((d / w.r) ** 2)) * arm * 0.95);
      }
      for (const s of lights) {
        const d = Math.hypot(x - s.x, y - s.y);
        const ring = 0.62 + 0.38 * Math.cos(d / (s.r * 0.34));
        c = mix(c, mix(sun, pale, 0.25), Math.exp(-((d / (s.r * 2.5)) ** 2)) * ring);
        c = mix(c, mix(sun, accent, 0.32), 1 - step(s.r * 0.75, s.r, d));
      }
      return c;
    });
    const cypress = (x0: number, tall: number, w: number) => {
      ctx.fillStyle = css(mix(deep, near, 0.12));
      ctx.beginPath();
      ctx.moveTo(x0 - w, H);
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        ctx.lineTo(x0 - w * (1 - f) ** 0.7 * between(0.7, 1.1) + Math.sin(f * 7) * 9, H - f * tall);
      }
      for (let i = n; i >= 0; i--) {
        const f = i / n;
        ctx.lineTo(x0 + w * (1 - f) ** 0.7 * between(0.7, 1.1) + Math.sin(f * 7) * 9, H - f * tall);
      }
      ctx.fill();
    };
    cypress(W * 0.235, H * 0.93, 62);
    cypress(W * 0.262, H * 0.6, 40);
    oil(flow, [15, 9, 6], 34, 11);
  }

  if (style === 'tusche') {
    // Ink wash: steep hills one behind the other, dark at their crest and running out into the
    // mist below; a red sun, a few birds.
    const layers = 6;
    const crests = Array.from({ length: layers }, (_, l) => {
      const f = l / (layers - 1);
      const humps = Array.from({ length: 7 + l }, () => ({
        x: rand() * W,
        h: between(0.1, 0.42) * H * (1.05 - f * 0.25),
        w: between(60, 190),
      }));
      return Float32Array.from({ length: W }, (_, x) => {
        let up = 0;
        for (const h of humps)
          up = Math.max(up, h.h * Math.exp(-(Math.abs((x - h.x) / h.w) ** 2.4)));
        return H * (0.5 + f * 0.34) - up - (fbm(x / 34 + l * 8, l, 4) - 0.5) * 34;
      });
    });
    const sx = W * (0.3 + sunU * 0.5);
    const sy = H * 0.24;
    pixels((x, y) => {
      let c = mix(ground, mix(top, ground, 0.35), step(0.35, 0.85, fbm(x / 520, y / 210, 4)) * 0.8);
      const edge = 58 + (fbm(x / 26, y / 26, 3) - 0.5) * 7;
      const d = Math.hypot(x - sx, y - sy);
      c = mix(c, accent, (1 - step(edge - 3, edge + 2, d)) * (0.8 + fbm(x / 40, y / 40, 3) * 0.3));
      for (let l = 0; l < layers; l++) {
        const down = y - crests[l]![x]!;
        if (down < 0) continue;
        const f = l / (layers - 1);
        const tone = 0.24 + f * 0.7;
        const wet = fbm(x / 80 + l * 5, y / 60, 4);
        const strokes = ridged(x / 26 + l * 3, y / 120 + x / 300, 4);
        const run = Math.exp(-down / (H * (0.12 + f * 0.09)));
        const ink =
          tone * run * (0.62 + wet * 0.55 + strokes * 0.3) + tone * 0.35 * Math.exp(-down / 5);
        // Mist first – what is behind goes pale –, then this hill's ink.
        c = mix(c, ground, clamp(down / 26) * 0.86);
        c = mix(c, mix(mix(far, near, f), deep, f * run), clamp(ink) * clamp(down / 1.5));
      }
      return c;
    });
    ctx.strokeStyle = css(deep, 0.85);
    for (let i = 0; i < 11; i++) {
      const x = sx + between(-420, 230);
      const y = sy + between(-70, 60);
      const s = between(6, 13);
      ctx.lineWidth = s * 0.2;
      ctx.beginPath();
      ctx.moveTo(x - s * 1.4, y - s * 0.5);
      ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.75, x, y);
      ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.85, x + s * 1.5, y - s * 0.35);
      ctx.stroke();
    }
    grain = 8;
  }

  if (style === 'glas') {
    // Stained glass: panes in rings around the sun, held in lead, light coming through them
    // unevenly.
    const cx = sunX;
    const cy = H * 0.34;
    const sites: { x: number; y: number; c: C; tone: number }[] = [];
    const hills = (x: number) => H * 0.62 - Math.sin(x / 260 + 1) * 52 - Math.sin(x / 110) * 18;
    for (let ring = 0; ring * 58 < W; ring++) {
      const r = ring * 58 + (ring ? 16 : 0);
      const count = ring === 0 ? 1 : Math.max(8, Math.round((r * Math.PI * 2) / 78 / 8) * 8);
      const turn = ring * 0.37;
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + turn;
        const x = cx + Math.cos(a) * r + between(-7, 7) * Math.min(3, ring);
        const y = cy + Math.sin(a) * r + between(-7, 7) * Math.min(3, ring);
        if (x < -120 || x > W + 120 || y < -120 || y > H + 120) continue;
        const ray = Math.floor((((a % (Math.PI * 2)) + Math.PI * 2) / (Math.PI * 2)) * 16) % 2;
        let c: C;
        if (ring < 2) c = ring === 0 ? pale : sun;
        else if (y > hills(x) + 74) c = pick([mid, far, top]);
        else if (y > hills(x)) c = pick([mid, mid, far, near]);
        else if (ring === 2) c = accent;
        else if (ring === 3) c = pick([accent, sun, near]);
        else c = ray ? pick([top, top, near, low]) : pick([low, low, sun, pale, accent]);
        sites.push({ x, y, c, tone: between(0.84, 1.14) });
      }
    }
    const cell = 110;
    const cols = Math.ceil(W / cell) + 4;
    const buckets = new Map<number, typeof sites>();
    for (const s of sites) {
      const key = (Math.floor(s.y / cell) + 2) * cols + Math.floor(s.x / cell) + 2;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(s);
    }
    pixels((x, y) => {
      const bx = Math.floor(x / cell) + 2;
      const by = Math.floor(y / cell) + 2;
      const close: typeof sites = [];
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) close.push(...(buckets.get((by + j) * cols + bx + i) ?? []));
      let a = close[0]!;
      let best = Infinity;
      for (const s of close) {
        const d = (s.x - x) ** 2 + (s.y - y) ** 2;
        if (d < best) [a, best] = [s, d];
      }
      let edge = Infinity;
      for (const s of close) {
        if (s === a) continue;
        const l = Math.hypot(s.x - a.x, s.y - a.y);
        edge = Math.min(edge, ((s.x - x) ** 2 + (s.y - y) ** 2 - best) / (2 * l));
      }
      const streaks = fbm(x / 120 + a.x, y / 16 + a.y, 3);
      const through = Math.exp(-Math.hypot(x - cx, y - cy) / 520);
      let c = light(a.c, a.tone * (0.8 + streaks * 0.34) + through * 0.12);
      c = mix(c, pale, step(0.62, 0.8, streaks) * 0.3 + through * 0.18);
      c = light(c, 0.76 + step(3, 20, edge) * 0.26);
      const lead = mix(deep, pale, clamp(1 - Math.abs(edge - 1.5)) * 0.32);
      return mix(lead, c, step(3.2, 4.8, edge));
    });
  }

  if (style === 'riso') {
    // A risograph print: three inks in dots at their own angle, laid over each other, never
    // quite in register, on rough paper.
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
    const print = (
      color: C,
      angle: number,
      pitch: number,
      tone: (x: number, y: number) => number,
    ) => {
      ctx.fillStyle = css(color);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const n = Math.ceil(Math.hypot(W, H) / pitch / 2) + 1;
      ctx.beginPath();
      for (let j = -n; j <= n; j++)
        for (let i = -n; i <= n; i++) {
          const x = W / 2 + (i * cos - j * sin) * pitch;
          const y = H / 2 + (i * sin + j * cos) * pitch;
          if (x < -pitch || y < -pitch || x > W + pitch || y > H + pitch) continue;
          const t = clamp(tone(x, y));
          if (t < 0.02) continue;
          const r = pitch * 0.74 * Math.sqrt(t);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
      ctx.fill();
    };
    const ring = (x: number, y: number, cx: number, cy: number, r: number) =>
      step(2, -2, Math.hypot(x - cx, y - cy) - r);
    const cx = W * (0.24 + sunU * 0.42);
    const cy = H * 0.36;
    /** A range of plain pointed peaks: how high it stands, and whether this side is in the light. */
    const range = (offset: number, tops: [number, number][]) => (x: number) => {
      let y = H * offset;
      let lit = false;
      for (const [at, tall] of tops) {
        const up = tall * H - Math.abs(x - at * W) * 0.72;
        if (H * offset - up < y) [y, lit] = [H * offset - up, x < at * W];
      }
      return { y, lit };
    };
    const back = range(0.62, [
      [0.05, 0.34],
      [0.21, 0.24],
      [0.5, 0.4],
      [0.68, 0.26],
      [0.86, 0.44],
    ]);
    const front = range(0.72, [
      [0.13, 0.42],
      [0.31, 0.52],
      [0.42, 0.3],
      [0.6, 0.46],
      [0.76, 0.34],
      [0.97, 0.42],
    ]);
    const bars = Array.from({ length: 9 }, (_, i) => ({
      x: ((i + rand() * 0.7) / 9) * W,
      y: H * between(0.05, 0.34),
      l: between(90, 230),
    }));
    // Yellow: the sky's low light and a second disc.
    print(sun, 0.1, 13, (x, y) =>
      Math.max(
        step(0.02, 0.75, y / H) * 0.62,
        ring(x, y, cx + 640, H * 0.24, 92),
        ring(x, y, cx - 700, H * 0.3, 54),
      ),
    );
    // Pink: the sun, full above and thinning below, with bars cut through it; the far range.
    print(accent, 1.31, 9, (x, y) => {
      const cut = y > cy + 14 && (y - cy) % 34 < 8 + (y - cy) * 0.07 ? 0 : 1;
      const p = back(x);
      return Math.max(
        ring(x, y, cx, cy, 168) * cut * (1.02 - ((y - cy + 168) / 336) * 0.45),
        y > p.y ? (p.lit ? 0.34 : 0.8) - (y - p.y) / (H * 1.3) : 0,
      );
    });
    // Blue, printed last and covering by night: the front range, clouds as bars.
    if (dark) ctx.globalCompositeOperation = 'source-over';
    const cover = new Path2D();
    if (dark) {
      cover.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) cover.lineTo(x, front(x).y);
      cover.lineTo(W, H);
      ctx.fillStyle = css(deep);
      ctx.fill(cover);
    }
    print(mid, 0.72, 9, (x, y) => {
      const p = front(x);
      return y > p.y ? (p.lit ? 0.4 : 1) - (y - p.y) / (H * 1.5) : 0;
    });
    ctx.strokeStyle = css(dark ? pale : mid);
    ctx.lineWidth = 9;
    for (const b of bars)
      for (const [dx, dy, k] of [
        [0, 0, 1],
        [38, 15, 0.8],
        [-24, 30, 0.55],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(b.x + dx, b.y + dy);
        ctx.lineTo(b.x + dx + b.l * k, b.y + dy);
        ctx.stroke();
      }
    ctx.globalCompositeOperation = 'source-over';
    over((c, x, y) => {
      const miss = step(0.7, 0.8, noise(x / 3.4, y / 3.4)) * 0.3;
      return mix(c, ground, miss);
    });
    grain = 5;
  }

  if (style === 'bauhaus') {
    // Tiles of plain forms – quarter, half and whole circles, stripes, steps – in few colours.
    const size = 120;
    const inks = [accent, sun, mid, deep, pale, far, top, near];
    const weights = [3, 3, 3, 2.4, 3, 1.6, 1.6, 1.4];
    const total = weights.reduce((a, b) => a + b, 0);
    const ink = (not: C[]): C => {
      for (;;) {
        let r = rand() * total;
        for (const [i, w] of weights.entries())
          if ((r -= w) <= 0) {
            if (!not.includes(inks[i]!)) return inks[i]!;
            break;
          }
      }
    };
    for (let row = 0; row * size < H; row++)
      for (let col = 0; col * size < W; col++) {
        const a = ink([]);
        const b = ink([a]);
        const c = ink([a, b]);
        ctx.save();
        ctx.beginPath();
        ctx.rect(col * size, row * size, size, size);
        ctx.clip();
        ctx.fillStyle = css(a);
        ctx.fillRect(col * size, row * size, size, size);
        ctx.translate(col * size + size / 2, row * size + size / 2);
        ctx.rotate((Math.floor(rand() * 4) * Math.PI) / 2);
        const h = size / 2;
        ctx.fillStyle = css(b);
        const kind = Math.floor(rand() * 9);
        if (kind === 0) disc(-h, -h, size);
        if (kind === 1) {
          disc(-h, -h, size);
          ctx.fillStyle = css(c);
          disc(-h, -h, size * 0.62);
          ctx.fillStyle = css(a);
          disc(-h, -h, size * 0.28);
        }
        if (kind === 2) {
          disc(0, -h, h);
          disc(0, h, h);
        }
        if (kind === 3) {
          disc(0, 0, h * 0.8);
          ctx.fillStyle = css(c);
          disc(0, 0, h * 0.34);
        }
        if (kind === 4) for (let s = 0; s < 4; s++) ctx.fillRect(-h, -h + s * 30 + 8, size, 15);
        if (kind === 5) {
          ctx.beginPath();
          ctx.moveTo(-h, -h);
          ctx.lineTo(h, -h);
          ctx.lineTo(-h, h);
          ctx.fill();
        }
        if (kind === 6) {
          ctx.fillRect(-h, -h, h, size);
          ctx.fillStyle = css(c);
          ctx.beginPath();
          ctx.arc(0, 0, h * 0.72, -Math.PI / 2, Math.PI / 2);
          ctx.fill();
          ctx.fillStyle = css(a);
          ctx.beginPath();
          ctx.arc(0, 0, h * 0.72, Math.PI / 2, Math.PI * 1.5);
          ctx.fill();
        }
        if (kind === 7)
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) disc(-45 + i * 30, -45 + j * 30, 7.5);
        if (kind === 8) {
          disc(-h, 0, h);
          ctx.fillStyle = css(c);
          disc(h, 0, h);
        }
        ctx.restore();
      }
    grain = 9;
  }

  if (style === 'blatt') {
    // Gouache paper cut with scissors: fields of colour, on each a leaf or seaweed cut in one go.
    const inks = [accent, mid, near, sun, top, deep, far, pale];
    let x = -30;
    let last: C = pale;
    while (x < W) {
      const w = between(190, 330);
      let y = -10;
      while (y < H) {
        const h = rand() < 0.45 ? H + 20 : between(230, 300);
        const back = pick(inks.filter((c) => c !== last));
        // Far enough from its ground in lightness to read.
        const lum = (c: C) => c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
        const apart = inks.filter((c) => Math.abs(lum(c) - lum(back)) > 58);
        const leaf = pick(apart.length ? apart : [pale]);
        last = back;
        ctx.save();
        ctx.beginPath();
        // Cut by hand: no edge quite straight.
        ctx.moveTo(x + between(-5, 5), y + between(-5, 5));
        ctx.lineTo(x + w + between(-5, 7), y + between(-5, 5));
        ctx.lineTo(x + w + between(-5, 7), y + h + between(-5, 5));
        ctx.lineTo(x + between(-5, 5), y + h + between(-5, 5));
        ctx.closePath();
        ctx.fillStyle = css(back);
        ctx.fill();
        ctx.clip();
        ctx.translate(x + w / 2, y + Math.min(h, 330) / 2 + 8);
        ctx.rotate(between(-0.42, 0.42) + (rand() < 0.3 ? Math.PI : 0));
        const tall = Math.min(h, 330) * 0.43;
        ctx.strokeStyle = css(leaf);
        ctx.fillStyle = css(leaf);
        const lobes = 3 + Math.floor(rand() * 3);
        const bend = between(-0.35, 0.35);
        const spine = (t: number): [number, number] => [Math.sin(t * 2.4) * bend * tall, -t * tall];
        ctx.lineWidth = 22;
        ctx.beginPath();
        for (let t = -1; t <= 0.8; t += 0.1) ctx.lineTo(...spine(t));
        ctx.stroke();
        for (let k = 0; k <= lobes; k++) {
          const t = -0.82 + (k / lobes) * 1.55;
          const [sx, sy] = spine(t);
          const reach =
            w * 0.36 * Math.sin(((k + 0.9) / (lobes + 1.9)) * Math.PI) * between(0.85, 1.15);
          for (const side of [-1, 1]) {
            const ex = sx + side * reach;
            const ey = sy - reach * between(0.35, 0.7);
            // A lobe: narrow at the stem, round at its end.
            const fat = between(17, 25);
            const a = Math.atan2(ey - sy, ex - sx);
            ctx.beginPath();
            ctx.moveTo(sx - Math.sin(a) * 6, sy + Math.cos(a) * 6);
            ctx.quadraticCurveTo(
              (sx + ex) / 2 - Math.sin(a) * fat * 0.6 * side,
              (sy + ey) / 2 + Math.cos(a) * fat + 9,
              ex - Math.sin(a) * fat,
              ey + Math.cos(a) * fat,
            );
            ctx.arc(ex, ey, fat, a + Math.PI / 2, a - Math.PI / 2, true);
            ctx.quadraticCurveTo(
              (sx + ex) / 2,
              (sy + ey) / 2 + 2,
              sx + Math.sin(a) * 6,
              sy - Math.cos(a) * 6,
            );
            ctx.fill();
          }
        }
        disc(...spine(0.82), 15);
        ctx.restore();
        y += h;
      }
      x += w;
    }
    // Gouache: the brush still to be seen in the colour.
    over((c, px, py) => light(c, 0.955 + fbm(px / 90, py / 9, 3) * 0.09));
    grain = 8;
  }

  if (style === 'marmor') {
    // Marble: colour folded into itself again and again, veins of gold along the folds.
    pixels((x, y) => {
      const u = x / 520;
      const v = y / 380;
      const qx = fbm(u, v, 4);
      const qy = fbm(u + 5.2, v + 1.3, 4);
      const rx = fbm(u + 3.4 * qx + 1.7, v + 3.4 * qy + 9.2, 4);
      const ry = fbm(u + 3.4 * qx + 8.3, v + 3.4 * qy + 2.8, 4);
      const f = fbm(u + 3.6 * rx, v + 3.6 * ry, 5);
      let c = mix(deep, near, step(0.22, 0.42, f));
      c = mix(c, mid, step(0.38, 0.54, f));
      c = mix(c, far, step(0.5, 0.64, f + (qx - 0.5) * 0.3));
      c = mix(c, pale, step(0.56, 0.78, f + (ry - 0.5) * 0.45) * 0.95);
      c = mix(c, deep, step(0.56, 0.72, rx) * 0.45);
      const fine = Math.abs(((f * 9 + rx * 3) % 1) - 0.5);
      c = mix(c, pale, step(0.05, 0, fine) * 0.22);
      const width = 0.004 + step(0.45, 0.75, fbm(u * 2 + 4, v * 2, 3)) * 0.017;
      const vein = Math.max(
        step(width, width * 0.35, Math.abs(rx - 0.5)),
        step(width * 0.8, width * 0.25, Math.abs(qy + ry * 0.4 - 0.72)),
      );
      const shine = fbm(x / 46, y / 30 + x / 90, 3);
      const gold = mix(
        mix(accent, light(accent, 0.7), 0.5),
        mix(sun, pale, 0.45),
        step(0.35, 0.68, shine),
      );
      return mix(c, gold, vein);
    });
  }

  if (style === 'deco') {
    // Fans of the twenties: scales over scales, rays and arcs drawn in gold.
    const r = 132;
    const gold = ctx.createLinearGradient(0, 0, W, H * 1.6);
    for (let i = 0; i <= 14; i++)
      gold.addColorStop(i / 14, css(i % 2 ? mix(sun, pale, 0.42) : mix(sun, accent, 0.62)));
    const rows = Math.ceil(H / (r / 2)) + 3;
    for (let row = -1; row < rows; row++)
      for (let col = -1; col <= W / (r * 2) + 1; col++) {
        const x = col * r * 2 + (row % 2 ? r : 0);
        const y = row * (r / 2) + r * 0.55;
        const g = ctx.createRadialGradient(x, y, 8, x, y, r);
        const tone = pick([near, near, mid, deep, far]);
        g.addColorStop(0, css(light(tone, 1.18)));
        g.addColorStop(1, css(mix(tone, deep, 0.62)));
        ctx.fillStyle = g;
        disc(x, y, r);
        ctx.strokeStyle = gold;
        ctx.fillStyle = gold;
        for (const [at, w] of [
          [r - 2, 5],
          [r - 13, 1.8],
          [r * 0.6, 2.4],
          [r * 0.54, 1.2],
          [r * 0.2, 2.4],
        ] as const) {
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.arc(x, y, at, Math.PI, Math.PI * 2);
          ctx.stroke();
        }
        const rays = 14;
        for (let k = 0; k <= rays; k++) {
          const a = Math.PI + (k / rays) * Math.PI;
          ctx.lineWidth = k % 2 ? 1.1 : 2.2;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
          ctx.lineTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13));
          ctx.stroke();
          if (k < rays) {
            const b = a + Math.PI / rays / 2;
            disc(x + Math.cos(b) * r * 0.81, y + Math.sin(b) * r * 0.81, 2.6);
          }
        }
        for (let k = 1; k < 7; k++) {
          const a = Math.PI + (k / 7) * Math.PI;
          ctx.beginPath();
          ctx.ellipse(
            x + Math.cos(a) * r * 0.37,
            y + Math.sin(a) * r * 0.37,
            17,
            3.6,
            a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
  }

  if (style === 'opart') {
    // Op art: straight stripes over a surface that swells and sinks – flat lines, seen as depth.
    const bumps = [
      { x: 0.2, y: 0.36, r: 250, k: 0.95 },
      { x: 0.46, y: 0.5, r: 330, k: -0.8 },
      { x: 0.66, y: 0.28, r: 230, k: 0.95 },
      { x: 0.9, y: 0.52, r: 280, k: 0.85 },
    ];
    const at = (x: number, y: number) => {
      let px = x;
      let py = y;
      let shade = 0;
      for (const b of bumps) {
        const dx = x - b.x * W;
        const dy = y - b.y * H;
        const d = Math.hypot(dx, dy) / b.r;
        if (d >= 1) continue;
        const f = (1 - d * d) ** 2 * b.k;
        px -= dx * f * 0.72;
        py -= dy * f * 0.72;
        shade += ((-dx * 0.5 - dy) / b.r) * f * 2.2;
      }
      return { t: (px + py * 0.42 + Math.sin(py / 120) * 26) / 34, shade };
    };
    pixels((x, y) => {
      const { t, shade } = at(x, y);
      const wide = Math.abs(at(x + 1, y).t - t) + Math.abs(at(x, y + 1).t - t) + 0.001;
      const s = Math.abs((((t % 2) + 2) % 2) - 1);
      const on = clamp((s - 0.5) / wide + 0.5);
      const u = x / W + (y / H) * 0.12;
      const hue =
        u < 0.35
          ? mix(near, mid, u / 0.35)
          : u < 0.65
            ? mix(mid, far, (u - 0.35) / 0.3)
            : mix(far, sun, (u - 0.65) / 0.4);
      const a = dark ? light(hue, 0.95 + shade * 0.5) : light(hue, 0.96 + shade * 0.3);
      const b = dark ? light(ground, 1 + shade) : light(pale, 1 + Math.min(0, shade * 0.3));
      return mix(b, a, on);
    });
  }

  if (style === 'pixel') {
    // Pixels as on an old console: few colours, dithered into each other, ranges, firs, a lake.
    const px = 6;
    const w = W / px;
    const h = Math.ceil(H / px);
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    const s = small.getContext('2d')!;
    const image = s.createImageData(w, h);
    const put = (x: number, y: number, c: C) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      image.data.set([c[0]!, c[1]!, c[2]!, 255], (Math.floor(y) * w + Math.floor(x)) * 4);
    };
    const get = (x: number, y: number): C => {
      const i = (y * w + x) * 4;
      return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
    };
    const shore = Math.round(h * 0.64);
    const steps = Array.from({ length: 6 }, (_, i) =>
      mix(mix(top, low, i / 4), sun, i === 5 ? 0.45 : 0),
    );
    const sx = Math.round(sunU * w);
    const sy = Math.round(h * (0.12 + sunV * 0.55));
    const range = (l: number) =>
      Array.from({ length: w }, (_, x) =>
        Math.round(
          shore - (ridged(x / (62 - l * 16) + l * 9, l * 4, 4) - 0.2) * (38 - l * 15) - (l ? 3 : 7),
        ),
      );
    const ranges = [range(0), range(1)];
    for (let y = 0; y < shore; y++)
      for (let x = 0; x < w; x++) {
        const d = bayer[(y % 4) * 4 + (x % 4)]! / 16;
        const at = (y / shore) * 5;
        let c = steps[Math.min(5, Math.floor(at + d))]!;
        const r = Math.hypot(x - sx, y - sy);
        if (r < 13 + d * 7) c = mix(c, sun, 0.45);
        if (r < 8.5) c = sun;
        const cloud = fbm(x / 34 + 3, y / 8, 4) + (fbm(x / 90, y / 22 + 2, 2) - 0.5) * 0.5;
        if (cloud > 0.62)
          c = cloud > 0.665 || fbm(x / 34 + 3, (y - 2) / 8, 4) < 0.6 ? pale : mix(pale, low, 0.55);
        for (const [l, line] of ranges.entries()) {
          const m = line[x]!;
          if (y < m) continue;
          const lit =
            (line[Math.min(w - 1, x + 2)]! - line[Math.max(0, x - 2)]!) * (sunU < 0.5 ? -1 : 1) < 0;
          const base = l ? near : mid;
          c = lit ? mix(base, l ? mid : far, 0.55) : base;
          if (!l && y - m < 5 + ((x * 7) % 5) && m < shore - 17)
            c = lit ? pale : mix(pale, far, 0.55);
        }
        put(x, y, c);
      }
    // Firs along the shore.
    for (let x = 2; x < w; x += 2 + Math.floor(rand() * 5)) {
      const wood = fbm(x / 46 + 6, 2, 3);
      if (wood < 0.44) continue;
      const tall = Math.round(7 + wood * 13 + rand() * 6);
      for (let j = 0; j < tall; j++) {
        const half = Math.floor(((j % 4) + 1) * 0.55 + (j / tall) * 3.1);
        for (let i = -half; i <= half; i++)
          put(x + i, shore - tall + j, (sunU < 0.5 ? i < 0 : i > 0) ? mix(deep, near, 0.42) : deep);
      }
    }
    for (let x = 0; x < w; x++) put(x, shore - 1, deep);
    // The lake: all of it upside down, in rows that drift.
    for (let y = shore; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from = clamp(shore - 1 - Math.round((y - shore) * 1.5), 0, shore - 1);
        const shift = Math.round(Math.sin(y * 2.1) * (1 + (y - shore) / 9));
        let c = mix(get(clamp(x + shift, 0, w - 1), from), near, 0.34);
        if (noise(x / 9, y * 0.9) > 0.72) c = mix(low, pale, 0.4);
        put(x, y, c);
      }
    s.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, w * px, h * px);
    ctx.imageSmoothingEnabled = true;
    grain = 0;
  }

  // The posters: one colour, its grain, and one long thing in the middle.
  const posters: Record<string, () => void> = {};
  /**
   * Where each stands: how large, how far down its own middle (0/0, x along it) – all of it in
   * the part the head shows clearly, above where the picture runs out.
   */
  const places: Record<string, [number, number]> = {
    concorde: [0.95, 190],
    zeppelin: [0.85, 160],
    wal: [0.92, 138],
    zug: [0.94, 138],
    renner: [0.92, 150],
    kreuzer: [0.88, 154],
    achter: [1, 150],
    rakete: [0.92, 156],
    dackel: [0.8, 173],
    saturn: [0.86, 160],
    stift: [0.94, 164],
    bruecke: [0.92, 188],
    eigen: [1, 158],
    workspace: [0.96, 162],
    gesichter: [0.95, 152],
    messer: [0.8, 160],
    zettel: [0.95, 189],
    ordner: [0.77, 160],
    wochenzug: [0.98, 122],
    luftpost: [0.77, 158],
    flieger: [0.98, 142],
    telefon: [0.9, 140],
    voegel: [0.95, 146],
    haeuser: [0.95, 146],
    diaprojektor: [0.95, 150],
    jahresplan: [0.98, 146],
  };
  const path = (d: string) => new Path2D(d);
  const fill = (p: Path2D, c: C, alpha = 1) => {
    ctx.fillStyle = css(c, alpha);
    ctx.fill(p);
  };
  const line = (p: Path2D, c: C, w: number, alpha = 1) => {
    ctx.strokeStyle = css(c, alpha);
    ctx.lineWidth = w;
    ctx.stroke(p);
  };
  /** Sprayed shade, as with a dry brush: grains of a colour in a shape, thick where `at` says so. */
  const spray = (
    p: Path2D | null,
    c: C,
    [x0, y0, x1, y1]: [number, number, number, number],
    at: (x: number, y: number) => number,
    alpha = 0.8,
  ) => {
    ctx.save();
    if (p) ctx.clip(p);
    ctx.fillStyle = css(c, alpha);
    const count = ((x1 - x0) * (y1 - y0)) / 2.6;
    for (let i = 0; i < count; i++) {
      const x = between(x0, x1);
      const y = between(y0, y1);
      if (rand() < at(x, y)) ctx.fillRect(x, y, 1.7, 1.7);
    }
    ctx.restore();
  };
  /** Draws within a shape only. */
  const inside = (p: Path2D, drawing: () => void) => {
    ctx.save();
    ctx.clip(p);
    drawing();
    ctx.restore();
  };
  const oval = (x: number, y: number, rx: number, ry = rx, turn = 0) => {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    return p;
  };
  const box = (x: number, y: number, w: number, h: number, r = 0) => {
    const p = new Path2D();
    p.roundRect(x, y, w, h, r);
    return p;
  };
  /** Streaks of passing air behind it. */
  const wind = (x0: number, x1: number, y0: number, y1: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const x = between(x0, x1);
      const y = between(y0, y1);
      const l = between(90, 420);
      const g = ctx.createLinearGradient(x, 0, x + l, 0);
      g.addColorStop(0, css(pale, 0));
      g.addColorStop(1, css(pale, between(0.25, 0.6)));
      ctx.fillStyle = g;
      ctx.fill(box(x, y, l, between(1.5, 4), 2));
    }
  };

  posters.concorde = () => {
    wind(-1500, -560, -70, 60, 22);
    const fin = path('M-268,-28 C-340,-38 -400,-72 -452,-132 L-524,-136 L-546,-70 L-566,-12 Z');
    fill(fin, pale);
    inside(fin, () => {
      fill(path('M-430,-140 L-560,-140 L-590,0 L-500,0 Z'), near);
      fill(path('M-404,-140 L-428,-140 L-498,0 L-470,0 Z'), accent);
    });
    line(path('M-512,-128 L-540,-26'), deep, 1.6, 0.5);
    const body = path(
      'M604,12 C540,0 480,-12 420,-23 C390,-29 350,-31 300,-31 L-330,-31 C-440,-30 -530,-20 -606,-7 C-530,8 -430,25 -330,29 L300,29 C420,29 520,23 604,12 Z',
    );
    fill(body, pale);
    inside(body, () => {
      fill(box(-640, 6, 1300, 6), near);
      fill(box(-640, 14, 1300, 3), accent);
    });
    spray(body, mid, [-610, -5, 604, 32], (_, y) => step(2, 30, y) * 0.75);
    // The visor over the needle's root.
    fill(path('M412,-23 C440,-19 466,-14 484,-10 L470,-5 C446,-7 424,-11 404,-15 Z'), deep);
    for (let x = 372; x > -330; x -= 15) fill(box(x, -13, 6, 7, 2.5), deep, 0.85);
    // The delta, edge on, the engines under it.
    const nacelle = path('M-128,34 L-160,66 L-392,64 L-446,52 L-446,34 Z');
    fill(nacelle, far);
    spray(nacelle, near, [-450, 34, -120, 68], (_, y) => step(38, 66, y));
    fill(path('M-128,34 L-160,66 L-176,66 L-150,34 Z'), deep);
    line(path('M-270,40 L-290,65'), deep, 2, 0.6);
    fill(path('M236,18 C100,20 -160,20 -470,16 L-500,28 C-300,44 -30,44 236,18 Z'), mid);
    fill(path('M236,18 C100,20 -160,20 -470,16 L-476,20 C-200,28 60,28 236,18 Z'), pale);
  };

  posters.zeppelin = () => {
    const half = (y: number) =>
      `C-520,${-66 * y} -330,${-92 * y} -60,${-94 * y} C240,${-96 * y} 500,${-70 * y} 580,0`;
    for (const d of [
      'M-396,-52 L-470,-122 L-566,-122 L-552,-14 Z',
      'M-396,52 L-470,118 L-566,118 L-552,14 Z',
    ]) {
      const p = path(d);
      fill(p, accent);
      spray(p, deep, [-570, -125, -390, 120], (x) => step(-400, -580, x) * 0.5);
    }
    const body = path(`M-580,0 ${half(1)} C500,70 240,96 -60,94 C-330,92 -520,66 -580,0 Z`);
    fill(body, pale);
    inside(body, () => {
      for (const y of [-0.8, -0.5, -0.17, 0.17, 0.5, 0.8])
        line(path(`M-580,0 ${half(y)}`), mid, 1.8, 0.6);
      for (let x = -470; x < 560; x += 74) {
        const p = new Path2D();
        p.ellipse(x, 0, 17, 98, 0, -Math.PI / 2, Math.PI / 2);
        line(p, mid, 1.5, 0.45);
      }
    });
    spray(body, near, [-580, -96, 580, 96], (x, y) => step(-22, 104, y + x * 0.02) * 0.95, 0.7);
    spray(
      body,
      [255, 255, 255],
      [-500, -96, 500, -20],
      (_, y) => Math.exp(-(((y + 58) / 16) ** 2)) * 0.5,
    );
    const mid2 = path('M-420,-9 L-500,-22 L-590,-20 L-590,20 L-500,22 L-420,9 Z');
    fill(mid2, accent);
    spray(mid2, deep, [-590, 0, -420, 24], () => 0.35);
    const cabin = path(
      'M150,88 L330,82 C346,84 344,112 322,114 L176,116 C158,114 150,104 150,88 Z',
    );
    fill(cabin, deep);
    for (let x = 172; x < 312; x += 20) fill(box(x, 95, 11, 9, 2), sun);
    for (const x of [-190, -40]) {
      line(path(`M${x},86 L${x},108`), deep, 3);
      fill(oval(x, 111, 21, 7), deep);
      line(path(`M${x - 24},94 L${x - 24},128`), deep, 2, 0.7);
    }
  };

  posters.wal = () => {
    const body = path(
      'M590,-2 C560,-42 460,-66 300,-68 C90,-70 -120,-54 -290,-31 C-390,-18 -440,-17 -486,-26 C-520,-56 -566,-84 -624,-86 C-612,-56 -588,-32 -556,-18 C-586,-2 -606,22 -612,50 C-566,42 -520,20 -486,0 C-400,18 -250,44 -60,60 C140,76 370,80 480,56 C548,40 588,22 590,-2 Z',
    );
    fill(path('M150,52 C120,92 60,122 -14,130 C10,98 40,70 66,54 Z'), deep);
    fill(body, near);
    inside(body, () => {
      const belly = path('M600,6 C500,16 420,14 330,20 C180,30 60,44 -120,50 L-60,90 L600,90 Z');
      fill(belly, far);
      for (let i = 0; i < 9; i++)
        line(
          path(
            `M590,${10 + i * 5} C420,${18 + i * 8} 180,${32 + i * 7} ${-70 + i * 26},${54 + i * 4}`,
          ),
          near,
          2.4,
          0.75,
        );
      line(path('M596,2 C520,14 440,10 366,22'), deep, 3.4);
    });
    spray(body, deep, [-625, -90, 590, 0], (x, y) => step(-6, -66, y - x * 0.01) * 0.6, 0.6);
    spray(
      body,
      pale,
      [-480, -62, 560, 6],
      (x, y) => step(0.6, 0.76, fbm(x / 46, y / 26, 3)) * 0.55,
      0.55,
    );
    spray(body, pale, [60, 30, 590, 80], (_, y) => step(26, 76, y) * 0.35, 0.6);
    fill(path('M-300,-31 C-318,-44 -334,-50 -352,-50 C-346,-40 -346,-32 -346,-25 Z'), near);
    fill(path('M250,48 C226,92 176,128 104,142 C118,108 142,72 164,50 Z'), mid);
    spray(
      path('M250,48 C226,92 176,128 104,142 C118,108 142,72 164,50 Z'),
      deep,
      [100, 48, 252, 142],
      (x) => step(230, 110, x) * 0.6,
    );
    fill(oval(366, 6, 5.5, 4.5), deep);
    fill(oval(368, 4.6, 1.7), pale);
    for (let i = 0; i < 16; i++)
      line(oval(between(620, 760), between(-90, 40), between(2, 8)), pale, 2, 0.6);
  };

  posters.zug = () => {
    // Three cars with a head at each end – short enough to leave the page's name free.
    wind(-1900, -900, -60, 50, 16);
    const back = -W / 2 / 0.94 - 40;
    /** Drawn at the front and, turned round, at the back. */
    const ends = (drawing: () => void) => {
      drawing();
      ctx.save();
      ctx.translate(-340, 0);
      ctx.scale(-1, 1);
      drawing();
      ctx.restore();
    };
    fill(box(back, 88, -back * 2, 5), deep);
    fill(box(back, 98, -back * 2, 2), deep, 0.4);
    fill(box(-830, 60, 1320, 24, 6), deep);
    ends(() => {
      for (const x of [-120, -74, 60, 106, 366, 412]) fill(oval(x, 76, 13), mid);
    });
    const body = path(
      'M-640,-78 L300,-78 C420,-76 540,-28 668,34 C690,46 688,62 662,66 L-1002,66 C-1028,62 -1030,46 -1008,34 C-880,-28 -760,-76 -640,-78 Z',
    );
    fill(body, pale);
    inside(body, () => {
      fill(box(-1100, 26, 1900, 13), accent);
      fill(box(-1100, 43, 1900, 4), near);
      fill(box(-1100, -78, 1900, 11), near);
      ends(() => {
        fill(path('M-170,-46 L300,-46 C340,-46 372,-36 398,-16 L-170,-16 Z'), deep, 0.13);
        fill(box(-13, -78, 7, 150), deep, 0.75);
        line(box(24, -50, 26, 74, 5), deep, 2, 0.45);
        for (let x = 66; x < 280; x += 44) fill(box(x, -44, 29, 26, 6), deep);
        for (let x = -168 + 7.5; x < -40; x += 44) fill(box(x, -44, 29, 26, 6), deep);
        // The driver's window on the long nose, its light.
        fill(path('M368,-62 C420,-46 462,-26 500,-6 L426,-6 C398,-14 374,-30 356,-48 Z'), deep);
        line(path('M418,-44 L404,-10'), pale, 3, 0.8);
        line(path('M300,-78 C420,-76 540,-28 668,34'), [255, 255, 255], 6, 0.5);
        fill(path('M604,20 C622,26 634,32 642,38 L614,38 C604,34 600,26 604,20 Z'), sun);
      });
    });
    spray(body, mid, [-1030, 30, 690, 68], (_, y) => step(34, 68, y) * 0.8);
    spray(body, mid, [-1030, -78, 690, -40], (_, y) => step(-52, -78, y) * 0.35);
  };

  const wheel = (x: number, y: number, r: number, rim: C, white = false) => {
    fill(oval(x, y, r), deep);
    if (white) line(oval(x, y, r * 0.74), pale, r * 0.2);
    fill(oval(x, y, r * 0.56), rim);
    fill(oval(x, y, r * 0.4), light(rim, 0.72));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      line(
        path(`M${x},${y} L${x + Math.cos(a) * r * 0.5},${y + Math.sin(a) * r * 0.5}`),
        rim,
        r * 0.14,
      );
    }
    fill(oval(x, y, r * 0.13), deep);
  };
  /** The dark under a car, sprayed onto the ground. */
  const under = (x0: number, x1: number, y: number) =>
    spray(
      null,
      deep,
      [x0 - 60, y - 5, x1 + 60, y + 13],
      (x, yy) =>
        step(x0 - 60, x0 + 70, x) * step(x1 + 60, x1 - 70, x) * (1 - Math.abs(yy - y - 2) / 13),
      0.7,
    );

  posters.renner = () => {
    wind(-1500, -500, -70, 60, 20);
    under(-470, 480, 78);
    // A long-tailed racer of the sixties.
    const body = path(
      'M528,48 C524,24 494,8 444,-4 C410,-36 352,-46 300,-34 C268,-28 240,-27 206,-32 C160,-74 100,-94 26,-94 C-70,-92 -130,-74 -196,-58 C-250,-76 -330,-72 -374,-46 C-430,-40 -490,-40 -544,-46 L-552,-28 L-540,30 L-520,52 L500,58 C520,58 530,56 528,48 Z',
    );
    fill(body, mid);
    inside(body, () => {
      // A pale band from nose to tail.
      fill(
        path(
          'M540,30 C420,12 260,2 60,0 C-160,-2 -380,0 -560,-10 L-560,10 C-380,22 -160,20 60,22 C260,24 420,32 540,48 Z',
        ),
        pale,
      );
      fill(box(-560, 40, 1100, 20), near);
    });
    spray(body, near, [-555, 0, 530, 58], (_, y) => step(-6, 58, y) * 0.7);
    spray(
      body,
      pale,
      [-555, -96, 530, -20],
      (x, y) => step(-40, -92, y + Math.abs(x) * 0.03) * 0.4,
      0.7,
    );
    const glass = path('M182,-36 C140,-70 92,-84 28,-84 C-20,-84 -52,-76 -82,-66 L-68,-36 Z');
    fill(glass, deep);
    inside(glass, () => {
      fill(path('M120,-90 L66,-30 L36,-30 L90,-90 Z'), pale, 0.28);
      fill(box(-24, -90, 7, 60), mid);
    });
    line(path('M-100,-62 L-92,40 M182,-34 C196,0 190,30 176,42'), deep, 2.4, 0.5);
    for (let i = 0; i < 6; i++) line(path(`M${-250 - i * 22},-50 l-12,14`), deep, 4, 0.7);
    fill(oval(-10, 10, 37), pale);
    line(oval(-10, 10, 37), deep, 3);
    line(path('M-24,-10 L6,-10 L-12,32'), deep, 8);
    fill(path('M466,8 C490,14 504,22 510,32 C488,30 470,24 458,14 Z'), sun);
    fill(box(-552, -30, 13, 16, 3), accent);
    for (const x of [-292, 332]) {
      fill(oval(x, 40, 51), deep);
      wheel(x, 40, 43, sun);
    }
  };

  posters.kreuzer = () => {
    under(-560, 560, 82);
    const roof = path(
      'M-262,-34 C-226,-82 -190,-100 -130,-102 L58,-102 C112,-100 150,-70 182,-34 Z',
    );
    fill(roof, pale);
    const glass = path('M-228,-36 C-200,-72 -172,-86 -128,-88 L52,-88 C92,-86 122,-64 148,-36 Z');
    fill(glass, deep);
    inside(glass, () => {
      fill(path('M96,-96 L30,-30 L-4,-30 L62,-96 Z'), pale, 0.25);
      fill(box(-50, -92, 9, 62), pale);
    });
    // Its body: fins behind, a hood as long as the street.
    const body = path(
      'M-598,-88 C-520,-74 -400,-42 -262,-36 L200,-36 C340,-36 470,-32 544,-20 C570,-14 578,4 574,28 L566,52 L-560,52 C-582,48 -590,28 -588,4 L-572,-32 Z',
    );
    fill(body, mid);
    inside(body, () => {
      fill(path('M-600,14 C-300,-4 100,-6 330,8 L330,24 C100,16 -300,18 -600,38 Z'), pale);
      fill(box(-600, 42, 1200, 12), pale);
    });
    spray(body, near, [-598, -20, 578, 52], (_, y) => step(-14, 54, y) * 0.65);
    spray(body, far, [-598, -88, 578, -14], (_, y) => step(-14, -40, y) * 0.65);
    line(path('M-600,14 C-300,-4 100,-6 330,8'), pale, 3.5);
    line(path('M-236,-34 L-222,42 M-46,-34 L-46,42 M150,-34 C166,-6 162,20 150,42'), deep, 2, 0.45);
    for (const x of [-92, 112]) fill(box(x, -16, 27, 5, 2.5), pale);
    // Lights: twin cones at the fin, round ones ahead.
    for (const y of [-50, -34]) fill(path(`M-566,${y - 7} L-614,${y} L-566,${y + 7} Z`), accent);
    fill(oval(556, -2, 12, 13), sun);
    line(oval(556, -2, 12, 13), pale, 4);
    fill(box(530, 24, 64, 17, 8), pale);
    fill(box(-612, 26, 66, 17, 8), pale);
    spray(box(530, 24, 64, 17, 8), deep, [530, 32, 594, 42], () => 0.4);
    spray(box(-612, 26, 66, 17, 8), deep, [-612, 34, -546, 44], () => 0.4);
    for (const x of [-352, 372]) {
      fill(path(`M${x - 58},56 C${x - 56},4 ${x + 56},4 ${x + 58},56 Z`), deep);
      wheel(x, 44, 40, pale, true);
    }
  };

  posters.achter = () => {
    // The eight at full reach, seen from the side.
    const waterline = 52;
    for (let i = 0; i < 46; i++) {
      const y = waterline + 8 + rand() ** 1.6 * 100;
      const x = between(-1500, 1400);
      fill(box(x, y, between(60, 340), between(2, 4), 2), pale, between(0.2, 0.55));
    }
    const seat = 122;
    for (let i = 0; i < 8; i++) {
      const x = -474 + i * seat;
      const shirt = i % 2 ? pale : accent;
      // They sit against the way: the back towards the bow (right), legs and hands to the stern.
      const limb = (d: string, c: C, w: number) => line(path(d), c, w);
      limb(`M${x},22 L${x - 34},2 L${x - 66},24`, mid, 13);
      limb(`M${x},18 L${x + 20},-34`, shirt, 25);
      spray(null, deep, [x + 8, -46, x + 34, 24], (px, py) =>
        Math.abs(px - (x + 30 - (py + 34) * 0.38)) < 7 ? 0.45 : 0,
      );
      limb(`M${x + 18},-35 L${x - 18},-20 L${x - 50},-24`, near, 9);
      fill(oval(x + 21, -64, 13, 15), near);
      fill(
        path(`M${x + 6},-68 C${x + 6},-86 ${x + 36},-86 ${x + 36},-66 Z`),
        i % 2 ? accent : pale,
      );
      // The oar: from the hands over the rigger into the water.
      limb(`M${x - 54},-25 L${x + 22},62`, deep, 4.5);
      fill(path(`M${x + 14},58 L${x + 26},50 L${x + 56},82 L${x + 40},92 Z`), pale);
      line(path(`M${x + 14},58 L${x + 26},50 L${x + 56},82 L${x + 40},92 Z`), deep, 2);
      line(oval(x + 48, 92, 36, 5), pale, 2.4, 0.8);
    }
    // The one who steers.
    line(path('M-604,20 L-596,-12'), sun, 22);
    fill(oval(-594, -36, 11, 13), near);
    fill(path('M-608,-40 C-606,-56 -582,-56 -580,-40 L-568,-37 Z'), sun);
    const hull = path('M-690,22 L700,20 C640,38 560,50 420,53 L-480,53 C-590,50 -650,38 -690,22 Z');
    fill(hull, deep);
    inside(hull, () => fill(box(-700, 26, 1420, 4), sun));
    spray(
      null,
      deep,
      [-640, waterline + 2, 640, waterline + 26],
      (x, y) => (1 - (y - waterline) / 26) * 0.6 * step(640, 480, Math.abs(x)),
      0.6,
    );
  };

  posters.rakete = () => {
    // Its fire, sprayed: white, yellow, red, thinning out behind it.
    const plume = (c: C, reach: number, wide: number, thick: number) =>
      spray(
        null,
        c,
        [-440 - reach, -150, -430, 150],
        (x, y) => {
          const t = (-430 - x) / reach;
          const w = wide * (0.4 + Math.sqrt(t) * 1.1) * (0.8 + fbm(x / 60, y / 40, 3) * 0.5);
          return step(w, w * 0.3, Math.abs(y)) * (1 - t) ** 1.2 * thick;
        },
        0.95,
      );
    plume(pale, 1050, 84, 0.45);
    plume(accent, 760, 54, 1);
    plume(sun, 520, 36, 1);
    plume(pale, 250, 21, 1);
    for (const y of [-34, 0, 34])
      fill(path(`M-398,${y - 9} L-440,${y - 17} L-440,${y + 17} L-398,${y + 9} Z`), near);
    for (const d of [
      'M-300,-50 L-372,-108 L-424,-108 L-398,-50 Z',
      'M-300,50 L-372,108 L-424,108 L-398,50 Z',
    ])
      fill(path(d), accent);
    const body = path(
      'M-402,-54 L60,-54 L104,-42 L300,-42 L344,-29 L404,-29 L464,-13 L464,13 L404,29 L344,29 L300,42 L104,42 L60,54 L-402,54 Z',
    );
    fill(body, pale);
    inside(body, () => {
      // Its black fields, as rockets wear them to see them turn.
      fill(box(-402, -54, 64, 54), deep);
      fill(box(-338, 0, 64, 54), deep);
      fill(box(-94, -54, 50, 108), deep);
      fill(box(-20, -54, 80, 36), deep);
      fill(box(-20, 18, 80, 36), deep);
      fill(box(132, -42, 34, 84), accent);
      fill(box(262, -42, 38, 42), deep);
      fill(box(346, -30, 12, 60), near);
    });
    spray(body, near, [-402, -10, 464, 54], (_, y) => step(-4, 52, y) * 0.8, 0.7);
    line(path('M464,0 L556,0'), deep, 5);
    line(path('M464,-11 L512,0 L464,11'), deep, 2.5);
    fill(path('M548,-5 L578,0 L548,5 Z'), accent);
    for (const x of [-240, -204, -168, -132]) fill(box(x, -5, 19, 10, 2), accent);
    for (let i = 0; i < 46; i++)
      fill(
        oval(between(-1500, 1500), between(-150, 120), between(1, 3.2)),
        pale,
        between(0.4, 0.9),
      );
  };

  posters.dackel = () => {
    under(-420, 420, 82);
    // The far legs, then the tail, the long body, the near legs.
    const leg = (x: number, c: C) =>
      fill(
        path(
          `M${x - 25},6 C${x - 25},34 ${x - 17},50 ${x - 16},64 C${x - 16},80 ${x + 34},84 ${x + 34},70 C${x + 34},60 ${x + 18},60 ${x + 18},46 C${x + 24},32 ${x + 27},20 ${x + 27},6 Z`,
        ),
        c,
      );
    leg(-316, near);
    leg(352, near);
    fill(path('M-446,-42 C-500,-52 -560,-84 -606,-132 C-576,-62 -520,-16 -440,-12 Z'), mid);
    const body = path(
      'M-452,-18 C-452,-58 -412,-74 -350,-72 C-160,-62 100,-62 292,-74 C346,-80 372,-104 396,-128 C420,-150 470,-150 494,-128 C536,-116 586,-106 622,-94 C640,-86 638,-66 620,-62 C572,-54 520,-52 482,-56 C468,-24 446,14 412,34 C392,46 350,48 310,42 C100,26 -140,24 -330,40 C-410,46 -454,22 -452,-18 Z',
    );
    fill(body, mid);
    inside(body, () => {
      fill(path('M470,-50 C520,-72 590,-84 650,-84 L650,-40 L470,-40 Z'), far);
      fill(path('M480,-40 C452,0 420,20 380,60 L460,60 L520,-20 Z'), far);
    });
    spray(
      body,
      near,
      [-452, -76, 440, 46],
      (x, y) => step(-24, 44, y + Math.cos(x / 180) * 5) * 0.75,
    );
    spray(body, far, [-440, -78, 470, -30], (_, y) => step(-40, -70, y) * 0.55);
    leg(-372, mid);
    leg(296, mid);
    for (const x of [-372, 296]) {
      fill(
        path(
          `M${x - 16},62 C${x - 16},80 ${x + 34},84 ${x + 34},70 C${x + 34},60 ${x + 18},60 ${x + 10},58 Z`,
        ),
        far,
      );
      for (const dx of [14, 24]) line(path(`M${x + dx},66 l3,9`), deep, 2, 0.6);
    }
    // Collar, ear, eye, nose.
    inside(body, () => line(path('M352,-118 C380,-74 420,-46 482,-34'), accent, 16));
    fill(oval(444, -30, 10), sun);
    const ear = path(
      'M424,-134 C388,-124 364,-84 372,-46 C376,-26 406,-22 422,-44 C440,-70 452,-104 446,-126 Z',
    );
    fill(ear, near);
    spray(ear, deep, [360, -136, 450, -20], (_, y) => step(-110, -24, y) * 0.55);
    fill(oval(498, -106, 7.5, 8), deep);
    fill(oval(500.5, -109, 2.4), pale);
    fill(oval(496, -122, 6, 3.4), far);
    fill(path('M612,-100 C638,-102 650,-88 640,-76 C626,-72 612,-82 612,-100 Z'), deep);
    line(path('M622,-70 C590,-62 560,-64 540,-72'), deep, 3);
  };

  posters.saturn = () => {
    for (let i = 0; i < 90; i++) {
      const r = rand() ** 5 * 5 + 1.1;
      fill(oval(between(-1700, 1700), between(-160, 130), r), pale, between(0.4, 0.95));
    }
    ctx.rotate(-0.075);
    const rings = [
      [590, 80, 34, far],
      [544, 74, 62, accent],
      [470, 63, 20, mid],
      [440, 59, 74, pale],
      [352, 47, 22, far],
    ] as const;
    const half = (front: boolean) => {
      for (const [rx, ry, w, c] of rings) {
        // Its band: wide at the sides, thin before and behind the planet, as a flat ring lies.
        const p = new Path2D();
        const [a, b] = front ? [0, Math.PI] : [Math.PI, Math.PI * 2];
        p.ellipse(0, 0, rx, ry, 0, a, b);
        p.ellipse(0, 0, rx - w, ry - (w * ry) / rx, 0, b, a, true);
        p.closePath();
        fill(p, c);
        spray(
          p,
          deep,
          [-rx, front ? 0 : -ry, rx, front ? ry : 0],
          (x) => 0.1 + (front ? 0 : 0.18) + step(0.4, 0.7, noise(Math.abs(x) / 30, rx)) * 0.12,
          0.55,
        );
      }
    };
    half(false);
    const globe = oval(0, 0, 124);
    fill(globe, far);
    inside(globe, () => {
      for (const [y, h, c] of [
        [-124, 34, mid],
        [-78, 16, accent],
        [-50, 26, mid],
        [-12, 12, pale],
        [12, 26, accent],
        [50, 16, near],
        [80, 50, mid],
      ] as const) {
        const p = new Path2D();
        p.moveTo(-130, y);
        p.quadraticCurveTo(0, y + 22, 130, y);
        p.lineTo(130, y + h);
        p.quadraticCurveTo(0, y + h + 22, -130, y + h);
        fill(p, c);
      }
    });
    spray(
      globe,
      deep,
      [-126, -126, 126, 126],
      (x, y) => step(30, 150, Math.hypot(x + 52, y + 46)) * 0.62,
      0.75,
    );
    half(true);
    fill(oval(-770, -66, 15), pale);
    spray(oval(-770, -66, 15), deep, [-786, -82, -754, -50], (x) => step(-776, -756, x) * 0.7);
    fill(oval(742, 36, 9), accent);
  };

  posters.stift = () => {
    // The line it has just drawn.
    const drawn = new Path2D();
    drawn.moveTo(-2000, 66);
    for (let x = -2000; x <= 646; x += 6)
      drawn.lineTo(
        x,
        66 +
          Math.sin(x / 46) * 13 * step(-2300, -1300, x) * step(640, 420, x) -
          step(470, 646, x) * 50,
      );
    line(drawn, deep, 4.5, 0.85);
    ctx.translate(0, -26);
    ctx.rotate(0.062);
    spray(
      null,
      deep,
      [-560, 32, 520, 62],
      (x, y) => (1 - (y - 32) / 30) * 0.3 * step(520, 380, x),
      0.5,
    );
    const wood = path('M476,-38 L640,-5 C648,-2 648,2 640,5 L476,38 Z');
    fill(wood, pale);
    spray(wood, near, [476, -38, 648, 38], (_, y) => step(-6, 34, y) * 0.75);
    fill(path('M592,-14.6 L640,-5 C648,-2 648,2 640,5 L592,14.6 C598,6 598,-6 592,-14.6 Z'), deep);
    // Six sides, three to be seen, scalloped where the knife went in.
    const body = path(
      'M-470,-38 L476,-38 C500,-32 500,-20 484,-13 C506,-8 506,8 484,13 C500,20 500,32 476,38 L-470,38 Z',
    );
    fill(body, far);
    inside(body, () => {
      fill(box(-480, -40, 1000, 27), sun);
      fill(box(-480, 13, 1000, 27), mid);
      fill(box(-440, -4, 250, 8, 2), deep, 0.75);
      for (let i = 0; i < 5; i++) fill(oval(-160 + i * 20, 0, 5), deep, 0.75);
    });
    spray(body, near, [-470, 0, 500, 38], (_, y) => step(4, 40, y) * 0.5, 0.6);
    spray(
      body,
      [255, 255, 255],
      [-470, -38, 480, -14],
      (_, y) => Math.exp(-(((y + 27) / 5) ** 2)) * 0.6,
    );
    const band = box(-560, -40, 94, 80, 3);
    fill(band, pale);
    for (const x of [-550, -536, -494, -480]) fill(box(x, -40, 6, 80), near);
    spray(band, deep, [-560, 0, -466, 40], (_, y) => step(0, 40, y) * 0.6);
    const rubber = path('M-558,-36 L-616,-36 C-644,-34 -648,34 -616,36 L-558,36 Z');
    fill(rubber, accent);
    spray(rubber, deep, [-648, 0, -556, 38], (_, y) => step(4, 44, y) * 0.5);
  };

  posters.bruecke = () => {
    const end = W / 2 / 0.92 + 40;
    const deck = 46;
    const at = 520;
    const head = -136;
    // Far hills in the fog.
    for (const [k, base, amp] of [
      [0.34, 66, 100],
      [0.62, 84, 70],
    ] as const) {
      const p = new Path2D();
      p.moveTo(-end, 330);
      for (let x = -end; x <= end; x += 8)
        p.lineTo(x, base - (fbm(x / 420 + base, base, 4) - 0.32) * amp * 1.5);
      p.lineTo(end, 330);
      fill(p, mix(top, accent, k));
    }
    const cable = (x: number) => {
      const a = Math.abs(x);
      if (a < at) return deck - 14 - (deck - 14 - head) * (a / at) ** 2;
      return head + (deck - 8 - head) * Math.min(1, (a - at) / 760) ** 0.86;
    };
    for (let x = -1270; x <= 1270; x += 26)
      line(path(`M${x},${cable(x)} L${x},${deck}`), mid, 2, 0.8);
    const rope = new Path2D();
    for (let x = -1280; x <= 1280; x += 8) rope.lineTo(x, cable(x));
    line(rope, mid, 7);
    line(rope, far, 2);
    for (const side of [-1, 1]) {
      const x = side * at;
      for (const dx of [-21, 13]) {
        fill(box(x + dx, head - 8, 13, 300), mid);
        fill(box(x + dx, head - 8, 4, 300), far);
      }
      for (const y of [head, head + 46, head + 96, deck + 38]) {
        const strut = box(x - 21, y, 47, 14);
        fill(strut, mid);
        spray(strut, deep, [x - 21, y + 5, x + 26, y + 14], () => 0.5);
      }
      spray(
        box(x - 21, head - 8, 47, 300),
        deep,
        [x - 21, head, x + 26, 230],
        (_, y) => step(head, 230, y) * 0.55,
      );
    }
    fill(box(-end, deck, end * 2, 13), mid);
    fill(box(-end, deck, end * 2, 3), far);
    for (let x = -end; x < end; x += 22) line(path(`M${x},${deck + 13} l11,11 l11,-11`), near, 2.4);
    fill(box(-end, deck + 24, end * 2, 3), near);
    // Fog drifting over its feet.
    spray(
      null,
      low,
      [-end, 40, end, 320],
      (x, y) => step(50, 170, y - (fbm(x / 260, 3, 3) - 0.5) * 110),
      0.75,
    );
    for (let i = 0; i < 9; i++) {
      const x = between(-330, 330);
      const y = between(-130, -60);
      line(
        path(
          `M${x - 11},${y - 5} Q${x - 4},${y - 7} ${x},${y} Q${x + 4},${y - 7} ${x + 11},${y - 4}`,
        ),
        deep,
        2.4,
        0.8,
      );
    }
  };

  // „Alle“'s own, one for each page (`PAGE_COVERS`).

  posters.eigen = () => {
    // The hills of the website's first page, and on them a house of one's own: our mark's three
    // blocks as its floors and its tower, glass between them – not the plain logo.
    const end = W / 2 + 40;
    const hill = (at: (x: number) => number, c: C, shade: number) => {
      const p = new Path2D();
      p.moveTo(-end, 330);
      for (let x = -end; x <= end; x += 8) p.lineTo(x, at(x));
      p.lineTo(end, 330);
      p.closePath();
      fill(p, c);
      // Lit along its crest, darker down the slope.
      spray(p, sun, [-end, -160, end, 300], (x, y) => step(26, 0, y - at(x)) * 0.4, 0.4);
      spray(p, deep, [-end, -160, end, 300], (x, y) => step(10, 190, y - at(x)) * shade, 0.45);
      return p;
    };
    const fir = (x: number, y: number, h: number, c: C) => {
      fill(box(x - 2, y - 8, 4, 12), deep);
      for (const [from, wide] of [
        [0, 0.2],
        [0.26, 0.27],
        [0.54, 0.33],
      ] as const) {
        const [t, b] = [y - h + h * from, y - h + h * Math.min(0.94, from + 0.44)];
        fill(path(`M${x},${t} L${x + h * wide},${b} L${x - h * wide},${b} Z`), c);
      }
    };
    const tree = (x: number, y: number, r: number, c: C) => {
      fill(box(x - 2.5, y - r, 5, r + 3), deep);
      const crown = oval(x, y - r * 1.7, r, r * 1.12);
      fill(crown, c);
      spray(
        crown,
        deep,
        [x - r, y - r * 3, x + r, y],
        (px, py) => step(-r * 0.4, r * 1.3, px - x + (py - y + r * 1.7)) * 0.6,
        0.5,
      );
    };
    const farAt = (x: number) => 34 - Math.cos((x - 330) / 420) * 34 - Math.cos(x / 173) * 9;
    hill(farAt, mix(far, top, 0.35), 0.2);
    const midAt = (x: number) => 74 + (x / 620) ** 2 * 34 - Math.exp(-(((x + 60) / 420) ** 2)) * 8;
    // The wood on the hill behind the house, thick as on the photo.
    for (let x = -540; x < -190; x += between(17, 27))
      fir(x, midAt(x) + 4, between(74, 122), mix(near, deep, between(0.1, 0.5)));
    for (let x = 210; x < 400; x += between(18, 28))
      fir(x, midAt(x) + 4, between(56, 92), mix(near, deep, between(0.1, 0.5)));
    hill(midAt, mid, 0.42);

    // The house, a unit of the mark's 32 as `u`.
    const u = 6.4;
    const at = (x: number, y: number, w: number, h: number, r = 4) =>
      box((x - 16) * u, (y - 32) * u + 70, w * u, h * u, r);
    spray(
      null,
      deep,
      [-150, 60, 190, 92],
      (x, y) => step(1, 0.2, Math.hypot((x - 14) / 160, (y - 74) / 14)) * 0.7,
      0.5,
    );
    // Glass behind the blocks, a light on in it.
    fill(at(1.5, 1, 15.5, 30.5, 1), deep);
    fill(at(16, 9, 9, 16, 1), deep);
    fill(at(18.4, 10.4, 5.2, 12.8, 1), sun);
    fill(at(20.7, 10.4, 0.6, 12.8, 0), deep);
    fill(at(9.4, 18.6, 8.4, 5, 1), sun);
    fill(at(13.3, 18.6, 0.6, 5, 0), deep);
    // A tree on the roof's terrace.
    tree(12.4 * u, (8 - 32) * u + 70, 15, near);
    const tower = new Path2D();
    tower.moveTo(8 * u + 2, -24 * u + 70);
    for (const [x, y] of [
      [16, -24],
      [16, 0],
      [-8, 0],
      [-8, -8],
      [8, -8],
      [8, -24],
    ] as const)
      tower.lineTo(x * u, y * u + 70);
    tower.closePath();
    const floors = [at(0, 0, 18, 8), at(0, 10, 18, 8), tower];
    for (const block of floors) {
      fill(block, pale);
      spray(
        block,
        mix(mid, deep, 0.5),
        [-16 * u, -32 * u + 70, 16 * u, 72],
        (x, y) => step(-40, 210, x + y * 0.9) * 0.42,
        0.55,
      );
    }
    for (const y of [2.4, 12.4])
      for (const x of [2, 6, 10, 14]) {
        const lit = (x + y) % 8 < 4.5;
        fill(at(x, y, 2.6, 3.4, 2), lit ? sun : deep);
        if (lit) line(at(x, y, 2.6, 3.4, 2), deep, 2);
      }
    for (const y of [10.4, 15.4, 20.4]) fill(at(26.4, y, 3.4, 2.6, 2), y === 15.4 ? sun : deep);
    line(at(26.4, 15.4, 3.4, 2.6, 2), deep, 2);
    fill(at(18.4, 26.2, 3.6, 5.8, 2), accent);
    fill(oval(5.2 * u, 52, 2.2), pale);
    fill(at(11, 26.4, 5, 2.8, 2), sun);
    line(at(11, 26.4, 5, 2.8, 2), deep, 2);
    fill(at(0.8, 24, 0.9, 8, 1), pale);

    // The way up to its door.
    const way = path(
      'M24,70 C30,92 96,96 92,112 C86,130 -40,132 -70,158 C-104,190 40,206 90,330 L330,330 C240,206 30,196 10,164 C-2,142 136,142 142,114 C146,92 60,90 48,70 Z',
    );
    fill(way, mix(pale, sun, 0.4));
    spray(way, mid, [-110, 70, 330, 300], () => 0.16, 0.6);
    // Slopes before it, left and right, their own trees on them.
    const leftAt = (x: number) => 150 - step(-240, -1500, x) * 178 + step(-300, 300, x) * 230;
    const rightAt = (x: number) => 160 - step(330, 1500, x) * 160 + step(420, -160, x) * 230;
    for (let x = -1800; x < -1010; x += between(20, 36))
      fir(x, leftAt(x) + 6, between(50, 112), mix(near, deep, between(0.3, 0.62)));
    hill(leftAt, mix(mid, near, 0.55), 0.5);
    for (let x = 940; x < 1800; x += between(20, 34))
      fir(x, rightAt(x) + 6, between(54, 118), mix(near, deep, between(0.3, 0.62)));
    hill(rightAt, near, 0.45);
    for (const [x, r] of [
      [-820, 25],
      [-742, 18],
      [-560, 21],
    ] as const)
      tree(x, leftAt(x) + 5, r, near);
    for (const [x, r] of [
      [560, 20],
      [690, 27],
      [752, 19],
    ] as const)
      tree(x, rightAt(x) + 5, r, mix(mid, near, 0.4));
    for (const [x, y] of [
      [-300, -92],
      [-262, -104],
      [-338, -112],
      [286, -96],
      [330, -84],
    ] as const)
      line(
        path(
          `M${x - 11},${y - 4} Q${x - 4},${y - 8} ${x},${y} Q${x + 4},${y - 8} ${x + 11},${y - 4}`,
        ),
        deep,
        2.6,
        0.8,
      );
  };

  /** One of the agents (`gesichter`), small: a coat with a face, its middle at x/y. */
  const agent = (x: number, y: number, size: number, coat: C, look = 0, tilt = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    const shape = box(-size / 2, -size / 2, size, size, size * 0.27);
    fill(shape, coat);
    spray(
      shape,
      mix(coat, deep, 0.45),
      [-size / 2, 0, size / 2, size / 2],
      (px, py) => step(size * 0.2, size * 0.62, py + px * 0.25) * 0.5,
      0.5,
    );
    const k = size / 160;
    for (const side of [-1, 1])
      fill(box((side * 22 + look * 9 - 10) * k, -46 * k, 20 * k, 46 * k, 10 * k), deep);
    const m = look * 6;
    line(
      path(`M${(m - 25) * k},${22 * k} L${m * k},${40 * k} L${(m + 25) * k},${22 * k}`),
      deep,
      12 * k,
    );
    ctx.restore();
  };

  posters.workspace = () => {
    // One long table the whole team sits at, people and agents: files, mail, to-dos, the calendar
    // and the chat between them.
    const end = W / 2 / 0.96 + 40;
    const board = 62;
    const shaded = (p: Path2D, c: C, b: [number, number, number, number], much = 0.5) => {
      fill(p, c);
      spray(p, deep, b, (x, y) => step(b[1], b[3] + 30, y + (x - b[0]) * 0.1) * much, 0.45);
    };
    const person = (x: number, shirt: C, skin: C, hair: C, bun: boolean, look: number) => {
      const body = path(
        `M${x - 74},90 C${x - 74},18 ${x - 52},4 ${x - 20},0 L${x + 20},0 C${x + 52},4 ${x + 74},18 ${x + 74},90 Z`,
      );
      shaded(body, shirt, [x - 74, 0, x + 74, 90]);
      fill(box(x - 13, -22, 26, 34, 12), mix(skin, deep, 0.16));
      if (bun) fill(oval(x - look * 10, -112, 17), hair);
      const head = box(x - 36, -92, 72, 80, 34);
      fill(oval(x - look * 5, -62, 43, 41), hair);
      fill(head, skin);
      inside(head, () => {
        fill(
          path(
            `M${x - 60},-110 L${x + 60},-110 L${x + 60},${-60 - look * 12} Q${x + look * 12},-84 ${x - 60},${-60 + look * 12} Z`,
          ),
          hair,
        );
      });
      for (const side of [-1, 1]) fill(oval(x + side * 13 + look * 7, -48, 4, 5), deep);
      line(path(`M${x + look * 8 - 9},-32 Q${x + look * 8},-24 ${x + look * 8 + 9},-32`), deep, 4);
    };
    const bubble = (x: number, y: number, w: number, h: number, c: C, tail: number) => {
      fill(box(x - w / 2, y - h / 2, w, h, h * 0.38), c);
      fill(
        path(
          `M${x + tail * w * 0.12},${y + h / 2 - 6} L${x + tail * w * 0.4},${y + h / 2 + 20} L${x + tail * w * 0.38},${y + h / 2 - 12} Z`,
        ),
        c,
      );
    };

    // Who sits there.
    person(-478, near, far, deep, false, 1);
    agent(-226, 8, 128, sun, 0.8, -0.05);
    person(236, accent, mix(mid, deep, 0.2), mix(deep, mid, 0.18), true, -1);
    agent(492, 8, 128, pale, -0.8, 0.05);

    // The chat over their heads.
    bubble(-352, -104, 104, 50, pale, -1);
    for (const x of [-376, -352, -328]) fill(oval(x, -104, 6), deep);
    bubble(362, -106, 96, 48, sun, 1);
    line(path('M334,-113 L390,-113 M334,-99 L370,-99'), deep, 5.5);

    // Files: ring binders side by side, one leaning.
    for (const [x, c, tilt] of [
      [-694, accent, 0],
      [-646, sun, 0],
      [-596, pale, 0.13],
    ] as const) {
      ctx.save();
      ctx.translate(x, board);
      ctx.rotate(-tilt);
      const back = box(-22, -128, 44, 128, 5);
      shaded(back, c, [-22, -128, 22, 0], 0.4);
      fill(box(-13, -112, 26, 42, 3), c === pale ? sun : pale);
      line(path('M-7,-101 L7,-101 M-7,-91 L4,-91'), deep, 3);
      fill(oval(0, -26, 9), deep);
      fill(oval(0, -26, 4.5), c);
      ctx.restore();
    }

    // To-dos: the board on the screen in the middle.
    fill(path(`M-20,20 L20,20 L28,${board} L-28,${board} Z`), mix(deep, pale, 0.3));
    fill(box(-50, board - 8, 100, 9, 4), deep);
    fill(box(-134, -122, 268, 156, 13), deep);
    const screen = box(-123, -111, 246, 134, 5);
    fill(screen, pale);
    for (const [i, cards] of (
      [
        [sun, accent, sun],
        [near, sun],
        [near, near, near],
      ] as const
    ).entries()) {
      const x = -113 + i * 77;
      fill(box(x, -101, 72, 114, 6), mix(pale, top, 0.28));
      fill(box(x + 7, -94, 34, 6, 3), deep);
      for (const [k, c] of cards.entries()) {
        fill(box(x + 6, -81 + k * 30, 60, 25, 5), c);
        if (i === 2) line(path(`M${x + 14},${-69 + k * 30} l6,6 l11,-12`), pale, 5);
        else line(path(`M${x + 14},${-69 + k * 30} l${k % 2 ? 22 : 34},0`), deep, 4, 0.8);
      }
    }

    // Mail: a letter leaning on more of them.
    for (const [y, c] of [
      [board - 10, pale],
      [board - 20, mix(pale, accent, 0.35)],
    ] as const)
      fill(box(-416, y, 118, 9, 2), c);
    ctx.save();
    ctx.translate(-356, board - 21);
    ctx.rotate(-0.07);
    const letter = box(-54, -72, 108, 72, 5);
    shaded(letter, pale, [-54, -72, 54, 0], 0.25);
    line(path('M-50,-68 L0,-28 L50,-68'), deep, 4.5);
    fill(oval(0, -28, 11), accent);
    ctx.restore();

    // The calendar, today in red.
    ctx.save();
    ctx.translate(364, board);
    fill(path('M-60,0 L-50,-112 L50,-112 L60,0 Z'), mix(deep, pale, 0.2));
    const sheet = path('M-54,-8 L-46,-112 L46,-112 L54,-8 Z');
    shaded(sheet, pale, [-54, -112, 54, -8], 0.2);
    fill(path('M-46,-112 L46,-112 L48.5,-84 L-48.5,-84 Z'), accent);
    for (const x of [-26, 0, 26]) line(path(`M${x},-120 L${x},-104`), deep, 5);
    for (let k = 0; k < 12; k++) {
      const [x, y] = [-33 + (k % 4) * 22, -70 + Math.floor(k / 4) * 21];
      if (k === 6) fill(oval(x, y + 1, 11), accent);
      else fill(box(x - 6, y - 5, 12, 12, 3), deep, k < 6 ? 0.85 : 0.35);
    }
    ctx.restore();

    // A mug, a notebook with its pencil, a plant.
    line(path('M-118,28 C-140,26 -140,52 -116,48'), accent, 7);
    shaded(box(-120, 18, 40, board - 18, 7), accent, [-120, 18, -80, board]);
    fill(box(110, board - 12, 96, 12, 3), near);
    fill(box(114, board - 9, 92, 6, 1), pale);
    line(path(`M118,${board - 17} L186,${board - 21}`), sun, 7);
    line(path(`M186,${board - 21} L195,${board - 21.5}`), deep, 5);
    for (const [turn, long] of [
      [-1.05, 78],
      [-0.55, 106],
      [-0.08, 120],
      [0.42, 104],
      [0.95, 80],
    ] as const) {
      ctx.save();
      ctx.translate(652, 14);
      ctx.rotate(turn);
      const leaf = path(
        `M0,0 C-26,${-long * 0.4} -18,${-long * 0.8} 0,${-long} C18,${-long * 0.8} 26,${-long * 0.4} 0,0 Z`,
      );
      fill(leaf, mix(near, pale, turn > 0 ? 0 : 0.14));
      line(path(`M0,0 L0,${-long * 0.8}`), deep, 2.4, 0.5);
      ctx.restore();
    }
    shaded(path(`M612,8 L692,8 L682,${board} L622,${board} Z`), pale, [612, 8, 692, board], 0.4);
    fill(box(606, 0, 92, 15, 5), pale);

    // The table, as long as the team needs it.
    const plank = box(-end, board, end * 2, 24);
    fill(plank, far);
    for (let i = 0; i < 90; i++) {
      const x = between(-end, end);
      line(path(`M${x},${between(board + 5, board + 19)} l${between(60, 240)},0`), mid, 1.8, 0.55);
    }
    fill(box(-end, board + 24, end * 2, 9), mid);
    spray(
      null,
      deep,
      [-end, board + 33, end, board + 74],
      (_, y) => step(board + 74, board + 33, y) * 0.5,
      0.45,
    );
    for (const x of [-1500, -900, -300, 300, 900, 1500])
      for (const side of [-1, 1])
        fill(
          path(
            `M${x + side * 26 - 9},${board + 33} L${x + side * 26 + 9},${board + 33} L${x + side * 74 + 7},330 L${x + side * 74 - 9},330 Z`,
          ),
          mid,
        );
  };

  posters.gesichter = () => {
    // Agents hand in hand, their faces the website's mascot (`contact-mascot.ts`, its measures and
    // moods). The one in the middle is our mark just waking up, both to be seen in it (the user,
    // 2026-12-22: not the plain logo, no change from left to right): still in the logo's blocks,
    // one bar lying as there, the other up as an eye, its L tipped into a grin.
    interface Look {
      eyeW?: number;
      eyeH?: number;
      eyeL?: number;
      eyeR?: number;
      eyeY?: number;
      smile?: number;
      mouth?: number;
      x?: number;
      y?: number;
    }
    /** A face in 160 × 160, its middle at 0/0. */
    const face = (look: Look, ink: C) => {
      const { eyeW = 1, eyeH = 1, eyeL = 1, eyeR = 1, eyeY = 0 } = look;
      const { smile = 30, mouth = 0, x: gx = 0, y: gy = 0 } = look;
      const ex = 9 * gx;
      const ey = 6 * gy + eyeY;
      ctx.save();
      ctx.translate(-80, -80);
      for (const [x, one] of [
        [52, eyeL],
        [108, eyeR],
      ] as const) {
        const w = 26 * eyeW;
        const h = 58 * eyeH * one;
        fill(box(x + ex - w / 2, 56 + ey - h / 2, w, h, Math.min(13, w / 2, h / 2)), ink);
      }
      grin(80 + ex * 0.6, 128 + ey * 0.5, 30 + mouth, 15, [smile, -smile], 7.5, ink);
      ctx.restore();
    };
    /** The L: two arms from their joint, the left and the right one turned. */
    const grin = (
      x: number,
      y: number,
      long: number,
      thick: number,
      [left, right]: [number, number],
      round: number,
      ink: C,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      for (const [turn, x0] of [
        [left, -long - thick / 2],
        [right, -thick / 2],
      ] as const) {
        ctx.save();
        ctx.rotate((turn * Math.PI) / 180);
        fill(box(x0, -thick / 2, long + thick, thick, round), ink);
        ctx.restore();
      }
      ctx.restore();
    };
    /** The mark's L as one shape, its corner whole as in the logo: arms at two angles, in degrees. */
    const elbow = (x: number, y: number, long: number, thick: number, arms: [number, number]) => {
      const [a, b] = arms.map((turn) => {
        const t = (turn * Math.PI) / 180;
        return [Math.cos(t), Math.sin(t)] as const;
      }) as [readonly [number, number], readonly [number, number]];
      const t = thick / 2;
      // Where the arms' edges meet, inside and outside the bend.
      const across = t / Math.abs(a[0] * b[1] - a[1] * b[0]);
      const bend = [(a[0] + b[0]) * across, (a[1] + b[1]) * across] as const;
      const corners = [
        [x - bend[0], y - bend[1]],
        [x + a[0] * long + a[1] * t, y + a[1] * long - a[0] * t],
        [x + a[0] * long - a[1] * t, y + a[1] * long + a[0] * t],
        [x + bend[0], y + bend[1]],
        [x + b[0] * long + b[1] * t, y + b[1] * long - b[0] * t],
        [x + b[0] * long - b[1] * t, y + b[1] * long + b[0] * t],
      ] as const;
      const p = new Path2D();
      const last = corners[5];
      p.moveTo((last[0] + corners[0][0]) / 2, (last[1] + corners[0][1]) / 2);
      corners.forEach((corner, i) => {
        const next = corners[(i + 1) % corners.length]!;
        p.arcTo(...corner, ...next, i === 3 ? 2 : 6);
      });
      p.closePath();
      return p;
    };
    /** The mark waking up, in the same measures. */
    const waking = (ink: C) => {
      ctx.save();
      ctx.translate(-80, -80);
      fill(box(12, 36, 60, 29, 6), ink);
      fill(box(94, 18, 32, 54, 8), ink);
      fill(elbow(98, 137, 71, 27, [198, -54]), ink);
      ctx.restore();
    };

    const crew: { x: number; size: number; up?: number; tilt?: number; coat: C; look?: Look }[] = [
      {
        x: -570,
        size: 128,
        tilt: 0.1,
        coat: near,
        look: { eyeH: 0.42, eyeW: 1.15, eyeY: -4, smile: 38, mouth: 8, x: 0.6 },
      },
      { x: -386, size: 132, up: 8, coat: sun, look: { eyeH: 1.05, smile: 36, mouth: 4, x: 0.8 } },
      { x: -198, size: 138, coat: far, look: { x: 0.9, y: -0.3 } },
      // Our mark, waking up.
      { x: 0, size: 166, coat: pale },
      {
        x: 198,
        size: 138,
        up: 4,
        tilt: 0.1,
        coat: mid,
        look: { x: -0.9, y: 0.2, smile: 34, mouth: 2 },
      },
      {
        x: 386,
        size: 132,
        up: 12,
        coat: accent,
        look: { eyeH: 1.15, smile: 42, mouth: 6, x: -0.6 },
      },
      {
        x: 570,
        size: 128,
        tilt: -0.14,
        coat: sun,
        look: { eyeL: 0.2, smile: 34, mouth: 4, x: -0.5 },
      },
    ];
    const floor = 72;
    const middle = ({ size, up = 0 }: (typeof crew)[number]) => floor - size / 2 - up;
    // Their shadows, softer the higher they hop.
    for (const { x, size, up = 0 } of crew)
      spray(
        null,
        deep,
        [x - size * 0.6, 84, x + size * 0.6, 106],
        (px, y) =>
          step(1, 0.3, Math.hypot((px - x) / (size * 0.58), (y - 95) / 9)) * (0.6 - up * 0.02),
        0.5,
      );
    // Hand in hand; the outer hands wave.
    const arm = (d: string) => line(path(d), deep, 9);
    for (let i = 1; i < crew.length; i++) {
      const [a, b] = [crew[i - 1]!, crew[i]!];
      const from = [a.x + a.size / 2 - 6, middle(a) + 22] as const;
      const to = [b.x - b.size / 2 + 6, middle(b) + 22] as const;
      arm(
        `M${from[0]},${from[1]} Q${(from[0] + to[0]) / 2},${Math.max(from[1], to[1]) + 34} ${to[0]},${to[1]}`,
      );
    }
    const last = crew[crew.length - 1]!;
    arm(`M${last.x + 56},${middle(last) + 18} Q${last.x + 100},6 ${last.x + 98},-42`);
    arm(`M${crew[0]!.x - 56},${middle(crew[0]!) + 18} Q-650,44 -652,62`);
    for (const { size, x, up = 0, tilt = 0, coat, look } of crew) {
      for (const side of [-1, 1]) {
        const fx = x + side * size * 0.2;
        line(path(`M${fx},${floor - up - 8} L${fx},${90 - up}`), deep, 9);
        fill(box(fx - 9 + side * 2, 85 - up, 22, 11, 5.5), deep);
      }
      ctx.save();
      ctx.translate(x, floor - size / 2 - up);
      ctx.rotate(tilt);
      const coatShape = box(-size / 2, -size / 2, size, size, size * 0.27);
      fill(coatShape, coat);
      // A little shade at its foot, a gleam at its shoulder: round, not worn.
      spray(
        coatShape,
        mix(coat, deep, 0.45),
        [-size / 2, 0, size / 2, size / 2],
        (px, y) => step(size * 0.2, size * 0.62, y + px * 0.25) * 0.5,
        0.5,
      );
      spray(
        coatShape,
        [255, 255, 255],
        [-size / 2, -size / 2, size / 2, -size * 0.2],
        (px, y) => step(-size * 0.42, -size * 0.6, y + px * 0.2) * 0.8,
        0.7,
      );
      // Rosy cheeks.
      for (const side of [-1, 1])
        fill(
          oval(side * size * 0.33, size * 0.13, size * 0.07, size * 0.05),
          coat === accent || coat === far ? pale : accent,
          0.45,
        );
      const wide = size * (look ? 0.76 : 0.72);
      ctx.scale(wide / 160, wide / 160);
      if (look) face(look, deep);
      else waking(deep);
      ctx.restore();
    }
  };

  posters.messer = () => {
    // To-dos: a pocket knife, everything it can out at once – and done, on its side.
    const steel = (d: string, bounds: [number, number, number, number]) => {
      const p = path(d);
      fill(p, pale);
      spray(p, mid, bounds, (_, y) => step(bounds[1], bounds[3], y) * 0.8);
      line(p, deep, 1.8, 0.5);
      return p;
    };
    /** Drawn as if it lay to the right of its hinge, then turned up around it. */
    const out = (x: number, y: number, turn: number, drawing: () => void) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      drawing();
      ctx.restore();
    };
    // Bottle opener and tin opener, standing.
    out(208, 0, -1.02, () => {
      steel(
        'M0,-15 L104,-15 C118,-15 124,-8 124,0 L112,0 C104,0 100,6 104,12 L112,17 L96,18 L0,15 Z',
        [0, -16, 126, 18],
      );
      line(path('M18,-6 L78,-6'), deep, 2, 0.35);
    });
    out(-208, 0, -2.12, () => {
      steel('M0,-15 L92,-15 L132,-11 L132,11 L92,15 L0,15 Z', [0, -16, 134, 16]);
      line(path('M18,0 L84,0'), deep, 2, 0.35);
    });
    // Scissors, a little open.
    out(-60, 0, -1.75, () => {
      steel('M0,-13 L58,-12 L136,-20 L62,2 L0,4 Z', [0, -20, 136, 4]);
      steel('M0,-4 L60,-2 L136,14 L58,13 L0,13 Z', [0, -4, 136, 14]);
      fill(oval(56, 0, 5), deep);
    });
    out(76, 0, -1.36, () => {
      // The file: hatched.
      const p = steel(
        'M0,-13 L112,-13 C124,-10 128,-4 128,0 C128,6 122,13 112,13 L0,13 Z',
        [0, -14, 128, 14],
      );
      inside(p, () => {
        for (let x = 26; x < 118; x += 7) line(path(`M${x},-14 l-9,28`), deep, 1.6, 0.5);
      });
    });
    // The great blade ahead, the saw behind.
    const blade = steel(
      'M280,-8 L540,-12 C606,-10 646,6 668,36 C600,44 440,44 280,42 Z',
      [280, -14, 668, 44],
    );
    inside(blade, () => fill(path('M280,28 L690,26 L690,60 L280,60 Z'), [255, 255, 255], 0.55));
    line(path('M352,2 C400,-2 440,-2 470,2'), deep, 3.4, 0.5);
    let teeth = 'M-280,-8 L-606,-8 C-626,-4 -632,8 -630,24';
    for (let x = -622; x < -300; x += 16) teeth += ` L${x},40 L${x + 8},27`;
    steel(`${teeth} L-280,40 Z`, [-634, -10, -280, 42]);
    // The corkscrew under it.
    const screw = new Path2D();
    for (let t = 0; t <= 1; t += 0.01)
      screw.lineTo(14 + Math.sin(t * Math.PI * 9) * 13 * (1 - t * 0.35), 62 + t * 66);
    line(screw, deep, 8);
    line(screw, pale, 4.4);
    // Its body: steel between two red shells.
    fill(box(-322, -14, 644, 84, 42), deep);
    fill(box(-318, -12, 636, 78, 39), far);
    const shell = box(-322, 0, 644, 70, 35);
    fill(shell, accent);
    spray(shell, deep, [-322, 0, 322, 70], (_, y) => step(26, 74, y) * 0.6);
    spray(
      shell,
      [255, 255, 255],
      [-300, 2, 300, 20],
      (_, y) => Math.exp(-(((y - 11) / 4) ** 2)) * 0.6,
    );
    for (const x of [-284, 284]) {
      fill(oval(x, 35, 9), pale);
      fill(oval(x, 35, 4), near);
    }
    // Done.
    fill(oval(0, 35, 25), pale);
    line(path('M-12,36 L-3,45 L13,25'), accent, 7.5);
  };

  posters.zettel = () => {
    // Notes: sheets on a washing line, a breeze in them.
    const end = W / 2 / 0.95 + 40;
    const rope = (x: number) => -112 + Math.sin(x / 210) * 3 + (x / 900) ** 2 * -14;
    const cord = new Path2D();
    for (let x = -end; x <= end; x += 10) cord.lineTo(x, rope(x));
    line(cord, deep, 3.4, 0.85);
    const ink = (d: string, c = deep, w = 3.6) => line(path(d), c, w, 0.85);
    const scrawl = (y: number, to: number) => {
      const p = new Path2D();
      for (let x = -44; x <= to; x += 3)
        p.lineTo(x, y + Math.sin(x * 0.55 + y) * 3.4 + Math.sin(x * 0.21 + y * 2) * 2);
      line(p, deep, 2.8, 0.8);
    };
    const sheets: [number, number, C, () => void][] = [
      [
        -560,
        0.07,
        pale,
        () => [34, 56, 78, 100, 122].forEach((y, i) => scrawl(y, i === 4 ? 4 : 42)),
      ],
      [
        -374,
        -0.05,
        sun,
        () => {
          // A list, two of three ticked off.
          for (const [i, y] of [40, 74, 108].entries()) {
            line(box(-44, y - 9, 18, 18, 3), deep, 3, 0.8);
            if (i < 2) ink(`M-41,${y} l6,7 l13,-18`, accent, 5);
            ink(`M-14,${y} L${[40, 26, 36][i]},${y}`);
          }
        },
      ],
      [
        -187,
        0.04,
        far,
        () => {
          // A sun over hills.
          fill(oval(16, 56, 15), sun);
          for (let k = 0; k < 9; k++) {
            const a = (k / 9) * Math.PI * 2;
            ink(
              `M${16 + Math.cos(a) * 21},${56 + Math.sin(a) * 21} L${16 + Math.cos(a) * 29},${56 + Math.sin(a) * 29}`,
              deep,
              2.6,
            );
          }
          ink('M-46,122 C-30,84 -12,84 4,112 C16,90 32,92 46,120');
        },
      ],
      [
        0,
        -0.03,
        pale,
        () => {
          // The bright idea.
          ink('M-13,98 C-13,82 -32,78 -32,54 C-32,14 32,14 32,54 C32,78 13,82 13,98 Z', deep, 4);
          fill(path('M-11,96 C-11,80 -29,76 -29,54 C-29,18 29,18 29,54 C29,76 11,80 11,96 Z'), sun);
          ink('M-8,94 L-11,62 L0,70 L11,62 L8,94', accent, 3);
          ink('M-12,107 L12,107 M-9,116 L9,116', deep, 5);
        },
      ],
      [187, 0.05, mid, () => [36, 60, 84, 108].forEach((y, i) => scrawl(y, i === 3 ? -8 : 42))],
      [
        374,
        -0.06,
        pale,
        () => {
          // A curve going up.
          ink('M-42,30 L-42,120 L46,120');
          ink('M-36,108 L-16,86 L2,94 L22,60 L42,38', accent, 5.4);
          ink('M26,36 L43,36 L43,53', accent, 5.4);
        },
      ],
      [
        560,
        0.06,
        sun,
        () => {
          ink(
            'M0,58 C-14,26 -50,46 -34,76 C-26,92 -8,102 0,114 C8,102 26,92 34,76 C50,46 14,26 0,58 Z',
            accent,
            5,
          );
        },
      ],
    ];
    for (const [x, turn, paper, drawing] of sheets) {
      ctx.save();
      ctx.translate(x, rope(x) - 6);
      ctx.rotate(turn);
      // Its foot lifts at one side, the corner turned over.
      const lift = turn > 0 ? 1 : -1;
      ctx.save();
      ctx.scale(lift, 1);
      const sheet = path(
        'M-62,0 L62,0 C64,50 66,96 60,126 L36,150 C8,146 -30,156 -64,150 C-58,100 -64,50 -62,0 Z',
      );
      ctx.save();
      ctx.translate(9, 9);
      fill(sheet, deep, 0.16);
      ctx.restore();
      fill(sheet, paper);
      spray(sheet, near, [-66, 0, 66, 156], (px, y) => step(60, 190, y + px * 0.4) * 0.4, 0.5);
      ctx.restore();
      inside(sheet, drawing);
      ctx.save();
      ctx.scale(lift, 1);
      const corner = path('M60,126 L36,150 C38,138 36,130 34,122 C44,126 52,127 60,126 Z');
      fill(corner, mix(paper, deep, 0.28));
      ctx.restore();
      for (const dx of [-40, 40]) {
        const peg = box(dx - 6, -17, 12, 40, 3);
        fill(peg, near);
        spray(peg, deep, [dx - 6, -17, dx + 6, 23], (px) => step(dx - 2, dx + 8, px) * 0.6);
        fill(box(dx - 7, -1, 14, 4), deep, 0.75);
      }
      ctx.restore();
    }
  };

  posters.ordner = () => {
    // Files: a shelf of ring binders, one leaning, one a head taller.
    under(-640, 640, 102);
    const binder = (x: number, w: number, c: C, label: number, h = 196) => {
      const y = 92 - h;
      const spine = box(x, y, w, h, 5);
      fill(spine, c);
      spray(
        spine,
        deep,
        [x, y, x + w, 92],
        (px) => step(x + w * 0.45, x + w * 1.1, px) * 0.55,
        0.65,
      );
      spray(
        spine,
        [255, 255, 255],
        [x, y, x + 12, 92],
        (px) => Math.exp(-(((px - x - 6) / 2.6) ** 2)) * 0.5,
      );
      line(spine, deep, 1.8, 0.5);
      const cx = x + w / 2;
      const tag = box(x + 9, y + 20, w - 18, 78, 3);
      fill(tag, c === pale ? sun : pale);
      for (let k = 0; k < label; k++)
        fill(
          box(x + 16, y + 32 + k * 13, (w - 32) * (k === label - 1 ? 0.6 : 1), 5, 2),
          deep,
          0.75,
        );
      fill(oval(cx, y + 142, 15), mix(pale, near, 0.35));
      fill(oval(cx, y + 142, 10.5), deep);
      fill(box(x + 3, 84, w - 6, 5, 2), deep, 0.35);
    };
    const row: [number, C, number, number?][] = [
      [66, mid, 3],
      [66, far, 2],
      [66, sun, 4],
      [50, pale, 3],
      [66, accent, 2],
      [66, near, 4],
      [50, far, 3],
      [66, mid, 3, 226],
      [66, pale, 4],
      [66, accent, 2],
      [50, sun, 3],
      [66, near, 3],
      [66, far, 2],
      [66, mid, 4],
    ];
    let x = -536;
    for (const [w, c, label, h] of row) {
      binder(x, w, c, label, h);
      x += w + 4;
    }
    // The one that leans on them.
    ctx.save();
    ctx.translate(x + 38, 92);
    ctx.rotate(-0.2);
    ctx.translate(0, -92);
    binder(0, 66, accent, 3);
    ctx.restore();
    // The board.
    const board = box(-700, 92, 1400, 15, 3);
    fill(board, pale);
    spray(board, near, [-700, 92, 700, 107], (_, y) => step(94, 108, y) * 0.8);
    line(board, deep, 1.8, 0.4);
  };

  posters.wochenzug = () => {
    // The calendar: the week as a toy train – seven wagons, each with what its day brings.
    ctx.translate(66, 0);
    // Its rails end a little before and behind it: never through the page's name.
    fill(box(-672, 76, 1216, 5, 2.5), deep);
    for (let x = -660; x < 530; x += 34) fill(box(x, 81, 16, 6, 2), deep, 0.55);
    const shaded = (p: Path2D, c: C, bounds: [number, number, number, number]) => {
      fill(p, c);
      const [, y0, , y1] = bounds;
      spray(
        p,
        mix(c, deep, 0.5),
        bounds,
        (_, y) => step(y0 + (y1 - y0) * 0.45, y1 + 8, y) * 0.5,
        0.5,
      );
    };
    const roll = (x: number, r: number, c: C) => {
      fill(oval(x, 76 - r, r), deep);
      fill(oval(x, 76 - r, r * 0.62), c);
      fill(oval(x, 76 - r, r * 0.2), deep);
    };

    /** What a wagon carries, standing on its middle at 0/0; its foot is behind the wagon's side. */
    const cargo: (() => void)[] = [
      () => {
        // Monday: coffee.
        line(oval(25, -20, 12, 12), pale, 7);
        shaded(path('M-24,-40 L24,-40 L20,10 L-20,10 Z'), pale, [-24, -40, 24, 10]);
        fill(oval(0, -40, 24, 5), near);
        for (const x of [-9, 7])
          line(path(`M${x},-50 C${x - 6},-55 ${x + 6},-59 ${x},-65`), pale, 4, 0.9);
      },
      () => {
        // Tuesday: a pile of books.
        for (const [y, w, x, c] of [
          [-14, 78, 0, near],
          [-30, 68, 4, pale],
          [-46, 74, -3, accent],
        ] as const) {
          const book = box(x - w / 2, y, w, 15, 4);
          shaded(book, c, [x - w / 2, y, x + w / 2, y + 15]);
          fill(box(x - w / 2 + 9, y, 6, 15), c === pale ? accent : sun);
        }
      },
      () => {
        // Wednesday: a cactus in flower.
        const green = mix(far, deep, 0.38);
        line(path('M-2,-14 L-24,-14 L-24,-32'), green, 13);
        line(path('M2,-6 L23,-6 L23,-24'), green, 13);
        line(path('M0,10 L0,-46'), green, 22);
        for (const y of [-44, -30, -16])
          line(path(`M-4,${y} l0,6 M5,${y + 6} l0,6`), pale, 2.4, 0.8);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          fill(oval(Math.cos(a) * 6, -59 + Math.sin(a) * 5, 5), mid);
        }
        fill(oval(0, -59, 4), sun);
      },
      () => {
        // Thursday: the alarm clock.
        for (const side of [-1, 1]) {
          fill(oval(side * 17, -53, 11, 8, side * 0.6), near);
          line(path(`M${side * 10},-4 L${side * 18},8`), deep, 5);
        }
        shaded(oval(0, -24, 30), accent, [-30, -54, 30, 6]);
        fill(oval(0, -24, 22), pale);
        line(path('M0,-24 L0,-39 M0,-24 L11,-18'), deep, 4);
        fill(oval(0, -24, 3), accent);
      },
      () => {
        // Friday: cake.
        shaded(box(-34, -24, 68, 40, 6), mid, [-34, -24, 34, 16]);
        fill(
          path(
            'M-36,-28 C-36,-34 36,-34 36,-28 L36,-16 C32,-6 24,-6 21,-15 C17,-4 7,-4 3,-15 C-1,-6 -11,-6 -14,-15 C-18,-4 -28,-4 -31,-13 L-36,-16 Z',
          ),
          pale,
        );
        for (const [x, c] of [
          [-18, accent],
          [0, near],
          [18, accent],
        ] as const) {
          line(path(`M${x},-33 L${x},-48`), c, 5);
          fill(
            path(
              `M${x},-64 C${x + 7},-55 ${x + 5},-50 ${x},-50 C${x - 5},-50 ${x - 7},-55 ${x},-64 Z`,
            ),
            sun,
          );
        }
      },
      () => {
        // Saturday: a beach ball.
        const ball = oval(0, -26, 34);
        fill(ball, pale);
        inside(ball, () => {
          for (const [k, c] of [accent, sun, near].entries()) {
            const a = -0.5 + (k * Math.PI * 2) / 3;
            const p = new Path2D();
            p.moveTo(-5, -34);
            p.arc(-5, -34, 60, a, a + Math.PI / 3);
            p.closePath();
            fill(p, c);
          }
        });
        fill(oval(-5, -34, 5), pale);
        spray(ball, deep, [-34, -60, 34, 8], (x, y) => step(16, 60, x + y + 34) * 0.4, 0.5);
      },
      () => {
        // Sunday: a parasol, nothing else.
        line(path('M2,10 L-6,-50'), pale, 5);
        ctx.save();
        ctx.translate(-6, -46);
        ctx.rotate(-0.13);
        const roof = path(
          'M-52,14 C-46,-26 46,-26 52,14 C44,7 34,7 26,14 C18,7 8,7 0,14 C-8,7 -18,7 -26,14 C-34,7 -44,7 -52,14 Z',
        );
        fill(roof, accent);
        inside(roof, () => {
          fill(path('M-26,16 C-24,-6 -10,-20 0,-20 C-6,-6 -4,4 0,16 Z'), pale);
          fill(path('M26,16 C28,-4 20,-14 0,-20 C30,-22 52,-8 54,18 Z'), pale);
        });
        fill(oval(0, -18, 4), sun);
        ctx.restore();
      },
    ];

    // The wagons, coupled; the weekend's in white with red letters, as calendars have them.
    const coats = [sun, far, mid, sun, far, pale, pale];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 38px "Plus Jakarta Sans", "Avenir Next", system-ui, sans-serif';
    for (const [i, day] of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].entries()) {
      const x = -368 + i * 132;
      line(path(`M${x - 84},50 L${x - 50},50`), deep, 6);
      ctx.save();
      ctx.translate(x, 0);
      cargo[i]!();
      ctx.restore();
      const side = path(
        `M${x - 60},-2 L${x + 60},-2 L${x + 54},50 C${x + 53},56 ${x + 50},58 ${x + 45},58 L${x - 45},58 C${x - 50},58 ${x - 53},56 ${x - 54},50 Z`,
      );
      shaded(side, coats[i]!, [x - 60, -2, x + 60, 58]);
      fill(box(x - 63, -6, 126, 9, 4), i > 4 ? accent : near);
      ctx.fillStyle = css(i > 4 ? accent : deep);
      ctx.fillText(day, x, 30);
      for (const dx of [-30, 30]) roll(x + dx, 13, i > 4 ? accent : pale);
    }

    // The engine ahead, its steam drifting back over the week.
    const e = -520;
    for (const [dx, y, r] of [
      [-32, -62, 12],
      [-8, -70, 15],
      [22, -68, 12],
      [48, -74, 9],
      [70, -71, 6],
    ] as const)
      fill(oval(e + dx, y, r), pale, 0.92);
    fill(path(`M${e - 44},-18 L${e - 48},-46 L${e - 20},-46 L${e - 24},-18 Z`), deep);
    fill(box(e - 52, -52, 36, 9, 4), accent);
    fill(oval(e + 2, -20, 11, 13), sun);
    const boiler = box(e - 66, -20, 100, 66, 22);
    shaded(boiler, near, [e - 66, -20, e + 34, 46]);
    for (const x of [e - 34, e + 4]) fill(box(x, -20, 6, 66), sun);
    const cab = box(e + 24, -50, 62, 104, 8);
    shaded(cab, accent, [e + 24, -50, e + 86, 54]);
    fill(box(e + 16, -58, 78, 12, 6), deep);
    fill(box(e + 37, -34, 36, 32, 7), pale);
    // One of the agents drives (`gesichter`).
    fill(box(e + 41, -30, 28, 28, 7), sun);
    for (const x of [e + 48, e + 58]) fill(box(x, -25, 4.5, 10, 2.2), deep);
    line(path(`M${e + 49},-11 L${e + 55},-7 L${e + 61},-11`), deep, 3.4);
    fill(box(e - 70, 42, 160, 14, 5), deep);
    fill(path(`M${e - 66},46 L${e - 96},74 L${e - 56},74 Z`), accent);
    fill(oval(e - 66, 8, 9, 11), sun);
    roll(e - 42, 15, sun);
    roll(e - 4, 15, sun);
    roll(e + 54, 23, sun);
    line(path(`M${e - 42},61 L${e + 54},57`), pale, 5);
  };

  posters.luftpost = () => {
    // Mail: a letter with wings.
    const wing = () => {
      // Feathers from the longest, on top of the wing, down to the short ones at the letter.
      const row = (
        count: number,
        from: number,
        to: number,
        long: number,
        short: number,
        wide: number,
        c: C,
        edge: C,
      ) => {
        for (let i = count - 1; i >= 0; i--) {
          const t = i / (count - 1);
          const l = long + (short - long) * t ** 0.85;
          ctx.save();
          ctx.translate(120 + (1 - t) * 34, -34 + t * 34);
          ctx.rotate(from + (to - from) * t);
          const f = path(
            `M0,${-wide * 0.4} C${l * 0.4},${-wide * 0.75} ${l * 0.86},${-wide * 0.62} ${l},0 C${l * 0.9},${wide * 0.55} ${l * 0.4},${wide * 0.6} 0,${wide * 0.4} Z`,
          );
          fill(f, c);
          spray(
            f,
            edge,
            [0, -wide, l, wide],
            (_, y) => step(-wide * 0.2, wide * 0.6, y) * 0.7,
            0.7,
          );
          line(f, deep, 1.6, 0.4);
          line(path(`M${l * 0.12},0 L${l * 0.92},0`), deep, 1.3, 0.25);
          ctx.restore();
        }
      };
      row(9, -0.2, 0.72, 490, 140, 40, pale, mid);
      row(7, -0.24, 0.62, 330, 112, 38, far, mid);
      row(5, -0.28, 0.5, 200, 92, 36, pale, mid);
    };
    wing();
    ctx.save();
    ctx.scale(-1, 1);
    wing();
    ctx.restore();
    // The letter: airmail's stripes around it, its flap closed with a seal.
    const w = 172;
    const h = 104;
    const letter = box(-w, -h, w * 2, h * 2, 8);
    ctx.save();
    ctx.translate(8, 10);
    fill(letter, deep, 0.22);
    ctx.restore();
    fill(letter, pale);
    inside(letter, () => {
      for (let x = -w - 240, i = 0; x < w + 240; x += 27, i++)
        fill(path(`M${x},${h} l16,0 l${h * 0.9},${-h * 2} l-16,0 Z`), i % 2 ? near : accent);
    });
    const paper = box(-w + 15, -h + 15, w * 2 - 30, h * 2 - 30, 3);
    fill(paper, pale);
    spray(paper, mid, [-w, -h, w, h], (x, y) => step(-20, 150, y + x * 0.15) * 0.45, 0.6);
    line(path(`M${-w + 17},${h - 17} L-34,6 M${w - 17},${h - 17} L34,6`), deep, 2.6, 0.45);
    const flap = path(`M${-w + 15},${-h + 15} L${w - 15},${-h + 15} L10,20 Q0,28 -10,20 Z`);
    fill(flap, pale);
    spray(flap, mid, [-w, -h, w, 28], (x, y) => step(-30, 24, y + Math.abs(x) * 0.62) * 0.7, 0.65);
    line(flap, deep, 2.6, 0.55);
    fill(oval(0, 14, 25), accent);
    spray(oval(0, 14, 25), deep, [-25, -11, 25, 39], (x, y) => step(-6, 34, x + y - 8) * 0.5);
    line(oval(0, 14, 16), pale, 2.6, 0.75);
  };

  posters.flieger = () => {
    // Drafts: a sheet on its way to a paper plane – written, not sent off yet.
    const sheet = (x: number, y: number, turn: number, drawing: () => void) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      drawing();
      ctx.restore();
    };
    /** A face of the paper: its shade, its edge. */
    const face = (d: string, c: C, shade: number) => {
      const p = path(d);
      fill(p, c);
      spray(p, near, [-140, -100, 150, 100], (x, y) => step(-20, 150, y + x * 0.3) * shade, 0.45);
      line(p, deep, 2, 0.4);
      return p;
    };
    const cast = (d: string) => {
      ctx.save();
      ctx.translate(8, 9);
      fill(path(d), deep, 0.16);
      ctx.restore();
    };
    const words = (y: number, x0: number, x1: number, c = deep) => {
      const p = new Path2D();
      for (let x = x0; x <= x1; x += 3)
        p.lineTo(x, y + Math.sin(x * 0.55 + y) * 3.2 + Math.sin(x * 0.21 + y * 2) * 2);
      line(p, c, 2.8, 0.75);
    };
    sheet(-490, -4, -0.06, () => {
      const d = 'M-60,-78 L60,-78 L60,78 L-60,78 Z';
      cast(d);
      face(d, pale, 0.4);
      for (const [y, to] of [
        [-52, 40],
        [-28, 42],
        [-4, 34],
        [20, 42],
        [44, 6],
      ] as const)
        words(y, -42, to);
      // Thought better of it.
      line(path('M-46,-3 L38,-7'), accent, 5);
    });
    sheet(-258, -4, 0.04, () => {
      const d = 'M0,-78 L62,-16 L62,78 L-62,78 L-62,-16 Z';
      cast(d);
      face(d, pale, 0.4);
      for (const [y, to] of [
        [8, 42],
        [32, 36],
        [56, 4],
      ] as const)
        words(y, -44, to);
      face('M0,-78 L0,-16 L-62,-16 Z', far, 0.6);
      face('M0,-78 L62,-16 L0,-16 Z', far, 0.9);
    });
    sheet(-42, -4, -0.03, () => {
      const d = 'M0,-84 L48,26 L48,78 L-48,78 L-48,26 Z';
      cast(d);
      face(d, pale, 0.4);
      words(64, -34, 30);
      face('M0,-84 L0,50 L-48,26 Z', far, 0.5);
      face('M0,-84 L48,26 L0,50 Z', far, 0.9);
    });
    sheet(176, 6, -0.04, () => {
      const d = 'M112,22 L-96,-40 L-96,52 Z';
      cast(d);
      face(d, pale, 0.4);
      face('M112,22 L-96,16 L-96,52 Z', far, 1);
    });
    // Its first loop, in the air already.
    const way = path('M300,44 C340,72 380,58 384,34 C388,8 356,8 360,34 C364,56 400,52 424,34');
    ctx.save();
    ctx.setLineDash([3, 13]);
    line(way, pale, 5, 0.95);
    ctx.restore();
    sheet(500, -34, -0.06, () => {
      cast('M130,-40 L-112,14 L-36,36 L-30,82 L-6,48 L62,86 Z');
      face('M130,-40 L-112,14 L-36,36 Z', pale, 0.3);
      face('M130,-40 L-36,36 L-30,82 Z', mid, 0.8);
      face('M130,-40 L-6,48 L-30,82 Z', far, 1);
      face('M130,-40 L-6,48 L62,86 Z', pale, 0.6);
    });
  };

  posters.telefon = () => {
    // Contacts: a dial telephone, its receiver off the hook, the long curly cord between.
    const px = -300;
    under(px - 150, px + 150, 96);
    // The cord, from behind the telephone to the receiver.
    const cord = new Path2D();
    const steps = 1500;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const bx = u ** 3 * -165 + 3 * u * u * t * -20 + 3 * u * t * t * 90 + t ** 3 * 262;
      const by = u ** 3 * 62 + 3 * u * u * t * 128 + 3 * u * t * t * 96 + t ** 3 * 34;
      const wide = 15 * step(0, 0.06, t) * step(1, 0.94, t);
      const a = t * 26 * Math.PI * 2;
      cord.lineTo(bx + Math.cos(a) * wide * 0.8, by + Math.sin(a) * wide);
    }
    line(cord, deep, 6.5);
    line(cord, mid, 3.4);
    // Its cradle, its body, its dial.
    for (const side of [-1, 1]) {
      const x = px + side * 58;
      fill(
        path(
          `M${x - 13},-30 L${x - 17},-70 L${x - 5},-70 L${x},-54 L${x + 5},-70 L${x + 17},-70 L${x + 13},-30 Z`,
        ),
        near,
      );
    }
    fill(box(px - 84, -44, 168, 20, 8), near);
    const body = path(
      `M${px - 84},-32 L${px + 84},-32 C${px + 98},18 ${px + 150},32 ${px + 154},84 C${px + 154},94 ${px + 148},96 ${px + 140},96 L${px - 140},96 C${px - 148},96 ${px - 154},94 ${px - 154},84 C${px - 150},32 ${px - 98},18 ${px - 84},-32 Z`,
    );
    fill(body, mid);
    spray(
      body,
      near,
      [px - 156, -32, px + 156, 96],
      (x, y) => step(10, 130, y + (x - px) * 0.25) * 0.8,
      0.6,
    );
    spray(
      body,
      [255, 255, 255],
      [px - 120, -32, px + 90, -20],
      (_, y) => step(-20, -32, y) * 0.7,
      0.6,
    );
    fill(oval(px, 30, 55), near);
    fill(oval(px, 28, 52), pale);
    for (let k = 0; k < 10; k++) {
      const a = -1.15 - (k / 12) * Math.PI * 2;
      const c = [accent, sun, far][k % 3]!;
      fill(oval(px + Math.cos(a) * 37, 28 + Math.sin(a) * 37, 8.4), deep);
      fill(oval(px + Math.cos(a) * 37, 28 + Math.sin(a) * 37, 5.6), c);
    }
    line(path(`M${px + 38},52 L${px + 50},60`), deep, 5);
    // In its middle a heart instead of a number.
    fill(oval(px, 28, 20), accent);
    fill(
      path(
        `M${px},39 C${px - 5},34 ${px - 13},30 ${px - 12},22 C${px - 11},15 ${px - 3},15 ${px},21 C${px + 3},15 ${px + 11},15 ${px + 12},22 C${px + 13},30 ${px + 5},34 ${px},39 Z`,
      ),
      pale,
    );
    // The receiver, held up.
    ctx.save();
    ctx.translate(390, -12);
    ctx.rotate(-0.2);
    const receiver = path(
      'M-152,46 C-160,46 -164,40 -163,32 C-160,-6 -138,-34 -96,-42 C-40,-52 40,-52 96,-42 C138,-34 160,-6 163,32 C164,40 160,46 152,46 L82,46 C74,46 71,40 71,33 C70,14 62,4 46,2 C16,-2 -16,-2 -46,2 C-62,4 -70,14 -71,33 C-71,40 -74,46 -82,46 Z',
    );
    fill(receiver, mid);
    spray(receiver, near, [-164, -50, 164, 48], (x, y) => step(-24, 60, y + x * 0.12) * 0.8, 0.6);
    spray(
      receiver,
      [255, 255, 255],
      [-130, -50, 130, -34],
      (_, y) => Math.exp(-(((y + 39) / 4) ** 2)) * 0.6,
      0.7,
    );
    for (const x of [-158, 75]) fill(box(x, 42, 83, 15, 7), deep);
    ctx.restore();
    // Someone is there.
    for (const [k, r0] of [30, 52, 74].entries()) {
      const p = new Path2D();
      p.arc(544, 26, r0, -0.35, 1.05);
      line(p, pale, 6, 0.95 - k * 0.2);
    }
  };

  posters.haeuser = () => {
    // The areas: a row of narrow houses wall to wall, each its own colour and gable, all one street.
    const street = 88;
    type Gable = 'steps' | 'bell' | 'peak' | 'flat' | 'round';
    /** A window: its frame, its panes, lit or with the sky in it. */
    const pane = (x: number, y: number, w: number, h: number, lit: boolean, round = false) => {
      const frame = new Path2D();
      frame.roundRect(x - w / 2, y, w, h, round ? [w / 2, w / 2, 2, 2] : 2.5);
      fill(frame, lit ? sun : mix(near, deep, 0.55));
      if (!lit)
        inside(frame, () =>
          fill(
            path(`M${x - w / 2},${y + h * 0.7} L${x + w / 2},${y} L${x - w / 2},${y} Z`),
            top,
            0.35,
          ),
        );
      line(frame, pale, 3);
      line(
        path(
          `M${x},${y + 2} L${x},${y + h - 2} M${x - w / 2 + 2},${y + h * 0.42} L${x + w / 2 - 2},${y + h * 0.42}`,
        ),
        pale,
        2,
      );
      fill(box(x - w / 2 - 4, y + h, w + 8, 4, 1), pale);
    };
    const house = (
      x: number,
      w: number,
      h: number,
      c: C,
      gable: Gable,
      {
        door,
        trim = pale,
        rows = 2,
        lit = [],
        shop,
        boxes,
      }: { door: C; trim?: C; rows?: number; lit?: number[]; shop?: C; boxes?: boolean },
    ) => {
      const [l, r, eaves] = [x - w / 2, x + w / 2, street - h];
      const up = w * 0.42;
      const outline = {
        steps: `L${l},${eaves} l0,-10 l${w * 0.13},0 l0,-13 l${w * 0.12},0 l0,-13 l${w * 0.12},0 l0,-13 l${w * 0.26},0 l0,13 l${w * 0.12},0 l0,13 l${w * 0.12},0 l0,13 l${w * 0.13},0 l0,10`,
        bell: `L${l},${eaves} C${l + w * 0.02},${eaves - up * 0.5} ${l + w * 0.26},${eaves - up * 0.3} ${l + w * 0.3},${eaves - up} Q${x},${eaves - up * 1.5} ${r - w * 0.3},${eaves - up} C${r - w * 0.26},${eaves - up * 0.3} ${r - w * 0.02},${eaves - up * 0.5} ${r},${eaves}`,
        peak: `L${l},${eaves} L${x},${eaves - w * 0.52} L${r},${eaves}`,
        flat: `L${l},${eaves - 14} L${r},${eaves - 14}`,
        round: `L${l},${eaves} C${l},${eaves - w * 0.62} ${r},${eaves - w * 0.62} ${r},${eaves}`,
      }[gable];
      const wall = path(`M${l},${street} ${outline} L${r},${street} Z`);
      fill(wall, c);
      spray(
        wall,
        deep,
        [l, eaves - w, r, street],
        (px, py) => step(l + w * 0.35, r + 20, px + (py - eaves) * 0.12) * 0.5,
        0.42,
      );
      spray(
        wall,
        [255, 255, 255],
        [l, eaves - w, r, street],
        (px) => step(l + 14, l, px) * 0.6,
        0.55,
      );
      inside(wall, () =>
        line(
          path(`M${l},${eaves} ${outline.replace(`L${l},${eaves} `, '')}`),
          trim,
          gable === 'flat' ? 0 : 7,
        ),
      );
      if (gable === 'flat') {
        fill(box(l - 4, eaves - 20, w + 8, 9, 2), trim);
        for (let k = l + 7; k < r - 4; k += 13) fill(box(k, eaves - 11, 6, 6, 1), trim);
      } else if (gable !== 'peak')
        pane(x, eaves - up * 0.72, w * 0.19, w * 0.23, lit.includes(9), true);
      else {
        fill(oval(x, eaves - w * 0.17, w * 0.095), lit.includes(9) ? sun : mix(near, deep, 0.55));
        line(oval(x, eaves - w * 0.17, w * 0.095), pale, 3);
      }
      const ground = 56;
      const room = (h - ground) / rows;
      const wide = w * 0.22;
      for (let row = 0; row < rows; row++)
        for (const [k, side] of [-1, 1].entries()) {
          const [wx, wy] = [x + side * w * 0.23, eaves + 9 + row * room];
          pane(wx, wy, wide, Math.min(34, room - 17), lit.includes(row * 2 + k));
          if (boxes && row === rows - 1)
            for (const [at, flower] of [accent, sun, accent].entries()) {
              fill(oval(wx - 9 + at * 9, wy + Math.min(34, room - 17) - 1, 6), mid);
              fill(oval(wx - 9 + at * 9, wy + Math.min(34, room - 17) - 4, 3.4), flower);
            }
        }
      if (shop) {
        // A shop: one wide window under its awning, the door beside it.
        pane(x - w * 0.13, street - 36, w * 0.5, 26, true);
        fill(box(x + w * 0.2, street - 40, w * 0.2, 40, 2), door);
        inside(
          path(
            `M${l + 6},${street - 50} L${r - 6},${street - 50} L${r},${street - 32} L${l},${street - 32} Z`,
          ),
          () => {
            for (let k = 0; k < 10; k++)
              fill(box(l + (k * w) / 10, street - 52, w / 10 + 0.5, 22), k % 2 ? pale : shop);
          },
        );
        return;
      }
      const dx = x - w * 0.2;
      const arch = new Path2D();
      arch.roundRect(dx - w * 0.12, street - 44, w * 0.24, 44, [w * 0.12, w * 0.12, 0, 0]);
      fill(arch, door);
      line(arch, trim, 3.5);
      fill(oval(dx + w * 0.06, street - 19, 2.6), sun);
      fill(box(dx - w * 0.16, street - 4, w * 0.32, 5, 1), pale);
      pane(x + w * 0.2, street - 40, w * 0.26, 24, lit.includes(8));
    };
    const tree = (x: number, r: number, c: C) => {
      line(path(`M${x},${street} L${x},${street - r * 1.6}`), deep, 6);
      line(path(`M${x},${street - r * 0.9} L${x + r * 0.4},${street - r * 1.4}`), deep, 4);
      const crown = oval(x, street - r * 2.1, r, r * 1.12);
      fill(crown, c);
      spray(
        crown,
        deep,
        [x - r, street - r * 3.4, x + r, street - r],
        (px, py) => step(-r * 0.5, r * 1.3, px - x + py - street + r * 2.1) * 0.6,
        0.5,
      );
      spray(
        crown,
        sun,
        [x - r, street - r * 3.4, x + r, street - r],
        (px, py) => step(-r * 0.4, -r * 1.3, px - x + py - street + r * 2.1) * 0.6,
        0.5,
      );
    };
    const lantern = (x: number) => {
      if (dark) {
        const glow = ctx.createRadialGradient(x, street - 88, 4, x, street - 88, 62);
        glow.addColorStop(0, css(sun, 0.55));
        glow.addColorStop(1, css(sun, 0));
        ctx.fillStyle = glow;
        ctx.fill(oval(x, street - 88, 62));
      }
      line(path(`M${x},${street} L${x},${street - 78}`), deep, 5);
      fill(
        path(
          `M${x - 8},${street - 78} L${x + 8},${street - 78} L${x + 12},${street - 98} L${x - 12},${street - 98} Z`,
        ),
        dark ? sun : pale,
      );
      fill(
        path(`M${x - 15},${street - 98} L${x + 15},${street - 98} L${x},${street - 110} Z`),
        deep,
      );
    };

    // The pavement: under all of it, thinning out to the sides.
    spray(
      null,
      deep,
      [-980, street, 980, street + 16],
      (x, y) => step(980, 640, Math.abs(x)) * step(street + 16, street, y) * 0.7,
      0.55,
    );
    fill(box(-860, street - 1, 1720, 5, 2.5), deep);

    // Smoke, from two chimneys behind the gables.
    for (const [x, y] of [
      [-236, -92],
      [262, -84],
    ] as const) {
      fill(box(x - 9, y, 18, 60, 2), accent);
      fill(box(x - 12, y - 5, 24, 8, 2), deep);
      for (const [k, s] of [7, 10, 13].entries())
        fill(oval(x + 8 + k * 13, y - 16 - k * 9, s, s * 0.8), pale, 0.85 - k * 0.2);
    }
    tree(-762, 30, mid);
    tree(-690, 42, mix(mid, sun, 0.25));
    house(-570, 124, 122, sun, 'peak', { door: near, lit: [1], boxes: true });
    house(-444, 128, 150, accent, 'steps', { door: deep, lit: [0, 3, 9] });
    house(-312, 136, 126, pale, 'flat', { door: mid, trim: near, lit: [2], shop: accent });
    house(-184, 120, 142, near, 'bell', { door: sun, lit: [1, 2] });
    house(-60, 128, 120, far, 'round', { door: accent, lit: [0, 9], boxes: true });
    house(70, 132, 156, mid, 'steps', { door: sun, lit: [3, 8] });
    house(200, 128, 128, sun, 'bell', { door: accent, lit: [0, 1], shop: near });
    house(326, 124, 146, pale, 'peak', { door: near, trim: accent, lit: [2, 9] });
    // Low from here on: on a phone the search stands over it, at the head's right.
    tree(494, 30, mid);
    tree(690, 32, mix(mid, sun, 0.25));
    tree(764, 24, mid);
    // A bicycle, left at the lantern.
    for (const x of [556, 620]) {
      line(oval(x, street - 19, 18), deep, 4);
      fill(oval(x, street - 19, 3), deep);
    }
    line(
      path(
        `M556,${street - 19} L576,${street - 46} L608,${street - 46} L586,${street - 19} Z M586,${street - 19} L572,${street - 54} M620,${street - 19} L606,${street - 58} l12,-4`,
      ),
      accent,
      4.5,
    );
    line(path(`M564,${street - 55} l16,0`), deep, 6);
    fill(box(612, street - 56, 22, 15, 3), sun);
    lantern(-640);
    lantern(426);

    // A cat on the shop's roof.
    const [cx, cy] = [-330, street - 146];
    line(
      path(
        `M${cx - 14},${cy - 3} C${cx - 34},${cy - 2} ${cx - 34},${cy - 22} ${cx - 26},${cy - 26}`,
      ),
      deep,
      5,
    );
    fill(
      path(
        `M${cx - 18},${cy} C${cx - 18},${cy - 24} ${cx + 2},${cy - 22} ${cx + 6},${cy - 30} L${cx + 14},${cy} Z`,
      ),
      deep,
    );
    fill(oval(cx + 9, cy - 32, 10, 9), deep);
    fill(
      path(
        `M${cx},${cy - 36} L${cx + 2},${cy - 48} L${cx + 9},${cy - 40} L${cx + 16},${cy - 48} L${cx + 18},${cy - 36} Z`,
      ),
      deep,
    );
    for (const dx of [5, 13]) fill(oval(cx + dx, cy - 33, 1.8), sun);
  };

  posters.voegel = () => {
    // The team: birds of every colour side by side on a wire, talking – and one more coming.
    const post = 1130;
    const wireAt = (x: number) => 84 - 62 * (x / post) ** 2;
    for (const side of [-1, 1]) {
      const x = side * post;
      fill(box(x - 9, -30, 18, 380, 4), deep);
      fill(box(x - 62, -6, 124, 11, 4), deep);
      for (const at of [-48, 0, 48]) fill(box(x + at - 6, -24, 12, 20, 4), at ? pale : accent);
    }
    const wire = new Path2D();
    for (let x = -post; x <= post; x += 10) wire.lineTo(x, wireAt(x));
    line(wire, deep, 5);
    for (const side of [-1, 1])
      line(path(`M${side * post},22 Q${side * 1500},92 ${side * 1950},60`), deep, 5);

    interface Bird {
      c: C;
      wing: C;
      /** Its width and height; negative wide: it looks to the left. */
      wide: number;
      tall: number;
      belly?: C;
      beak?: C;
      crest?: boolean;
      talks?: boolean;
      dozes?: boolean;
      flies?: boolean;
    }
    const shape = path(
      'M12,-130 C40,-130 56,-110 56,-86 C56,-68 61,-54 56,-36 C49,-11 26,0 0,0 C-24,0 -42,-10 -56,-26 L-106,12 C-114,14 -120,4 -114,-6 C-88,-46 -58,-66 -38,-96 C-26,-118 -10,-130 12,-130 Z',
    );
    /** A bird as if at 0/0, its feet's height. */
    const body = (b: Bird) => {
      const beak = b.beak ?? sun;
      if (b.crest)
        for (const [dx, dy] of [
          [-22, -30],
          [-4, -40],
          [14, -36],
        ] as const)
          line(
            path(`M8,-126 Q${8 + dx * 0.3},${-132 + dy * 0.6} ${8 + dx},${-124 + dy}`),
            b.wing,
            7,
          );
      if (b.talks) {
        fill(path('M46,-106 L84,-114 L52,-92 Z'), beak);
        fill(path('M48,-92 L78,-78 L48,-80 Z'), beak);
      } else fill(path('M48,-106 Q74,-98 82,-91 Q66,-84 48,-82 Z'), beak);
      fill(shape, b.c);
      inside(shape, () => fill(oval(46, -26, 46, 50, -0.35), b.belly ?? pale, 0.85));
      spray(shape, deep, [-118, -130, 62, 14], (x, y) => step(-70, 40, y - x * 0.45) * 0.55, 0.45);
      spray(
        shape,
        [255, 255, 255],
        [-40, -131, 50, -100],
        (x, y) => step(-108, -132, y + Math.abs(x - 10) * 0.2) * 0.8,
        0.65,
      );
      if (b.dozes) line(path('M20,-98 Q28,-90 37,-98'), deep, 4.5);
      else {
        fill(oval(29, -100, 9.5), pale);
        fill(oval(31, -100, 6), deep);
        fill(oval(33, -102.5, 2), pale);
      }
      fill(oval(24, -80, 8, 5), accent, 0.4);
      if (b.flies) return;
      const wing = path(
        'M-28,-76 C6,-86 28,-60 13,-36 C-4,-13 -46,-10 -78,-4 C-60,-28 -46,-50 -28,-76 Z',
      );
      fill(wing, b.wing);
      spray(wing, deep, [-80, -86, 28, 0], (x, y) => step(-64, 10, y - x * 0.2) * 0.6, 0.5);
      line(
        path('M-50,-18 C-28,-20 -10,-26 0,-38 M-38,-34 C-22,-36 -10,-42 -2,-52'),
        deep,
        2.6,
        0.4,
      );
    };
    const sits = (x: number, b: Bird) => {
      ctx.save();
      ctx.translate(x, wireAt(x));
      ctx.scale(b.wide, b.tall);
      line(path('M-8,-18 L-8,-3 M16,-18 L16,-3'), deep, 5);
      ctx.save();
      ctx.translate(0, -12);
      body(b);
      ctx.restore();
      // Its toes around the wire.
      line(
        path('M-15,-3 L-15,4 M-8,-3 L-8,5 M-1,-3 L-1,4 M9,-3 L9,4 M16,-3 L16,5 M23,-3 L23,4'),
        deep,
        4.5,
      );
      ctx.restore();
    };
    sits(-560, { c: sun, wing: accent, wide: 0.86, tall: 0.86, beak: accent });
    sits(-405, { c: far, wing: near, wide: -0.7, tall: 0.66, talks: true });
    sits(-262, { c: accent, wing: near, wide: 0.78, tall: 1.02, crest: true });
    sits(-95, {
      c: pale,
      wing: mid,
      wide: 0.96,
      tall: 0.94,
      belly: sun,
      beak: accent,
      talks: true,
    });
    sits(72, { c: mid, wing: accent, wide: -0.72, tall: 0.7 });
    sits(216, { c: near, wing: far, wide: 0.9, tall: 0.9, beak: accent, dozes: true });
    sits(352, { c: sun, wing: near, wide: 0.6, tall: 0.58, beak: accent, talks: true });

    // The one that comes: its wings up, its feet out for the free place.
    ctx.save();
    ctx.translate(600, 30);
    ctx.rotate(0.16);
    ctx.scale(-0.8, 0.8);
    const feather = (d: string, c: C) => {
      const p = path(d);
      fill(p, c);
      spray(p, deep, [-130, -230, 60, -40], (x, y) => step(-190, -50, y) * 0.5, 0.45);
    };
    feather('M10,-62 C34,-120 40,-170 20,-212 C-2,-196 -40,-150 -44,-70 Z', near);
    line(path('M0,-6 L22,22 M22,-6 L46,18'), deep, 5);
    line(path('M22,22 L36,20 M22,22 L30,32 M46,18 L60,15 M46,18 L55,28'), deep, 4.5);
    body({ c: far, wing: near, wide: 1, tall: 1, flies: true });
    feather(
      'M6,-52 C-14,-112 -56,-160 -122,-176 C-126,-128 -96,-66 -42,-34 C-20,-22 8,-28 6,-52 Z',
      mid,
    );
    line(
      path('M-14,-52 C-34,-92 -62,-124 -98,-146 M-32,-46 C-52,-72 -76,-96 -104,-114'),
      deep,
      2.6,
      0.4,
    );
    ctx.restore();
    for (const [x, y, l] of [
      [716, -36, 74],
      [734, -8, 112],
      [716, 20, 60],
    ] as const)
      line(path(`M${x},${y} l${l},${-l * 0.16}`), pale, 5, 0.8);

    // What they say: a heart, and three dots for who is still thinking.
    const bubble = (x: number, y: number, w: number, h: number, to: number) => {
      const p = box(x - w / 2, y - h / 2, w, h, h / 2.3);
      p.addPath(path(`M${x + to * 6},${y + h / 2 - 3} l${to * 24},0 l${to * -2},20 Z`));
      fill(p, pale);
    };
    bubble(26, -84, 84, 58, -1);
    const [hx, hy] = [26, -82];
    fill(
      path(
        `M${hx},${hy + 17} C${hx - 8},${hy + 9} ${hx - 20},${hy + 3} ${hx - 19},${hy - 9} C${hx - 17},${hy - 20} ${hx - 4},${hy - 19} ${hx},${hy - 9} C${hx + 4},${hy - 19} ${hx + 17},${hy - 20} ${hx + 19},${hy - 9} C${hx + 20},${hy + 3} ${hx + 8},${hy + 9} ${hx},${hy + 17} Z`,
      ),
      accent,
    );
    bubble(-420, -50, 88, 48, 1);
    for (const dx of [-22, 0, 22]) fill(oval(-420 + dx, -50, 6.5), deep);
  };

  posters.diaprojektor = () => {
    // The library: a slide projector throws an „Aa“ on its screen, letters of other faces on their
    // way there in the light – presentations and fonts, what the page holds.
    under(-590, -330, 92);
    under(250, 470, 98);
    const [lens, sheet] = [-300, 196];
    // The light, from the lens to the screen, dust in it.
    const beam = path(`M${lens},-26 L${sheet},-104 L${sheet},72 L${lens},2 Z`);
    const glow = ctx.createLinearGradient(lens, 0, sheet, 0);
    glow.addColorStop(0, css(pale, 0.95));
    glow.addColorStop(1, css(pale, 0.42));
    ctx.fillStyle = glow;
    ctx.fill(beam);
    spray(beam, sun, [lens, -104, sheet, 72], (x) => step(sheet, lens, x) * 0.4, 0.6);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const letter = (
      text: string,
      face: string,
      size: number,
      x: number,
      y: number,
      c: C,
      turn = 0,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.font = `${face.replace('$', `${size}px`)}`;
      ctx.fillStyle = css(c);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };
    letter('g', '700 $ Georgia, serif', 40, -236, -4, accent, -0.12);
    letter('R', '800 $ "Avenir Next", sans-serif', 54, -166, 6, near, 0.1);
    letter('&', 'italic 700 $ Baskerville, serif', 78, -84, 10, accent, -0.08);
    letter('k', '700 $ "American Typewriter", serif', 88, 10, 14, near, 0.1);
    letter('Q', '900 $ Didot, serif', 98, 112, 14, accent, -0.06);

    // The screen on its stand: a slide on it.
    line(path('M360,70 L360,92 M360,74 L300,100 M360,74 L420,100'), deep, 7);
    const cloth = box(sheet, -108, 330, 184, 4);
    fill(cloth, pale);
    line(cloth, deep, 6);
    fill(box(sheet - 12, -118, 354, 15, 7), deep);
    const slide = box(sheet + 14, -92, 302, 152, 3);
    fill(slide, far);
    inside(slide, () => {
      fill(oval(sheet + 262, -40, 74), sun);
      fill(path(`M${sheet + 206},64 L${sheet + 274},-18 L${sheet + 342},64 Z`), near);
    });
    spray(slide, pale, [sheet, -92, 530, 60], (x) => step(sheet + 200, sheet, x) * 0.25, 0.5);
    letter('Aa', '700 $ Georgia, serif', 132, sheet + 118, 30, deep);

    // The projector: its drum full of slides, its body, its lens.
    for (let k = 0; k < 13; k++) {
      const x = -548 + k * 14;
      fill(box(x, -88 - (k === 6 ? 14 : 0), 9, 40, 1.5), k === 6 ? accent : pale);
    }
    const drum = box(-566, -68, 206, 30, 7);
    fill(drum, deep);
    for (let k = 0; k < 15; k++) fill(box(-556 + k * 13, -61, 5, 16, 2), near);
    fill(box(lens - 52, -30, 34, 36, 4), deep);
    fill(box(lens - 24, -36, 26, 48, 5), near);
    fill(box(lens - 3, -32, 6, 40, 3), sun);
    const body = box(-590, -38, 252, 116, 16);
    fill(body, mid);
    spray(
      body,
      near,
      [-590, -38, -338, 78],
      (x, y) => step(0, 92, y + (x + 464) * 0.12) * 0.8,
      0.6,
    );
    spray(body, [255, 255, 255], [-590, -38, -338, -24], (_, y) => step(-24, -38, y) * 0.7, 0.6);
    for (let k = 0; k < 5; k++) fill(box(-566, -8 + k * 13, 62, 6, 3), deep, 0.8);
    fill(oval(-420, 20, 25), pale);
    fill(oval(-420, 20, 17), accent);
    line(path('M-420,20 L-409,9'), pale, 5);
    fill(oval(-466, 8, 6), sun);
    fill(oval(-466, 30, 6), far);
    for (const x of [-568, -384]) fill(box(x, 76, 26, 14, 4), deep);
  };

  posters.jahresplan = () => {
    // The calendar, plainly: a whole year of days, a block for each month, Monday to Sunday down.
    // What is over is filled, today is red, what comes is still white – with a few things planned.
    const pitch = 18;
    const size = 13.5;
    const gap = 15;
    const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const first = 3; // 2026 begins on a Thursday.
    const today = 188;
    const planned = new Map<number, C>();
    for (const [from, long, c] of [
      [201, 3, sun],
      [223, 12, near],
      [257, 2, accent],
      [280, 5, sun],
      [306, 1, accent],
      [320, 3, near],
      [357, 9, sun],
    ] as const)
      for (let d = from; d < from + long; d++) planned.set(d, c);
    const starts: number[] = [];
    let wide = 0;
    let weekday = first;
    for (const days of months) {
      starts.push(wide);
      wide += Math.ceil((weekday + days) / 7) * pitch + gap;
      weekday = (weekday + days) % 7;
    }
    const x0 = -(wide - gap - (pitch - size)) / 2;
    let day = 0;
    weekday = first;
    for (const [m, days] of months.entries()) {
      const lead = weekday;
      for (let d = 0; d < days; d++, day++) {
        const row = (lead + d) % 7;
        const x = x0 + starts[m]! + Math.floor((lead + d) / 7) * pitch;
        const y = -62 + row * pitch;
        const free = row > 4;
        if (day === today) {
          fill(oval(x + size / 2, y + size / 2, 14), pale);
          fill(oval(x + size / 2, y + size / 2, 10.5), accent);
          continue;
        }
        const cell = box(x, y, size, size, 3.4);
        const c = planned.get(day);
        if (day < today) fill(cell, free ? mid : near, free ? 0.62 : 0.92 + rand() * 0.08);
        else if (c) fill(cell, c);
        else fill(cell, pale, free ? 0.42 : 0.92);
      }
      weekday = (lead + days) % 7;
    }
  };

  if (style === 'platform') {
    // Isometric, as the worlds of old building games: a board as a city. In its middle the
    // processor with our mark, lit from within; racks, stores, memory and coolers for houses, the
    // traces for streets, light running along them, the agents on their way between.
    const S = 30;
    const night = part === 'nacht' || part === 'abend';
    const glow = dark ? 1 : night ? 0.55 : 0.3;
    const cx = W / 2;
    const poly = (points: [number, number][]) => {
      const p = new Path2D();
      for (const [i, [x, y]] of points.entries()) {
        if (i) p.lineTo(x, y);
        else p.moveTo(x, y);
      }
      p.closePath();
      return p;
    };
    /** Drawn with its light around it. */
    const lit = (c: C, size: number, drawing: () => void) => {
      ctx.save();
      ctx.shadowColor = css(c, Math.min(1, glow * 1.1));
      ctx.shadowBlur = size;
      drawing();
      ctx.restore();
    };

    // The board: brighter round the middle, its raster of pads.
    const field = ctx.createRadialGradient(cx, 170, 60, cx, 170, 1500);
    field.addColorStop(0, css(low));
    field.addColorStop(0.45, css(mix(low, top, 0.7)));
    field.addColorStop(1, css(top));
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, W, H);
    const ink = dark ? mix(top, near, 0.3) : mix(top, pale, 0.5);
    for (let k = -H; k < W + H; k += S * 2) {
      const at = k + (cx % (S * 2));
      line(path(`M${at},0 L${at + H * 2},${H} M${at},0 L${at - H * 2},${H}`), ink, 1.2, 0.35);
    }

    /** Streets of light: `n` traces side by side through the same turns, up and down at a half. */
    const street = (points: [number, number][], n: number, c: C[], gap = 9, w = 3.4) => {
      for (let i = 0; i < n; i++) {
        const p = new Path2D();
        const shift = (i - (n - 1) / 2) * gap;
        for (const [k, [x, y]] of points.entries()) {
          if (k) p.lineTo(cx + x, y + shift);
          else p.moveTo(cx + x, y + shift);
        }
        const own = c[i % c.length]!;
        lit(own, 10, () => line(p, own, w, dark ? 0.9 : 0.95));
        for (const [x, y] of [points[0]!, points.at(-1)!]) {
          fill(oval(cx + x, y + shift, 6.5, 4), own);
          fill(oval(cx + x, y + shift, 3, 1.8), dark ? deep : pale);
        }
      }
    };
    const wire = dark ? near : pale;
    for (const s of [-1, 1]) {
      street(
        [
          [s * 130, 214],
          [s * 330, 214],
          [s * 420, 169],
          [s * 1010, 169],
          [s * 1100, 124],
          [s * 1900, 124],
        ],
        5,
        [wire, wire, sun, wire, wire],
      );
      street(
        [
          [s * 90, 268],
          [s * 250, 268],
          [s * 340, 313],
          [s * 860, 313],
          [s * 950, 268],
          [s * 1900, 268],
        ],
        4,
        [wire, far, wire, wire],
      );
      street(
        [
          [s * 150, 122],
          [s * 300, 122],
          [s * 410, 67],
          [s * 760, 67],
          [s * 850, 22],
          [s * 1900, 22],
        ],
        3,
        [wire, mid, wire],
      );
      street(
        [
          [s * 30, 318],
          [s * 30, 345],
          [s * 150, 405],
          [s * 1900, 405],
        ],
        3,
        [wire, wire, sun],
      );
    }

    // What is on its way: small lights running over the streets.
    for (const s of [-1, 1])
      for (const [x, y] of [
        [560, 169],
        [700, 178],
        [860, 160],
        [640, 308],
        [780, 317],
        [560, 67],
        [1250, 124],
        [1500, 133],
        [1200, 268],
        [1450, 277],
      ] as const)
        if (rand() < 0.7)
          lit(sun, 22, () => fill(box(cx + s * x, y - 3, 34, 6, 3), mix(sun, pale, 0.6)));

    interface Block {
      l: [number, number];
      f: [number, number];
      up: number;
    }
    /** A block with its front corner at x/y: `w` to the left, `d` to the right, `h` high. */
    const block = (
      x: number,
      y: number,
      w: number,
      d: number,
      h: number,
      c: C,
      roof = c,
    ): Block => {
      const up = h * S;
      const l: [number, number] = [x - w * S, y - (w * S) / 2];
      const r: [number, number] = [x + d * S, y - (d * S) / 2];
      const b: [number, number] = [l[0] + d * S, l[1] - (d * S) / 2];
      const high = ([px, py]: [number, number]): [number, number] => [px, py - up];
      fill(poly([l, [x, y], [x, y - up], high(l)]), mix(c, deep, dark ? 0.22 : 0.12));
      fill(poly([r, [x, y], [x, y - up], high(r)]), mix(c, deep, dark ? 0.55 : 0.36));
      fill(poly([high(l), [x, y - up], high(r), high(b)]), mix(roof, pale, dark ? 0.08 : 0.25));
      line(
        path(
          `M${l[0]},${l[1] - up} L${x},${y - up} L${r[0]},${r[1] - up} M${x},${y - up} L${x},${y}`,
        ),
        mix(roof, pale, 0.55),
        1.4,
        0.7,
      );
      return { l, f: [x, y], up };
    };
    /** On a block's sides and its roof, in units from the upper left corner of each. */
    const on = (side: 'left' | 'right' | 'roof', { l, f, up }: Block, drawing: () => void) => {
      ctx.save();
      if (side === 'left') ctx.transform(S, S / 2, 0, S, l[0], l[1] - up);
      else if (side === 'right') ctx.transform(S, -S / 2, 0, S, f[0], f[1] - up);
      else ctx.transform(S, S / 2, S, -S / 2, l[0], l[1] - up);
      drawing();
      ctx.restore();
    };
    const shadow = (x: number, y: number, w: number, d: number, h: number) => {
      const s = (0.5 - sunU) * h * S * 2.4 + (sunU < 0.5 ? 10 : -10);
      const l: [number, number] = [x - w * S, y - (w * S) / 2];
      const r: [number, number] = [x + d * S, y - (d * S) / 2];
      const b: [number, number] = [l[0] + d * S, l[1] - (d * S) / 2];
      const [from, to] = s > 0 ? [l, r] : [r, l];
      fill(
        poly([from, b, [b[0] + s, b[1]], [to[0] + s, to[1]], [x + s, y], [x, y]]),
        deep,
        dark ? 0.5 : 0.2,
      );
    };

    const steel = dark ? mix(top, near, 0.2) : pale;
    const black = dark ? mix(deep, top, 0.55) : mix(deep, near, 0.12);
    const lights = [near, sun, near, near, far, mid];

    /** What stands in the city, each by its front corner; drawn from the back to the front. */
    const city: { y: number; draw: () => void }[] = [];
    const put = (y: number, draw: () => void) => city.push({ y, draw });

    const rack = (x: number, y: number, h: number, c = black, w = 1.7, d = 1.5) =>
      put(y, () => {
        shadow(x, y, w, d, h);
        const b = block(x, y, w, d, h, c);
        on('left', b, () => {
          for (let v = 0.22; v < h - 0.25; v += 0.4) {
            fill(box(0.14, v, w - 0.28, 0.27, 0.05), deep, 0.75);
            for (let k = 0; k < 3; k++)
              fill(box(0.24 + k * 0.2, v + 0.08, 0.12, 0.11, 0.03), pick(lights));
            fill(box(w - 0.75, v + 0.11, between(0.2, 0.46), 0.06), near, 0.8);
          }
        });
        on('right', b, () => {
          for (let u = 0.25; u < d - 0.15; u += 0.22) fill(box(u, 0.3, 0.09, h - 0.6), deep, 0.55);
        });
        on('roof', b, () => {
          fill(oval(w / 2, d / 2, 0.55), deep, 0.6);
          for (let k = 0; k < 5; k++)
            fill(
              oval(
                w / 2 + Math.cos(k * 1.257) * 0.27,
                d / 2 + Math.sin(k * 1.257) * 0.27,
                0.24,
                0.1,
                k * 1.257 + 0.5,
              ),
              near,
              0.75,
            );
        });
      });

    /** A store: discs on each other, light between them. */
    const store = (x: number, y: number, r: number, count: number, c: C) =>
      put(y, () => {
        const [rx, ry] = [r * S, (r * S) / 2];
        const s = (0.5 - sunU) * count * 40;
        fill(oval(x + s / 2, y - ry, rx + Math.abs(s) / 2, ry), deep, dark ? 0.5 : 0.2);
        for (let k = 0; k < count; k++) {
          const at = y - ry - k * 27;
          const side = new Path2D();
          side.ellipse(x, at, rx, ry, 0, 0, Math.PI);
          side.ellipse(x, at - 20, rx, ry, 0, Math.PI, 0, true);
          side.closePath();
          const g = ctx.createLinearGradient(x - rx, 0, x + rx, 0);
          g.addColorStop(0, css(mix(c, deep, 0.12)));
          g.addColorStop(0.3, css(mix(c, pale, 0.3)));
          g.addColorStop(1, css(mix(c, deep, 0.55)));
          ctx.fillStyle = g;
          ctx.fill(side);
          fill(oval(x, at - 20, rx, ry), mix(c, pale, k === count - 1 ? 0.38 : 0.1));
          if (k < count - 1) lit(sun, 9, () => fill(oval(x, at - 23, rx * 0.86, ry * 0.86), sun));
          else {
            fill(oval(x, at - 20, rx * 0.62, ry * 0.62), mix(c, deep, 0.35));
            lit(sun, 9, () => fill(oval(x, at - 20, rx * 0.3, ry * 0.3), sun));
          }
          fill(oval(x - rx * 0.45, at - 4 + ry * 0.75, 3.2), sun);
        }
      });

    /** A chip, its legs on the board, a light in its middle. */
    const chip = (x: number, y: number, w: number, d: number, c: C, h = 0.42) =>
      put(y, () => {
        const legs = new Path2D();
        for (let k = 0.35; k < w; k += 0.42) {
          legs.moveTo(x - k * S, y - (k * S) / 2);
          legs.lineTo(x - k * S - 11, y - (k * S) / 2 + 5.5);
        }
        for (let k = 0.35; k < d; k += 0.42) {
          legs.moveTo(x + k * S, y - (k * S) / 2);
          legs.lineTo(x + k * S + 11, y - (k * S) / 2 + 5.5);
        }
        line(legs, dark ? mix(sun, deep, 0.2) : mix(sun, deep, 0.12), 4);
        const b = block(x, y, w, d, h, black);
        on('roof', b, () => {
          fill(box(w * 0.2, d * 0.2, w * 0.6, d * 0.6, 0.12), mix(black, c, 0.35));
          lit(c, 14, () => fill(box(w * 0.32, d * 0.32, w * 0.36, d * 0.36, 0.1), c));
          fill(oval(0.22, 0.22, 0.09), pale, 0.7);
        });
      });

    /** Fins behind each other: a cooler, or memory with its chips on. */
    const fins = (x: number, y: number, count: number, d: number, h: number, c: C, chips = false) =>
      put(y, () => {
        const gap = chips ? 0.62 : 0.34;
        const w = count * gap + 0.15;
        shadow(x, y, w, d, h);
        block(x, y, w, d, 0.2, black);
        for (let k = count - 1; k >= 0; k--) {
          const s = (k * gap + 0.15) * S;
          const b = block(x - s, y - s / 2 - 5, 0.15, d - 0.15, h, c);
          if (chips)
            on('right', b, () => {
              for (let u = 0.2; u < d - 0.5; u += 0.56)
                fill(box(u, 0.25, 0.4, h - 0.6, 0.05), deep, 0.85);
              fill(box(0.1, h - 0.17, d - 0.35, 0.12), sun);
            });
        }
      });

    /** A capacitor: a tin with its cross. */
    const tin = (x: number, y: number, r: number, h: number, c: C) =>
      put(y, () => {
        const [rx, ry] = [r * S, (r * S) / 2];
        const side = new Path2D();
        side.ellipse(x, y - ry, rx, ry, 0, 0, Math.PI);
        side.ellipse(x, y - ry - h * S, rx, ry, 0, Math.PI, 0, true);
        side.closePath();
        const g = ctx.createLinearGradient(x - rx, 0, x + rx, 0);
        g.addColorStop(0, css(mix(c, deep, 0.1)));
        g.addColorStop(0.35, css(mix(c, pale, 0.25)));
        g.addColorStop(1, css(mix(c, deep, 0.5)));
        ctx.fillStyle = g;
        ctx.fill(side);
        fill(oval(x, y - ry - h * S, rx, ry), mix(steel, pale, 0.3));
        line(
          path(
            `M${x - rx * 0.5},${y - ry * 1.5 - h * S} L${x + rx * 0.5},${y - ry * 0.5 - h * S} M${x + rx * 0.5},${y - ry * 1.5 - h * S} L${x - rx * 0.5},${y - ry * 0.5 - h * S}`,
          ),
          deep,
          1.6,
          0.5,
        );
      });

    /** A screen with code on it: only its colours, no words. */
    const screen = (x: number, y: number, w: number, h: number) =>
      put(y, () => {
        shadow(x, y, w, 0.3, h);
        const b = block(x, y, w, 0.3, h, steel);
        on('left', b, () => {
          fill(box(0.12, 0.12, w - 0.24, h - 0.3, 0.1), deep);
          for (const [i, c] of [accent, sun, near].entries())
            fill(oval(0.32 + i * 0.2, 0.31, 0.065), c);
          const deepness = [0, 1, 1, 2, 2, 1, 0, 1, 2];
          for (let row = 0; 0.55 + row * 0.27 < h - 0.4; row++) {
            let u = 0.28 + deepness[row % 9]! * 0.26;
            for (const c of [pick([far, mid, near]), pick([pale, near, sun])]) {
              const l = between(0.35, 0.95);
              if (u + l < w - 0.25) fill(box(u, 0.53 + row * 0.27, l, 0.12, 0.06), c);
              u += l + 0.13;
            }
          }
        });
      });

    /** An agent as a block of its own, awake, on its way. */
    const walker = (x: number, y: number, c: C, size = 1.25, lift = 0) =>
      put(y + 1, () => {
        fill(oval(x, y - (size * S) / 2, size * S, (size * S) / 2), deep, dark ? 0.5 : 0.22);
        const b = block(x, y - lift, size, size, size, c);
        on('left', b, () => {
          const k = size;
          fill(box(k * 0.26, k * 0.24, k * 0.13, k * 0.28, k * 0.06), deep);
          fill(box(k * 0.6, k * 0.24, k * 0.13, k * 0.28, k * 0.06), deep);
          line(
            path(`M${k * 0.3},${k * 0.66} Q${k * 0.5},${k * 0.86} ${k * 0.7},${k * 0.66}`),
            deep,
            k * 0.08,
          );
        });
      });

    // The processor in the middle, our mark standing on it in light.
    put(306, () => {
      const [x, y] = [cx, 306];
      const legs = new Path2D();
      for (let k = 0.5; k < 8; k += 0.5)
        for (const s of [-1, 1]) {
          legs.moveTo(x + s * k * S, y - (k * S) / 2);
          legs.lineTo(x + s * (k * S + 15), y - (k * S) / 2 + 7.5);
        }
      line(legs, mix(sun, deep, 0.12), 5.5);
      const base = block(x, y, 8, 8, 0.6, black);
      on('roof', base, () => {
        fill(box(0.35, 0.35, 7.3, 7.3, 0.3), mix(black, near, 0.14));
        line(box(0.6, 0.6, 6.8, 6.8, 0.25), sun, 0.07, 0.9);
      });
      const plate = block(x, y - 0.6 * S - 28, 6.1, 6.1, 0.55, steel);
      on('roof', plate, () => fill(box(0.3, 0.3, 5.5, 5.5, 0.35), mix(black, near, 0.08)));
      // The mark, 32 units of its own, lying on the plate and standing up from it.
      const unit = 4.7 / 32;
      const [ox, oy] = [x - 6.1 * S + 0.7 * S * 2, y - 0.6 * S - 28 - 0.55 * S - (6.1 * S) / 2];
      const mark = new Path2D();
      mark.roundRect(0, 0, 18, 8, 1);
      mark.roundRect(0, 10, 18, 8, 1);
      for (const [i, [px, py]] of (
        [
          [24, 8],
          [32, 8],
          [32, 32],
          [8, 32],
          [8, 24],
          [24, 24],
        ] as const
      ).entries()) {
        if (i) mark.lineTo(px, py);
        else mark.moveTo(px, py);
      }
      mark.closePath();
      const layer = (up: number, c: C, light = 0) => {
        ctx.save();
        // Read from the left: along the plate's right-hand edge, down towards its front.
        ctx.transform(S * unit, (-S / 2) * unit, S * unit, (S / 2) * unit, ox, oy - up);
        if (light) lit(c, light, () => fill(mark, c));
        else fill(mark, c);
        ctx.restore();
      };
      layer(0, sun, 24);
      for (let up = 0; up < 20; up++) layer(up, mix(sun, accent, dark ? 0.4 : 0.32));
      layer(20, mix(sun, pale, dark ? 0.12 : 0.4), 5);
    });

    // Its city: by hand round the middle, on each side.
    rack(cx - 330, 158, 3.5);
    rack(cx - 262, 128, 2.7, dark ? mix(mid, deep, 0.45) : mid);
    store(cx - 440, 160, 1.35, 3, mid);
    fins(cx - 540, 148, 6, 2.4, 1.5, steel);
    screen(cx - 330, 292, 3.6, 2.6);
    chip(cx - 505, 268, 3, 3, near);
    tin(cx - 268, 262, 0.55, 1.2, far);
    tin(cx - 232, 280, 0.55, 0.9, sun);
    walker(cx - 288, 220, pale);
    walker(cx - 628, 226, sun);

    rack(cx + 300, 134, 3.2);
    rack(cx + 372, 164, 3.9);
    fins(cx + 505, 150, 4, 2.8, 1.7, dark ? mix(near, deep, 0.25) : near, true);
    store(cx + 364, 300, 1.45, 3, far);
    chip(cx + 520, 282, 3.2, 3.2, sun);
    walker(cx + 288, 218, near);
    walker(cx + 628, 222, pale);
    screen(cx + 700, 166, 3.2, 2.7);

    // Farther out it goes on, always another street.
    const kinds: ((x: number, y: number) => void)[] = [
      (x, y) => rack(x, y, between(2.2, 3.6), pick([black, dark ? mix(mid, deep, 0.45) : mid])),
      (x, y) => store(x, y, between(1.1, 1.5), 2 + Math.floor(rand() * 2), pick([mid, far, near])),
      (x, y) => chip(x, y, 3, 3, pick([near, sun, far])),
      (x, y) => fins(x, y, 5, 2.3, 1.5, pick([steel, near]), rand() < 0.5),
      (x, y) => screen(x, y, 3.2, 2.5),
      (x, y) => {
        tin(x - 24, y - 12, 0.55, 1.1, pick([far, sun, mid]));
        tin(x + 24, y, 0.55, 1.4, pick([far, sun, mid]));
      },
    ];
    let turn = 0;
    const taken: [number, number][] = [];
    for (const s of [-1, 1])
      for (const [y, from, gap] of [
        [110, 880, 175],
        [232, 790, 200],
        [370, 570, 215],
      ] as const)
        for (let x = from; x < 1850; x += gap * between(0.9, 1.15)) {
          const at: [number, number] = [cx + s * x, y + between(-8, 8)];
          kinds[turn++ % (y > 300 ? 3 : kinds.length)]!(...at);
          taken.push(at);
        }
    // Agents where there is room, none behind a house.
    const free = (x: number, y: number) =>
      taken.every(([a, b]) => Math.abs(a - x) > 104 || y - b > 80 || b - y > 112);
    for (const s of [-1, 1])
      for (let x = 740; x < 1800; x += 12)
        for (const y of [186, 300])
          if (free(cx + s * x, y)) {
            walker(cx + s * x, y, pick([pale, sun, near]), 1.2);
            taken.push([cx + s * x, y]);
          }

    for (const { draw } of city.sort((a, b) => a.y - b.y)) draw();

    // By night the processor lights the air over it.
    if (dark) {
      ctx.globalCompositeOperation = 'lighter';
      const air = ctx.createRadialGradient(cx, 130, 10, cx, 130, 430);
      air.addColorStop(0, css(sun, 0.05));
      air.addColorStop(0.4, css(near, 0.06));
      air.addColorStop(1, css(near, 0));
      ctx.fillStyle = air;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    grain = 3;
  }

  const poster = posters[style];
  if (poster) {
    // The field: one colour, a lighter disc behind the thing, paper and worn ink in it.
    const [scale, middle] = places[style]!;
    const cy = 158;
    pixels((x, y) => {
      const d = Math.hypot(x - W / 2, y - cy);
      const edge = 152 + (noise(x / 5, y / 5) - 0.5) * 5;
      const worn = step(0.6, 0.86, fbm(x / 9, y / 9, 3)) * 0.35;
      const c = mix(top, low, step(edge + 1.5, edge - 1.5, d) * (1 - worn));
      const cloth =
        (fbm(x / 210, y / 120, 3) - 0.5) * 0.08 + (noise(x / 2.4, y / 2.4) - 0.5) * 0.07;
      return light(c, 1 + cloth);
    });
    spray(
      null,
      light(top, 0.72),
      [0, 0, W, H],
      (x) => step(0.24, 0.5, Math.abs(x / W - 0.5)) * 0.3,
      0.45,
    );
    ctx.save();
    ctx.translate(W / 2, middle);
    ctx.scale(scale, scale);
    poster();
    ctx.restore();
    // The print's wear: specks where the ink did not take.
    over((c, x, y) => mix(c, low, step(0.8, 0.9, noise(x / 2.6 + 40, y / 2.6)) * 0.3));
    grain = 18;
  }

  // Film grain: no banding in the soft parts, a print's feel.
  if (grain)
    over((c) => {
      const n = (rand() - 0.5) * grain;
      return [c[0]! + n, c[1]! + n, c[2]! + n];
    });

  // A small one for the menu's preview.
  const thumb = document.createElement('canvas');
  thumb.width = 480;
  thumb.height = Math.round((480 * H) / W);
  const t = thumb.getContext('2d')!;
  t.imageSmoothingQuality = 'high';
  t.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return [canvas.toDataURL('image/webp', poster ? 0.6 : 0.76), thumb.toDataURL('image/webp', 0.8)];
}
