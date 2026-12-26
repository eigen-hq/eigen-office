/**
 * The pages' own pictures (`PAGE_COVERS`) and the one where none was picked (`DEFAULT_COVER`), in the
 * manner of Eigen's own three (`cover-design.ts`; the user, 2026-12-26): not the thing a page is
 * about but one idea of it, told by the mark's own shapes – its block (8), its joint (2), its bar
 * (18 by 8), its radius (1), its right angle – repeated along a way, each with a thin bright edge,
 * on the hour's sky. No objects, no faces, no words, no logo, no grain.
 *
 * What a picture is about stands in its middle (all a phone shows: about 450 of the 1800) and in its
 * upper half (below, the head runs out).
 */
import type { Mode } from './cover-art';
import { DESIGN_SIZE, outline } from './cover-design';

const { width: W, height: H } = DESIGN_SIZE;
const MIDDLE = W / 2;

/** A colour as OKLCH: how light, how strong, which hue. Between two of them nothing greys. */
type Ink = [light: number, chroma: number, hue: number];

const INKS = {
  red: [0.64, 0.23, 24],
  orange: [0.72, 0.19, 48],
  gold: [0.81, 0.17, 78],
  yellow: [0.89, 0.17, 98],
  lime: [0.82, 0.19, 130],
  green: [0.74, 0.17, 158],
  teal: [0.74, 0.13, 195],
  sky: [0.74, 0.14, 232],
  blue: [0.62, 0.2, 258],
  violet: [0.6, 0.23, 295],
  pink: [0.7, 0.21, 352],
} satisfies Record<string, Ink>;
type InkName = keyof typeof INKS;

/** From one hue to another the short way round. */
const hueTo = (from: number, to: number, t: number) =>
  (from + (((((to - from) % 360) + 540) % 360) - 180) * t + 360) % 360;
const mix = (a: Ink, b: Ink, t: number): Ink => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  hueTo(a[2], b[2], t),
];
/** A colour sunk into the ground, its hue kept: only as light and as strong as the ground at 0. */
const sunk = (ground: Ink, color: Ink, t: number): Ink => [
  ground[0] + (color[0] - ground[0]) * t,
  ground[1] + (color[1] - ground[1]) * t,
  color[2],
];
/** The colour at a place (0–1) of a run of them. */
const along = (run: Ink[], t: number): Ink => {
  const at = Math.min(Math.max(t, 0), 0.9999) * (run.length - 1);
  return mix(run[Math.floor(at)]!, run[Math.floor(at) + 1]!, at % 1);
};
const css = ([l, c, h]: Ink, alpha = 1) =>
  `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)}${alpha < 1 ? ` / ${alpha.toFixed(2)}` : ''})`;

/**
 * The hours: the sky from the left to the right, by light and in the dark, and where every ink's hue
 * leans then. Turned, never tinted: a veil over all of them turns them muddy. Noon has no sky of its
 * own: there each picture stands on its own paper.
 */
const HOURS: Record<string, { lean: number; by: number; hell?: [Ink, Ink]; dunkel?: [Ink, Ink] }> =
  {
    morgen: {
      lean: 330,
      by: 0.14,
      hell: [
        [0.89, 0.055, 295],
        [0.91, 0.05, 40],
      ],
      dunkel: [
        [0.26, 0.09, 285],
        [0.32, 0.09, 5],
      ],
    },
    vormittag: {
      lean: 190,
      by: 0.08,
      hell: [
        [0.92, 0.045, 215],
        [0.96, 0.03, 160],
      ],
      dunkel: [
        [0.33, 0.07, 230],
        [0.28, 0.05, 190],
      ],
    },
    mittag: { lean: 0, by: 0 },
    nachmittag: {
      lean: 88,
      by: 0.16,
      hell: [
        [0.96, 0.06, 95],
        [0.9, 0.11, 82],
      ],
      dunkel: [
        [0.27, 0.06, 65],
        [0.36, 0.08, 72],
      ],
    },
    abend: {
      lean: 325,
      by: 0.18,
      hell: [
        [0.85, 0.08, 335],
        [0.83, 0.12, 50],
      ],
      dunkel: [
        [0.26, 0.1, 325],
        [0.37, 0.12, 38],
      ],
    },
    nacht: {
      lean: 285,
      by: 0.24,
      hell: [
        [0.83, 0.07, 275],
        [0.86, 0.06, 300],
      ],
      dunkel: [
        [0.18, 0.08, 272],
        [0.24, 0.12, 280],
      ],
    },
  };

