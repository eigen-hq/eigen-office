import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRODUCT_NAME } from '@slider/shared';
import { watchApps } from './desktop-apps';
import { adoptOldEnvNames } from './env-names';

/**
 * Entry point of the Docker image: runs `server.ts` and starts it again when it exits with
 * {@link RESTART_EXIT_CODE} – which it does after settings were saved on the setup page, since
 * login clients are built once at start. Signals are passed on; any other exit ends the container.
 *
 * On a desktop it is the service the family's apps share (desktop/service.mjs): it ends once no
 * app uses it any more (`OFFICE_APPS_DIR`).
 */

/** Same value as in `server.ts`. */
const RESTART_EXIT_CODE = 75;
// Bundled (the desktop app, desktop/scripts/stage.mjs) the server lies beside as `server.js`.
const SERVER = fileURLToPath(
  new URL(import.meta.url.endsWith('.js') ? './server.js' : './server.ts', import.meta.url),
);

// Old SLIDER_… names count as OFFICE_… (env-names.ts) – for this process and the server it starts.
adoptOldEnvNames(process.env, (message) => console.warn(message));

let child: ChildProcess | null = null;
let stopping = false;

function start(): void {
  child = spawn(process.execPath, [SERVER], {
    stdio: 'inherit',
    env: { ...process.env, OFFICE_SUPERVISED: '1' },
  });
  child.on('exit', (code, signal) => {
    if (!stopping && code === RESTART_EXIT_CODE) {
      console.info(`Restarting ${PRODUCT_NAME} to apply the new settings…`);
      start();
      return;
    }
    process.exit(code ?? (signal ? 1 : 0));
  });
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    stopping = true;
    if (child) child.kill(signal);
    else process.exit(0);
  });
}

function run(): void {
  const appsDir = process.env['OFFICE_APPS_DIR'];
  if (appsDir) {
    watchApps(appsDir, () => {
      console.info(`No app uses ${PRODUCT_NAME} any more, stopping…`);
      stopping = true;
      child?.kill('SIGTERM');
    });
  }
  start();
}

run();
