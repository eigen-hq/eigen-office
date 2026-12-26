/**
 * Eigen's own three banners (`cover-images.ts` renders them): the company, its office and its
 * platform. Not drawn as the others (`cover-art.ts`) but designed (the user, 2026-12-24: „viel
 * moderner, nicht gezeichnet“): clean shapes, light, glass, no grain, no scenery, in clear colours
 * of their own. Eigen is the mark's blueprint, without the logo (`BLOCKS`), Office the ways of
 * several at work at once (`WAYS`), Platform the trail of a block's earlier states (`HEATS`).
 *
 * Each is a page Chrome photographs. The head is about ten times as wide as high and runs out from
 * the middle down: what a picture is about stands in its middle and upper half.
 */
import type { Mode } from './cover-art';

/** Laid out at this size, photographed at twice it (`ART_SIZE`). */
export const DESIGN_SIZE = { width: 1800, height: 225 };
const { width: W, height: H } = DESIGN_SIZE;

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

/**
 * Eigen's day: always a blue, from the morning's lavender over the clear sky to the night's indigo –
 * the paper by light and in the dark, the light on it, where that stands along the picture, and the
 * colour of what is measured.
 */
const BLUES: Record<
  string,
  { hell: string; dunkel: string; light: string; at: number; measured: string }
> = {
  morgen: { hell: '#6fa8f5', dunkel: '#1a1c60', light: '#b58cf8', at: 0.3, measured: '#ffd9b0' },
  vormittag: { hell: '#3fa8ee', dunkel: '#033058', light: '#1fc4e6', at: 0.4, measured: '#fff08a' },
  mittag: { hell: '#4ea2f6', dunkel: '#07326c', light: '#4fabff', at: 0.5, measured: '#ffe352' },
  nachmittag: {
    hell: '#3f7cf0',
    dunkel: '#06185e',
    light: '#2f62f6',
    at: 0.6,
    measured: '#ffc02e',
  },
  abend: { hell: '#6f7cf0', dunkel: '#22104e', light: '#b04ee8', at: 0.66, measured: '#ffc48a' },
  nacht: { hell: '#5570da', dunkel: '#040828', light: '#3438b4', at: 0.5, measured: '#ffeeb8' },
};

type Point = [x: number, y: number];

