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
  test.use({ allowConsoleErrors: [/ERR_INTERNET_DISCONNECTED|ERR_FAILED|status of 50[234]/] });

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
    await page.goto(at.page);
    await expect(body).toContainText('Anfang');
    // The other pages' code is fetched when idle.
    await page.waitForTimeout(6000);

    await context.setOffline(true);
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
    await shot(page, 'offline-chat');

    // The to-dos: a new one among them.
    await page.goto(at.todos);
    await expect(todo('Steuer machen')).toBeVisible();
    await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).first().click();
    await page.getByPlaceholder('Neue Aufgabe …').fill('Fahrkarte einreichen');
    await page.keyboard.press('Enter');
    await expect(todo('Fahrkarte einreichen')).toBeVisible();
    await page.reload();
    await expect(todo('Fahrkarte einreichen')).toBeVisible();
    await shot(page, 'offline-todos');

    // Back: everything goes by itself, from the page one is on – and is there once.
    await context.setOffline(false);
    const texts = async () =>
      (
        (await (await page.request.get(messages)).json()) as { messages: { text: string }[] }
      ).messages.filter((each) => each.text === 'Aus dem Tunnel').length;
    const titles = async () =>
      ((await (await page.request.get(`${base}/todos`)).json()) as { title: string }[]).filter(
        (each) => each.title === 'Fahrkarte einreichen',
      ).length;
    const words = async () =>
      JSON.stringify(await (await page.request.get(`/api/documents/${pageId}`)).json());
    await expect.poll(texts, { timeout: 30_000 }).toBe(1);
    await expect.poll(titles, { timeout: 30_000 }).toBe(1);
    await expect.poll(words, { timeout: 45_000 }).toContain('Anfang im Zug');
    await page.goto(at.chat);
    await expect(bubble.filter({ hasText: 'Aus dem Tunnel' })).toHaveCount(1);
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('slider.unsent:')),
      ),
    ).toEqual([]);
  });
});
