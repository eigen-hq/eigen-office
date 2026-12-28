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
    // 404: the page deleted at the end. 409: a page left while it was brought, sent once more
    // (`bringPage` expects it). One pattern: Playwright takes a list of two for a value
    // and its options.
    allowConsoleErrors: [
      /ERR_INTERNET_DISCONNECTED|ERR_FAILED|status of 50[234]|status of 404 .*\/api\/(documents|cloud\/nodes)\/|status of 409 .*\/page\/adopt/,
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
});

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
