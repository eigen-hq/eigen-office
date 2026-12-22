/**
 * People who pick up: to look at calls alone on localhost. Lena and the two Max of the local data
 * answer every call that rings at them, with Chromium's moving test picture, their microphone off
 * (its test sound beeps), and hang up once only they are left in it. `bun run dev` must be running; stop with Ctrl+C.
 *
 *   bun run dev:callers                     # Lena Wolf, Max Kern, Max Muster
 *   bun run dev:callers "Anna Becker" …     # others, by their names
 *
 * Each is a browser of their own acting as them (`x-dev-person`, `auth/viewer.ts`: the dev login only).
 */
import { chromium, type Browser } from '@playwright/test';

const ORIGIN = process.env['DEV_ORIGIN'] ?? 'http://localhost:5173';
const names = process.argv.slice(2);
const wanted = names.length > 0 ? names : ['Lena Wolf', 'Max Kern', 'Max Muster'];

const get = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${ORIGIN}/api${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return (await response.json()) as T;
};

type Call = { id: string; peers: { author: { id: string } }[] };

/** Tells of every call as it changes, as `userId` hears of it (`/calls/live`). */
async function follow(userId: string, onCall: (call: Call) => void): Promise<void> {
  const response = await fetch(`${ORIGIN}/api/calls/live?peer=${crypto.randomUUID()}`, {
    headers: { 'x-dev-person': userId },
  });
  let rest = '';
  for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const event = JSON.parse(line.slice(5)) as {
        type: string;
        call?: Call;
        calls?: Call[];
        callId?: string;
      };
      if (event.type === 'ended' && event.callId) onCall({ id: event.callId, peers: [] });
      for (const call of event.calls ?? (event.call ? [event.call] : [])) onCall(call);
    }
  }
}

async function standBy(browser: Browser, home: string, person: { userId: string; name: string }) {
  const context = await browser.newContext({
    baseURL: ORIGIN,
    viewport: { width: 1280, height: 800 },
    permissions: ['camera', 'microphone'],
  });
  // Only to the own server – a font from elsewhere would refuse the header.
  await context.route(`${ORIGIN}/api/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-dev-person': person.userId } }),
  );
  // Vite's hot updates stay out: with several people editing, one of them sooner or later breaks a
  // page that stands open for hours, and it no longer answers.
  await context.routeWebSocket(
    (url) => url.host === new URL(ORIGIN).host,
    () => {},
  );
  const page = await context.newPage();
  await page.goto(home);
  console.info(`${person.name} wartet auf Anrufe.`);
  void (async () => {
    while (browser.isConnected()) {
      const now = new Map<string, Call>();
      const alone = (id: string) => {
        const peers = now.get(id)?.peers ?? [];
        const inIt = peers.some((peer) => peer.author.id === person.userId);
        return inIt && peers.every((peer) => callers.has(peer.author.id));
      };
      // The API starts anew as its code changes: listened to again.
      await follow(person.userId, (call) => {
        now.set(call.id, call);
        if (!alone(call.id)) return;
        // Looked at once more, and no waiting for the button: it could be the next call's by then.
        setTimeout(() => {
          const button = page.getByRole('button', { name: 'Auflegen' });
          if (alone(call.id)) void button.click({ timeout: 300 }).catch(() => {});
        }, 1000);
      }).catch(() => {});
      await new Promise((done) => setTimeout(done, 2000));
    }
  })();
  for (;;) {
    try {
      await page.getByRole('button', { name: 'Annehmen', exact: true }).click({ timeout: 0 });
      await page.getByRole('button', { name: 'Stummschalten' }).click({ timeout: 10_000 });
      await page.getByRole('button', { name: 'Kamera an', exact: true }).click({ timeout: 10_000 });
      console.info(`${person.name} hat angenommen.`);
    } catch (error) {
      if (!browser.isConnected()) return;
      // Hung up meanwhile, or the page loaded anew: on to the next call.
      console.info(`${person.name}: ${String(error).split('\n')[0]}`);
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

const { workspaces } = await get<{ workspaces: { id: string }[] }>('/me');
const workspace = workspaces[0];
if (!workspace) throw new Error('No workspace here.');
const members = await get<{ userId: string; name: string }[]>(
  `/workspaces/${workspace.id}/members`,
);
const people = members.filter((member) => wanted.includes(member.name));
const callers = new Set(people.map((person) => person.userId));
for (const name of wanted)
  if (!people.some((person) => person.name === name)) console.info(`${name} gibt es hier nicht.`);

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
await Promise.all(
  people.map((person) => standBy(browser, `/w/${workspace.id}/dateien/aufgaben`, person)),
);