/** What a picture draws with at its hour. */
interface Light {
  dark: boolean;
  /** An ink as it is at the hour. */
  ink: (name: InkName) => Ink;
  /** The sky at a place along the picture. */
  sky: (x: number) => Ink;
  /** An ink's run from faint to strong: by light it deepens, in the dark it lights up. */
  run: (name: InkName) => Ink[];
  /** The thin edge of a shape of this colour. */
  edge: (color: Ink) => string;
}

/** What stands out lies above the rest (the page's filter). */
const FALL = ' filter="url(#fall)"';

/** A shape of the mark: a bar by its middle, its radius an eighth of the bar's height. */
const bar = (
  [x, y]: [number, number],
  [w, h]: [number, number],
  fill: string,
  stroke: string,
  { turn = 0, radius = Math.min(w, h) / 8, more = '' } = {},
) =>
  `<rect x="${(x - w / 2).toFixed(2)}" y="${(y - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${radius.toFixed(2)}" fill="${fill}" stroke="${stroke}"${turn ? ` transform="rotate(${turn.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})"` : ''}${more}/>`;

/** The same numbers every time (mulberry32). */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const count = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i));

/** Agents: each goes on by itself – a block rolling along, edge over edge, to where it is now. */
function rollen({ ink, run, edge, sky }: Light) {
  const side = 62;
  const floor = 102;
  const steps = 15;
  const turns = 5 * steps;
  return (['green', 'blue', 'violet', 'pink', 'orange'] as const)
    .map((name, i) => {
      const end = MIDDLE + (i - 2) * 6.6 * side;
      const start = end - 5 * side;
      const colors = [sunk(sky(start), ink(name), 0), ...run(name)];
      return count(turns + 1, (k) => {
        // It tips over its lower right corner, a quarter at a time.
        const angle = ((k % steps) / steps) * 90;
        const corner = start + Math.floor(k / steps) * side + side / 2;
        const tip = ((225 + angle) * Math.PI) / 180;
        const far = side * Math.SQRT1_2;
        const color = along(colors, k / turns);
        return bar(
          [corner + Math.cos(tip) * far, floor + Math.sin(tip) * far],
          [side, side],
          css(color),
          edge(color),
          { turn: angle, more: k === turns ? FALL : '' },
        );
      }).join('');
    })
    .join('');
}

/** To-dos: ticked off, one after another – the mark's right angle, turned to a tick, sliding into place. */
function haken({ dark, run, edge, ink }: Light) {
  const [short, long, thick, r] = [45, 92, 24, 3];
  // Its corner at 0, one leg to the left, the other up; turned by an eighth it is a tick.
  const corners: [x: number, y: number][] = [
    [0, 0],
    [0, -long],
    [-thick, -long],
    [-thick, -thick],
    [-short, -thick],
    [-short, 0],
  ];
  const tick = `${corners
    .map(([x, y], i) => {
      const [bx, by] = corners.at(i - 1)!;
      const [ax, ay] = corners[(i + 1) % corners.length]!;
      const near = (px: number, py: number) =>
        `${x + Math.sign(px - x) * r} ${y + Math.sign(py - y) * r}`;
      return `${i ? 'L' : 'M'}${near(bx, by)}Q${x} ${y} ${near(ax, ay)}`;
    })
    .join('')}Z`;
  const steps = 9;
  const way = 144;
  return count(7, (i) => {
    const end = MIDDLE + 44 + (i - 3) * 290;
    const name = (['teal', 'green', 'lime', 'gold'] as const)[(i + 2) % 4]!;
    // The way there is a veil on the sky, thicker the nearer: only the one that is set reads as a tick.
    return count(steps + 1, (k) => {
      const set = k === steps;
      const color = set ? along(run(name), dark ? 0.7 : 0.85) : ink(name);
      const at = end - (1 - k / steps) * way;
      return `<path d="${tick}" transform="translate(${at.toFixed(2)} 110) rotate(45)" fill="${css(color, set ? 1 : 0.1)}" stroke="${edge(color)}"${set ? FALL : ` stroke-opacity="${(0.1 + (k / steps) * 0.4).toFixed(2)}"`}/>`;
    }).join('');
  }).join('');
}