/** The outline of joined places in the mark's units: a block 8, the joint 2. Clockwise. */
export function outline(places: Point[]): Point[] {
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
  const blue = BLUES[part]!;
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
        ? `<g stroke="${blue.measured}" stroke-width=".18">${circles}<path d="M${x0} ${top}H${x1}M${x0} ${top - 0.5}v1M${x1} ${top - 0.5}v1"/></g>`
        : `<g stroke-width=".08" stroke-opacity=".75">${circles}</g>`
    }`;
  });

  // The head writes in black on it by light: bright enough to read that.
  const edge = blue[mode];
  const lit = dark ? blue.light : `color-mix(in srgb, ${blue.light} 76%, #fff)`;
  const glow = `radial-gradient(1100px 330px at ${blue.at * 100}% 10%,${lit},transparent)`;
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${edge}}
i,svg{position:absolute;inset:0}i{background:${glow};opacity:${dark ? 0.68 : 0.85}}</style><i></i>
<svg width="${W}" height="${H}"><g transform="scale(${scale}) translate(${left} -5)" fill="none" stroke="#fff" stroke-width=".06">${grid}${blocks.join('')}</g></svg>`;
}

export const mix = (a: string, b: string, t: number) =>
  `#${[1, 3, 5]
    .map((at) => {
      const [x, y] = [a, b].map((c) => parseInt(c.slice(at, at + 2), 16)) as [number, number];
      return Math.round(x + (y - x) * t)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
/** The colour at a place (0–1) of a run of them. */
const along = (run: string[], t: number) => {
  const at = Math.min(t, 0.9999) * (run.length - 1);
  return mix(run[Math.floor(at)]!, run[Math.floor(at) + 1]!, at % 1);
};

type Ink = 'green' | 'blue' | 'violet' | 'gold' | 'red';

/**
 * Office's five ways, each in from one side and out by another; `peak` is where along it (0–1) its
 * colour is strongest. Each its own – none mirrors another –, and all five pass the middle, which is
 * all a phone shows. Green keeps low on the left, where the path stands above it.
 */
const WAYS: {
  color: Ink;
  peak: number;
  points: Point[];
}[] = [
  {
    color: 'blue',
    peak: 0.62,
    points: [
      [604, 300],
      [604, 60],
      [705, 60],
      [705, 300],
    ],
  },
  {
    color: 'green',
    peak: 0.84,
    points: [
      [-80, 5],
      [190, 5],
      [190, 60],
      [522, 60],
      [522, 5],
      [690, 5],
      [690, -130],
    ],
  },
  {
    color: 'violet',
    peak: 0.5,
    points: [
      [775, -130],
      [775, 30],
      [860, 30],
      [860, 300],
    ],
  },
  {
    color: 'red',
    peak: 0.36,
    points: [
      [1226, -130],
      [1226, 5],
      [945, 5],
      [945, 300],
    ],
  },
  {
    color: 'gold',
    peak: 0.7,
    points: [
      [1890, 60],
      [1640, 60],
      [1640, 5],
      [1372, 5],
      [1372, 60],
      [1030, 60],
      [1030, 300],
    ],
  },
];

/** Places evenly along a way of straight lines whose corners are rounded. */
function places(points: Point[], step: number): Point[] {
  const way: Point[] = [points[0]!];
  points.slice(1, -1).forEach((corner, i) => {
    const near = [points[i]!, points[i + 2]!].map(([x, y]): Point => {
      const far = Math.hypot(x - corner[0], y - corner[1]);
      const part = Math.min(30, far / 2) / far;
      return [corner[0] + (x - corner[0]) * part, corner[1] + (y - corner[1]) * part];
    });
    for (let k = 0; k <= 24; k++) {
      const [t, u] = [k / 24, 1 - k / 24];
      way.push(
        [0, 1].map(
          (axis) => u * u * near[0]![axis]! + 2 * u * t * corner[axis]! + t * t * near[1]![axis]!,
        ) as Point,
      );
    }
  });
  way.push(points.at(-1)!);
  const length = way.reduce(
    (sum, [x, y], i) => sum + (i ? Math.hypot(x - way[i - 1]![0], y - way[i - 1]![1]) : 0),
    0,
  );
  const count = Math.round(length / step);
  const found: Point[] = [];
  let walked = 0;
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (found.length < count && (found.length / count) * length <= walked + far) {
      const t = far ? ((found.length / count) * length - walked) / far : 0;
      found.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    walked += far;
  }
  return [...found, points.at(-1)!];
}

/**
 * Office's day: the sky behind the ways, from the left to the right, by light and in the dark, and
 * the ways' own colours at that hour. Picked, never tinted: a veil over all of them turns them muddy.
 */
const SKIES: Record<
  string,
  { hell: [string, string]; dunkel: [string, string]; inks: Record<Ink, string> }
> = {
  morgen: {
    hell: ['#dcd5ff', '#ffdccf'],
    dunkel: ['#1c1e4c', '#5a2944'],
    inks: { green: '#45d6a8', blue: '#6f90ff', violet: '#b274ff', gold: '#ffab62', red: '#ff5f80' },
  },
  vormittag: {
    hell: ['#c6ecf7', '#e6f7ea'],
    dunkel: ['#05405a', '#04302e'],
    inks: { green: '#1fd0a0', blue: '#1fa2ff', violet: '#8a7aff', gold: '#ffc42e', red: '#ff5c66' },
  },
  mittag: {
    hell: ['#f9f5ec', '#f9f5ec'],
    dunkel: ['#063a2c', '#04231c'],
    inks: { green: '#2fd095', blue: '#2f8fff', violet: '#9a5cff', gold: '#ffa30a', red: '#ff3d56' },
  },
  nachmittag: {
    hell: ['#fff0c4', '#ffd98a'],
    dunkel: ['#3a2206', '#573706'],
    inks: { green: '#86cc3a', blue: '#2aa6dc', violet: '#bb62ea', gold: '#ffb200', red: '#ff5a2e' },
  },
  abend: {
    hell: ['#f0bfe0', '#ffb084'],
    dunkel: ['#3c0e40', '#782a12'],
    inks: { green: '#25b8a4', blue: '#6c6cff', violet: '#c44ade', gold: '#ff8c1f', red: '#ff3a4c' },
  },
  nacht: {
    hell: ['#b9c3f6', '#d3c9f5'],
    dunkel: ['#060a30', '#10145a'],
    inks: { green: '#12bcb4', blue: '#3a66ff', violet: '#7c4aff', gold: '#ff9f52', red: '#e23a96' },
  },
};

/** A colour's deep tone: more of what it has most of, so it darkens without greying. */
const deep = (color: string, light: number) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round((parseInt(color.slice(at, at + 2), 16) / 255) ** 1.8 * 255 * light)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/**
 * Office: several at work at once (the user, 2026-12-24, out of twenty ideas) – the trails of five
 * mouse pointers along the grid, turning at right angles as the mark does. The pointers themselves
 * are gone: every way leaves the picture again. The sky behind them is the hour's (`SKIES`).
 */
function office(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const sky = SKIES[part]!;
  const [left, right] = sky[mode];
  const size = 0.74;
  // A pointer, its tip at 0,0: the stroke of its own colour rounds it, the wider one is its edge.
  const pointer = ([x, y]: Point, fill: string) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size})">${[
      [mix(fill, '#ffffff', dark ? 0.36 : 0.5), 9 + 1.6 / size],
      [fill, 9],
    ]
      .map(
        ([color, width]) =>
          `<path d="M5 5L58 25L33 33L25 58Z" fill="${color}" stroke="${color}" stroke-width="${width}"/>`,
      )
      .join('')}</g>`;
  const ways = WAYS.map(({ color, peak, points }) => {
    const ink = sky.inks[color];
    const run = dark
      ? [deep(ink, 0.6), ink, mix(ink, '#ffffff', 0.76)]
      : [mix(ink, '#ffffff', 0.7), mix(ink, '#ffffff', 0.16), deep(ink, 0.95)];
    return places(points, 7)
      .map((at, i, all) => {
        const t = i / (all.length - 1);
        const ground = mix(left, right, Math.min(1, Math.max(0, at[0] / W)));
        return pointer(at, along([ground, ...run], t < peak ? t / peak : (1 - t) / (1 - peak)));
      })
      .join('');
  });
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(90deg,${left},${right})}</style>
<svg width="${W}" height="${H}" stroke-linejoin="round">${ways.join('')}</svg>`;
}

