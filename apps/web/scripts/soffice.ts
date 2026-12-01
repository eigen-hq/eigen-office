/**
 * A locally installed LibreOffice for the measuring scripts only (`live-parity.ts`, `golden.ts`,
 * `packages/templates/src/build.ts`): the reference pictures the browser's drawing is compared
 * with. The app does not use LibreOffice (P7b, 2026-12-01) – nothing under `apps/api/src` imports
 * this, and no image or package installs it. Needs `soffice` on the PATH, the macOS app or
 * `LIBREOFFICE_PATH`.
 *
 * Each run gets its own profile (no macros, no OLE, no links followed), the font replacement table
 * Slider drew with while LibreOffice drew its slides (Office fonts in their free twins, others in
 * a free one of their kind; the deck's embedded fonts kept), and the checkout's Google Fonts
 * (`fonts/google`) beside the system's – so the pictures stay those the golden images were made
 * with.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { access, constants, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OFFICE_FONT_SUBSTITUTES, officeFontFor } from '@slider/shared';
import { OdpDocument } from '../../../packages/odp/src/index';
import { deckFonts } from '../../api/src/import/deck-font-names';

/** An ODP drawn as a PDF; `pages` draws only some (1-based, hidden slides counted). */
export type SofficePdf = ((odp: Uint8Array) => Promise<Uint8Array>) & {
  pages: (
    deck: Uint8Array,
    pages: readonly number[],
    /** `prepared`: as LibreOffice is to draw it already (`toDrawingBytes`, `toLayerBytes`). */
    options?: { prepared?: boolean },
  ) => Promise<Uint8Array>;
};

const WELL_KNOWN_SOFFICE = ['/Applications/LibreOffice.app/Contents/MacOS/soffice'];

const executable = async (file: string) =>
  access(file, constants.X_OK).then(
    () => true,
    () => false,
  );

/** `LIBREOFFICE_PATH`, else `soffice` on the PATH, else the macOS app; `null` when none. */
export async function findSoffice(configured = process.env.LIBREOFFICE_PATH): Promise<string | null> {
  if (configured) return (await executable(configured)) ? configured : null;
  const candidates = [
    ...(process.env.PATH ?? '')
      .split(path.delimiter)
      .filter(Boolean)
      .map((dir) => path.join(dir, 'soffice')),
    ...WELL_KNOWN_SOFFICE,
  ];
  for (const candidate of candidates) if (await executable(candidate)) return candidate;
  return null;
}