/** Notes: one thought on another – sheets laid one on the next, the newest on top. */
function stapel({ dark, run, edge }: Light) {
  // Where the oldest lies, and how far the next is put from it.
  const pads: [x: number, y: number, dx: number, dy: number, ink: InkName][] = [
    [70, 118, 7, -3.6, 'orange'],
    [345, 14, 7, 3.2, 'yellow'],
    [585, 122, 7.6, -3.6, 'violet'],
    [850, 12, 7.6, 3.2, 'gold'],
    [1130, 124, 7, -3.8, 'yellow'],
    [1405, 10, 7, 3.4, 'orange'],
    [1680, 120, 7, -3.6, 'gold'],
  ];
  const sheets = 20;
  // The newest is the brightest – in the dark no paler than its ink: the head writes in white on it.
  const colors = (name: InkName) => (dark ? run(name).slice(0, 2) : [...run(name)].reverse());
  return pads
    .map(([x, y, dx, dy, name]) =>
      count(sheets, (i) => {
        const color = along(colors(name), i / (sheets - 1));
        return bar([x + i * dx, y + i * dy], [104, 84], css(color), edge(color), {
          radius: 8,
          more: i === sheets - 1 ? FALL : '',
        });
      }).join(''),
    )
    .join('');
}

/** Files: a folder in a folder in a folder, each in its place. */
function schachteln({ run, edge }: Light) {
  const unit = 10;
  const rows: [y: number, height: number, start: number, widths: [number, InkName][]][] = [
    [
      6,
      96,
      -30,
      [
        [18, 'sky'],
        [28, 'blue'],
        [12, 'teal'],
        [20, 'violet'],
        [28, 'blue'],
        [10, 'sky'],
        [22, 'teal'],
        [30, 'blue'],
        [14, 'violet'],
      ],
    ],
    [
      110,
      96,
      -110,
      [
        [32, 'violet'],
        [14, 'teal'],
        [24, 'sky'],
        [30, 'blue'],
        [16, 'sky'],
        [26, 'violet'],
        [18, 'blue'],
        [12, 'teal'],
        [30, 'sky'],
      ],
    ],
  ];
  return rows
    .map(([y, height, start, widths]) => {
      let x = start;
      return widths
        .map(([units, name], i) => {
          const w = units * unit;
          const left = x;
          x += w + 8;
          const deep = 8;
          const side = i % 2 ? 1 : -1;
          return count(deep, (k) => {
            const t = k / (deep - 1);
            const [iw, ih] = [w - k * 11, height - k * 11];
            const color = along(run(name), t);
            return bar(
              [left + w / 2 + side * k * 2.6, y + height / 2 + k * 2.6],
              [iw, ih],
              css(color),
              edge(color),
              { radius: Math.max(2, 9 - k) },
            );
          }).join('');
        })
        .join('');
    })
    .join('');
}

/** Library: everything there is to choose from, fanned out. */
function faecher({ ink, edge }: Light) {
  const wheel = (
    [
      'red',
      'orange',
      'gold',
      'yellow',
      'lime',
      'green',
      'teal',
      'sky',
      'blue',
      'violet',
      'pink',
    ] as const
  ).map(ink);
  const fans = count(7, (i) => ({ x: MIDDLE + (i - 3) * 290, up: i % 2 === 1 }));
  return fans
    .map(({ x, up }, f) =>
      count(37, (k) => {
        const t = k / 36;
        const angle = -90 + t * 180;
        const color = along(wheel, (t * 0.62 + f * 0.17) % 1);
        const [px, py] = up ? [x, 122] : [x, -4];
        const turn = up ? angle : 180 - angle;
        return `<g transform="rotate(${turn.toFixed(2)} ${px} ${py})">${bar([px, py - 66], [40, 108], css(color), edge(color), { radius: 5 })}</g>`;
      }).join(''),
    )
    .join('');
}

