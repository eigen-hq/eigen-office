/**
 * The app icon – Eigen's mark on a dark tile, for Eigen Office and Cloud alike (it
 * has no icon of its own): the brand's „App Icon“ frame (256 units) as flat layers in an Icon
 * Composer document (`brand/logo/icon/Eigen.icon`), which Apple's `ictool` turns into the 1024 px
 * picture with the glass edges (`brand/logo/icon/eigen-app-icon.png`).
 *
 * One size in the Dock: the layers stand at 93 % of the guide's mark about the tile's middle
 * (`MARK`).
 *
 * From the picture come the desktop apps' icons (Eigen Office's, Cloud's – the same) and
 * the web app's (192, 512) – all with the margin of Apple's icon grid (the shape 824 of 1024), or
 * one sits larger than the others in the Dock. The manifest's `maskable` stands edge to edge
 * instead: Chrome cuts its own shape out of it. The Apple touch icon is drawn flat (`TOUCH`): iOS
 * makes its own glass of it.
 *
 * Needs Xcode (Icon Composer). Run from the repository root: `bun scripts/app-icons.ts` (the Apple
 * touch icon alone, without Xcode: `bun scripts/app-icons.ts touch`), then bump the icons' `?v=`
 * (`index.html`, `cloud.webmanifest`).
 *
 * (`brand/logo/icon/Cloud.icon`, the iPad app's icon in `mobile/ios/project.yml`, came from an
 * earlier version of this script.)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const DIR = 'brand/logo/icon';
const ICTOOL =
  '/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool';
/** The layers against the guide's mark. */
const MARK = 0.93;
/** Layer pictures are the guide's units four times over: 256 → 1024. */
const UNIT = 4;

interface Layer {
  name: string;
  /** Its box in the guide's units, and what is drawn in it. */
  x: number;
  y: number;
  w: number;
  h: number;
  svg: string;
  glass?: boolean;
}
interface Icon {
  app: string;
  file: string;
  background: string;
  /** Front to back, as Icon Composer lists them. */
  layers: Layer[];
  outputs: [path: string, size: number][];
}

const EIGEN = '#000000';
const icons: Icon[] = [
  {
    app: 'Eigen',
    file: 'eigen-app-icon.png',
    background: `linear-gradient(180deg, #2b2b2b, ${EIGEN})`,
    // Eigen's mark (`LogoMark`, 32 units), five times over in the tile's middle: the long bar, the
    // block under it, the corner piece as glass
    layers: [
      {
        name: 'Bar',
        x: 48,
        y: 48,
        w: 90,
        h: 40,
        svg: `<rect x="48" y="48" width="90" height="40" rx="5" fill="#fff"/>`,
      },
      {
        name: 'Block',
        x: 48,
        y: 98,
        w: 90,
        h: 40,
        svg: `<rect x="48" y="98" width="90" height="40" rx="5" fill="#fff" fill-opacity="0.85"/>`,
      },
      {
        name: 'Corner',
        x: 88,
        y: 88,
        w: 120,
        h: 120,
        glass: true,
        svg: `<path transform="translate(48 48) scale(5)" d="M32 31a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 0 1-1V9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1Z" fill="#fff" fill-opacity="0.7"/>`,
      },
    ],
    outputs: [
      ['desktop/icon.png', 1024],
      ['desktop/cloud/icon.png', 1024],
      ['apps/web/public/icon-512.png', 512],
      ['apps/web/public/icon-192.png', 192],
    ],
  },
];
const only = process.argv[2];

// Google Chrome, as the e2e run it (Playwright's own Chromium need not be there).
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const shot = async (path: string, width: number, height: number, body: string) => {
  await page.setViewportSize({ width, height });
  await page.setContent(`<body style="margin:0;background:transparent">${body}</body>`);
  for (const img of await page.locator('img').all()) {
    await img.evaluate((each: HTMLImageElement) => each.decode());
  }
  writeFileSync(path, await page.screenshot({ type: 'png', omitBackground: true }));
};

/** Apple's macOS icon grid: the shape is 824 of the 1024 px canvas. */
const MAC_SHAPE = 824 / 1024;
/** The web icon a platform puts its own shape on: `maskable`. */
const EDGE_TO_EDGE: [path: string, size: number][] = [
  ['apps/web/public/icon-maskable-512.png', 512],
];
/**
 * The Apple touch icon: the bare mark, all white, on a nearly black tile – no glass edge, no grey
 * parts. A web app has one picture for every look of the home screen (iOS reads no dark or tinted
 * one), and iOS 26 takes the mark off its ground itself: an edge or a grey drawn into it stayed in
 * „Klar“ and „Getönt“ as a pale rim and a dull mark among the others.
 */
