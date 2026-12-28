import type { Page } from '@playwright/test';
import { expect, shot, test } from '../support';

// Leaving a page sends its last save as the page goes (a fetch the browser may cut); an area's pages
// are refused once on purpose (502).
test.use({
  allowConsoleErrors: [/ERR_NETWORK_IO_SUSPENDED|status of 502 .*\/cloud\/nodes\?.*app=pages/],
});

// To the end of the line: ⌘→ on a Mac, End elsewhere (CI runs on Linux, where ⌘→ does nothing).
const LINE_END = process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End';
// One long walk through pages, areas and notes (two browsers among it): more than the default minute.
test.describe.configure({ timeout: 240_000 });

test('a page opens in Ansehen, Schreiben writes back only what changed; areas open on their chat, their Seite and files beside it, one’s own are Notizen', async ({
  page,
  browser,
}) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const upload = async (name: string, body: string) => {
    const made = await page.request.post(
      `/api/workspaces/${workspace!.id}/cloud/files?name=${encodeURIComponent(name)}&keepBoth=1`,
      { data: body, headers: { 'Content-Type': 'text/markdown; charset=utf-8' } },
    );
    expect(made.status()).toBe(201);
    return ((await made.json()) as { node: { id: string } }).node.id;
  };
  const sub = await upload('Protokolle.md', '# Protokolle\n\nAlles von den Treffen.\n');
  // A diagram lying in Cloud as a file: on a page it shows as that file.
  const diagram = await page.request.post(
    `/api/workspaces/${workspace!.id}/cloud/files?name=${encodeURIComponent('Ablauf.diagram')}`,
    {
      data: JSON.stringify({ format: 'slider-diagram', version: 1, nodes: [], edges: [] }),
      headers: { 'Content-Type': 'application/octet-stream' },
    },
  );
  expect(diagram.status()).toBe(201);
  const seeded = ((await diagram.json()) as { node: { id: string } }).node;
  const FILE = [
    '# Willkommen im Team',
    '',
    'Hier steht, **wie wir arbeiten** und wo was liegt.',
    '',
    `[[file:${sub}|Protokolle.md]]`,
    '',
    '## Regeln',
    '',
    '- Kurz schreiben',
    '- Freundlich bleiben',
    '',
    '- [ ] Onboarding lesen',
    '- [x] Konto anlegen',
    '',
    '> [!NOTE]',
    '> Fragen gehen in den Chat.',
    '',
    '| Wer | Was |',
    '|---|---|',
    '| Anna | Vertrieb |',
    '',
    '```mermaid',
    'flowchart LR',
    '  A[Anfrage] -->|ja| B{Passt?}',
    '```',
    '',
    `[[file:${seeded.id}|Ablauf.diagram]]`,
    '',
    '---',
    '',
    '{{dateien}}',
    '',
    'Ende',
    '',
  ].join('\n');
  const id = await upload('Willkommen.md', FILE);
  // What the page writes back, and the pages it makes: opening, reading, leaving write nothing.
  const edits: string[] = [];
  const made: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    if (/\/api\/documents\/[^/]+\/page\/update$/.test(request.url())) edits.push(request.url());
    if (/\/cloud\/files\?/.test(request.url())) made.push(request.url());
  });
  type Opened = {
    content: { seq: number; blocks: { id: string; runs?: { text: string }[] }[] };
  };
  const opened = async () =>
    (await (await page.request.get(`/api/documents/${id}`)).json()) as Opened;
  const seqAtStart = (await opened()).content.seq;

  await page.goto(`/w/${workspace!.id}/dateien/seite/${id}`);
  const body = page.locator('.page-body');
  await expect(body).toContainText('Willkommen im Team');
  // It opens to be read – „Ansehen“ in hand, in the row under the title; no „Bearbeiten“,
  // no „Fertig“, no caret, nothing typable.
  const tools = page.getByRole('toolbar', { name: 'Werkzeuge (Tab wechselt)' });
  const inHand = (name: string) =>
    expect(tools.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true', {
      timeout: 1000,
    });
  await inHand('Ansehen');
  await expect(body).toHaveAttribute('contenteditable', 'false');
  await expect(body).not.toBeFocused();
  await expect(page.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveCount(0);
  // A flowchart in a ```mermaid block is drawn in the page.
  await expect(page.getByRole('img', { name: 'Diagramm' })).toContainText('Passt?');
  // A diagram from Cloud, its link alone on a line, shows as its file where it stands.
  const embeds = page.locator('.page-diagram-embed');
  await expect(embeds.first()).toContainText('Ablauf');
  await shot(page, 'page-read');
  // Its own search in the path's row, over the tools: each word's places marked, the one one is
  // on stronger; ↵ / ⇧↵ step, Esc clears.
  const find = page.getByRole('searchbox', { name: 'Seite durchsuchen' });
  // Folded, its magnifier as a button; pressed, the field in its place.
  const unfold = page.getByRole('button', { name: 'Seite durchsuchen' });
  const toolsAt = (await tools.getByRole('tablist', { name: 'Werkzeug' }).boundingBox())!;
  const unfoldAt = (await unfold.boundingBox())!;
  expect(unfoldAt.y + unfoldAt.height).toBeLessThanOrEqual(toolsAt.y);
  // The first line right under the row, the rows' 4px apart (the 40px grid) – no room of its own
  // above it.
  const firstLine = (await body.locator('> *').first().boundingBox())!;
  expect(firstLine.y - (toolsAt.y + toolsAt.height)).toBeGreaterThan(3.5);
  expect(firstLine.y - (toolsAt.y + toolsAt.height)).toBeLessThan(32);
  // On the title's edge: the head's words stand 10px in.
  const fromHead = async () =>
    (await body.locator('> *').first().boundingBox())!.x -
    (await page.locator('.page-head header').boundingBox())!.x;
  expect(await fromHead()).toBeCloseTo(10, 0);
  // The tools on that edge too, „Rückgängig“ first.
  const undoAt = (await tools
    .getByRole('button', { name: 'Rückgängig' })
    .locator('svg')
    .boundingBox())!;
  expect(undoAt.x).toBeCloseTo((await body.locator('> *').first().boundingBox())!.x, 0);
  expect(undoAt.x).toBeLessThan(toolsAt.x);
  const findRow = page.locator('search', { has: find });
  const marked = (name: string) => page.evaluate((key) => CSS.highlights.get(key)?.size ?? 0, name);
  await unfold.click();
  await find.fill('kurz freundlich');
  await expect(findRow).toContainText('1 von 2');
  expect(await marked('page-find')).toBe(1);
  expect(await marked('page-find-current')).toBe(1);
  await shot(page, 'page-find');
  await find.press('Enter');
  await expect(findRow).toContainText('2 von 2');
  await find.press('Shift+Enter');
  await expect(findRow).toContainText('1 von 2');
  await find.fill('nirgends');
  await expect(findRow).toContainText('Keine Treffer');
  await find.press('Escape');
  await expect(find).toHaveValue('');
  expect(await marked('page-find-current')).toBe(0);
  // The outline stands at the page's side, only where the sheet leaves room for it – none in a
  // window this narrow.
  const outline = page.getByRole('navigation', { name: 'Gliederung' });
  await expect(outline).toHaveCount(0);
  // Fetched from where they stand – a page and what is drawn on it are no files among the files:
  // a right click on the diagram, the page's ⋯.
  // In view first: the scroll's event comes a frame late and would close the menu (as it should).
  await embeds.first().scrollIntoViewIfNeeded();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await embeds.first().click({ button: 'right' });
  const diagramSaved = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Herunterladen' }).click();
  expect((await diagramSaved).suggestedFilename()).toBe('Ablauf.diagram');
  await page.getByRole('button', { name: 'Aktionen für „Willkommen“' }).click();
  await expect(page.getByRole('menuitem', { name: 'Löschen' })).toBeVisible();
  const pageSaved = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Herunterladen' }).click();
  expect((await pageSaved).suggestedFilename()).toBe('Willkommen.md');
  // Clicked into and typed at in „Ansehen“: nothing typed, „Ansehen“ stays.
  await body.getByText('Ende', { exact: true }).click();
  await page.keyboard.type('xy');
  await expect(body).not.toContainText('Endexy');
  await expect(body).toHaveAttribute('contenteditable', 'false');
  await inHand('Ansehen');
  // „Schreiben“ (T): the page and the title typable, the caret in the page – nothing picked,
  // nothing written by picking it.
  await page.keyboard.press('t');
  await inHand('Schreiben');
  await expect(body).toHaveAttribute('contenteditable', 'true');
  await expect(body).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Titel' })).toBeVisible();
  await expect(page.locator('.page-picked')).toHaveCount(0);
  // Clicked into, the caret moved, let go (Esc): nothing written, „Ansehen“ again.
  await body.getByText('Ende', { exact: true }).click();
  await expect(page.locator('.page-picked')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  await expect(body).not.toBeFocused();
  await inHand('Ansehen');
  await expect(body).toHaveAttribute('contenteditable', 'false');
  await page.waitForTimeout(1000);
  expect(edits).toHaveLength(0);
  expect((await opened()).content.seq).toBe(seqAtStart);
  // A block picked whole; a click into the text after it puts the caret there at once.
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await page.locator('.page-diagram').click();
  await body.getByText('Ende', { exact: true }).click();
  await page.keyboard.press(LINE_END);
  await page.keyboard.type(' – ergänzt');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Blöcke' })).toBeVisible();
  await shot(page, 'page-slash');
  await page.keyboard.type('über');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Neuer Abschnitt');

  const lines = async () =>
    (await opened()).content.blocks.map((block) =>
      (block.runs ?? []).map((run) => run.text).join(''),
    );
  await expect.poll(lines, { timeout: 10_000 }).toContain('# Neuer Abschnitt');
  // Beside the sheet where the window leaves room: the headings in order, „##“ indented under its
  // „#“; a click goes to one and picks it. Narrow again: gone.
  const narrow = page.viewportSize()!;
  await page.setViewportSize({ width: 1800, height: narrow.height });
  const entries = outline.getByRole('button');
  await expect(entries).toHaveText(['Willkommen im Team', 'Regeln', 'Neuer Abschnitt']);
  // The text stays on the title's edge however wide the window, the outline right of the sheet.
  expect(await fromHead()).toBeCloseTo(10, 0);
  await expect
    .poll(async () => {
      const sheetAt = (await page.locator('.page-fit').boundingBox())!;
      return (await entries.nth(0).boundingBox())!.x - (sheetAt.x + sheetAt.width);
    })
    .toBeGreaterThanOrEqual(0);
  const indent = (at: number) =>
    entries.nth(at).evaluate((element) => parseFloat(getComputedStyle(element).paddingLeft));
  expect(await indent(1)).toBeGreaterThan(await indent(0));
  expect(await indent(2)).toBe(await indent(0));
  await entries.nth(0).click();
  await expect(entries.nth(0)).toHaveAttribute('aria-current', 'location');
  await expect(body.getByRole('heading', { name: 'Willkommen im Team' })).toBeInViewport();
  await entries.nth(2).click();
  await expect(entries.nth(2)).toHaveAttribute('aria-current', 'location');
  await expect(body.getByRole('heading', { name: 'Neuer Abschnitt' })).toBeInViewport();
  await shot(page, 'page-outline');
  await page.setViewportSize(narrow);
  await expect(outline).toHaveCount(0);
  // Back into the text where it was.
  await body.getByRole('heading', { name: 'Neuer Abschnitt' }).click();
  await page.keyboard.press(LINE_END);
  const saved = await lines();
  // Everything before „Ende“ is as it was written.
  const before = FILE.split('\n');
  expect(saved.slice(0, before.indexOf('Ende'))).toEqual(before.slice(0, before.indexOf('Ende')));
  expect(saved).toContain('Ende – ergänzt');
  await shot(page, 'page-edit');
  // Left in „Schreiben“ and opened again in this tab: „Schreiben“ in hand, the title typable too.
  await page.goto(`/w/${workspace!.id}/dateien/seite/${id}`);
  await expect(body).toContainText('Neuer Abschnitt');
  await inHand('Schreiben');
  await expect(page.getByRole('textbox', { name: 'Titel' })).toBeVisible();
  await body.getByRole('heading', { name: 'Neuer Abschnitt' }).click();
  await page.keyboard.press(LINE_END);

  // Two at once on the page: what one types shows at the other's at once, without a reload;
  // where the other types shows as their caret with their name, and goes when they leave.
  const otherContext = await browser.newContext({
    storageState: await page.context().storageState(),
    locale: 'de-DE',
  });
  const other: Page = await otherContext.newPage();
  await other.goto(`/w/${workspace!.id}/dateien/seite/${id}`);
  const otherBody = other.locator('.page-body');
  await expect(otherBody).toContainText('Neuer Abschnitt');
  // Where I am shows there at once, before I move.
  await expect(other.locator('.page-caret')).toHaveCount(1);
  await page.keyboard.type(' jetzt');
  await expect(otherBody.getByRole('heading', { name: 'Neuer Abschnitt jetzt' })).toBeVisible({
    timeout: 3000,
  });
  await other.keyboard.press('t');
  await otherBody.getByText('Ende – ergänzt', { exact: true }).click();
  await other.keyboard.press(LINE_END);
  await other.keyboard.type(' gemeinsam');
  // The line holds the other's caret too, their name over it.
  await expect(body.getByText('Ende – ergänzt gemeinsam')).toBeVisible({
    timeout: 3000,
  });
  const caret = page.locator('.page-caret');
  await expect(caret).toHaveCount(1);
  await expect(caret.locator('.page-caret-name')).not.toBeEmpty();
  await shot(page, 'page-together');
  // Mine typed on: both lines as both typed them, in the file too.
  await expect(otherBody.getByRole('heading', { name: 'Neuer Abschnitt jetzt' })).toBeVisible();
  await expect.poll(lines, { timeout: 10_000 }).toContain('Ende – ergänzt gemeinsam');
  expect(await lines()).toContain('# Neuer Abschnitt jetzt');
  // Closed: the caret goes at once.
  await other.close({ runBeforeUnload: true });
  await expect(caret).toHaveCount(0, { timeout: 3000 });
  await otherContext.close();
  for (let i = 0; i < ' jetzt'.length; i += 1) await page.keyboard.press('Backspace');
  await expect(body.getByRole('heading', { name: 'Neuer Abschnitt', exact: true })).toBeVisible();

  // Esc closes an open menu first, then lets go of the caret – „Ansehen“ again.
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Blöcke' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox', { name: 'Blöcke' })).toBeHidden();
  await expect(body).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(body).not.toBeFocused();
  await expect(body).toHaveAttribute('contenteditable', 'false');
  await inHand('Ansehen');
  await page.reload();
  await expect(body).toContainText('Neuer Abschnitt');

  // In „Ansehen“ a click on the diagram's name opens it as a file of Cloud's; back comes back.
  await embeds.first().getByRole('link', { name: 'Ablauf öffnen' }).click();
  await expect(page).toHaveURL(new RegExp(seeded.id));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/seite/${id}`));
  await page.reload();
  // A page named in the text leads to it, read first.
  await body.getByRole('link', { name: 'Protokolle', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/seite/${sub}$`));
  await expect(page.locator('.page-body')).toContainText('Alles von den Treffen.');
  // In place, as every link in the app – not in a new tab as well.
  expect(page.context().pages()).toHaveLength(1);
  await shot(page, 'page-reloaded');

  // An area opens on its chat, „Team“; its „Seite“ (the Startseite) is a tab – before there is one it is empty – nothing filled in, and
  // nothing made by looking at it or clicking into it.
  await page.goto(`/w/${workspace!.id}/dateien/meine`);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: 'Bereiche', exact: true })
    .click();
  await page
    .getByRole('grid', { name: 'Bereiche' })
    .getByRole('row', { name: 'Mein Workspace' })
    .click();
  await expect(page).toHaveURL(/\/bereich\/[^/]+\/chat$/);
  await expect(page.getByRole('tab', { name: 'Team', selected: true })).toBeVisible();
  // Its pages could not be read (the server just starting anew): said, with another try – no
  // spinner without end.
  const pagesList = (url: URL) =>
    url.pathname.endsWith('/cloud/nodes') && url.searchParams.get('app') === 'pages';
  await page.route(pagesList, (route) => route.fulfill({ status: 502, body: '' }));
  await page.getByRole('tab', { name: 'Seite', exact: true }).click();
  await expect(page).toHaveURL(/\/bereich\/[^/]+\/seite$/);
  await expect(page.getByText('Das konnte nicht geladen werden')).toBeVisible();
  await page.unroute(pagesList);
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.getByRole('tab', { name: 'Seite', selected: true })).toBeVisible();
  await expect(page.locator('.page-frame .page-body')).toHaveText('');
  // Nothing to read yet: „Schreiben“ in hand; its one empty line not picked.
  await inHand('Schreiben');
  await shot(page, 'area-home-empty');
  await body.click();
  await expect(page.locator('.page-picked')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(made).toHaveLength(0);
  // No ⋯ yet: nothing of a file to download or delete.
  await expect(page.getByRole('button', { name: 'Aktionen für „Seite“' })).toHaveCount(0);
  // „Schreib etwas …“ stands there to type, not with a drawing tool in hand.
  const hint = () =>
    body
      .locator('> *')
      .first()
      .evaluate((line) => getComputedStyle(line, '::before').content);
  expect(await hint()).toContain('Schreib etwas');
  for (const name of ['Stift', 'Radierer']) {
    await tools.getByRole('tab', { name }).click();
    await expect.poll(hint).toBe('none');
  }
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await expect.poll(hint).toContain('Schreib etwas');
  await body.click();
  // Typed into: that makes it, with what was typed – the caret stays where it was. What was typed
  // until the file is there goes with it as the page's document (`page/adopt`).
  const adopted = page.waitForResponse((response) => /\/page\/adopt$/.test(response.url()));
  await page.keyboard.type('Willkommen im Bereich');
  await expect(body).toHaveText('Willkommen im Bereich');
  // What is typed after goes to the page's live document at once (the server writes the file from
  // it); Esc lets go of the caret – „Ansehen“ again.
  await adopted;
  const sent = page.waitForResponse((response) => /\/page\/update$/.test(response.url()));
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await sent;
  await expect(body).toHaveText('Willkommen im Bereich!');
  await inHand('Ansehen');
  expect(made).toHaveLength(1);
  // Written as typed – the first keystroke the file was made with is not left over.
  await page.reload();
  await expect(body).toHaveText('Willkommen im Bereich!');
  // The place's own page: emptied, never deleted – no ⋯ of its own there.
  await expect(page.getByRole('button', { name: 'Aktionen für „Startseite“' })).toHaveCount(0);
  await shot(page, 'area-home-written');

  // „Dateien“: the area's files – its Startseite is no file among them, it is the area's page.
  await page.getByRole('tab', { name: 'Dateien', exact: true }).click();
  await expect(page).toHaveURL(/\/bereich\/[^/]+$/);
  await expect(page.getByRole('tab', { name: 'Dateien', selected: true })).toBeVisible();
  await expect(page.getByText(/^Startseite(\.md)?$/)).toHaveCount(0);
  await shot(page, 'area-files');
  // „Notizen“: one's own pages, quickly written – without any, an empty one stands beside the
  // list, the caret in it; nothing is made before it is typed in, then it goes by its first line.
  // „/Seite“ makes a page from it, linked where it was typed.
  await page.getByRole('link', { name: 'Notizen', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/notizen(\?|$)/);
  const column = page.getByRole('complementary', { name: 'Notizen' });
  await expect(column.getByRole('heading', { name: 'Noch keine Notiz' })).toBeVisible();
  await inHand('Schreiben');
  await expect(body).toBeFocused();
  await shot(page, 'notes-empty');
  await expect(page).toHaveURL(/\/dateien\/notizen(\?|$)/);
  await page.keyboard.type('Meine Woche');
  await expect(page).toHaveURL(/\/notizen\/[^/?]+$/);
  // No title over it: its first line is its name, in the list too.
  await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveCount(0);
  await expect(column.getByRole('row', { name: /^Meine Woche(\.md)?$/ })).toBeVisible();
  // Its ⋯ and the search are the list's alone; the tabs are the list's first row, its tools in the
  // head beside it.
  await expect(column.getByRole('button', { name: /^Aktionen für „Meine Woche/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Seite durchsuchen' })).toHaveCount(0);
  await expect(column.getByRole('tab', { name: 'Papierkorb' })).toBeVisible();
  // The head over it says where it lies.
  await expect(page.locator('.page-head').getByText('Mein Bereich', { exact: true })).toBeVisible();
  await expect(page.locator('.page-head').getByRole('tablist', { name: 'Werkzeug' })).toBeVisible();
  await expect(body).toBeFocused();
  await expect(body).toHaveText('Meine Woche');
  // Its first line a heading by itself, what follows text; the list says at once what is typed.
  await expect(body.locator('h1')).toHaveText('Meine Woche');
  await page.keyboard.press('Enter');
  // The words typed next in a colour, as the pen's; „Farbe Text“ ends it.
  await tools.getByRole('option', { name: 'Farbe Blau' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type('blau');
  await tools.getByRole('button', { name: 'Farbe Text' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type(' schwarz');
  await expect(body.locator('[data-text-color="blue"]')).toHaveText('blau');
  // Words picked: their bar gives them a ground too, and keeps them picked for the next.
  await body.locator('[data-text-color="blue"]').dblclick();
  const format = page.getByRole('toolbar', { name: 'Text formatieren' });
  await format.getByRole('button', { name: 'Farbe' }).click();
  await shot(page, 'format-colors');
  await page.getByRole('option', { name: 'Hintergrund Grün' }).click();
  await expect(body.locator('[data-highlight="green"]')).toHaveText('blau');
  await expect(body).toBeFocused();
  await format.getByRole('button', { name: 'Farbe' }).click();
  await page.getByRole('option', { name: 'Text Rot' }).click();
  await expect(body.locator('[data-text-color="red"]')).toHaveText('blau');
  await format.getByRole('button', { name: 'Farbe' }).click();
  await page.getByRole('button', { name: 'Kein Hintergrund' }).click();
  await expect(body.locator('[data-highlight]')).toHaveCount(0);
  await format.getByRole('button', { name: 'Farbe' }).click();
  await page.getByRole('option', { name: 'Hintergrund Gelb' }).click();
  await expect(body.locator('[data-highlight="yellow"]')).toHaveText('blau');
  await expect(body).toBeFocused();
  // Back to the line's end.
  for (let at = 0; at <= ' schwarz'.length; at += 1) await page.keyboard.press('ArrowRight');
  await shot(page, 'format-highlight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Blöcke' })).toBeVisible();
  await page.keyboard.type('Seite');
  await expect(
    page.getByRole('listbox', { name: 'Blöcke' }).getByRole('option').first(),
  ).toHaveText('Seite');
  // Picked as one types (React Aria's virtual focus): the page's text says which.
  await expect(
    page.getByRole('listbox', { name: 'Blöcke' }).getByRole('option').first(),
  ).toHaveAttribute('data-focused', 'true');
  await expect(body).toHaveAttribute(
    'aria-activedescendant',
    (await page
      .getByRole('listbox', { name: 'Blöcke' })
      .getByRole('option')
      .first()
      .getAttribute('id'))!,
  );
  await page.keyboard.press('Enter');
  // The page made opens to be written („Schreiben“ in hand); the note kept its
  // link, named as it is now.
  await expect(page).toHaveURL(/\/notizen\/[^/?]+\?neu/);
  // The note stands there until the new page is ready: what is typed goes on the new one.
  await expect(body).not.toContainText('Meine Woche');
  await inHand('Schreiben');
  await expect(body).toBeFocused();
  // A page made begins with a heading too – ⌫ makes it text.
  await expect(body.locator('h1')).toHaveCount(1);
  // „- “ typed first is a list, though no list takes a heading in; ⌫ right after it gives the
  // heading back with what was typed.
  await page.keyboard.type('- ');
  await expect(body.locator('ul > li')).toHaveCount(1);
  await expect(body.locator('h1')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(body.locator('ul')).toHaveCount(0);
  await expect(body.locator('h1')).toHaveText('-');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(body).toHaveText('');
  await page.keyboard.press('Backspace');
  await expect(body.locator('h1')).toHaveCount(0);
  // Ink over the text: drawn on the words, it stays on them – the text does not move for it.
  await page.keyboard.type('Milch und Brot');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Ende der Liste');
  const milk = page.locator('.page-body .page-p', { hasText: 'Milch und Brot' });
  const end = page.locator('.page-body .page-p', { hasText: 'Ende der Liste' });
  // The page made comes in with the switch of views – its words glide a few px into place
  // (~200 ms, longer on a busy machine; no CSS animation to wait for): measured once they have
  // stood still for 250 ms, so only the ink can move them after.
  await milk.evaluate(
    (element) =>
      new Promise<void>((done) => {
        const start = performance.now();
        let last = element.getBoundingClientRect().y;
        let since = start;
        const look = () => {
          const y = element.getBoundingClientRect().y;
          const now = performance.now();
          if (y !== last) [last, since] = [y, now];
          if (now - since >= 250 || now - start > 5000) done();
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
  );
  const at = (await milk.boundingBox())!;
  // „Schreiben“ is the mouse's text tool; it draws once „Stift“ is picked.
  await tools.getByRole('tab', { name: 'Stift' }).click();
  // Drawing, the page is no text field: nothing for the iPad's Scribble or a keyboard to type into.
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'false');
  const drag = async (x: number, y: number, points: [number, number][]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [dx, dy] of points) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  };
  const wave = (high: number) =>
    Array.from({ length: 10 }, (_, n) => [(n + 1) * 20, ((n + 1) % 2) * high] as [number, number]);
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1.5);
  await drag(at.x + 10, at.y + at.height / 2 - 2, wave(4));
  const over = page.locator('.page-ink-anchor .page-ink-stroke');
  await expect(over).toHaveCount(1);
  near((await milk.boundingBox())!.y, at.y);
  const ink = page.locator('.page-ink-anchor svg').first();
  const inkAt = (await ink.boundingBox())!;
  expect(inkAt.y).toBeLessThan(at.y + at.height);
  expect(inkAt.y + inkAt.height).toBeGreaterThan(at.y);
  // Enter at the start of its line: the words go down, their ink with them; ⌫ brings both back.
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'true');
  await milk.click({ position: { x: 2, y: at.height / 2 } });
  // The caret reaches the editor with the browser's selectionchange, a moment later.
  await page.waitForTimeout(100);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  const down = (await milk.boundingBox())!.y - at.y;
  expect(down).toBeGreaterThan(8);
  near((await ink.boundingBox())!.y - inkAt.y, down);
  await page.keyboard.press('Backspace');
  near((await milk.boundingBox())!.y, at.y);
  near((await ink.boundingBox())!.y, inkAt.y);
  await expect(milk).toHaveText('Milch und Brot');
  // Words above joined to them (Entf at the end of the line above): the ink goes along with them.
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('Vor');
  await page.keyboard.press('Delete');
  await expect(milk).toHaveText('VorMilch und Brot');
  const joined = await milk.evaluate((element) => {
    const range = document.createRange();
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
    range.setStart(text, 3);
    range.setEnd(text, 4);
    return range.getBoundingClientRect().left;
  });
  near((await ink.boundingBox())!.y, inkAt.y);
  near((await ink.boundingBox())!.x - inkAt.x, joined - at.x);
  // One step back undoes the join, ink and all.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(milk).toHaveText('Milch und Brot');
  near((await ink.boundingBox())!.y - inkAt.y, (await milk.boundingBox())!.y - at.y);
  near((await ink.boundingBox())!.x, inkAt.x);
  // Typed over a selection that takes the ink's place along: the ink is put back, once.
  const vor = page.locator('.page-body .page-p', { hasText: /^Vor$/ });
  // „Vor“ picked from its end with `keys` – again until the pick holds where the editor's keys read
  // it: the editor's own selection, which a slow machine takes over from the DOM's a moment later.
  const pickVor = async (keys: string) =>
    expect(async () => {
      await vor.click();
      await page.waitForTimeout(100);
      await page.keyboard.press('End');
      await page.keyboard.press(keys);
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              type Picked = { from: number; to: number };
              type Doc = { textBetween(from: number, to: number, between: string): string };
              const root = document.querySelector('.page-body') as HTMLElement & {
                editor: { state: { selection: Picked; doc: Doc } };
              };
              const { selection, doc } = root.editor.state;
              return doc.textBetween(selection.from, selection.to, '\n');
            }),
          { timeout: 2000 },
        )
        .not.toBe('');
    }).toPass();
  await pickVor('Shift+ArrowDown');
  await page.keyboard.type('x');
  await expect(page.locator('.page-body .page-p', { hasText: /^Vorx.*Brot$/ })).toHaveCount(1);
  await expect(over).toHaveCount(1);
  await expect(page.locator('.page-ink-anchor')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(milk).toHaveText('Milch und Brot');
  await expect(page.locator('.page-ink-anchor')).toHaveCount(1);
  near((await ink.boundingBox())!.y - inkAt.y, (await milk.boundingBox())!.y - at.y);
  // Cut takes the ink along (as Figma), paste brings it back – once, not a second time.
  await pickVor('Shift+ArrowDown');
  await page.keyboard.press('ControlOrMeta+x');
  await expect(over).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(milk).toHaveText('Milch und Brot');
  await expect(over).toHaveCount(1);
  await expect(page.locator('.page-ink-anchor')).toHaveCount(1);
  near((await ink.boundingBox())!.y - inkAt.y, (await milk.boundingBox())!.y - at.y);
  // Both undone: as before the cut.
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.page-body .page-p')).toHaveCount(3);
  await expect(vor).toHaveCount(1);
  await expect(over).toHaveCount(1);
  // The line above emptied and gone (Entf): all as it was.
  await pickVor('Shift+Home');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  near((await milk.boundingBox())!.y, at.y);
  near((await ink.boundingBox())!.y, inkAt.y);
  await expect(page.locator('.page-body .page-p')).toHaveCount(2);
  // Joined to a line too full for „Milch“: it wraps to the line below, its ink with it to where it
  // lands. Where the text from the n-th character of „Milch“ on is drawn:
  const glyphs = (element: Element, [at = 0, length = 0]: number[]) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
    const from = text.textContent!.indexOf('Milch') + at;
    const range = document.createRange();
    range.setStart(text, from);
    range.setEnd(text, from + length);
    const { left, top, width } = range.getClientRects()[0]!;
    return { left, top, width };
  };
  const word = (await milk.evaluate(glyphs, [0, 5])).width;
  const m = await milk.evaluate(glyphs, [0, 1]);
  await milk.click({ position: { x: 2, y: at.height / 2 } });
  await page.waitForTimeout(100);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  const first = page.locator('.page-body .page-p').first();
  const full = () =>
    first.evaluate((element, room) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const tail = [...range.getClientRects()].at(-1);
      return tail ? tail.right + room > element.getBoundingClientRect().right : false;
    }, word);
  for (let words = 0; words < 60 && !(await full()); words += 1)
    await page.keyboard.type(words === 0 ? 'Wort' : ' Wort');
  await page.keyboard.press('Delete');
  await expect(first).toContainText('WortMilch und Brot');
  const wrapped = await first.evaluate(glyphs, [0, 1]);
  // Measured once the join is drawn: a moment after it.
  await expect
    .poll(async () => {
      const now = (await ink.boundingBox())!;
      return [now.x - wrapped.left - (inkAt.x - m.left), now.y - wrapped.top - (inkAt.y - m.top)]
        .map((off) => Math.abs(off) < 1.5)
        .join();
    })
    .toBe('true,true');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(milk).toHaveText('Milch und Brot');
  await page.keyboard.press('Shift+Home');
  await page.waitForTimeout(100);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  near((await milk.boundingBox())!.y, at.y);
  near((await ink.boundingBox())!.y, inkAt.y);
  await expect(page.locator('.page-body .page-p')).toHaveCount(2);
  // Someone else on the page too, their caret at the end of the last line.
  const elsewhere = await browser.newContext({
    storageState: await page.context().storageState(),
    locale: 'de-DE',
  });
  const someone: Page = await elsewhere.newPage();
  await someone.goto(page.url().replace(/\?.*$/, ''));
  await expect(someone.locator('.page-body')).toContainText('Ende der Liste');
  await someone.keyboard.press('t');
  // Their caret between two blocks (before the first words, after the ink) takes no line there.
  await expect(page.locator('.page-body > .page-caret')).toHaveCount(1);
  near((await milk.boundingBox())!.y, at.y);
  await shot(page, 'caret-between');
  await someone.locator('.page-body').getByText('Ende der Liste', { exact: true }).click();
  await someone.keyboard.press(LINE_END);
  // Their step, sent once it is typed.
  const step = async (keys: () => Promise<void>) => {
    const sent = someone.waitForResponse((response) => /\/page\/update$/.test(response.url()));
    await keys();
    await sent;
  };
  // A second stroke, lassoed and „Löschen“: gone, the first kept – no keyboard needed.
  const endAt = (await end.boundingBox())!;
  await tools.getByRole('tab', { name: 'Stift' }).click();
  // Someone else's step while the pen is down: read in once it is up – the stroke is kept.
  await page.mouse.move(endAt.x + 10, endAt.y + endAt.height / 2 - 2);
  await page.mouse.down();
  const strokeTo = async (points: [number, number][]) => {
    for (const [dx, dy] of points)
      await page.mouse.move(endAt.x + 10 + dx, endAt.y + endAt.height / 2 - 2 + dy);
  };
  await strokeTo(wave(4).slice(0, 5));
  await step(async () => {
    await someone.keyboard.press('Enter');
    await someone.keyboard.press('Enter');
    await someone.keyboard.type('Von woanders');
  });
  await page.waitForTimeout(1000);
  await strokeTo(wave(4).slice(5));
  await page.mouse.up();
  await expect(body.getByText('Von woanders')).toBeVisible();
  await expect(over).toHaveCount(2);
  await tools.getByRole('tab', { name: 'Lasso' }).click();
  // Nothing to colour until it holds something.
  await expect(tools.getByRole('button', { name: 'Farbe Text' })).toHaveCount(0);
  await drag(endAt.x - 4, endAt.y - 1, [
    [240, 0],
    [240, endAt.height + 2],
    [0, endAt.height + 2],
    [0, 0],
  ]);
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(1);
  await expect(tools.getByRole('button', { name: 'Farbe Text' })).toBeVisible();
  await shot(page, 'ink-lasso');
  // Moved by less than a unit (the page drawn four times as large): nothing moves, nothing goes.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 4000, height: viewport.height });
  await page.waitForTimeout(300);
  const heldAt = (await page.locator('.page-ink-anchor .page-ink-held').boundingBox())!;
  const grab = [heldAt.x + heldAt.width / 2, heldAt.y + heldAt.height / 2] as const;
  await page.mouse.move(grab[0], grab[1]);
  // The hand that drags it: open over what it holds, closed while it is dragged.
  await expect(page.locator('[data-ink-grab="over"]')).toHaveCSS('cursor', 'grab');
  await page.mouse.down();
  await page.mouse.move(grab[0] + 6, grab[1]);
  await expect(page.locator('[data-ink-grab="held"]')).toHaveCSS('cursor', 'grabbing');
  await page.mouse.move(grab[0] + 1.5, grab[1]);
  await page.mouse.up();
  await expect(over).toHaveCount(2);
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(1);
  await page.setViewportSize(viewport);
  await page.waitForTimeout(300);
  await tools.getByRole('button', { name: 'Löschen' }).click();
  await expect(over).toHaveCount(1);
  await expect(page.locator('.page-ink-anchor')).toHaveCount(1);
  // A drawing with room of its own (```ink 360, older pages – none made new) keeps its own pen.
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await end.click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.evaluate(() =>
    (
      document.querySelector('.page-body') as HTMLElement & {
        editor: {
          chain: () => { focus: () => { insertContent: (node: object) => { run: () => boolean } } };
        };
      }
    ).editor
      .chain()
      .focus()
      .insertContent({ type: 'rawBlock', attrs: { text: '```ink 360\n```', raw: 'ink' } })
      .run(),
  );
  const sheet = page.locator('.page-ink-editing svg.page-ink-surface');
  const sheetBox = (await sheet.boundingBox())!;
  await tools.getByRole('tab', { name: 'Stift' }).click();
  await drag(sheetBox.x + 40, sheetBox.y + 40, wave(16));
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  // The eraser where no ink is makes nothing – no stroke, no drawing.
  await tools.getByRole('tab', { name: 'Radierer' }).click();
  await drag(sheetBox.x + 40, sheetBox.y + sheetBox.height + 24, wave(16));
  await expect(page.locator('svg.page-ink-surface')).toHaveCount(2);
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  await expect(over).toHaveCount(1);
  await shot(page, 'ink-eraser');
  // The caret nowhere (the Pencil drew): Tab steps through the tools, ⌘Z and ⇧⌘Z go back and
  // forth, Esc lets go of what the lasso holds, then puts the tool down – „Ansehen“ again.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Tab');
  await inHand('Lasso');
  await page.keyboard.press('Shift+Tab');
  await inHand('Radierer');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  // Someone else's step while the drawing's own pen is down: read in once it is up, the stroke kept.
  await tools.getByRole('tab', { name: 'Stift' }).click();
  await page.mouse.move(sheetBox.x + 40, sheetBox.y + 80);
  await page.mouse.down();
  for (const [dx, dy] of wave(16).slice(0, 5))
    await page.mouse.move(sheetBox.x + 40 + dx, sheetBox.y + 80 + dy);
  await step(async () => {
    await someone.keyboard.press('Enter');
    await someone.keyboard.type('Auch von woanders');
  });
  await page.waitForTimeout(1000);
  for (const [dx, dy] of wave(16).slice(5))
    await page.mouse.move(sheetBox.x + 40 + dx, sheetBox.y + 80 + dy);
  await page.mouse.up();
  await expect(body.getByText('Auch von woanders')).toBeVisible();
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(2);
  await elsewhere.close();
  const lassoMilk = async () => {
    const milkNow = (await milk.boundingBox())!;
    // Round the words and their ink – drawn with the sheet narrower, it is wider now.
    const inkNow = (await over.first().boundingBox())!;
    const wide = Math.max(240, inkNow.x + inkNow.width - milkNow.x + 12);
    await tools.getByRole('tab', { name: 'Lasso' }).click();
    // From just inside the line: its box begins a pixel above the page's scrolling part.
    await drag(milkNow.x - 4, milkNow.y + 2, [
      [wide, 0],
      [wide, milkNow.height - 1],
      [0, milkNow.height - 1],
      [0, 0],
    ]);
    await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(1);
  };
  await lassoMilk();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Escape');
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(0);
  await inHand('Lasso');
  // (Esc closes the diagram's preview beside the page first, then puts the lasso down.)
  await expect(async () => {
    await page.keyboard.press('Escape');
    await inHand('Ansehen');
  }).toPass();
  // Narrow on a computer the side bar stays beside the page (no places' panel, no header – the
  // user, 2026-12-16), the pen in hand.
  await tools.getByRole('tab', { name: 'Stift' }).click();
  await page.setViewportSize({ width: 900, height: viewport.height });
  await expect(page.getByRole('button', { name: 'Seitenleiste einklappen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Orte zeigen' })).toHaveCount(0);
  await inHand('Stift');
  await expect(page.getByRole('heading', { name: 'Milch und Brot' })).toBeVisible();
  await page.setViewportSize(viewport);
  await page.waitForTimeout(300);
  // Held by the lasso as another tool is picked: let go – ⌫ deletes no ink then.
  await lassoMilk();
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Backspace');
  await expect(page.locator('.page-ink .page-ink-stroke')).toHaveCount(2);
  await expect(over).toHaveCount(1);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: 'Notizen', exact: true })
    .click();
  await expect(page).toHaveURL(/\/dateien\/notizen(\?|$)/);
  await page.reload();
  // Both are notes – the page made from one lies beside it –, with the top of their words; the one
  // changed last is open beside the list, to be read.
  const notes = page.getByRole('grid', { name: 'Notizen' });
  await expect(notes.getByRole('row')).toHaveCount(2);
  await expect(notes.getByRole('row').first()).toContainText('Milch und Brot');
  await expect(column.locator('[role=row][data-selected]')).toContainText('Milch und Brot');
  await expect(page.locator('.page-ink .page-ink-stroke')).toHaveCount(2);
  await expect(over).toHaveCount(1);
  // Its width is fixed: no handle to pull it by.
  await expect(page.getByRole('separator', { name: 'Breite der Liste' })).toHaveCount(0);
  await shot(page, 'notes');
  // Which place's are listed is the list's filter, beside its order.
  await column.getByRole('button', { name: 'Nach Bereich filtern' }).click();
  await shot(page, 'notes-filter');
  await page.getByRole('menuitemradio', { name: 'Mein Bereich' }).click();
  await expect(page).toHaveURL(/\/dateien\/notizen\?von=meine$/);
  await expect(notes.getByRole('row')).toHaveCount(2);
  await shot(page, 'notes-filtered');
  await column.getByRole('button', { name: 'Filter: Mein Bereich' }).click();
  await page.getByRole('menuitemradio', { name: 'Alle' }).click();
  await expect(page).toHaveURL(/\/dateien\/notizen$/);
  await expect(column.getByRole('button', { name: 'Nach Bereich filtern' })).toBeVisible();
  // The area over the open note is a choice: another one picked, the note lies there.
  const lies = page.locator('.page-head').getByRole('button', { name: /^Bereich: / });
  for (const name of ['Mein Workspace', 'Mein Bereich']) {
    await lies.click();
    const moved = page.waitForResponse(/\/cloud\/nodes\/move$/);
    // One with Unterbereiche opens them beside it: an item with a sub menu, a click still picks it.
    const areas = page.getByRole('menu', { name: /^Bereich: / });
    await areas
      .getByRole('menuitemradio', { name, exact: true })
      .or(areas.getByRole('menuitem', { name, exact: true }))
      .click();
    await expect(lies).toHaveText(name);
    expect((await (await moved).json()) as unknown).toMatchObject({ skipped: [] });
    await expect(notes.getByRole('row')).toHaveCount(2);
    await expect(page.locator('.page-body')).toContainText('Milch und Brot');
  }
  // „Neue Notiz“ at the list's foot: an empty one, the caret in it – pressed again too.
  for (let press = 0; press < 2; press++) {
    await column.getByRole('row', { name: 'Neue Notiz' }).click();
    await expect(body).toBeFocused();
    await expect(body).toHaveText('');
  }
  await expect(notes.getByRole('row')).toHaveCount(2);
  // A click opens the next one.
  await column.getByRole('row', { name: /^Meine Woche(\.md)?$/ }).click();
  await expect(column.locator('[role=row][data-selected]')).toContainText('Meine Woche');
  await expect(page.locator('.page-body')).toContainText('Milch und Brot');
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await body.getByText('Meine Woche').click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await expect(column.getByRole('row', { name: /^Meine Woche!(\.md)?$/ })).toBeVisible();
  // Its first line no heading any more: still that line – until a heading stands further down.
  await page.keyboard.press('ControlOrMeta+Alt+0');
  await expect(body.locator('h1')).toHaveCount(0);
  await expect(column.getByRole('row', { name: /^Meine Woche!(\.md)?$/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('# Weiter unten');
  await expect(body.locator('h1')).toHaveText('Weiter unten');
  await expect(column.getByRole('row', { name: /^Weiter unten(\.md)?$/ })).toBeVisible();
  // Nothing on it any more: „Neue Notiz“; brought back, its heading's name again – the file's too,
  // not only the row's (`open-note.ts`).
  const fileNamed = (name: string) =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.ok() &&
        (response.request().postDataJSON() as { name?: string } | null)?.name === name,
    );
  const emptied = fileNamed('Neue Notiz.md');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(notes.getByRole('row', { name: /^Neue Notiz(\.md)?$/ })).toBeVisible();
  await emptied;
  const back = fileNamed('Weiter unten.md');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(column.getByRole('row', { name: /^Weiter unten(\.md)?$/ })).toBeVisible();
  await back;
  // Reloaded right after the last key: it is called by its line all the same.
  await body.getByText('Weiter unten').click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await page.reload();
  await expect(notes.getByRole('row', { name: /^Weiter unten!(\.md)?$/ })).toBeVisible();
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await body.getByText('Weiter unten!').click();
  await page.keyboard.press('End');
  // The file has that name before it changes back: else there is nothing to rename.
  await expect
    .poll(async () =>
      (await page.request.get(`/api/workspaces/${workspace!.id}/cloud/nodes?scope=notes`)).text(),
    )
    .toContain('"Weiter unten!.md"');
  const again = fileNamed('Weiter unten.md');
  await page.keyboard.press('Backspace');
  await again;
  // Renamed in the list (the menu gives the field the keys): it keeps that name,
  // whatever is written on it.
  await column.getByRole('row', { name: /^Weiter unten(\.md)?$/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Umbenennen/ }).click();
  await expect(column.getByRole('textbox', { name: 'Name der Datei' })).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Woche 52');
  await page.keyboard.press('Enter');
  const renamed = column.getByRole('row', { name: /^Woche 52(\.md)?$/ });
  await expect(renamed).toBeVisible();
  await body.getByText('Weiter unten').click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await page.waitForTimeout(1500);
  await expect(renamed).toBeVisible();
  // Written into the file with its colour, read back from it.
  await expect(body.locator('[data-text-color="red"] [data-highlight="yellow"]')).toHaveText(
    'blau',
  );
  await shot(page, 'notes-color');
  // Who may only read: the page as it reads – nothing typable, no tools, T takes nothing.
  await page.route(/\/api\/documents\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { document: { permissions: { canEdit: boolean } } };
    json.document.permissions.canEdit = false;
    await route.fulfill({ response, json });
  });
  await page.reload();
  await expect(renamed).toBeVisible();
  await expect(page.locator('.page-body')).toContainText('Milch und Brot');
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'false');
  await expect(tools).toHaveCount(0);
  await page.keyboard.press('t');
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'false');

  // On a phone (the user, 2026-12-26): the text as large as the app's own, columns one under the
  // other; undoing in the dock; a finger moves the block its caret is in by the grip at the right;
  // the bar over picked words is seen whole.
  const phoneFile = await upload(
    'Handy.md',
    'Eins\n\nZwei\n\nDrei\n\n<!-- columns -->\n\nLinks\n\n<!-- column -->\n\nRechts\n\n<!-- /columns -->\n',
  );
  const pocket = await browser.newContext({
    storageState: await page.context().storageState(),
    locale: 'de-DE',
    viewport: { width: 393, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await pocket.newPage();
  await phone.goto(`/w/${workspace!.id}/dateien/seite/${phoneFile}`);
  const text = phone.locator('.page-body');
  await expect(text).toContainText('Rechts');
  const boxOf = async (words: string) => (await text.getByText(words).boundingBox())!;
  expect((await boxOf('Eins')).height).toBeGreaterThan(24);
  expect((await boxOf('Rechts')).y).toBeGreaterThan((await boxOf('Links')).y + 20);
  await phone.getByRole('tab', { name: 'Schreiben', exact: true }).tap();
  await text.getByText('Drei').tap();
  const threeAt = await boxOf('Drei');
  const grip = phone.getByRole('button', { name: 'Block verschieben' });
  await expect
    .poll(async () => Math.abs(((await grip.boundingBox())?.y ?? 0) - threeAt.y))
    .toBeLessThan(12);
  const gripAt = (await grip.boundingBox())!;
  const finger = await pocket.newCDPSession(phone);
  const x = gripAt.x + gripAt.width / 2;
  const from = gripAt.y + gripAt.height / 2;
  const to = (await boxOf('Eins')).y + 2;
  await finger.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: from }],
  });
  for (let part = 1; part <= 5; part++)
    await finger.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: from + ((to - from) * part) / 5 }],
    });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(text.locator('> *').first()).toHaveText('Drei');
  await phone
    .getByRole('group', { name: 'Aktionen' })
    .getByRole('button', { name: 'Rückgängig' })
    .tap();
  await expect(text.locator('> *').first()).toHaveText('Eins');
  await text.getByText('Zwei').dblclick();
  const words = phone.getByRole('toolbar', { name: 'Text formatieren' });
  await expect(words.getByRole('button', { name: 'Fett' })).toBeInViewport({ ratio: 1 });
  await expect(words.getByRole('button', { name: 'Überschrift' })).toBeInViewport({ ratio: 1 });
  await shot(phone, 'page-phone');
  // „Notizen“ there (the user, 2026-12-27): its search, „Neu“ and filter in the dock, no row of the column's.
  await phone.goto(`/w/${workspace!.id}/dateien/notizen`);
  const dock = phone.getByRole('group', { name: 'Aktionen' });
  await expect(dock.getByRole('button', { name: 'Nach Bereich filtern' })).toBeVisible();
  await expect(phone.getByRole('row', { name: 'Neue Notiz', exact: true })).toHaveCount(0);
  const listed = phone.getByRole('grid', { name: 'Notizen' }).getByRole('row');
  await expect(listed.first()).toBeVisible();
  await phone.getByRole('searchbox', { name: 'Notizen durchsuchen' }).fill('gibt es nicht');
  await expect(phone.getByText('Keine Treffer')).toBeVisible();
  await phone.getByRole('button', { name: 'Suche leeren' }).tap();
  await expect(listed.first()).toBeVisible();
  await phone.getByRole('heading', { name: 'Notizen' }).tap();
  // A new one, and back to the list by the dock's button.
  await dock.getByRole('button', { name: 'Neue Notiz' }).tap();
  await expect(phone.locator('.page-body')).toHaveAttribute('contenteditable', 'true');
  await phone.getByRole('link', { name: 'Zurück' }).tap();
  await expect(listed.first()).toBeVisible();
  await pocket.close();
  // An area's tab „Notizen“ (the user, 2026-12-28): its notes alone, apart from its pages; „[[“ links
  // what is there – here the area's own page from a note, which the link then opens.
  await page.unroute(/\/api\/documents\/[^/?]+$/);
  const { areas } = (await (
    await page.request.get(`/api/workspaces/${workspace!.id}/cloud`)
  ).json()) as { areas: { id: string; root: boolean }[] };
  const areaAt = `/w/${workspace!.id}/dateien/bereich/${areas.find((each) => each.root)!.id}`;
  await page.goto(`${areaAt}/notizen`);
  await expect(page.getByRole('tab', { name: 'Notizen', exact: true }).first()).toBeVisible();
  await page.getByRole('row', { name: 'Neue Notiz' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type('Messe [[mein work');
  await page
    .getByRole('listbox', { name: 'Seiten und Notizen' })
    .getByRole('option', { name: 'Mein Workspace', exact: true })
    .click();
  // Called by its line, the link's words with it.
  await expect(page.locator('.page-head h1')).toHaveText('Messe Mein Workspace');
  await body.locator('.page-link-chip').click();
  await expect(page).toHaveURL(new RegExp(`${areaAt}/seite$`));
  // A note of an area is reached on two ways, and what opens from it stays on the one taken (the
  // user, 2026-12-28): among „Notizen“ a page made from it opens there …
  await page.goto(`/w/${workspace!.id}/dateien/notizen`);
  const path = page.getByRole('navigation', { name: 'Pfad' });
  await expect(body).toContainText('Messe');
  await tools.getByRole('tab', { name: 'Schreiben', exact: true }).click();
  await body.locator('> *').last().click();
  await page.keyboard.press(LINE_END);
  await page.keyboard.press('Enter');
  await page.keyboard.type('/Seite');
  await page.keyboard.press('Enter');
  // Typed on at once, the new page not there yet: it is the new one's, every letter.
  await page.keyboard.type('Standplan');
  await expect(page).toHaveURL(/\/dateien\/notizen\/[^/?]+\?neu/);
  await expect(path).not.toContainText('Mein Workspace');
  // … in the same area as the note it was made from, wearing its picture until it has its own.
  await expect(page.locator('.page-head h1')).toHaveText('Mein Workspace');
  await expect(body).toHaveText('Standplan');
  await expect(body).toBeFocused();
  await expect(notes.getByRole('row', { name: /Standplan/ })).toBeVisible();
  await notes.getByRole('row', { name: /Standplan/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Bild', exact: true }).click();
  const setTo = page.waitForResponse((response) => /\/cover$/.test(response.url()));
  await page.getByRole('menuitem', { name: 'Zeppelin' }).click();
  expect((await setTo).status()).toBe(200);
  await shot(page, 'note-own-picture');
  // … and from the area's tab the same link opens in that tab.
  await page.goto(`${areaAt}/notizen`);
  await notes.getByRole('row', { name: /Messe/ }).dblclick();
  await expect(page).toHaveURL(new RegExp(`${areaAt}/notizen/[^/?]+$`));
  const link = body.locator('.page-link-chip', { hasText: 'Standplan' });
  await shot(page, 'area-note');
  // Shown as a widget it wears that picture; two kinds, no large one.
  await link.click({ button: 'right' });
  await expect(page.getByRole('menuitemradio', { name: /Widget$/ })).toHaveText([
    'Widget',
    'Breites Widget',
  ]);
  await page.getByRole('menuitemradio', { name: 'Widget', exact: true }).click();
  await expect(body.locator('.page-card img').first()).toBeAttached();
  await shot(page, 'note-widget');
  await body.locator('.page-card').dblclick();
  await expect(page).toHaveURL(new RegExp(`${areaAt}/notizen/[^/?]+$`));
  await expect(body).toContainText('Standplan');
  await expect(path).toContainText('Mein Workspace');
  await shot(page, 'area-note-own-picture');
});
