import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Against the production build, served by the API itself – else through Vite's dev server. */
export const BUNDLE = !!process.env.E2E_BUNDLE;
const API_PORT = 18787;
export const WEB_PORT = 15173;
export const API_ORIGIN = `http://localhost:${API_PORT}`;
export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
export const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export interface Office {
  /** Where the browser opens it. */
  origin: string;
  stop: () => Promise<void>;
}

const answers = (api: string) =>
  fetch(`${api}/api/health`).then(
    (response) => response.ok,
    () => false,
  );

/**
 * An empty instance (dev login, fresh PGlite data folder) for one test: nothing an earlier one – or
 * its own failed first try – left behind is on it. `slot`: beside others running at the same time;
 * under Vite only 0, its proxy knows one API.
 */
export async function startOffice(slot: number): Promise<Office> {
  const api = `http://localhost:${API_PORT + slot}`;
  const origin = BUNDLE ? api : WEB_ORIGIN;
  if (await answers(api)) throw new Error(`${api} is taken: another e2e run?`);
  const data = fileURLToPath(new URL(`./.data/${slot}`, import.meta.url));
  rmSync(data, { recursive: true, force: true });
  mkdirSync(data, { recursive: true });
  // Its request log (stdout) in the data folder; warnings and errors (stderr) show up in the
  // test output.
  const log = openSync(path.join(data, 'api.log'), 'w');
  const server = spawn('bun', ['apps/api/src/server.ts'], {
    cwd: repoRoot,
    stdio: ['ignore', log, 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(API_PORT + slot),
      DATA_DIR: data,
      // Fresh per instance: the data folder is wiped anyway, so nothing signed outlives it.
      OFFICE_SECRET: randomBytes(32).toString('base64url'),
      OFFICE_URL: origin,
      AUTH_DEV_LOGIN: 'true',
      // Mails logged, never sent (the repo's .env may hold a real SMTP server; set, it is kept).
      SMTP_URL: '',
      MAIL_FROM: '',
      // Nor the AI asked for real: without a key a message made a to-do keeps its words.
      ANTHROPIC_API_KEY: '',
      MISTRAL_API_KEY: '',
      BFL_API_KEY: '',
      ...(BUNDLE ? { WEB_DIST_DIR: 'apps/web/dist' } : {}),
    },
  });
  closeSync(log);
  let ended = false;
  const end = new Promise<void>((resolve) => {
    const done = () => {
      ended = true;
      resolve();
    };
    server.once('exit', done);
    server.once('error', done);
  });
  const stop = async () => {
    server.kill();
    const hard = setTimeout(() => server.kill('SIGKILL'), 5_000);
    await end;
    clearTimeout(hard);
  };
  const until = Date.now() + 60_000;
  while (!(await answers(api))) {
    if (ended) throw new Error(`The API on ${api} ended as it started`);
    if (Date.now() > until) {
      await stop();
      throw new Error(`The API on ${api} did not start within a minute`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { origin, stop };
}
