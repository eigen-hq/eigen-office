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

/** The hour's light: its colour, how much of it, and where it stands along the picture. */
const HOURS: Record<string, { tint: string; amount: number; at: number }> = {
  morgen: { tint: '#ff9d8a', amount: 0.34, at: 0.2 },
  vormittag: { tint: '#a6e6f2', amount: 0.26, at: 0.34 },
  mittag: { tint: '#ffffff', amount: 0.3, at: 0.5 },
  nachmittag: { tint: '#ffd27a', amount: 0.32, at: 0.64 },
  abend: { tint: '#ff7a45', amount: 0.38, at: 0.78 },
  nacht: { tint: '#2a2f8f', amount: 0.42, at: 0.6 },
};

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

const mix = (a: string, b: string, t: number) =>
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

/**
 * Office's five ways, each in from one side and out by another; `peak` is where along it (0–1) its
 * colour is strongest. Each its own – none mirrors another –, and all five pass the middle, which is
 * all a phone shows. Green keeps low on the left, where the path stands above it.
 */
const WAYS: {
  color: 'green' | 'blue' | 'violet' | 'gold' | 'red';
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
 * Office: several at work at once (the user, 2026-12-24, out of twenty ideas) – the trails of five
 * mouse pointers along the grid, turning at right angles as the mark does. The pointers themselves
 * are gone: every way leaves the picture again. By light on paper, in the dark on a deep green.
 */
function office(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const hour = HOURS[part]!;
  const ground = dark ? '#04231c' : '#f7f2e8';
  const inks = dark
    ? {
        green: ['#0a5a45', '#2fd095', '#d8ffe9'],
        blue: ['#0a3fb0', '#2f8fff', '#c4e6ff'],
        violet: ['#4a14a8', '#9a5cff', '#e6d6ff'],
        gold: ['#8f4300', '#ffa30a', '#ffedb8'],
        red: ['#8a0a3c', '#ff3d56', '#ffc9c0'],
      }
    : {
        green: ['#d3f3e1', '#4fcf95', '#04724a'],
        blue: ['#cfe0ff', '#5c98ff', '#0a3ac4'],
        violet: ['#e6dbff', '#a884ff', '#5a22cc'],
        gold: ['#ffebb8', '#ffbf2e', '#ee8200'],
        red: ['#ffd8ce', '#ff7862', '#cf1a2c'],
      };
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
    const run = [ground, ...inks[color]];
    return places(points, 7)
      .map((at, i, all) => {
        const t = i / (all.length - 1);
        return pointer(at, along(run, t < peak ? t / peak : (1 - t) / (1 - peak)));
      })
      .join('');
  });
  return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${ground}}
i,svg{position:absolute;inset:0}i{background:radial-gradient(1000px 300px at ${hour.at * 100}% 0,${hour.tint},transparent 78%);opacity:${hour.amount * (dark ? 0.5 : 0.65)}}</style><i></i>
<svg width="${W}" height="${H}" stroke-linejoin="round">${ways.join('')}</svg>`;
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
    const color = along(run, t);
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