/** {@link findSoffice}, or a clear stop: the script cannot measure without it. */
export async function requireSoffice(): Promise<string> {
  const binary = await findSoffice();
  if (!binary) throw new Error('soffice not found (install LibreOffice or set LIBREOFFICE_PATH)');
  return binary;
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The profile: nothing run, fetched or linked; fonts replaced as the deck's pairs say. */
function profile(pairs: ReadonlyMap<string, string>): string {
  const item = (path: string, name: string, value: string | boolean | number) =>
    `<item oor:path="${path}"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`;
  const security = '/org.openoffice.Office.Common/Security/Scripting';
  return `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema">
${item(security, 'DisableMacrosExecution', true)}
${item(security, 'MacroSecurityLevel', 3)}
${item(security, 'DisableActiveContent', true)}
${item(security, 'BlockUntrustedRefererLinks', true)}
${item('/org.openoffice.Office.Common/Font/Substitution', 'Replacement', true)}
${[...pairs]
  .map(
    ([font, substitute], i) =>
      `<item oor:path="/org.openoffice.Office.Common/Font/Substitution/FontPairs"><node oor:name="_${i}" oor:op="replace">` +
      `<prop oor:name="Always" oor:op="fuse"><value>true</value></prop>` +
      `<prop oor:name="OnScreenOnly" oor:op="fuse"><value>false</value></prop>` +
      `<prop oor:name="ReplaceFont" oor:op="fuse"><value>${escape(font)}</value></prop>` +
      `<prop oor:name="SubstituteFont" oor:op="fuse"><value>${escape(substitute)}</value></prop>` +
      `</node></item>`,
  )
  .join('\n')}
</oor:items>
`;
}

/** Office's fonts in their free twins, every other font the deck names in one of its kind. */
async function fontPairs(odp: Uint8Array): Promise<Map<string, string>> {
  // The fonts the file brings along are drawn as themselves.
  const embedded = (await OdpDocument.open(odp)).embeddedFontFiles();
  const kept = new Set(embedded.map((file) => file.family.toLowerCase()));
  const pairs = new Map(
    Object.entries(OFFICE_FONT_SUBSTITUTES).filter(([font]) => !kept.has(font.toLowerCase())),
  );
  for (const font of await deckFonts(odp)) {
    if (kept.has(font.toLowerCase())) continue;
    const substitute = officeFontFor(font);
    if (substitute && substitute !== font && !pairs.has(font)) pairs.set(font, substitute);
  }
  return pairs;
}

const GOOGLE_FONTS = fileURLToPath(new URL('../../../fonts/google', import.meta.url));
/** fontconfig's cache of the checkout's fonts, kept from run to run (most of a second each). */
const FONT_CACHE = path.join(tmpdir(), 'slider-fontconfig');

/** The environment that has LibreOffice's fontconfig find the checkout's Google Fonts. */
async function fontEnv(dir: string): Promise<NodeJS.ProcessEnv> {
  if (!existsSync(GOOGLE_FONTS)) return process.env;
  const config = path.join(dir, 'fonts.conf');
  await writeFile(
    config,
    `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <dir>${escape(GOOGLE_FONTS)}</dir>
  <cachedir>${escape(FONT_CACHE)}</cachedir>
</fontconfig>
`,
  );
  return { ...process.env, FONTCONFIG_FILE: config };
}

/** An ODP as LibreOffice is to draw it: without links it could follow. */
async function forDrawing(odp: Uint8Array): Promise<Uint8Array> {
  const document = await OdpDocument.open(odp);
  return document.removeExternalLinks() > 0 ? document.toBytes() : odp;
}

/**
 * `soffice --headless --convert-to pdf` of an ODP, killed after `timeoutMs`. Each run has its own
 * temp folder and profile, so runs can go side by side.
 */
export function sofficePdf(binary: string, { timeoutMs = 120_000 } = {}): SofficePdf {
  const convert = async (odp: Uint8Array, target: string, pairs: Map<string, string>) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'slider-soffice-'));
    try {
      const input = path.join(dir, 'deck.odp');
      const outDir = path.join(dir, 'out');
      const user = path.join(dir, 'profile');
      await mkdir(path.join(user, 'user'), { recursive: true });
      await writeFile(path.join(user, 'user', 'registrymodifications.xcu'), profile(pairs));
      await writeFile(input, odp);
      const env = await fontEnv(dir);
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          binary,
          [
            `-env:UserInstallation=${pathToFileURL(user).href}`,
            '--headless',
            '--norestore',
            '--nolockcheck',
            '--nologo',
            '--nodefault',
            '--infilter=impress8',
            '--convert-to',
            target,
            '--outdir',
            outDir,
            input,
          ],
          { env, stdio: ['ignore', 'ignore', 'pipe'] },
        );
        let stderr = '';
        child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
        const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
        child.on('error', reject);
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) resolve();
          else reject(new Error(`soffice exited with ${code}: ${stderr.trim()}`));
        });
      });
      return new Uint8Array(await readFile(path.join(outDir, 'deck.pdf')));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  const toPdf = (async (odp: Uint8Array) => {
    const prepared = await forDrawing(odp);
    return convert(prepared, 'pdf', await fontPairs(prepared));
  }) as SofficePdf;
  toPdf.pages = async (deck, pages, { prepared = false } = {}) => {
    const odp = prepared ? deck : await forDrawing(deck);
    const range = JSON.stringify({ PageRange: { type: 'string', value: pages.join(',') } });
    return convert(odp, `pdf:impress_pdf_Export:${range}`, await fontPairs(odp));
  };
  return toPdf;
}
