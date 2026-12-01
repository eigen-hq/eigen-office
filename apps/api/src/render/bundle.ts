import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * The render bundle the server Chrome loads (`@slider/render/standalone`: React, `@slider/shared`
 * and the renderer, which sets `window.eigenRender`). Built from the source by `bun build` the
 * first time a page needs it – development picks up a change of the renderer or the shared
 * model with the next job after it (checked at most every few seconds) – or, where the source is
 * not shipped (the Docker image), read as the image's build left it (`packages/render/dist`).
 * Its URL names its content: a page keeps a bundle it loaded until the URL changes.
 */

const REPO_ROOT = fileURLToPath(new URL('../../../..', import.meta.url));

/** One bundle: its entry, the file the image's build left of it, the sources it is built from. */
interface BundleSpec {
  entry: string;
  prebuilt: string;
  /** Sources whose change means a new bundle. */
  sources: string[];
}

const fromRepo = (...dirs: string[]) => dirs.map((dir) => path.join(REPO_ROOT, dir));

const SLIDES: BundleSpec = {
  entry: path.join(REPO_ROOT, 'packages/render/src/standalone.tsx'),
  /** What the image's web stage builds (`bun run build:standalone` in packages/render). */
  prebuilt: path.join(REPO_ROOT, 'packages/render/dist/standalone.js'),
  sources: fromRepo('packages/render/src', 'packages/shared/src'),
};

/**
 * Writer's pages without the app (`features/writer/print/standalone.ts`, W1 of the plan): the
 * flow, the page breaks and the sheets as the editor draws them. The image's web stage builds it
 * beside the slides' bundle (Dockerfile).
 */
const WRITER_PRINT: BundleSpec = {
  entry: path.join(REPO_ROOT, 'apps/web/src/features/writer/print/standalone.ts'),
  prebuilt: path.join(REPO_ROOT, 'packages/render/dist/writer-print.js'),
  sources: fromRepo(
    'packages/render/src',
    'packages/shared/src',
    'apps/web/src/features/writer/lib',
    'apps/web/src/features/writer/print',
  ),
};
/** How often the sources are looked at for a change (development). */
const CHECK_EVERY_MS = 2_000;

export interface RenderBundle {
  /** The script. */
  js: Uint8Array;
  /** A hash of it, for its URL. */
  hash: string;
}

interface Built {
  bundle: Promise<RenderBundle>;
  stamp: string;
  checked: number;
}

/** The newest change below the sources (development). */
async function sourceStamp(sources: readonly string[]): Promise<string> {
  let newest = 0;
  let count = 0;
  const visit = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const at = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(at);
      else if (/\.(tsx?|css)$/.test(entry.name)) {
        newest = Math.max(newest, (await stat(at)).mtimeMs);
        count++;
      }
    }
  };
  for (const dir of sources) await visit(dir);
  return `${newest}:${count}`;
}

/** `bun build` of the entry, minified, to stdout. */
function build(entry: string): Promise<Uint8Array> {
  // Under Bun the running binary, under Node (the tests) the one on the PATH.
  const bun = process.versions.bun ? process.execPath : 'bun';
  return new Promise((resolve, reject) =>
    execFile(
      bun,
      [
        'build',
        entry,
        '--target',
        'browser',
        '--minify',
        '--format',
        'iife',
        '--define',
        'process.env.NODE_ENV="production"',
      ],
      { cwd: REPO_ROOT, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) =>
        error
          ? reject(new Error(`Building the render bundle failed: ${stderr.toString() || error}`))
          : resolve(new Uint8Array(stdout)),
    ),
  );
}

const hashed = (js: Uint8Array): RenderBundle => ({
  js,
  hash: createHash('sha256').update(js).digest('hex').slice(0, 16),
});

/** A bundle as it is now: built from its source where that is shipped, else its prebuilt file. */
function bundleOf(spec: BundleSpec): () => Promise<RenderBundle> {
  let current: Built | null = null;
  return async () => {
    const fromSource = existsSync(spec.entry);
    if (!fromSource) {
      current ??= {
        bundle: readFile(spec.prebuilt).then((js) => hashed(new Uint8Array(js))),
        stamp: '',
        checked: Infinity,
      };
      return current.bundle;
    }
    const now = Date.now();
    if (current && now - current.checked < CHECK_EVERY_MS) return current.bundle;
    const stamp = await sourceStamp(spec.sources);
    if (current && current.stamp === stamp) {
      current.checked = now;
      return current.bundle;
    }
    const bundle = build(spec.entry).then(hashed);
    current = { bundle, stamp, checked: now };
    // A failed build is tried again with the next job.
    bundle.catch(() => {
      if (current?.bundle === bundle) current = null;
    });
    return bundle;
  };
}

/** The render bundle (slides) as it is now. */
export const renderBundle = bundleOf(SLIDES);

/** Writer's print bundle as it is now. */
export const writerPrintBundle = bundleOf(WRITER_PRINT);
