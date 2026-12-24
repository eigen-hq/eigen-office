/**
 * Eigen's own three banners (`cover-images.ts` renders them): the company, its office and its
 * platform. Not drawn as the others (`cover-art.ts`) but designed (the user, 2026-12-24: „viel
 * moderner, nicht gezeichnet“): clean shapes, light, glass, no grain, no scenery, in clear colours
 * of their own. Eigen is the mark's blueprint, without the logo (`BLOCKS`), Office a wallpaper in
 * blue, Platform the trail of a block's earlier states (`HEATS`).
 *
 * Each is a page Chrome photographs. The head is about ten times as wide as high and runs out from
 * the middle down: what a picture is about stands in its middle and upper half.
 */
import { readFileSync } from 'node:fs';
import type { Mode } from './cover-art';

/** Laid out at this size, photographed at twice it (`ART_SIZE`). */
export const DESIGN_SIZE = { width: 1800, height: 225 };
const { width: W, height: H } = DESIGN_SIZE;
const CX = W / 2;

/** The hour's light: its colour, how much of it, and where it stands along the picture. */
const HOURS: Record<string, { tint: string; amount: number; at: number }> = {
  morgen: { tint: '#ff9d8a', amount: 0.34, at: 0.2 },
  vormittag: { tint: '#a6e6f2', amount: 0.26, at: 0.34 },
  mittag: { tint: '#ffffff', amount: 0.3, at: 0.5 },
  nachmittag: { tint: '#ffd27a', amount: 0.32, at: 0.64 },
  abend: { tint: '#ff7a45', amount: 0.38, at: 0.78 },
  nacht: { tint: '#2a2f8f', amount: 0.42, at: 0.6 },
};

/** A Phosphor icon's path (256 × 256), as the app has it. */
function icon(name: string, weight = 'fill'): string {
  const source = readFileSync(
    `apps/web/node_modules/@phosphor-icons/react/dist/defs/${name}.es.js`,
    'utf8',
  );
  const from = source.indexOf(`"${weight}"`);
  const d = /d: "([^"]+)"/.exec(source.slice(from))?.[1];
  if (from < 0 || !d) throw new Error(`No ${weight} icon ${name}`);
  return d;
}

/** A soft patch of colour on the ground: middle, size, colour, how strong. */
type Patch = [x: number, y: number, w: number, h: number, color: string, alpha: number];
const patches = (list: Patch[]) =>
  list
    .map(
      ([x, y, w, h, color, alpha]) =>
        `<i class="patch" style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;background:${color};opacity:${alpha}"></i>`,
    )
    .join('');