const TOUCH = {
  path: 'apps/web/public/apple-touch-icon.png',
  size: 180,
  background: `linear-gradient(180deg, #1c1c1c, ${EIGEN})`,
};
const mark = icons[0]!.layers
  .map((layer) => layer.svg.replace(/ fill-opacity="[\d.]+"/, ''))
  .join('');
await shot(
  TOUCH.path,
  TOUCH.size,
  TOUCH.size,
  `<div style="width:${TOUCH.size}px;height:${TOUCH.size}px;background:${TOUCH.background}"><svg xmlns="http://www.w3.org/2000/svg" width="${TOUCH.size}" height="${TOUCH.size}" viewBox="0 0 256 256" style="display:block"><g transform="translate(128 128) scale(${MARK}) translate(-128 -128)">${mark}</g></svg></div>`,
);
console.info(`wrote ${TOUCH.path} (${TOUCH.size} × ${TOUCH.size}, flat)`);
for (const icon of icons.filter((each) => !only || each.app === only)) {
  const document = `${DIR}/${icon.app}.icon`;
  mkdirSync(`${document}/Assets`, { recursive: true });
  await shot(
    `${document}/Assets/Background.png`,
    1024,
    1024,
    `<div style="width:1024px;height:1024px;background:${icon.background}"></div>`,
  );
  const groups = [];
  for (const layer of icon.layers) {
    const width = Math.round(layer.w * UNIT);
    const height = Math.round(layer.h * UNIT);
    await shot(
      `${document}/Assets/${layer.name}.png`,
      width,
      height,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${layer.x} ${layer.y} ${layer.w} ${layer.h}" style="display:block">${layer.svg}</svg>`,
    );
    const from = (middle: number) => Math.round((middle - 128) * UNIT * MARK * 100) / 100;
    groups.push({
      layers: [
        {
          fill: 'automatic',
          ...(layer.glass && { glass: true }),
          'image-name': `${layer.name}.png`,
          name: layer.name,
          position: {
            scale: MARK,
            'translation-in-points': [from(layer.x + layer.w / 2), from(layer.y + layer.h / 2)],
          },
        },
      ],
      shadow: { kind: 'neutral', opacity: 0.5 },
      translucency: { enabled: true, value: 0.3 },
    });
  }
  groups.push({
    layers: [{ glass: false, 'image-name': 'Background.png', name: 'Background' }],
    shadow: { kind: 'neutral', opacity: 0.5 },
    translucency: { enabled: true, value: 0.3 },
  });
  writeFileSync(
    `${document}/icon.json`,
    `${JSON.stringify({ fill: 'automatic', groups, 'supported-platforms': { circles: ['watchOS'], squares: 'shared' } }, null, 2)}\n`,
  );
  execFileSync('npx', ['prettier', '--write', `${document}/icon.json`], { stdio: 'ignore' });
  const picture = `${DIR}/${icon.file}`;
  execFileSync(
    ICTOOL,
    [
      document,
      '--export-image',
      '--output-file',
      picture,
      ...['--platform', 'iOS', '--rendition', 'Default'],
      ...['--width', '1024', '--height', '1024', '--scale', '1'],
    ],
    { stdio: 'ignore' },
  );
  const src = `data:image/png;base64,${readFileSync(picture).toString('base64')}`;
  for (const [path, size] of icon.outputs) {
    const drawn = Math.round(size * MAC_SHAPE);
    await shot(
      path,
      size,
      size,
      `<div style="display:grid;place-items:center;height:${size}px"><img src="${src}" width="${drawn}" height="${drawn}" style="display:block"></div>`,
    );
    console.info(`wrote ${path} (${size} × ${size}, shape ${drawn} px)`);
  }
  // Edge to edge on the tile's colours, no transparent corners: the manifest's `maskable` – Chrome
  // cuts its own shape out of it. The picture with its margin there stood as an icon inside its
  // icon.
  for (const [path, size] of EDGE_TO_EDGE) {
    await shot(
      path,
      size,
      size,
      `<div style="width:${size}px;height:${size}px;background:${icon.background}"><img src="${src}" width="${size}" height="${size}" style="display:block"></div>`,
    );
    console.info(`wrote ${path} (${size} × ${size}, edge to edge)`);
  }
}
await browser.close();
