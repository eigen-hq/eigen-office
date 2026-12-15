// The session the four apps keep alike (Cloud, Writer, Reader, Sender – each `*/main.mjs`): sealed
// in the app's data folder by the system's keychain, its server kept beside it for the start
// screen's next time. The folder is read when asked: each app names it (`app.setPath`) first.
import { app, safeStorage, session } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const sessionFile = () => path.join(app.getPath('userData'), 'session.bin');
/** The server signed in to last, kept after signing out: the start screen's next time. */
const serverFile = () => path.join(app.getPath('userData'), 'server.txt');

export function readSession() {
  try {
    if (!existsSync(sessionFile()) || !safeStorage.isEncryptionAvailable()) return null;
    return JSON.parse(safeStorage.decryptString(readFileSync(sessionFile())));
  } catch {
    return null;
  }
}

export function keepSession(value) {
  if (!value) {
    rmSync(sessionFile(), { force: true });
    return;
  }
  mkdirSync(path.dirname(sessionFile()), { recursive: true });
  writeFileSync(sessionFile(), safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 });
  keepServer(value.server);
}

/**
 * The sessions of the other servers this app was signed in to – the account menu's
 * „Installationen“ (`openInstallation`): back to one without signing in again. Sealed like the
 * session, by server.
 */
const othersFile = () => path.join(app.getPath('userData'), 'sessions.bin');

function readOthers() {
  try {
    if (!existsSync(othersFile()) || !safeStorage.isEncryptionAvailable()) return {};
    const others = JSON.parse(safeStorage.decryptString(readFileSync(othersFile())));
    return others && typeof others === 'object' ? others : {};
  } catch {
    return {};
  }
}

function writeOthers(others) {
  if (Object.keys(others).length === 0) return void rmSync(othersFile(), { force: true });
  mkdirSync(path.dirname(othersFile()), { recursive: true });
  writeFileSync(othersFile(), safeStorage.encryptString(JSON.stringify(others)), { mode: 0o600 });
}

/** The session left for another server's: kept to go back to. */
export function keepOtherSession(value) {
  if (!value?.server || !value.token) return;
  writeOthers({ ...readOthers(), [value.server]: value });
}

/** The session kept for `server`, taken out of the others (it becomes the app's) – or `null`. */
export function takeOtherSession(server) {
  const others = readOthers();
  const value = others[server] ?? null;
  if (value) {
    delete others[server];
    writeOthers(others);
  }
  return value?.token ? value : null;
}

/** All of them, gone from here (signing out leaves the computer clean). */
export function takeOtherSessions() {
  const others = Object.values(readOthers()).filter((value) => value?.server && value.token);
  rmSync(othersFile(), { force: true });
  return others;
}

/** Kept on signing out too – signed in before server.txt was kept, it is written then. */
export function keepServer(server) {
  writeFileSync(serverFile(), server);
}

export function lastServer() {
  try {
    return readFileSync(serverFile(), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

/** The server's session cookie, as it names it itself (apps/api/src/auth/cookies.ts). */
export const cookieName = (server) =>
  `${server.startsWith('https://') ? '__Host-' : ''}slider_session`;

export async function setCookie({ server, token }) {
  await session.defaultSession.cookies.set({
    url: server,
    name: cookieName(server),
    value: token,
    path: '/',
    secure: server.startsWith('https://'),
    httpOnly: true,
    sameSite: 'lax',
  });
}

/** Origin only, https unless this machine – as Slider's „Server ändern“. */
export function serverOf(text) {
  const raw = String(text ?? '').trim();
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error('Das ist keine Adresse.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) throw new Error('Der Server braucht https.');
  return url.origin;
}