/** A page around a picture: its ground, its patches of colour, the hour's light over them. */
function pageOf(mode: Mode, part: string, base: string, ground: string, body: string, css = '') {
  const dark = mode === 'dunkel';
  const hour = HOURS[part]!;
  const amount = hour.amount * (dark ? 0.6 : 1);
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${base}}
.ground{position:absolute;inset:0;overflow:hidden}
.patch{position:absolute;border-radius:50%;filter:blur(60px)}
.hour{position:absolute;inset:0;background:radial-gradient(900px 260px at ${hour.at * 100}% 0,${hour.tint},transparent 75%);opacity:${amount}}
.wash{position:absolute;inset:0;background:${hour.tint};opacity:${amount * 0.1}}
svg{display:block;overflow:visible}
${css}</style>
<div class="ground">${ground}<div class="wash"></div><div class="hour"></div></div>${body}`;
}

/**
 * Eigen's blocks, four rows of the grid: a letter is a block, its places joined; a capital one is
 * measured in yellow. Laid by hand: the great corner stands in the middle (all a phone shows), and
 * the mark itself never comes about.
 */
const BLOCKS = [
  'aa.bbbC.dd.ee.f.GG.h.iii',
  'aJJb.kCCd.MMM.ffG.hh.N.i',
  'aJ.blkk...M.oo.pp.q.rNN.',
  '.Jssl..tttM.o.up..qqr.vv',
];

/** The hour's light on the drawing's blue: always a blue, so it never turns grey. */
const BLUES: Record<string, string> = {
  morgen: '#7f86f2',
  vormittag: '#27a5ea',
  mittag: '#2f8ff5',
  nachmittag: '#4f8fe6',
  abend: '#7c5fe6',
  nacht: '#2f49c4',
};

type Point = [x: number, y: number];

/** The outline of joined places in the mark's units: a block 8, the joint 2. Clockwise. */
function outline(places: Point[]): Point[] {
  const has = (x: number, y: number) => places.some(([a, b]) => a === x && b === y);
  // On twice the grid the joints have places of their own: filled between two of the block's.
  const on = (x: number, y: number) =>
    [Math.floor(x / 2), Math.ceil(x / 2)].every((a) =>
      [Math.floor(y / 2), Math.ceil(y / 2)].every((b) => has(a, b)),
    );
  const next = new Map<string, Point>();
  for (const [px, py] of places)
    for (const [x, y] of [
      [2 * px, 2 * py],
      [2 * px + 1, 2 * py],
      [2 * px, 2 * py + 1],
    ] as Point[]) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) next.set(`${x},${y}`, [x + 1, y]);
      if (!on(x + 1, y)) next.set(`${x + 1},${y}`, [x + 1, y + 1]);
      if (!on(x, y + 1)) next.set(`${x + 1},${y + 1}`, [x, y + 1]);
      if (!on(x - 1, y)) next.set(`${x},${y + 1}`, [x, y]);
    }
  const first = [...next.keys()][0]!.split(',').map(Number) as Point;
  const around: Point[] = [];
  let at = first;
  do {
    around.push(at);
    at = next.get(at.join())!;
  } while (at.join() !== first.join());
  const unit = (n: number) => Math.floor(n / 2) * 10 + (n % 2 ? 8 : 0);
  return around
    .filter(([x], i) => {
      const before = around.at(i - 1)!;
      const after = around[(i + 1) % around.length]!;
      return (before[0] === x) !== (x === after[0]);
    })
    .map(([x, y]) => [unit(x), unit(y)]);
}

/**
 * Eigen: the mark's own construction as a blueprint – its grid (block 8, joint 2), and at every
 * corner the circle its radius comes from – laid out as blocks, never as the logo (the user,
 * 2026-12-24, out of thirty ideas). In the light a clear blue, in the dark a deep one.
 */
function eigen(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const yellow = dark ? '#ffd34d' : '#ffe066';
  const scale = 8;
  const [columns, rows] = [BLOCKS[0]!.length * 10 - 2, BLOCKS.length * 10];
  const left = (W / scale - columns) / 2;

  const lines = (count: number, draw: (n: number) => string) =>
    Array.from({ length: count + 1 }, (_, n) => {
      const strong = n % 10 === 0 || n % 10 === 8;
      return `<path d="${draw(n)}" stroke-opacity="${strong ? 0.34 : 0.1}"/>`;
    }).join('');
  const grid = lines(columns, (x) => `M${x} 0V${rows}`) + lines(rows, (y) => `M0 ${y}H${columns}`);

  const blocks = [...new Set(BLOCKS.join('').replaceAll('.', ''))].map((letter) => {
    const measured = letter !== letter.toLowerCase();
    const corners = outline(
      BLOCKS.flatMap((row, y) =>
        [...row].flatMap((c, x) => (c === letter ? [[x, y] as Point] : [])),
      ),
    );
    let d = '';
    let circles = '';
    corners.forEach(([x, y], i) => {
      const before = corners.at(i - 1)!;
      const after = corners[(i + 1) % corners.length]!;
      const from: Point = [Math.sign(before[0] - x), Math.sign(before[1] - y)];
      const to: Point = [Math.sign(after[0] - x), Math.sign(after[1] - y)];
      const outer = from[1] * to[0] - from[0] * to[1] < 0 ? 0 : 1;
      d += `${i ? 'L' : 'M'}${x + from[0]} ${y + from[1]}A1 1 0 0 ${outer} ${x + to[0]} ${y + to[1]}`;
      circles += `<circle cx="${x + from[0] + to[0]}" cy="${y + from[1] + to[1]}" r="1"/>`;
    });
    const [x0, x1] = [Math.min, Math.max].map((most) => most(...corners.map(([x]) => x)));
    const top = Math.min(...corners.map(([, y]) => y)) - 1;
    return `<path d="${d}Z" fill="#fff" fill-opacity="${measured ? (dark ? 0.17 : 0.24) : dark ? 0.05 : 0.08}" stroke-width=".17"/>${
      measured
        ? `<g stroke="${yellow}" stroke-width=".18">${circles}<path d="M${x0} ${top}H${x1}M${x0} ${top - 0.5}v1M${x1} ${top - 0.5}v1"/></g>`
        : `<g stroke-width=".08" stroke-opacity=".75">${circles}</g>`
    }`;
  });

  // The head writes in black on it by light: bright enough to read that.
  const edge = dark ? '#04204d' : '#3d8dea';
  const lit = dark ? BLUES[part]! : `color-mix(in srgb, ${BLUES[part]!} 76%, #fff)`;
  const glow = `radial-gradient(1100px 330px at ${HOURS[part]!.at * 100}% 10%,${lit},transparent)`;
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${edge}}
i,svg{position:absolute;inset:0}i{background:${glow};opacity:${dark ? 0.68 : 0.85}}</style><i></i>
<svg width="${W}" height="${H}"><g transform="scale(${scale}) translate(${left} -5)" fill="none" stroke="#fff" stroke-width=".06">${grid}${blocks.join('')}</g></svg>`;
}

/**
 * Office: a wallpaper – wide, soft sheets in blue flowing over each other –, and on it what one works
 * with, in glass as the marks on Eigen's.
 */
function office(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const ground = patches([
    [200, 0, 900, 200, dark ? '#1d3fa8' : '#6cc3f5', 0.9],
    [900, -10, 900, 200, dark ? '#2456c4' : '#5aa5f5', 0.9],
    [1500, 0, 900, 200, dark ? '#4a37c8' : '#98a4fb', 0.9],
  ]);
  // Each sheet its own run of colour from left to right, from the furthest to the nearest.
  const sheets: [number, number, number, string[]][] = dark
    ? [
        [34, 26, 0.4, ['#16409f', '#1f56c8', '#2b49b8', '#4a3fc4']],
        [82, 30, 1.9, ['#1a55c0', '#173a96', '#3a6fe6', '#3c33a8']],
        [128, 26, 3.3, ['#122c72', '#2f6be0', '#1d3f9e', '#5a4fd8']],
        [174, 20, 4.9, ['#1c49ac', '#142c70', '#2857c6', '#231f70']],
      ]
    : [
        [34, 26, 0.4, ['#7fd0f7', '#5aa9f6', '#86b4fb', '#a9a8fc']],
        [82, 30, 1.9, ['#5fb6f4', '#8cc6fb', '#4f93f3', '#9db0fd']],
        [128, 26, 3.3, ['#a6dcfb', '#63a6f6', '#94bdfc', '#8494f8']],
        [174, 20, 4.9, ['#86c8f9', '#b4d9fd', '#7fb1fa', '#b7bffe']],
      ];
  const edge = (y: number, swing: number, turn: number) => {
    let d = '';
    for (let x = -60; x <= W + 60; x += 12)
      d += `${d ? 'L' : 'M'}${x} ${(y + Math.sin(x / 310 + turn) * swing + Math.sin(x / 170 + turn * 2.3) * swing * 0.22).toFixed(1)}`;
    return d;
  };
  const waves = sheets
    .map(([y, swing, turn], i) => {
      const d = edge(y, swing, turn);
      const body = `${d}V320H-60Z`;
      return `<path d="${body}" fill="${dark ? '#000a2c' : '#0d3f9c'}" opacity="${dark ? 0.55 : 0.3}" filter="url(#fall)" transform="translate(0 -5)"/><path d="${body}" fill="url(#run${i})"/><path d="${body}" fill="url(#lit)"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.28 : 0.6}" stroke-width="1"/>`;
    })
    .join('');

  const size = 124;
  const things: [number, string][] = [
    [-4, 'CheckCircle'],
    [4, 'Robot'],
    [-3, 'FolderSimple'],
    [3, 'UsersThree'],
    [-2, 'EnvelopeSimple'],
    [2, 'Notebook'],
    [-1, 'ChatCircle'],
    [1, 'CalendarBlank'],
    [0, 'SquaresFour'],
  ];
  const row = things
    .map(([at, name]) => {
      const k = Math.abs(at);
      const big = (size + (k ? 0 : 16)) * (1 - k * 0.09);
      const x = CX + Math.sign(at) * (k * 212 - k * k * 6) - big / 2;
      return `<g style="filter:${k > 1 ? `blur(${(k - 1) * 0.8}px) ` : ''}drop-shadow(0 8px 11px rgb(5 20 80/${dark ? 0.45 : 0.26}))"><path transform="translate(${x.toFixed(1)} ${(82 - big / 2).toFixed(1)}) scale(${(big / 256).toFixed(4)})" d="${icon(name)}" fill="url(#${k ? 'glass' : 'solid'})"/></g>`;
    })
    .join('');
  const svg = (inner: string) =>
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0">${inner}</svg>`;
  const defs = `<defs>
<filter id="fall" x="-5%" y="-30%" width="110%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
${sheets.map(([, , , run], i) => `<linearGradient id="run${i}">${run.map((color, at) => `<stop offset="${(at / (run.length - 1)).toFixed(2)}" stop-color="${color}"/>`).join('')}</linearGradient>`).join('')}
<linearGradient id="lit" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="${dark ? 0.14 : 0.34}"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="${dark ? 0.86 : 0.98}"/><stop offset="1" stop-color="#fff" stop-opacity="${dark ? 0.56 : 0.8}"/></linearGradient>
<linearGradient id="solid" x1="0" y1="0" x2="0" y2="1">${dark ? '<stop stop-color="#fff"/><stop offset="1" stop-color="#c9ccd3"/>' : '<stop stop-color="#3a3a3e"/><stop offset="1" stop-color="#0a0a0b"/>'}</linearGradient></defs>`;
  // The hour's light lies on the sheets, under what stands on them.
  return pageOf(mode, part, dark ? '#070a16' : '#dcebfb', ground + svg(defs + waves), svg(row));
}

