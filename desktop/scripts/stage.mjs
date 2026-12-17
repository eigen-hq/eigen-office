// Stages what the desktop app runs – only what the service loads, no sources, no dev packages:
//   build/app/apps/api/dist     the API bundled by Bun: supervisor.js (what the app starts, service.mjs),
//                               server.js and pdf-worker.js beside it
//   build/app/apps/api/drizzle  the migrations: the .sql files and meta/_journal.json
//   build/app/apps/web/dist     the built web app
//   build/app/node_modules      the packages a bundle cannot hold (files beside their code, native
//                               binaries): PGlite, @napi-rs/canvas with this machine's binary, pdf.js
//   build/bin                   bun
// The repo itself is only read; the builds go straight into build/app. Everything comes for the
// machine it runs on (bun, the canvas binary): build an app on the platform it is for.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const repo = path.resolve(desktop, '..');
const api = path.join(repo, 'apps/api');
const build = path.join(desktop, 'build');
const app = path.join(build, 'app');
const bin = path.join(build, 'bin');

const run = (command, args, cwd) => {
  console.info(`$ ${command} ${args.join(' ')}   (${path.relative(repo, cwd) || '.'})`);
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

// Only the stage's own folders: `build/drive` (drive/build.sh) is Cloud's and stays.
for (const dir of [app, bin]) rmSync(dir, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
mkdirSync(bin, { recursive: true });

// ── The API, bundled: its code and every package it imports, in three files ─────────────────
/** Packages that load files beside their own code (wasm, fonts) or a native binary. */
const EXTERNAL = ['@electric-sql/pglite', '@napi-rs/canvas', 'pdfjs-dist'];
run(
  'bun',
  [
    'build',
    'src/supervisor.ts',
    'src/server.ts',
    // Started as a worker of its own (import/pdf-jobs.ts).
    'src/import/pdf-worker.ts',
    '--target',
    'bun',
    '--outdir',
    path.join(app, 'apps/api/dist'),
    '--entry-naming',
    '[name].[ext]',
    // Bun folds the libraries' `process.env.NODE_ENV` at build time: as the service runs.
    '--define',
    'process.env.NODE_ENV="production"',
    // Names stay: the log's stack traces still read.
    '--minify-syntax',
    '--minify-whitespace',
    ...EXTERNAL.flatMap((name) => ['--external', name]),
  ],
  api,
);

// ── The migrations: drizzle reads the journal and the .sql files, not the snapshots ─────────
const migrations = path.join(api, 'drizzle');
cpSync(migrations, path.join(app, 'apps/api/drizzle'), {
  recursive: true,
  filter: (file) => {
    const relative = path.relative(migrations, file);
    return (
      relative === '' ||
      relative === 'meta' ||
      relative === 'meta/_journal.json' ||
      (!relative.includes('/') && relative.endsWith('.sql'))
    );
  },
});

// ── The packages the bundles leave out, with what they depend on – trimmed ──────────────────
/** The folder of package `name` as Node finds it from `from`, Bun's links resolved – `null`: none. */
function packageDir(name, from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (path.basename(dir) !== 'node_modules') {
      const candidate = path.join(dir, 'node_modules', name);
      if (existsSync(path.join(candidate, 'package.json'))) return realpathSync(candidate);
    }
    if (dir === path.dirname(dir)) return null;
  }
}

/** Never loaded: source maps, types, docs. */
const UNUSED = /(\.map|\.d\.[cm]?ts|\.md)$/i;
/** Per package: the parts the service does not load. pdf.js: only the legacy build is imported. */
const UNUSED_IN = {
  'pdfjs-dist':
    /^(build|web|types|image_decoders|legacy\/(web|image_decoders))(\/|$)|\.min\.mjs$|sandbox/,
};

const shipped = new Set();
function ship(name, from, optional = false) {
  if (shipped.has(name)) return;
  const source = packageDir(name, from);
  if (!source) {
    // Optional ones are there for this machine only (the canvas binary of its platform).
    if (optional) return;
    throw new Error(`missing package ${name} (from ${path.relative(repo, from)})`);
  }
  shipped.add(name);
  cpSync(source, path.join(app, 'node_modules', name), {
    recursive: true,
    dereference: true,
    filter: (file) => {
      const relative = path.relative(source, file);
      if (relative === '') return true;
      if (/(^|\/)node_modules(\/|$)/.test(relative) || UNUSED.test(relative)) return false;
      if (UNUSED_IN[name]?.test(relative)) return false;
      // CommonJS twin of an ES module beside it: the bundles import the module.
      return !(file.endsWith('.cjs') && existsSync(file.replace(/\.cjs$/, '.js')));
    },
  });
  const manifest = JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8'));
  for (const dependency of Object.keys(manifest.dependencies ?? {})) ship(dependency, source);
  for (const dependency of Object.keys(manifest.optionalDependencies ?? {}))
    ship(dependency, source, true);
}
for (const name of EXTERNAL) ship(name, api);

// ── Web app, built into the stage (the repo's apps/web/dist stays untouched) ─────────────────
const web = path.join(app, 'apps/web/dist');
run(
  path.join(repo, 'apps/web/node_modules/.bin/vite'),
  ['build', '--outDir', web, '--emptyOutDir'],
  path.join(repo, 'apps/web'),
);
// The slide editor's fonts (public/fonts/office) – no page on main uses them; should one again,
// this stops instead of leaving them out.
const officeFonts = path.join(web, 'fonts/office');
if (existsSync(officeFonts)) {
  const assets = path.join(web, 'assets');
  const using = readdirSync(assets).filter((file) =>
    readFileSync(path.join(assets, file), 'latin1').includes('fonts/office'),
  );
  if (using.length > 0) throw new Error(`fonts/office is used by ${using.join(', ')}`);
  rmSync(officeFonts, { recursive: true });
}

// ── The start screen's logo animations, from the web app's stylesheet ──────────────────────
run('node', [path.join(desktop, 'scripts/logo-css.mjs')], desktop);

// electron-builder drops symlinks: none may be in the stage.
const left = execFileSync('find', [app, '-type', 'l']).toString().trim();
if (left) throw new Error(`symlinks left in the stage:\n${left}`);

// ── Bun runtime: the one that built the bundles above ────────────────────────────────────────
const bun = execFileSync('bun', ['-e', 'console.info(process.execPath)']).toString().trim();
copyFileSync(bun, path.join(bin, 'bun'));
chmodSync(path.join(bin, 'bun'), 0o755);

const size = (dir) => execFileSync('du', ['-sh', dir]).toString().split('\t')[0];
console.info(
  `\nStaged: app ${size(app)} (api ${size(path.join(app, 'apps/api'))}, web ${size(web)}, node_modules ${size(path.join(app, 'node_modules'))}), bun ${size(bin)} (${statSync(bun).size} bytes from ${bun})`,
);
