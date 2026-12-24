/**
 * Eigen's own three banners (`cover-images.ts` renders them): the company, its office and its
 * platform. Not drawn as the others (`cover-art.ts`) but laid out as in Figma (the user,
 * 2026-12-24: „viel moderner, nicht gezeichnet“): clean shapes, soft gradients, glass and shadows,
 * no grain, no scenery. One family, from the brand: the mark's three blocks, the website's four
 * accents (green, blue, yellow, red, in this order), Phosphor's icons, black and white.
 *
 * Eigen wears all four accents, Office the blue, Platform the green. Each is a page of HTML and
 * SVG, photographed by Chrome. The head is about ten times as wide as high and runs out from the
 * middle down: what a picture is about stands in its middle and upper half, its corners stay calm.
 * The hour colours the light on the ground, never the brand's colours on the shapes.
 */
import { readFileSync } from 'node:fs';
import type { Mode } from './cover-art';

/** Laid out at this size, photographed at twice it (`ART_SIZE`). */
export const DESIGN_SIZE = { width: 1800, height: 225 };
const { width: W, height: H } = DESIGN_SIZE;
const CX = W / 2;

/** The website's accents (eigen-website, `tokens.css`): on a light and on a dark ground. */
const ACCENTS = {
  hell: { green: '#0a8540', blue: '#0b77c9', yellow: '#ffb100', red: '#dc2238' },
  dunkel: { green: '#1eaa6d', blue: '#6595e5', yellow: '#ffb100', red: '#fc6064' },
};

/** The hour's light: its colour, how much of it, and where it stands along the picture. */
const HOURS: Record<string, { tint: string; amount: number; at: number }> = {
  morgen: { tint: '#ff9d8a', amount: 0.34, at: 0.2 },
  vormittag: { tint: '#a6e6f2', amount: 0.26, at: 0.34 },
  mittag: { tint: '#ffffff', amount: 0.3, at: 0.5 },
  nachmittag: { tint: '#ffd27a', amount: 0.32, at: 0.64 },
  abend: { tint: '#ff7a45', amount: 0.38, at: 0.78 },
  nacht: { tint: '#2a2f8f', amount: 0.42, at: 0.6 },
};

/** The mark's three blocks in its 32 × 32 box (`LogoMark`). */
const MARK =
  '<rect width="18" height="8" rx="1"/><rect y="10" width="18" height="8" rx="1"/><path d="M32 31a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 0 1-1V9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1Z"/>';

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
 * Eigen: the mark, and to both sides the mark again in glass, each further one smaller and more
 * out of focus, in the light of all four accents.
 */