/** Calendar: a year of days, a column a week, through its seasons; one is today. */
function tage({ dark, ink, sky, edge }: Light) {
  const pitch = 30;
  const year = (['sky', 'teal', 'lime', 'yellow', 'orange', 'red', 'violet', 'blue'] as const).map(
    ink,
  );
  return (
    count(7, (row) =>
      count(61, (column) => {
        const x = MIDDLE + (column - 30) * pitch;
        const y = 18 + row * pitch;
        if (column === 30 && row === 2) return '';
        const wave =
          0.5 + 0.5 * Math.sin(column * 0.42 + row * 0.55 + Math.sin(column * 0.13) * 1.6);
        const size = 7 + 17 * wave;
        const color = sunk(sky(x), along(year, x / W), 0.45 + 0.55 * wave);
        return bar([x, y], [size, size], css(color), edge(color), { radius: size / 8 });
      }).join(''),
    ).join('') +
    bar(
      [MIDDLE, 18 + 2 * pitch],
      [46, 46],
      css(dark ? [0.96, 0.05, 90] : ink('red')),
      css(dark ? [1, 0, 0] : [0.9, 0.08, 40]),
      {
        more: FALL,
      },
    )
  );
}

/** Mail: to and fro, all at once – every letter on its own lane. */
function bahnen({ ink, run, edge, sky }: Light) {
  const [w, h] = [72, 32];
  const lanes: [head: number, way: 1 | -1, length: number, ink: InkName][][] = [
    [
      [470, 1, 430, 'orange'],
      [1010, 1, 420, 'red'],
      [1290, -1, 380, 'blue'],
    ],
    [
      [250, -1, 420, 'sky'],
      [800, -1, 470, 'blue'],
      [1730, 1, 420, 'orange'],
    ],
    [
      [700, 1, 520, 'pink'],
      [1080, -1, 420, 'violet'],
    ],
    [
      [380, -1, 330, 'blue'],
      [1240, 1, 440, 'red'],
      [1500, -1, 260, 'sky'],
    ],
  ];
  return lanes
    .map((lane, i) =>
      lane
        .map(([head, way, length, name]) => {
          const steps = Math.round(length / 9);
          return count(steps + 1, (k) => {
            const t = k / steps;
            const x = head - way * (1 - t) * length;
            const color = along([sunk(sky(x), ink(name), 0), ...run(name)], t);
            return bar([x, 24 + i * 40], [w, h], css(color), edge(color), {
              more: k === steps ? FALL : '',
            });
          }).join('');
        })
        .join(''),
    )
    .join('');
}

/** Drafts: not settled yet – many tries, loose at the edges, falling into place in the middle. */
function anlauf({ ink, sky, edge }: Light) {
  const rand = seeded(5);
  const pitch = 40;
  const inks = (['blue', 'violet', 'pink', 'orange'] as const).map(ink);
  return count(6, (row) =>
    count(47, (column) => {
      const x = MIDDLE + (column - 23) * pitch;
      const y = 24 + row * pitch;
      const loose = smooth(70, 780, Math.abs(x - MIDDLE) + row * 24);
      const [turn, dx, dy] = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
      const color = along(inks, 0.5 + (x - MIDDLE + row * 30) / 900);
      const settled = 1 - smooth(0, 0.4, loose);
      return bar(
        [x + dx * loose * 46, y + dy * loose * 46],
        [35, 35],
        css(color, 0.06 + 0.93 * settled),
        settled > 0.5 ? edge(color) : css(sunk(sky(x), color, 1 - loose * 0.5)),
        { turn: turn * loose * 150 },
      );
    }).join(''),
  ).join('');
}

/** Contacts: one leads to the next – links of a chain. */
function kette({ dark, run, edge }: Light) {
  const names = ['orange', 'pink', 'violet', 'red'] as const;
  const [w, h, step, high] = [136, 74, 100, 15];
  const place = (i: number) => ({
    x: MIDDLE + (i - 9.5) * step,
    y: 66 + (i % 2 ? high : -high),
  });
  // A band of bands, each with its thin edge.
  const link = (i: number) => {
    const { x, y } = place(i);
    const colors = [...run(names[i % 4]!)].reverse();
    return [23, 17, 11, 5]
      .map((wide, k) => {
        const color = along(colors, k * 0.26);
        return [
          [wide, dark ? css(along(run(names[i % 4]!), 0.25 + k * 0.25)) : edge(color)],
          [wide - 1.7, css(color)],
        ]
          .map(
            ([across, stroke]) =>
              `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="14" fill="none" stroke="${stroke}" stroke-width="${across}"/>`,
          )
          .join('');
      })
      .join('');
  };
  const links = count(20, link);
  // Each lies on the one before it, but for one crossing where that one comes back over it.
  const over = links.map((drawn, i) => {
    const { x } = place(i);
    const y = 66 + (i % 2 ? h / 2 - high : high - h / 2);
    return `<clipPath id="c${i}"><rect x="${x + w / 2 - 17}" y="${y - 17}" width="34" height="34"/></clipPath><g clip-path="url(#c${i})">${drawn}</g>`;
  });
  return [...links, ...over].join('');
}