/**
 * Platform's day: the states' colours, from the oldest to the newest, and the sky behind them, from
 * the left to the right, by light and in the dark.
 */
const HEATS: Record<
  string,
  { states: string[]; hell: [string, string]; dunkel: [string, string] }
> = {
  morgen: {
    states: ['#5b2a94', '#c44ab8', '#ff74a6', '#ffa9a6', '#ffe0d2'],
    hell: ['#dcd2ff', '#ffd8cc'],
    dunkel: ['#231650', '#5a2440'],
  },
  vormittag: {
    states: ['#b0124a', '#f5385c', '#ff7560', '#ffb076', '#fff0c4'],
    hell: ['#d2eff7', '#dff5ea'],
    dunkel: ['#062e48', '#043834'],
  },
  mittag: {
    states: ['#8a0f2c', '#e6202e', '#ff5230', '#ff8f3a', '#ffd79a'],
    hell: ['#fdf3e7', '#fdf3e7'],
    dunkel: ['#2c0a10', '#2c0a10'],
  },
  nachmittag: {
    states: ['#9a3a00', '#ec7000', '#ffa000', '#ffc832', '#fff0ae'],
    hell: ['#fff0c4', '#ffd27c'],
    dunkel: ['#3a1a04', '#5c3604'],
  },
  abend: {
    states: ['#5a0d66', '#d8358a', '#fa4a58', '#ff7030', '#ffb55c'],
    hell: ['#f2bce2', '#ffa983'],
    dunkel: ['#3a0a44', '#7e2610'],
  },
  nacht: {
    states: ['#1a1f7a', '#7d66e6', '#a765ea', '#d25cc4', '#ffa6bc'],
    hell: ['#bac4f8', '#dcc2f2'],
    dunkel: ['#070a34', '#2a1260'],
  },
};

/**
 * Platform: every state is kept (the user, 2026-12-24, out of thirty ideas). The mark's bar moves
 * along and leaves each of its earlier places behind it, the oldest sinking into the sky. The bright
 * one is today, in the middle, where a phone still shows it; after it the way goes on, pale: the
 * states to come. Today is the hour's own light, never white in the dark – that dazzles.
 */
function platform(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const { states: heat, ...sky } = HEATS[part]!;
  const [left, right] = sky[mode];
  const run = dark
    ? [mix(heat[0]!, left, 0.7), ...heat]
    : [mix(heat[3]!, left, 0.5), mix(heat[2]!, left, 0.25), ...heat.slice(1)];
  // The mark's bar: 18 by 8, its radius 1. It climbs to today, clear of a phone's buttons.
  const unit = 6.6;
  const now = 930;
  const step = 10.2;
  const bar = (middle: number, fill: string, stroke: string, more = '') => {
    const x = middle - 9 * unit;
    const y = 63 - 31 * Math.cos(((now - middle) / 620) * 2 * Math.PI) - 4 * unit;
    return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${18 * unit}" height="${8 * unit}" rx="${unit}" fill="${fill}" stroke="${stroke}" stroke-width=".9"${more}/>`;
  };
  const past = Array.from({ length: 103 }, (_, i) => {
    const color = along(run, i / 103);
    return bar(now - (103 - i) * step, color, mix(color, '#fff0dc', dark ? 0.45 : 0.6));
  });
  // The farthest first, so each lies under the one before it.
  const coming = Array.from({ length: 96 }, (_, i) => {
    const t = 1 - i / 96;
    const middle = now + t * 96 * step;
    const ground = mix(left, right, Math.min(1, middle / W));
    const color = along([...heat].reverse(), t);
    const pale = (dark ? 0.68 : 0.56) + 0.2 * t;
    return bar(middle, mix(color, ground, pale), mix(color, ground, pale - 0.3));
  });
  const light = dark ? mix(heat[4]!, heat[3]!, 0.1) : mix(heat[4]!, '#ffffff', 0.7);
  const today = bar(now, light, mix(light, '#ffffff', 0.5), ' filter="url(#fall)"');
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(90deg,${left},${right})}svg{display:block}</style>
<svg width="${W}" height="${H}"><defs><filter id="fall" x="-30%" y="-50%" width="160%" height="220%"><feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="${dark ? left : heat[1]}" flood-opacity="${dark ? 0.7 : 0.4}"/></filter></defs>${coming.join('')}${past.join('')}${today}</svg>`;
}

/** Each by its banner's name (`COVER_BANNERS`), as the page Chrome photographs. */
export const DESIGNS: Record<string, (mode: Mode, part: string) => string> = {
  eigen,
  workspace: office,
  platform,
};