function eigen(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  // On the ground the accents as they stand on dark: clear light, in both modes.
  const c = ACCENTS.dunkel;
  const ground = dark
    ? patches([
        [170, 30, 760, 210, c.green, 0.75],
        [610, 20, 560, 200, c.blue, 0.8],
        [900, -10, 360, 120, '#8b7cf0', 0.55],
        [1190, 10, 420, 150, c.yellow, 1],
        [1330, 60, 300, 130, '#ff8a3c', 0.75],
        [1660, 40, 640, 220, c.red, 0.8],
      ])
    : patches([
        [130, 40, 800, 280, '#35c98a', 0.95],
        [590, 30, 660, 260, '#4fa3f7', 0.95],
        [930, 0, 420, 180, '#c9c4ff', 0.8],
        [1200, 30, 480, 230, '#ffc53d', 0.95],
        [1400, 90, 360, 220, '#ff9b6b', 0.8],
        [1690, 40, 640, 280, '#fb6a77', 0.95],
      ]);
  const size = 124;
  const at = (x: number, y: number, big: number) =>
    `translate(${x} ${y}) scale(${(big / 32).toFixed(3)})`;
  // Each pane's shadow falls only outside of it, as under real glass.
  const pane = (x: number, y: number, big: number, k: number) =>
    `<g transform="${at(x, y, big)}"${k > 1 ? ` filter="url(#far${k})"` : ''}><g mask="url(#out)"><g fill="${dark ? '#000' : '#10224a'}" opacity="${dark ? 0.55 : 0.3}" filter="url(#fall)" transform="translate(0 2)">${MARK}</g></g><g fill="url(#pane)" stroke="url(#rim)" stroke-width=".25">${MARK}</g></g>`;
  const glass = [4, 3, 2, 1]
    .flatMap((k) =>
      [-1, 1].map((side) => {
        const big = size * (1 - k * 0.09) - 6;
        const x = CX + side * (k * 212 - k * k * 6) - big / 2;
        return pane(Math.round(x), Math.round(20 + (size - big) / 2), Math.round(big), k);
      }),
    )
    .join('');
  const body = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0"><defs>
<filter id="fall" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.5"/></filter>
${[2, 3, 4].map((k) => `<filter id="far${k}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(k - 1) * 0.3}"/></filter>`).join('')}
<mask id="out" maskUnits="userSpaceOnUse" x="-10" y="-10" width="52" height="52"><rect x="-10" y="-10" width="52" height="52" fill="#fff"/><g fill="#000">${MARK}</g></mask>
<linearGradient id="pane" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="${dark ? 0.5 : 0.85}"/><stop offset="1" stop-color="#fff" stop-opacity="${dark ? 0.16 : 0.42}"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="${dark ? 0.6 : 1}"/><stop offset="1" stop-color="#fff" stop-opacity="${dark ? 0.15 : 0.5}"/></linearGradient>
<linearGradient id="mark" x1="0" y1="0" x2="0" y2="32" gradientUnits="userSpaceOnUse">${dark ? '<stop stop-color="#fff"/><stop offset="1" stop-color="#c9ccd3"/>' : '<stop stop-color="#3a3a3e"/><stop offset="1" stop-color="#0a0a0b"/>'}</linearGradient></defs>
${glass}<g class="mark"><g transform="${at(CX - size / 2, 20, size)}" fill="url(#mark)">${MARK}</g></g></svg>`;
  return pageOf(
    mode,
    part,
    dark ? '#08090b' : '#f4f7fb',
    ground,
    body,
    `.mark{filter:drop-shadow(0 1px 1px rgb(0 0 0/.15)) drop-shadow(0 10px 16px rgb(0 0 0/${dark ? 0.5 : 0.25}))}`,
  );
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

/** Platform: layers of glass, the mark on top, on a field of tiles – its apps stand out of it. */
function platform(mode: Mode, part: string): string {
  const dark = mode === 'dunkel';
  const c = ACCENTS[mode];
  const ground = patches([
    [CX, 70, 900, 260, dark ? '#12905a' : '#3fcf8e', dark ? 0.7 : 0.85],
    [250, 40, 900, 300, dark ? '#0a5a44' : '#7fdcc0', dark ? 0.7 : 0.9],
    [1560, 60, 900, 300, dark ? '#0b5560' : '#79d3cf', dark ? 0.7 : 0.9],
  ]);
  // Isometric: the plane's axes in the picture.
  const P = 62;
  const at = (i: number, j: number, h = 0): [number, number] => [
    CX + (i - j) * 0.866 * P,
    88 + (i + j) * 0.5 * P - h,
  ];
  const iso = (x: number, y: number, inner: string) =>
    `<g transform="matrix(.866 .5 -.866 .5 ${x.toFixed(2)} ${y.toFixed(2)})">${inner}</g>`;
  const rect = (s: number, r: number, paint: string) =>
    `<rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${r}" ${paint}/>`;
  /** A slab: its side as one shape pulled down from its top, its top with a lit edge. */
  const slab = (
    [x, y]: [number, number],
    s: number,
    r: number,
    thick: number,
    top: string,
    side: string,
    inner = '',
    edge = 0.7,
  ) =>
    Array.from({ length: thick * 2 }, (_, k) =>
      iso(x, y + thick - k / 2, rect(s, r, `fill="${side}"`)),
    ).join('') +
    iso(
      x,
      y,
      rect(s, r, `fill="${top}"`) +
        rect(
          s - 0.8,
          r - 0.4,
          `fill="none" stroke="#fff" stroke-opacity="${edge}" stroke-width=".8"`,
        ) +
        inner,
    );
  const glyph = (name: string, color: string, size: number) =>
    `<g transform="scale(${size / 256}) translate(-128 -128)" fill="${color}"><path d="${icon(name)}"/></g>`;
  const shadow = ([x, y]: [number, number], s: number, alpha: number, blur: string) =>
    `<g filter="url(#${blur})" opacity="${alpha}">${iso(x, y, rect(s, 10, `fill="${dark ? '#000' : '#04372a'}"`))}</g>`;

  // The field: a tile at every place, fading out towards the picture's ends.
  const field: string[] = [];
  for (let i = -20; i <= 20; i++)
    for (let j = -20; j <= 20; j++) {
      const [x, y] = at(i, j);
      if (x < -80 || x > W + 80 || y < -40 || y > H + 40) continue;
      field.push(
        iso(
          x,
          y,
          rect(P - 7, 11, 'fill="url(#tile)" stroke="#fff" stroke-opacity=".16" stroke-width=".8"'),
        ),
      );
    }

  // The apps on it: place, height, icon, colour.
  const apps: [number, number, number, string, string][] = [
    [-5, 5, 16, 'ChatCircle', 'green'],
    [-3, 4, 22, 'Envelope', 'blue'],
    [-3, 2, 14, 'CalendarDots', 'red'],
    [2, -3, 14, 'Folder', 'yellow'],
    [4, -3, 22, 'Database', 'green'],
    [5, -5, 16, 'Robot', 'blue'],
    [-7, 6, 14, 'Kanban', 'yellow'],
    [7, -6, 14, 'Key', 'red'],
    [-8, 9, 18, 'Notebook', 'blue'],
    [9, -8, 18, 'ChartBar', 'yellow'],
  ];
  const standing = apps
    .sort((a, b) => a[0] + a[1] - (b[0] + b[1]))
    .map(([i, j, h, name, color]) => {
      const tone = c[color as keyof typeof c];
      return (
        shadow(at(i, j, -4), P - 8, dark ? 0.6 : 0.3, 'soft') +
        slab(
          at(i, j, h),
          P - 7,
          12,
          8,
          dark ? 'url(#night)' : 'url(#white)',
          dark ? '#0d1a18' : '#c9ddd6',
          glyph(name, tone, 32),
          dark ? 0.22 : 0.95,
        )
      );
    })
    .join('');

  // In the middle the layers: green glass, clear glass, and on top the app icon's black with the mark.
  const S = 110;
  const middle = (h: number): [number, number] => at(0, 0, h);
  const stack =
    shadow(middle(-26), S + 6, dark ? 0.75 : 0.42, 'wide') +
    slab(middle(-20), S, 22, 7, 'url(#deep)', dark ? '#06402c' : '#0a7a4c', '', 0.55) +
    slab(
      middle(-2),
      S,
      22,
      6,
      'url(#glass)',
      dark ? 'rgb(120 230 180 / .09)' : 'rgb(255 255 255 / .16)',
      '',
      0.8,
    ) +
    shadow(middle(9), S - 10, 0.35, 'soft') +
    slab(
      middle(20),
      S,
      22,
      9,
      'url(#black)',
      '#050506',
      `<g transform="scale(1.95) translate(-16 -16)" fill="url(#mark)">${MARK}</g>`,
      0.28,
    );
  const body = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0"><defs>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>
<filter id="wide" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="13"/></filter>
<linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="${dark ? 0.09 : 0.36}"/><stop offset="1" stop-color="#fff" stop-opacity="${dark ? 0.02 : 0.1}"/></linearGradient>
<linearGradient id="white" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#eaf4f0"/></linearGradient>
<linearGradient id="night" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#24403a"/><stop offset="1" stop-color="#132523"/></linearGradient>
<linearGradient id="deep" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark ? '#1eaa6d' : '#2fc583'}"/><stop offset="1" stop-color="${dark ? '#0b6a45' : '#0a8540'}"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="${dark ? 0.34 : 0.75}"/><stop offset="1" stop-color="#fff" stop-opacity="${dark ? 0.1 : 0.32}"/></linearGradient>
<linearGradient id="black" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#343437"/><stop offset="1" stop-color="#0b0b0c"/></linearGradient>
<linearGradient id="mark" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#fff"/><stop offset="1" stop-color="#b9bcc2"/></linearGradient>
<linearGradient id="ends"><stop stop-color="#fff" stop-opacity=".25"/><stop offset=".25" stop-color="#fff"/><stop offset=".75" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".25"/></linearGradient>
<mask id="run"><rect width="${W}" height="${H}" fill="url(#ends)"/></mask></defs>
<g mask="url(#run)">${field.join('')}</g>${standing}${stack}</svg>`;
  return pageOf(mode, part, dark ? '#04110d' : '#d9f3e8', ground, body);
}

/** Each by its banner's name (`COVER_BANNERS`), as the page Chrome photographs. */
export const DESIGNS: Record<string, (mode: Mode, part: string) => string> = {
  eigen,
  workspace: office,
  platform,
};
