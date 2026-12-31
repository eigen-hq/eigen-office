import type { BrowserContext } from '@playwright/test';
import { expect, shot, test } from '../support';

// Only in bundle mode (`bun run e2e:bundle`): the API serves the production build itself, as in
// the container. Under the Vite dev server these headers do not exist on the document.
test.skip(!process.env.E2E_BUNDLE, 'needs the production build served by the API');

test('the API serves the built app with its document headers', async ({ page }) => {
  // No page of the app: only the SPA fallback answers it with index.html, the app leads to its start.
  const response = await page.goto('/gibt-es-nicht');
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  // A window the page opens keeps the page's handle on it.
  expect(headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(headers['referrer-policy']).toBe('no-referrer');
  expect(headers['x-content-type-options']).toBe('nosniff');

  // Hashed chunks from the build, not Vite's unbundled modules.
  const scripts = await page
    .locator('script[type="module"][src]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('src') ?? ''));
  expect(scripts.length).toBeGreaterThan(0);
  for (const src of scripts) expect(src).toMatch(/^\/assets\/[\w-]+\.js$/);
  // Sent as the build packed them (`http/static.ts`), else packed per request as gzip.
  for (const [accepted, sent] of [
    ['gzip, br', 'br'],
    ['gzip', 'gzip'],
  ]) {
    const script = await page.request.get(scripts[0]!, {
      headers: { 'Accept-Encoding': accepted! },
    });
    expect(script.headers()['content-encoding']).toBe(sent);
    expect(script.headers()['content-type']).toContain('javascript');
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test.describe('without a connection', () => {
  test.describe.configure({ timeout: 180_000 });
  // The browser says itself what it could not reach.
  test.use({
    actionTimeout: 15_000,
    // 404: the page deleted at the end; an event deleted once more, the first answer lost. 409: a page left while it was brought, sent once more
    // (`bringPage` expects it). One pattern: Playwright takes a list of two for a value
    // and its options.
    allowConsoleErrors: [
      /ERR_INTERNET_DISCONNECTED|ERR_FAILED|status of 50[234]|status of 404 .*\/api\/(documents|cloud\/nodes|calendar-events|mail\/threads|todo-comments|todo-milestones|todo-projects|chat\/scheduled)\/|status of 409 .*\/page\/adopt/,
    ],
  });

  test('what was opened opens again and is typed on; message, to-do and page go as the server is back, once each', async ({
    page,
    context,
  }) => {
    const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
      id: string;
    }[];
    const base = `/api/workspaces/${workspace!.id}`;
    const home = (await (await page.request.get(`${base}/chat`)).json()) as {
      areas: { id: string; root: boolean; channels: { id: string }[] }[];
    };
    const root = home.areas.find((area) => area.root)!;
    const messages = `/api/chat/channels/${root.channels[0]!.id}/messages`;
    await page.request.post(messages, { data: { text: 'Vor dem Tunnel' } });
    // What a route answers itself comes offline too, unless it is told.
    let offline = false;
    const mails = await mailServer(context, base, () => offline);
    // A new page's first answer gets lost, the server has it by then.
    let made = 0;
    await context.route(`**${base}/cloud/files?**`, async (route) => {
      if (offline) return route.abort('internetdisconnected');
      made += 1;
      const answer = await route.fetch();
      return made === 1 ? route.abort() : route.fulfill({ response: answer });
    });
    await page.request.post(`${base}/todos`, { data: { title: 'Steuer machen' } });
    const file = await page.request.post(`${base}/cloud/files?name=Unterwegs.md`, {
      data: '# Unterwegs\n\nAnfang\n',
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
    const pageId = ((await file.json()) as { node: { id: string } }).node.id;

    const at = {
      chat: `/w/${workspace!.id}/dateien/bereich/${root.id}/chat`,
      todos: `/w/${workspace!.id}/dateien/aufgaben`,
      page: `/w/${workspace!.id}/dateien/seite/${pageId}`,
      mail: `/w/${workspace!.id}/dateien/mail`,
      notes: `/w/${workspace!.id}/dateien/notizen`,
    };
    const bubble = page.locator('[data-message]');
    const todo = (title: string) => page.getByRole('row', { name: title });
    const body = page.locator('.page-body');

    // Seen once, with the service worker there and the code of every page fetched ahead.
    await page.goto(at.chat);
    await expect(bubble.last()).toContainText('Vor dem Tunnel');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    // What is seen is written down after a second.
    await page.waitForTimeout(1500);
    await page.goto(at.todos);
    await expect(todo('Steuer machen')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.goto(at.mail);
    await expect(page.getByRole('tab', { name: 'Gesendet' })).toBeVisible();
    await page.waitForTimeout(1500);
    await page.goto(at.notes);
    await expect(body).toBeVisible();
    await page.waitForTimeout(1500);
    await page.goto(at.page);
    await expect(body).toContainText('Anfang');
    // The other pages' code is fetched when idle.
    await page.waitForTimeout(6000);

    await context.setOffline(true);
    offline = true;
    // The page: opened anew, typed on, there after a reload.
    await page.reload();
    await expect(body).toContainText('Anfang');
    await page.getByRole('tab', { name: 'Schreiben', exact: true }).click();
    await body.getByText('Anfang').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' im Zug');
    await expect(body).toContainText('Anfang im Zug');
    // The browser writes it down a moment after it is typed.
    await page.waitForTimeout(300);
    await page.reload();
    await expect(body).toContainText('Anfang im Zug');
    await shot(page, 'offline-page');

    // The conversation: sent, it waits – after a reload too.
    await page.goto(at.chat);
    await expect(bubble.last()).toContainText('Vor dem Tunnel');
    const field = page.getByRole('combobox', { name: 'Nachricht' });
    await field.fill('Aus dem Tunnel');
    await field.press('Enter');
    await expect(bubble.last()).toContainText('Aus dem Tunnel');
    await page.reload();
    await expect(bubble.last()).toContainText('Aus dem Tunnel');
    await expect(page.getByText('Nicht gesendet')).toHaveCount(0);
    // Edited while it waits, it goes as it is then; one there already is edited and reacted to.
    const edit = async (from: string, to: string) => {
      await bubble.filter({ hasText: from }).click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
      const editing = page.getByRole('textbox', { name: 'Nachricht ändern' });
      await editing.fill(to);
      await editing.press('Enter');
      await expect(bubble.filter({ hasText: to })).toHaveCount(1);
    };
    await edit('Aus dem Tunnel', 'Mitten im Tunnel');
    await edit('Vor dem Tunnel', 'Kurz vor dem Tunnel');
    await bubble.filter({ hasText: 'Kurz vor' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Daumen hoch/ }).click();
    await page.reload();
    await expect(bubble.filter({ hasText: 'Kurz vor dem Tunnel' })).toContainText('👍');
    await expect(bubble.last()).toContainText('Mitten im Tunnel');
    await shot(page, 'offline-chat');

    // A mail: in „Postausgang“, there after a reload too.
    await page.goto(`${at.mail}/neu`);
    await page.getByRole('textbox', { name: 'An', exact: true }).fill('kunde@acme.com');
    await page.keyboard.press('Enter');
    await page.getByRole('textbox', { name: 'Betreff' }).fill('Verspätung');
    await page.getByRole('textbox', { name: 'Text' }).fill('Der Zug steht.');
    await page.keyboard.press('ControlOrMeta+Enter');
    const outbox = page.getByRole('tab', { name: /Postausgang/ });
    await outbox.click();
    await page.reload();
    await page.getByRole('row', { name: 'kunde@acme.com' }).click();
    await expect(page.getByText('Wartet auf Verbindung')).toBeVisible();
    await shot(page, 'offline-mail');

    // A new note, called by its first line: there after a reload, typed on.
    await page.goto(at.notes);
    await body.click();
    await page.keyboard.type('Packliste');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Zahnbürste');
    const note = page.getByRole('row', { name: /Packliste/ });
    await expect(note).toBeVisible();
    // Named a moment after the last key.
    await page.waitForTimeout(2500);
    await page.goto(at.notes);
    await expect(note).toBeVisible();
    await expect(body).toContainText('Zahnbürste');
    await page.getByRole('tab', { name: 'Schreiben', exact: true }).click();
    await body.getByText('Zahnbürste').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' und Buch');
    await page.waitForTimeout(300);
    await page.reload();
    await expect(body).toContainText('Zahnbürste und Buch');
    await shot(page, 'offline-note');
    // One deleted before the server had it: into the „Papierkorb“ there.
    await page.getByRole('row', { name: 'Neue Notiz' }).click();
    // The note before stands there until the new one is ready.
    await expect(body).not.toContainText('Zahnbürste');
    await body.click();
    await page.keyboard.type('Verworfen');
    const dropped = page.getByRole('row', { name: /Verworfen/ });
    await expect(dropped).toBeVisible();
    await page.waitForTimeout(2500);
    await dropped.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Löschen/ }).click();
    await expect(dropped).toHaveCount(0);
    await page.goto(at.notes);
    await expect(note).toBeVisible();
    await expect(dropped).toHaveCount(0);

    // The to-dos: a new one among them.
    await page.goto(at.todos);
    await expect(todo('Steuer machen')).toBeVisible();
    await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).first().click();
    // In the panel beside the page: its row stands in the list and says what is typed.
    const fresh = page.getByRole('complementary', { name: 'Neue Aufgabe' });
    await expect(fresh.getByLabel('Titel')).toBeFocused();
    await expect(todo('Neue Aufgabe')).toBeVisible();
    await page.keyboard.type('Fahrkarte einreichen');
    await expect(todo('Fahrkarte einreichen')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(fresh).toHaveCount(0);
    await expect(todo('Fahrkarte einreichen')).toHaveCount(1);
    await page.reload();
    await expect(todo('Fahrkarte einreichen')).toBeVisible();
    await shot(page, 'offline-todos');

    // Back: everything goes by itself, from the page one is on – and is there once.
    offline = false;
    await context.setOffline(false);
    const texts = async () =>
      (
        (await (await page.request.get(messages)).json()) as {
          messages: { text: string; reactions?: unknown[] }[];
        }
      ).messages.map(({ text, reactions }) => [text, reactions?.length ?? 0]);
    const titles = async () =>
      ((await (await page.request.get(`${base}/todos`)).json()) as { title: string }[]).filter(
        (each) => each.title === 'Fahrkarte einreichen',
      ).length;
    const words = async () =>
      JSON.stringify(await (await page.request.get(`/api/documents/${pageId}`)).json());
    await expect.poll(texts, { timeout: 30_000 }).toEqual([
      ['Kurz vor dem Tunnel', 1],
      ['Mitten im Tunnel', 0],
    ]);
    // Its first answer got lost: asked again under the same id.
    await expect.poll(() => mails.length, { timeout: 45_000 }).toBe(2);
    expect(mails[0]).toMatchObject({ subject: 'Verspätung', to: ['kunde@acme.com'] });
    expect(mails[1]).toEqual(mails[0]);
    await expect.poll(titles, { timeout: 30_000 }).toBe(1);
    await expect.poll(words, { timeout: 45_000 }).toContain('Anfang im Zug');
    const notes = async () => {
      const { nodes } = (await (
        await page.request.get(`${base}/cloud/nodes?scope=notes`)
      ).json()) as { nodes: { id: string; name: string }[] };
      return Promise.all(
        nodes.map(async ({ id, name }) => [
          name,
          JSON.stringify(await (await page.request.get(`/api/documents/${id}`)).json()).includes(
            'Zahnbürste und Buch',
          ),
        ]),
      );
    };
    // Of the two made here the first's answer got lost: it is sent again.
    await expect.poll(() => made, { timeout: 45_000 }).toBeGreaterThan(2);
    await expect.poll(notes).toEqual([['Packliste.md', true]]);
    const trashed = async () => {
      const { nodes } = (await (
        await page.request.get(`${base}/cloud/nodes?scope=trash`)
      ).json()) as { nodes: { name: string }[] };
      return nodes.map(({ name }) => name);
    };
    await expect.poll(trashed, { timeout: 45_000 }).toEqual(['Verworfen.md']);
    await page.goto(at.notes);
    await expect(note).toHaveCount(1);
    await expect(body).toContainText('Zahnbürste und Buch');
    await page.goto(at.chat);
    await expect(bubble.filter({ hasText: 'Mitten im Tunnel' })).toHaveCount(1);

    // Typed into a page that is deleted meanwhile: its text is a note, and it says so.
    await page.goto(at.page);
    await page.getByRole('tab', { name: 'Schreiben', exact: true }).click();
    offline = true;
    await context.setOffline(true);
    await body.getByText('Anfang im Zug').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' nach Hause');
    await page.waitForTimeout(300);
    await page.request.post('/api/cloud/nodes/trash', { data: { ids: [pageId] } });
    offline = false;
    await context.setOffline(false);
    await expect(page.getByText('„Unterwegs“ gibt es nicht mehr')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Seite nicht gefunden')).toBeVisible();
    await page.goto(at.notes);
    await page.getByRole('row', { name: /Unterwegs/ }).click();
    await expect(body).toContainText('Anfang im Zug nach Hause');
    await shot(page, 'offline-gone');
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('slider.unsent:')),
      ),
    ).toEqual([]);
  });

  test('what is changed without a connection stays so after a reload and goes as the server is back, once', async ({
    page,
    context,
  }) => {
    const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
      id: string;
    }[];
    const base = `/api/workspaces/${workspace!.id}`;
    const at = `/w/${workspace!.id}/dateien`;
    const get = async <T>(path: string) => (await (await page.request.get(path)).json()) as T;
    const make = async <T>(path: string, data: unknown) => {
      const answer = await page.request.post(path, { data });
      expect(answer.ok(), await answer.text()).toBe(true);
      return (await answer.json()) as T;
    };
    let offline = false;
    const go = async (off: boolean) => {
      offline = off;
      await context.setOffline(off);
    };
    // The first answer to each kind of change gets lost, the server has it by then.
    const lost = new Set<string>();
    await context.route(/\/api\//, async (route) => {
      if (offline) return route.abort('internetdisconnected');
      const request = route.request();
      const what = `${request.method()} ${new URL(request.url()).pathname
        .replace(/[^/]*\d[^/]*/g, '*')
        .replace(/^\/api\//, '')}`;
      if (request.method() === 'GET' || !LOST.has(what) || lost.has(what)) return route.fallback();
      lost.add(what);
      await route.fetch();
      await route.abort();
    });
    const panel = page.getByRole('complementary');
    /** Seen once: what is seen is written down after a second. */
    const see = async (path: string, words: string) => {
      await page.goto(`${at}/${path}`);
      await expect(page.getByText(words).first()).toBeVisible();
      await page.waitForTimeout(1500);
    };

    // ── What there is ──
    const calendars = await get<{ id: string; kind: string }[]>(`${base}/calendars`);
    const own = calendars.find((one) => one.kind === 'private')!.id;
    const today = new Date();
    const day = (ahead: number) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, 12);
      return date.toISOString().slice(0, 10);
    };
    const event = (title: string, more: object = {}) =>
      make<{ id: string }>('/api/calendar-events', {
        calendarId: own,
        title,
        allDay: true,
        start: day(0),
        end: day(1),
        ...more,
      });
    const dentist = await event('Zahnarzt');
    const dropped = await event('Fällt aus');
    const round = await event('Runde', {
      repeat: { freq: 'daily', interval: 1, until: day(2) },
      timeZone: 'Europe/Berlin',
    });

    const trip = await make<{ id: string }>(`${base}/cloud/folders`, { name: 'Reise' });
    const bills = await make<{ id: string }>(`${base}/cloud/folders`, {
      name: 'Belege',
      parentId: trip.id,
    });
    for (const file of ['Brief.txt', 'Rechnung.txt', 'Weg damit.txt'])
      await page.request.post(
        `${base}/cloud/files?name=${encodeURIComponent(file)}&parentId=${trip.id}`,
        { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from(file) },
      );

    await mailServer(context, base, () => offline);
    const post = await mailsIn(context, base, () => offline, [
      'Angebot',
      'Rundbrief',
      'Termin am Montag',
      'Gewinnspiel',
      'Alte Rechnung',
      'Frage',
    ]);

    const { areas } = await get<{
      areas: { id: string; root: boolean; channels: { id: string }[] }[];
    }>(`${base}/chat`);
    const area = areas.find((one) => one.root)!;
    const channel = `/api/chat/channels/${area.channels[0]!.id}`;
    const inArea = { areaId: area.id };
    const fair = await make<{ id: string }>(`${base}/todos`, { title: 'Messe planen', ...inArea });
    await make(`/api/todos/${fair.id}/comments`, { body: 'Bitte bald' });
    for (const words of ['Altlast', 'Halle']) {
      await make(`${base}/todo-projects`, { name: words, ...inArea });
      await make(`${base}/todo-milestones`, { name: `${words} fertig`, ...inArea });
    }
    for (const text of ['Doch nicht', 'Schon jetzt'])
      await make(`${channel}/scheduled`, {
        text,
        sendAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    const todos = `bereich/${area.id}/aufgaben?aufgabe=${fair.id}`;
    const agent = await make<{ id: string }>(`${base}/cloud/agents/own`, {});
    await make(`/api/cloud/agents/${agent.id}/messages`, { text: 'Guten Morgen' });

    // With the service worker there it is all kept: each page once more.
    await page.goto(at);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await see('kalender?ansicht=agenda', 'Zahnarzt');
    await page.goto(`${at}/ordner/${bills.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Belege');
    await page.waitForTimeout(1500);
    await see(`ordner/${trip.id}`, 'Rechnung');
    await see('meine', 'Mein Bereich');
    await page.getByRole('row', { name: 'Mein Bereich', exact: true }).dblclick();
    await expect(page.getByText('Reise').first()).toBeVisible();
    await page.waitForTimeout(1500);
    await see('mail', 'Angebot');
    await see(todos, 'Messe planen');
    await see(`bereich/${area.id}/chat`, 'Doch nicht');
    await see(`agenten/${agent.id}`, 'Guten Morgen');
    // The other pages' code is fetched when idle.
    await page.waitForTimeout(6000);
    await go(true);

    // ── Calendar: one made and changed, one changed, one of a series twice, one deleted ──
    const title = panel.getByLabel('Titel');
    const name = async (words: string) => {
      await title.fill(words);
      await title.press('Enter');
    };
    await page.goto(`${at}/kalender?ansicht=agenda&termin=neu&neu-tag=${day(0)}`);
    await name('Aus dem Zug');
    // It waits, and is there already: typed on.
    await expect(page.getByRole('complementary', { name: 'Termin', exact: true })).toBeVisible();
    await name('Im Zug');
    await expect(page.getByText('Im Zug')).toBeVisible();
    await page.goto(`${at}/kalender?ansicht=agenda&termin=${dentist.id}`);
    await name('Zahnarzt um neun');
    await page.goto(`${at}/kalender?ansicht=agenda&termin=${encodeURIComponent(round.id)}`);
    for (const words of ['Runde A', 'Runde B']) {
      await name(words);
      await page.getByRole('alertdialog').getByRole('button', { name: 'Ändern' }).click();
      await expect(page.getByText(words)).toBeVisible();
    }
    await page.goto(`${at}/kalender?ansicht=agenda&termin=${dropped.id}`);
    await panel.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByText('Fällt aus')).toHaveCount(0);
    await page.goto(`${at}/kalender?ansicht=agenda`);
    for (const words of ['Im Zug', 'Zahnarzt um neun', 'Runde B'])
      await expect(page.getByText(words).first()).toBeVisible();
    await expect(page.getByText('Fällt aus')).toHaveCount(0);
    await shot(page, 'offline-calendar');

    // ── Files: one named, then moved, one moved, one deleted ──
    await page.goto(`${at}/ordner/${trip.id}`);
    const row = (words: string) => page.getByRole('row', { name: words, exact: true });
    await row('Brief').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Brief an Oma.txt');
    await page.keyboard.press('Enter');
    await expect(row('Brief an Oma')).toBeVisible();
    for (const words of ['Brief an Oma', 'Rechnung']) {
      await row(words).dragTo(row('Belege'));
      await expect(row(words)).toHaveCount(0);
    }
    await row('Weg damit').click();
    await page.keyboard.press('Backspace');
    await expect(row('Weg damit')).toHaveCount(0);
    await page.goto(`${at}/ordner/${trip.id}`);
    await expect(row('Belege')).toBeVisible();
    await expect(page.getByRole('row', { name: /Brief|Rechnung|Weg damit/ })).toHaveCount(0);
    await row('Belege').dblclick();
    await expect(row('Brief an Oma')).toBeVisible();
    await expect(row('Rechnung')).toBeVisible();
    await shot(page, 'offline-files');

    // ── Mail: one read, one ticked off, one put off, one spam, one deleted ──
    await page.goto(`${at}/mail`);
    const mail = (subject: string) => page.getByRole('row').filter({ hasText: subject });
    const act = async (subject: string, ...entries: string[]) => {
      await mail(subject).click({ button: 'right' });
      for (const entry of entries)
        await page.getByRole('menuitem', { name: entry, exact: true }).click();
    };
    await act('Angebot', 'Als gelesen markieren');
    await act('Frage', 'Label', 'Rechnung');
    await act('Rundbrief', 'Erledigt');
    await expect(mail('Rundbrief')).toHaveCount(0);
    await act('Termin am Montag', 'Später', 'Morgen um 9:00');
    await act('Gewinnspiel', 'Als Spam markieren');
    await act('Alte Rechnung', 'Löschen');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(mail('Alte Rechnung')).toHaveCount(0);
    await page.reload();
    await expect(mail('Frage')).toBeVisible();
    await expect(
      mail('').filter({ hasText: /Rundbrief|Termin am Montag|Gewinnspiel|Alte Rechnung/ }),
    ).toHaveCount(0);
    await shot(page, 'offline-mail-done');

    // ── To-dos: a comment said, one deleted; projects and milestones made, named, deleted ──
    const chosen = (label: RegExp) => panel.getByRole('button', { name: label });
    const pageProject = page.getByRole('button', { name: /^Projekt: / });
    await page.goto(`${at}/${todos}`);
    for (const [label, field, words] of [
      [/^Projekt: /, 'Neues Projekt', 'Umzug'],
      [/^Meilenstein: /, 'Neuer Meilenstein', 'Kisten gepackt'],
    ] as const) {
      await chosen(label).click();
      await page.getByRole('textbox', { name: field }).fill(words);
      await page.keyboard.press('Enter');
      await expect(chosen(label)).toContainText(words);
    }
    await panel.getByRole('tab', { name: 'Aktivität' }).click();
    await panel
      .getByRole('form', { name: 'Kommentar' })
      .getByRole('textbox')
      .fill('Aus dem Zug gesagt');
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('listitem').filter({ hasText: 'Zug gesagt' })).toBeVisible();
    await panel
      .getByRole('listitem')
      .filter({ hasText: 'Bitte bald' })
      .getByRole('button', { name: 'Kommentar löschen' })
      .click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
    await expect(panel.getByText('Bitte bald')).toHaveCount(0);
    await page.goto(`${at}/bereich/${area.id}/aufgaben`);
    for (const [words, entry] of [
      ['Altlast', 'Löschen'],
      ['Halle', 'Umbenennen'],
    ] as const) {
      await pageProject.click();
      await page.getByRole('menuitemradio', { name: words }).click();
      await expect(pageProject).toContainText(words);
      await pageProject.click();
      await page.getByRole('menuitem', { name: entry }).click();
      if (entry === 'Löschen')
        await page.getByRole('alertdialog').getByRole('button', { name: entry }).click();
    }
    await page.getByRole('textbox', { name: 'Name des Projekts' }).fill('Halle 4');
    await page.keyboard.press('Enter');
    await expect(pageProject).toContainText('Halle 4');
    await shot(page, 'offline-todo-parts');
    await page.goto(`${at}/${todos}`);
    await panel.getByRole('tab', { name: 'Aktivität' }).click();
    await expect(panel.getByText('Aus dem Zug gesagt')).toBeVisible();
    await expect(panel.getByText('Bitte bald')).toHaveCount(0);
    await page.goto(`${at}/bereich/${area.id}/aufgaben`);
    await page.getByRole('tab', { name: 'Zeitleiste' }).click();
    const goal = async (words: string, entry: string) => {
      await page
        .getByRole('button', { name: words })
        .locator('xpath=..')
        .getByRole('button', { name: 'Mehr zum Meilenstein' })
        .click();
      await page.getByRole('menuitem', { name: entry }).click();
    };
    await goal('Altlast fertig', 'Löschen');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
    await goal('Halle fertig', 'Umbenennen');
    await page.getByRole('textbox', { name: 'Name des Meilensteins' }).fill('Halle steht');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Halle steht/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Altlast fertig/ })).toHaveCount(0);

    // ── Chat: one planned, one taken back, one sent now; muted ──
    await page.goto(`${at}/bereich/${area.id}/chat`);
    const planned = page.getByRole('list', { name: 'Geplante Nachrichten' });
    const line = (words: string) => planned.getByRole('listitem').filter({ hasText: words });
    await page.getByRole('combobox', { name: 'Nachricht' }).fill('An die Kabel denken');
    await page.getByRole('button', { name: 'Senden', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Morgen um 9:00' }).click();
    await expect(line('Kabel')).toContainText('Geht morgen um 9:00');
    await line('Doch nicht').getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
    const muting = async (entry: string) => {
      await page.getByRole('button', { name: /^Aktionen für/ }).click();
      await expect(page.getByRole('menuitem', { name: entry })).toBeVisible();
    };
    await muting('Stummschalten');
    await page.getByRole('menuitem', { name: 'Stummschalten' }).click();
    await line('Schon jetzt').getByRole('button', { name: 'Jetzt senden' }).click();
    await expect(line('Schon jetzt')).toContainText('Wird gesendet');
    await page.reload();
    await expect(line('Kabel')).toBeVisible();
    await expect(line('Schon jetzt')).toContainText('Wird gesendet');
    await expect(line('Doch nicht')).toHaveCount(0);
    await shot(page, 'offline-chat-planned');
    await muting('Laut schalten');

    // ── Made: a folder with a file in it, a copy, a favourite, an area, a calendar, a message with a
    // file, one to an agent ──
    await page.goto(`${at}/meine`);
    await row('Mein Bereich').dblclick();
    const adding = async (entry: string) => {
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await page.getByRole('menuitem', { name: entry }).click();
    };
    await adding('Neuer Ordner');
    await page.keyboard.type('Unterwegs');
    await page.keyboard.press('Enter');
    await expect(row('Unterwegs')).toBeVisible();
    await page.goto(`${at}/ordner/${bills.id}`);
    await row('Rechnung').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Zu Favoriten' }).click();
    await row('Rechnung').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Kopieren nach …' }).click();
    // Into the folder the server knows nothing of yet.
    const placing = page.getByRole('dialog');
    for (const words of ['Mein Bereich', 'Unterwegs'])
      await placing.getByRole('row', { name: words }).click();
    await placing.getByRole('button', { name: 'Hierher kopieren' }).click();
    await page.goto(`${at}/meine`);
    await row('Mein Bereich').dblclick();
    await row('Unterwegs').dblclick();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unterwegs');
    await expect(row('Rechnung')).toBeVisible();
    const picking = page.waitForEvent('filechooser');
    await adding('Dateien hochladen');
    await (
      await picking
    ).setFiles({ name: 'Notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Im Zug') });
    await expect(row('Notiz')).toBeVisible();
    await page.reload();
    await expect(row('Notiz')).toBeVisible();
    await shot(page, 'offline-made');
    // What only works with the server says so at once.
    const workspaceMenu = page.getByRole('button', { name: 'Workspace: ' });
    const called = await workspaceMenu.getAttribute('aria-label');
    await workspaceMenu.click();
    await page.getByRole('textbox', { name: 'Name des Workspace' }).fill('Anders');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Keine Verbindung zum Server.').first()).toBeVisible();
    await shot(page, 'offline-refused');
    expect(await workspaceMenu.getAttribute('aria-label')).toBe(called);

    // The chat beside takes the focus as it opens: the name typed after that.
    await page.goto(`${at}/bereich/${area.id}/chat`);
    await expect(page.getByRole('combobox', { name: 'Nachricht' })).toBeFocused();
    await row('Neuer Bereich').click();
    const areaName = page.getByRole('textbox', { name: 'Name des neuen Bereichs' });
    await areaName.fill('Baustelle');
    await areaName.press('Enter');
    await expect(areaName).toHaveCount(0);
    await page.goto(`${at}/bereich/${area.id}/chat`);
    await expect(row('Baustelle')).toBeVisible();
    // A calendar of one's own, under „Privat“.
    await page.goto(`${at}/mail/postfaecher?tab=kalender`);
    await page.getByRole('button', { name: 'Neuer Kalender in Meine Kalender' }).click();
    await page.getByRole('textbox', { name: 'Neuer Kalender' }).fill('Reisen');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Reisen', { exact: true })).toBeVisible();
    await page.goto(`${at}/bereich/${area.id}/chat`);
    const clip = page.waitForEvent('filechooser');
    await adding('Datei anhängen');
    await (
      await clip
    ).setFiles({ name: 'Skizze.txt', mimeType: 'text/plain', buffer: Buffer.from('Skizze') });
    await page.getByRole('combobox', { name: 'Nachricht' }).fill('So steht der Stand');
    await page.getByRole('button', { name: 'Senden', exact: true }).click();
    await expect(page.getByText('So steht der Stand')).toBeVisible();
    await page.reload();
    await expect(page.getByText('So steht der Stand')).toBeVisible();
    await expect(page.getByText('Skizze.txt')).toBeVisible();
    await page.goto(`${at}/agenten/${agent.id}`);
    await expect(page.getByText('Guten Morgen').first()).toBeVisible();
    await page
      .getByRole('form', { name: 'Nachricht an den Agenten' })
      .getByRole('combobox')
      .fill('Such mir den Zug');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Such mir den Zug').first()).toBeVisible();
    await page.reload();
    await expect(page.getByText('Such mir den Zug').first()).toBeVisible();
    await shot(page, 'offline-agent');

    // ── Back ──
    await go(false);
    await expect
      .poll(
        async () =>
          (
            await get<{ title: string; start: string }[]>(
              `${base}/calendar-events?from=${day(-1)}T00:00:00Z&to=${day(4)}T00:00:00Z`,
            )
          )
            .map((one) => `${one.start} ${one.title}`)
            .sort(),
        { timeout: 60_000 },
      )
      .toEqual([
        `${day(0)} Im Zug`,
        `${day(0)} Runde B`,
        `${day(0)} Zahnarzt um neun`,
        `${day(1)} Runde`,
        `${day(2)} Runde`,
      ]);
    const lying = async (folder: string) =>
      (
        await get<{ nodes: { name: string }[] }>(
          `${base}/cloud/nodes?scope=folder&folder=${folder}`,
        )
      ).nodes.map((one) => one.name);
    await expect.poll(() => lying(bills.id)).toEqual(['Brief an Oma.txt', 'Rechnung.txt']);
    await expect.poll(() => lying(trip.id)).toEqual(['Belege']);
    const lies = async (where: string) =>
      (
        await get<{ nodes: { id: string; name: string; starred?: boolean }[] }>(
          `${base}/cloud/nodes?scope=folder${where}`,
        )
      ).nodes;
    await expect
      .poll(async () => {
        const made = (await lies('')).filter((one) => one.name === 'Unterwegs');
        return made.length === 1 ? lying(made[0]!.id) : made;
      })
      .toEqual(['Notiz.txt', 'Rechnung.txt']);
    await expect
      .poll(async () =>
        (await lies(`&folder=${bills.id}`)).filter((one) => one.starred).map((one) => one.name),
      )
      .toEqual(['Rechnung.txt']);
    await expect
      .poll(async () =>
        (await get<{ areas: { name: string }[] }>(`${base}/cloud`)).areas
          .map((one) => one.name)
          .filter((words) => words === 'Baustelle'),
      )
      .toEqual(['Baustelle']);
    await expect
      .poll(async () =>
        (await get<{ name: string }[]>(`${base}/calendars`))
          .map((one) => one.name)
          .filter((words) => words === 'Reisen'),
      )
      .toEqual(['Reisen']);
    await expect
      .poll(async () =>
        (
          await get<{ chats: { messages: { text: string }[] }[] }>(`/api/cloud/agents/${agent.id}`)
        ).chats.flatMap((chat) => chat.messages.map((one) => one.text)),
      )
      .toEqual(['Guten Morgen', 'Such mir den Zug']);
    await expect
      .poll(() => post.mails.map((one) => `${one.folder} ${one.unread} ${one.subject}`))
      .toEqual([
        'inbox 0 Angebot',
        'archive 1 Rundbrief',
        'later 1 Termin am Montag',
        'spam 1 Gewinnspiel',
        'inbox 1 Frage',
      ]);
    await expect
      .poll(() => post.done.sort())
      .toEqual([
        'PUT Frage',
        'archive Rundbrief',
        'read Angebot',
        'snooze Termin am Montag',
        'spam Gewinnspiel',
      ]);
    const names = async (path: string) =>
      (await get<{ name: string }[]>(`${base}/${path}?area=${area.id}`))
        .map((one) => one.name)
        .sort();
    await expect.poll(() => names('todo-projects')).toEqual(['Halle 4', 'Umzug']);
    await expect.poll(() => names('todo-milestones')).toEqual(['Halle steht', 'Kisten gepackt']);
    await expect
      .poll(() => get(`/api/todos/${fair.id}`))
      .toMatchObject({ project: { name: 'Umzug' }, milestone: { name: 'Kisten gepackt' } });
    await expect
      .poll(async () =>
        (await get<{ kind: string; body?: string }[]>(`/api/todos/${fair.id}/activity`))
          .filter((one) => one.kind === 'comment')
          .map((one) => one.body),
      )
      .toEqual(['Aus dem Zug gesagt']);
    await expect
      .poll(
        async () =>
          (await get<{ channel: { muted: boolean } }>(`${channel}/messages`)).channel.muted,
      )
      .toBe(true);
    await expect
      .poll(async () =>
        (await get<{ text: string }[]>(`${channel}/scheduled`)).map((one) => one.text),
      )
      .toEqual(['An die Kabel denken']);
    await expect
      .poll(async () =>
        (await get<{ messages: { text: string }[] }>(`${channel}/messages`)).messages
          .map((one) => one.text)
          .filter((text) => /Schon jetzt|Doch nicht|So steht/.test(text))
          .sort(),
      )
      .toEqual(['Schon jetzt', 'So steht der Stand']);
    const { messages } = await get<{
      messages: { text: string; attachments?: { name: string }[] }[];
    }>(`${channel}/messages`);
    expect(
      messages
        .find((one) => one.text === 'So steht der Stand')
        ?.attachments?.map((one) => one.name),
    ).toEqual(['Skizze.txt']);
    // Stopped on its way, a file goes nowhere: not later either, as one that waits for the server.
    await page.goto(`${at}/ordner/${trip.id}`);
    await expect(row('Belege')).toBeVisible();
    let held = 0;
    const holding = /\/cloud\/files\?.*Gestoppt/;
    await context.route(holding, () => void (held += 1));
    const stopped = page.waitForEvent('filechooser');
    await adding('Dateien hochladen');
    await (
      await stopped
    ).setFiles({ name: 'Gestoppt.txt', mimeType: 'text/plain', buffer: Buffer.from('Halt') });
    await expect.poll(() => held).toBe(1);
    await context.unroute(holding);
    await page.getByRole('button', { name: 'Upload von Gestoppt.txt abbrechen' }).click();
    await page.waitForTimeout(1500);
    await expect(row('Gestoppt')).toHaveCount(0);
    expect(await lying(trip.id)).toEqual(['Belege']);
    expect([...lost].sort()).toEqual([...LOST].sort());
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage).filter((key) => key.startsWith('slider.unsent:')),
        ),
      )
      .toEqual([]);
  });
});

/** Changes whose first answer gets lost in the test above: ids are `*`. */
const LOST = new Set([
  'POST calendar-events',
  'PATCH calendar-events/*',
  'DELETE calendar-events/*',
  'PATCH cloud/nodes/*',
  'POST cloud/nodes/move',
  'POST cloud/nodes/trash',
  'POST todos/*/comments',
  'DELETE todo-comments/*',
  'POST workspaces/*/todo-projects',
  'PATCH todo-projects/*',
  'DELETE todo-projects/*',
  'POST workspaces/*/todo-milestones',
  'PATCH todo-milestones/*',
  'DELETE todo-milestones/*',
  'PUT chat/channels/*/muted',
  'POST chat/channels/*/scheduled',
  'DELETE chat/scheduled/*',
  'POST chat/scheduled/*/send',
  'POST calendars',
  'POST workspaces/*/cloud/folders',
  'POST workspaces/*/cloud/files',
  'POST cloud/nodes/copy',
  'PUT cloud/nodes/*/star',
  'POST workspaces/*/cloud/areas',
  'POST workspaces/*/attachments',
  'POST chat/channels/*/messages',
  'POST cloud/agents/*/messages',
]);

/**
 * A mailbox as the server tells of it – the tests have no mail server – and what was sent to it.
 * The first mail's answer gets lost.
 */
async function mailServer(context: BrowserContext, base: string, offline: () => boolean) {
  const sent: Record<string, unknown>[] = [];
  const account = {
    id: 'postfach',
    address: 'ich@firma.de',
    name: 'Ich',
    label: null,
    signature: null,
    signatureId: null,
    imapHost: 'imap.firma.de',
    imapPort: 993,
    imapSecure: true,
    smtpHost: 'smtp.firma.de',
    smtpPort: 465,
    smtpSecure: true,
    username: 'ich@firma.de',
    signIn: 'password',
    state: 'ok',
    error: null,
    lastSyncAt: null,
    folders: [
      { key: 'inbox', name: 'Posteingang', role: 'inbox' },
      { key: 'archive', name: 'Archiv', role: 'archive' },
      { key: 'sent', name: 'Gesendet', role: 'sent' },
    ],
    calendars: false,
  };
  await context.route(`**${base}/mail/accounts`, (route) =>
    offline() ? route.abort('internetdisconnected') : route.fulfill({ json: [account] }),
  );
  await context.route(`**${base}/mail/send`, async (route) => {
    if (offline()) return route.abort('internetdisconnected');
    const mail = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(mail);
    if (sent.length === 1) return route.abort();
    await route.fulfill({
      status: 201,
      json: {
        threadId: mail.id,
        message: {
          id: mail.id,
          from: { address: account.address, name: account.name },
          to: [{ address: 'kunde@acme.com', name: '' }],
          cc: [],
          subject: mail.subject,
          text: mail.text,
          sentAt: new Date().toISOString(),
          outgoing: true,
          auth: 'pass',
          attachments: [],
        },
      },
    });
  });
  return sent;
}

/** Mails in that mailbox and what is done to them – of each kind the first answer gets lost. */
async function mailsIn(
  context: BrowserContext,
  base: string,
  offline: () => boolean,
  subjects: readonly string[],
) {
  const person = { address: 'kunde@acme.com', name: 'Kundin' };
  const mails = subjects.map((subject, i) => ({
    id: `mail-${i}`,
    messageId: `mail-${i}-1`,
    accountId: 'postfach',
    subject,
    person,
    people: [person],
    ruleSender: person,
    label: null as string | null,
    snippet: subject,
    unread: 1,
    spam: false,
    spamBy: null,
    updatedAt: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(),
    folder: 'inbox',
  }));
  const done: string[] = [];
  const lost = new Set<string>();
  await context.route(/\/api\/.*mail\/(threads|inbox-count)/, async (route) => {
    if (offline()) return route.abort('internetdisconnected');
    const request = route.request();
    const url = new URL(request.url());
    const [, id, action = ''] = /\/mail\/threads\/([^/]+)(?:\/([a-z]+))?/.exec(url.pathname) ?? [];
    const verb = request.method() === 'POST' ? action : request.method();
    if (url.pathname.endsWith('inbox-count'))
      return route.fulfill({ json: { count: mails.length, unread: 0 } });
    if (!id)
      return route.fulfill({
        json: mails.filter(({ folder }) => folder === url.searchParams.get('folder')),
      });
    const mail = mails.find((each) => each.id === id);
    if (!mail) return route.fulfill({ status: 404, json: { error: { message: 'Weg' } } });
    if (verb === 'GET')
      return route.fulfill({
        json: {
          ...mail,
          account: { id: 'postfach', address: 'ich@firma.de' },
          messages: [
            {
              id: mail.messageId,
              from: person,
              to: [{ address: 'ich@firma.de', name: 'Ich' }],
              cc: [],
              subject: mail.subject,
              text: mail.subject,
              sentAt: mail.updatedAt,
              outgoing: false,
              auth: 'pass',
              attachments: [],
            },
          ],
        },
      });
    const asked = (request.postDataJSON() ?? {}) as {
      archive?: boolean;
      until?: string;
      label?: string;
    };
    if (verb === 'read' || verb === 'unread') mail.unread = verb === 'read' ? 0 : 1;
    if (verb === 'archive') mail.folder = asked.archive ? 'archive' : 'inbox';
    if (verb === 'snooze') mail.folder = asked.until ? 'later' : 'inbox';
    if (verb === 'spam') Object.assign(mail, { spam: true, folder: 'spam' });
    if (verb === 'PUT') mail.label = asked.label ?? null;
    if (verb === 'DELETE') mails.splice(mails.indexOf(mail), 1);
    if (!lost.has(verb)) {
      lost.add(verb);
      return route.abort();
    }
    done.push(`${verb} ${mail.subject}`);
    return verb === 'archive' || verb === 'snooze'
      ? route.fulfill({ json: { moved: [mail.messageId] } })
      : route.fulfill({ status: 204 });
  });
  return { mails, done };
}