/** The states' colours through the day, from the oldest to the newest. */
const HEATS: Record<string, string[]> = {
  morgen: ['#8a1c5c', '#e0356f', '#ff6f7d', '#ffa08c', '#ffd9c4'],
  vormittag: ['#a3123f', '#ea3350', '#ff6450', '#ff9c62', '#ffe0b0'],
  mittag: ['#7d0f3a', '#dc2238', '#ff5a3c', '#ff9a4a', '#ffd9a0'],
  nachmittag: ['#8c1f1c', '#e2452a', '#ff7a2e', '#ffae3d', '#ffe197'],
  abend: ['#6a0d4a', '#c91f52', '#fb4a3f', '#ff8038', '#ffc982'],
  nacht: ['#33124f', '#7c1f78', '#c92e6c', '#f2605a', '#ffb184'],
};

const mix = (a: string, b: string, t: number) =>
  `#${[1, 3, 5]
    .map((at) => {
      const [x, y] = [a, b].map((c) => parseInt(c.slice(at, at + 2), 16)) as [number, number];
      return Math.round(x + (y - x) * t)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;

/**
 * Platform: every state is kept (the user, 2026-12-24, out of thirty ideas). The mark's bar moves
 * along and leaves each of its earlier places behind it; the white one is today. The oldest sink
 * into the ground. It ends in the middle, where a phone still shows it.
 */
function platform(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const heat = HEATS[part]!;
  const ground = dark ? mix(heat[0]!, '#080207', 0.86) : mix(heat[3]!, '#ffffff', 0.72);
  const run = dark
    ? [mix(heat[0]!, ground, 0.7), ...heat]
    : [mix(heat[3]!, ground, 0.5), mix(heat[2]!, ground, 0.25), ...heat.slice(1)];
  const colorAt = (t: number) => {
    const at = Math.min(t, 0.9999) * (run.length - 1);
    return mix(run[Math.floor(at)]!, run[Math.floor(at) + 1]!, at % 1);
  };
  // The mark's bar: 18 by 8, its radius 1. It climbs to today, clear of a phone's buttons.
  const unit = 6.6;
  const states = 104;
  const end = 930;
  const bars = Array.from({ length: states }, (_, i) => {
    const t = i / (states - 1);
    const middle = -120 + t * (end + 120);
    const x = middle - 9 * unit;
    const y = 63 - 31 * Math.cos(((end - middle) / 620) * 2 * Math.PI) - 4 * unit;
    const today = i === states - 1;
    const color = colorAt(t);
    return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${18 * unit}" height="${8 * unit}" rx="${unit}" fill="${today ? '#fffaf3' : color}" stroke="${today ? '#fff' : mix(color, '#fff0dc', dark ? 0.45 : 0.6)}" stroke-width=".9"${today && !dark ? ' filter="url(#fall)"' : ''}/>`;
  });
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;background:${ground}}svg{display:block}</style>
<svg width="${W}" height="${H}"><defs><filter id="fall" x="-30%" y="-50%" width="160%" height="220%"><feDropShadow dx="0" dy="5" stdDeviation="9" flood-color="${heat[1]}" flood-opacity=".35"/></filter></defs>${bars.join('')}</svg>`;
}

/** Each by its banner's name (`COVER_BANNERS`), as the page Chrome photographs. */
export const DESIGNS: Record<string, (mode: Mode, part: string) => string> = {
  eigen,
  workspace: office,
  platform,
};