/** Team: where two come together there is a colour neither has alone. */
function schnitt({ dark }: Light) {
  // The three every other colour is mixed from, of ink by light, of light in the dark – at every hour
  // the same, and only among themselves (`isolation`): the sky in it would dull them.
  const colors: Ink[] = dark
    ? [
        [0.55, 0.21, 20],
        [0.5, 0.19, 262],
        [0.58, 0.15, 155],
      ]
    : [
        [0.93, 0.17, 100],
        [0.78, 0.17, 355],
        [0.83, 0.12, 225],
      ];
  const [size, step] = [132, 88];
  return `<g style="isolation:isolate">${count(22, (i) => {
    const x = MIDDLE + (i - 10.5) * step;
    const y = 62 + [-26, 16, -8, 28][i % 4]!;
    const color = colors[i % 3]!;
    return bar([x, y], [size, size], css(color), css(dark ? [0.92, 0.07, color[2]] : [1, 0, 0]), {
      radius: 15,
      more: ` style="mix-blend-mode:${dark ? 'screen' : 'multiply'}"`,
    });
  }).join('')}</g>`;
}

/**
 * Areas: each its own field, wall to wall – broad and quiet, no ink of their own but the hour's sky, a few
 * tones and a little of its hue apart: with inks they shouted (the user, 2026-12-26).
 */
const FIELDS = ['aaabbbbcccddddkkk', 'aeeebffccggddhhkl', 'eeiiiffjjggmmhhll'];
function felder({ dark, sky, edge }: Light) {
  const scale = 11;
  const left = (W / scale - (FIELDS[0]!.length * 10 - 2)) / 2;
  const hues = [16, 4, 24, 9, -14];
  const letters = [...new Set(FIELDS.join(''))];
  return `<g transform="scale(${scale}) translate(${left} -3)">${letters
    .map((letter, i) => {
      const places = FIELDS.flatMap((row, y) =>
        [...row].flatMap((c, x) => (c === letter ? [[x, y] as [number, number]] : [])),
      );
      const corners = outline(places);
      const d = corners
        .map(([x, y], k) => {
          const before = corners.at(k - 1)!;
          const after = corners[(k + 1) % corners.length]!;
          const from = [Math.sign(before[0] - x), Math.sign(before[1] - y)] as const;
          const to = [Math.sign(after[0] - x), Math.sign(after[1] - y)] as const;
          return `${k ? 'L' : 'M'}${x + from[0]} ${y + from[1]}Q${x} ${y} ${x + to[0]} ${y + to[1]}`;
        })
        .join('');
      const middle = (left + Math.min(...corners.map(([x]) => x)) + 12) * scale;
      const [l, c, h] = sky(middle);
      const tone = (t: number): Ink => [
        l + (dark ? 0.1 : -0.06) * t,
        c + 0.032 * t,
        h + hues[i % hues.length]!,
      ];
      const strong = [1, 0.55, 0.85, 0.7][i % 4]!;
      return `<linearGradient id="f${i}" x1="0" y1="0" x2="${i % 2}" y2="1"><stop stop-color="${css(tone(strong * 0.5))}"/><stop offset="1" stop-color="${css(tone(strong))}"/></linearGradient><path d="${d}Z" fill="url(#f${i})" stroke="${edge(tone(strong))}" stroke-width=".07"/>`;
    })
    .join('')}</g>`;
}

