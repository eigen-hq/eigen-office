import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRODUCT_NAME } from '@slider/shared';
import { watchApps } from './desktop-apps';
import { adoptOldEnvNames } from './env-names';

/**
 * Entry point of the Docker image: runs `server.ts` and ends with it, with its exit code. Signals
 * are passed on.
 *
 * On a desktop it is the service the family's apps share (desktop/service.mjs): it ends once no
 * app uses it any more (`OFFICE_APPS_DIR`).
 */

// Bundled (the desktop app, desktop/scripts/stage.mjs) the server lies beside as `server.js`.
const SERVER = fileURLToPath(
  new URL(import.meta.url.endsWith('.js') ? './server.js' : './server.ts', import.meta.url),
);

// Old SLIDER_… names count as OFFICE_… (env-names.ts) – for this process and the server it starts.
adoptOldEnvNames(process.env, (message) => console.warn(message));

let child: ChildProcess | null = null;

function start(): void {
  child = spawn(process.execPath, [SERVER], {
    stdio: 'inherit',
    env: process.env,
  });
  child.on('exit', (code, signal) => {
    process.exit(code ?? (signal ? 1 : 0));
  });
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    child?.kill(signal);
  });
}

function run(): void {
  const appsDir = process.env['OFFICE_APPS_DIR'];
  if (appsDir) {
    watchApps(appsDir, () => {
      console.info(`No app uses ${PRODUCT_NAME} any more, stopping…`);
      child?.kill('SIGTERM');
    });
  }
  start();
}

run();