/** Where none was picked: the mark's right angle, one broad band turning through the picture. */
function winkel({ dark, run, edge }: Light) {
  const way =
    'M-80 158H226Q278 158 278 106V106Q278 54 330 54H838Q890 54 890 106V106Q890 158 942 158H1420Q1472 158 1472 106V106Q1472 54 1524 54H1900';
  const bands = 8;
  return count(bands, (k) => {
    // In the dark never pale: the head writes in white on it.
    const t = (k / (bands - 1)) * (dark ? 0.55 : 1);
    const stops = (['violet', 'blue', 'sky', 'teal'] as const).map((name) => along(run(name), t));
    const wide = 100 - k * 12.6;
    return [stops.map(edge), stops.map((stop) => css(stop))]
      .map((colors, i) => {
        const id = `w${k}${i}`;
        return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0">${colors
          .map((color, at) => `<stop offset="${at / (colors.length - 1)}" stop-color="${color}"/>`)
          .join(
            '',
          )}</linearGradient><path d="${way}" fill="none" stroke="url(#${id})" stroke-width="${(wide - i * 1.8).toFixed(1)}"/>`;
      })
      .join('');
  }).join('');
}

/** Each picture's name, its drawing and its own paper's hue by light and in the dark (noon's ground). */
const PAGES: Record<string, { draw: (light: Light) => string; paper: [number, number] }> = {
  rollen: { draw: rollen, paper: [165, 165] },
  haken: { draw: haken, paper: [100, 190] },
  stapel: { draw: stapel, paper: [70, 15] },
  schachteln: { draw: schachteln, paper: [250, 255] },
  faecher: { draw: faecher, paper: [60, 300] },
  tage: { draw: tage, paper: [85, 268] },
  bahnen: { draw: bahnen, paper: [35, 25] },
  anlauf: { draw: anlauf, paper: [310, 305] },
  kette: { draw: kette, paper: [5, 345] },
  schnitt: { draw: schnitt, paper: [95, 280] },
  felder: { draw: felder, paper: [140, 155] },
  winkel: { draw: winkel, paper: [225, 235] },
};

/** Each by its name, as the page Chrome photographs (as `DESIGNS`). */
export const PAGE_DESIGNS: Record<string, (mode: Mode, part: string) => string> =
  Object.fromEntries(
    Object.entries(PAGES).map(([name, { draw, paper: papers }]) => [
      name,
      (mode: Mode, part: string) => {
        const dark = mode === 'dunkel';
        const paper = papers[dark ? 1 : 0];
        const { lean, by, [mode]: sky } = HOURS[part]!;
        const own: Ink = dark ? [0.25, 0.065, paper] : [0.965, 0.018, paper];
        // The hour's sky, a little of the picture's own paper in it.
        const [left, right] = (sky ?? [own, own]).map((c): Ink => [
          c[0],
          c[1],
          hueTo(c[2], paper, 0.12),
        ]) as [Ink, Ink];
        const ink = (which: InkName): Ink => {
          const [l, c, h] = INKS[which];
          return [l, c, hueTo(h, lean, by)];
        };
        const light: Light = {
          dark,
          ink,
          sky: (x) => mix(left, right, Math.min(1, Math.max(0, x / W))),
          run: (which) => {
            const [l, c, h] = ink(which);
            return dark
              ? [
                  [l * 0.55, c * 0.7, h],
                  [l, c, h],
                  [0.93, c * 0.35, h],
                ]
              : [
                  [0.95, c * 0.28, h],
                  [l + 0.03, c, h],
                  // Yellow deepens towards orange: darkened alone it turns olive.
                  [l * 0.87, c * 1.05, h > 65 && h < 115 ? h - 22 : h],
                ];
          },
          edge: ([l, c, h]) => css([l + (1 - l) * (dark ? 0.4 : 0.62), c * 0.6, h]),
        };
        const fall = dark ? css([0.1, 0.04, paper], 0.7) : css([0.45, 0.12, paper], 0.35);
        return `<!doctype html><meta charset="utf-8"><style>
*{margin:0}body{width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(90deg,${css(left)},${css(right)})}svg{display:block}</style>
<svg width="${W}" height="${H}" stroke-width=".9"><defs><filter id="fall" x="-40%" y="-40%" width="180%" height="200%"><feDropShadow dx="0" dy="4" stdDeviation="7" flood-color="${fall}"/></filter></defs>${draw(light)}</svg>`;
      },
    ]),
  );
