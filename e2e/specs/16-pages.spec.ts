import type { Page } from '@playwright/test';
import { expect, shot, test } from '../support';

// Leaving a diagram's editor sends its last save as the page goes (a fetch the browser may cut).
test.use({ allowConsoleErrors: [/ERR_NETWORK_IO_SUSPENDED/] });

// To the end of the line: ⌘→ on a Mac, End elsewhere (CI runs on Linux, where ⌘→ does nothing).
const LINE_END = process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End';

test('a page opens in Ansehen, Schreiben writes back only what changed; areas open on their Startseite, one’s own are Notizen', async ({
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
  const seeded = (await (
    await page.request.post('/api/diagrams', {
      data: {
        workspaceId: workspace!.id,
        title: 'Ablauf',
        diagram: {
          format: 'slider-diagram',
          version: 1,
          nodes: [
            { id: 'ask', shape: 'rounded', x: 0, y: 0, width: 160, height: 56, text: 'Anfrage' },
            { id: 'offer', shape: 'pill', x: 260, y: 0, width: 160, height: 56, text: 'Angebot' },
          ],
          edges: [{ id: 'e1', from: 'ask', to: 'offer', label: 'passt' }],
        },
      },
    })
  ).json()) as { id: string };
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
    if (/\/api\/documents\/[^/]+\/(edits|page\/update)$/.test(request.url()))
      edits.push(request.url());
    if (/\/cloud\/files\?/.test(request.url())) made.push(request.url());
  });
  type Opened = {
    content: { seq: number; blocks: { id: string; runs?: { text: string }[] }[] };
  };
  const opened = async (pageId = id) =>
    (await (await page.request.get(`/api/documents/${pageId}`)).json()) as Opened;
  const seqAtStart = (await opened()).content.seq;

  await page.goto(`/w/${workspace!.id}/dateien/seite/${id}`);
  const body = page.locator('.page-body');
  await expect(body).toContainText('Willkommen im Team');
  // It opens to be read – „Ansehen“ in hand, top left in the row under the title; no „Bearbeiten“,
  // no „Fertig“, no caret, nothing typable.
  const tools = page.getByRole('toolbar', { name: 'Werkzeuge (Tab wechselt)' });
  const inHand = (name: string) =>
    expect(tools.getByRole('radio', { name, exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 1000 },
    );
  await inHand('Ansehen');
  await expect(body).toHaveAttribute('contenteditable', 'false');
  await expect(body).not.toBeFocused();
  await expect(page.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveCount(0);
  // A flowchart in a ```mermaid block is drawn in the page.
  await expect(page.getByRole('img', { name: 'Diagramm' })).toContainText('Passt?');
  // A diagram from Cloud, its link alone on a line, drawn where it stands.
  const embeds = page.locator('.page-diagram-embed');
  await expect(embeds.first()).toContainText('Angebot');
  await shot(page, 'page-read');
  // Its own search in the row under the title: each word's places marked, the one one is on
  // stronger; ↵ / ⇧↵ step, Esc clears.
  const find = page.getByRole('searchbox', { name: 'Seite durchsuchen' });
  const toolsAt = (await tools.boundingBox())!;
  expect(toolsAt.x).toBeLessThan((await find.boundingBox())!.x);
  // The first line right under the row, as a list under its row – no room of its own above it.
  const firstLine = (await body.locator('> *').first().boundingBox())!;
  expect(firstLine.y - (toolsAt.y + toolsAt.height)).toBeGreaterThan(8);
  expect(firstLine.y - (toolsAt.y + toolsAt.height)).toBeLessThan(32);
  const findRow = page.locator('search', { has: find });
  const marked = (name: string) => page.evaluate((key) => CSS.highlights.get(key)?.size ?? 0, name);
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
  // The outline stands at the page's side, only where the sheet leaves room for it – none in the
  // row, none at all in a window this narrow.
  const outline = page.getByRole('navigation', { name: 'Gliederung' });
  await expect(page.getByRole('radiogroup', { name: 'Gliederung' })).toHaveCount(0);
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
  // No AI bar on a page (for now).
  await expect(page.getByRole('region', { name: 'Agent' })).toHaveCount(0);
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
  await tools.getByRole('radio', { name: 'Schreiben', exact: true }).click();
  await page.locator('.page-diagram').click();
  await expect(page.getByRole('button', { name: 'In Diagramm umwandeln' })).toBeVisible();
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
  // The sheet moves to the middle as the window widens, the outline after it.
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
  await expect(body.getByText('Ende – ergänzt gemeinsam', { exact: true })).toBeVisible({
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

  // In „Ansehen“ a click on the diagram opens it in its editor; closing it comes back.
  await embeds.first().click();
  await expect(page).toHaveURL(new RegExp(`/diagramm/${seeded.id}`));
  await page.getByRole('button', { name: 'Diagramm schließen' }).click();
  await expect(page).toHaveURL(new RegExp(`/seite/${id}`));
  // „Schreiben“: the Mermaid flowchart turns into a diagram of its own; „/Diagramm“ makes a new
  // one under the line and opens it to be drawn.
  await tools.getByRole('radio', { name: 'Schreiben', exact: true }).click();
  await page.locator('.page-diagram').click();
  await page.getByRole('button', { name: 'In Diagramm umwandeln' }).click();
  await expect(embeds).toHaveCount(2);
  await expect(page.locator('.page-diagram')).toHaveCount(0);
  await body.getByText('Neuer Abschnitt', { exact: true }).click();
  await page.keyboard.press(LINE_END);
  await page.keyboard.press('Enter');
  await page.keyboard.type('/diagramm');
  await expect(page.getByRole('option', { name: 'Diagramm' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/diagramm\//);
  await expect(page.getByText('Wähle unten eine Form')).toBeVisible();

  // The editor: a box drawn with its tool, the next pulled out of its port, the AI asked – its
  // change one step to undo. Saved as it is drawn.
  const drawnId = new URL(page.url()).pathname.split('/').at(-1)!;
  type Drawn = { diagram: { nodes: { id: string; text: string }[]; edges: unknown[] } };
  const drawing = async () =>
    ((await (await page.request.get(`/api/diagrams/${drawnId}`)).json()) as Drawn).diagram;
  await page.keyboard.press('r');
  await page.mouse.move(420, 320);
  await page.mouse.down();
  await page.mouse.move(600, 400, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.type('Gezeichnet');
  await page.keyboard.press('Escape');
  const box = page.locator('.react-flow__node').filter({ hasText: 'Gezeichnet' });
  await box.hover();
  const port = (await box.locator('.dg-port[data-side="right"]').boundingBox())!;
  await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2);
  await page.mouse.down();
  await page.mouse.move(port.x + 220, port.y + 10, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type('Neue Box');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => {
      const now = await drawing();
      return [now.nodes.map((each) => each.text).sort(), now.edges.length];
    })
    .toEqual([['Gezeichnet', 'Neue Box'], 1]);
  await page.route(/\/api\/diagrams\/[^/]+\/ask$/, (route) =>
    route.fulfill({
      json: {
        changes: [{ type: 'add_box', id: 'archiv', text: 'Archiv', shape: 'cylinder' }],
        tidy: false,
        note: 'Archiv ergänzt.',
      },
    }),
  );
  await page.getByRole('button', { name: 'Mit KI ändern' }).click();
  await page.getByRole('textbox', { name: 'Was soll sich ändern?' }).fill('Ein Archiv dazu');
  await page.keyboard.press('Enter');
  await expect(page.locator('.react-flow__node').filter({ hasText: 'Archiv' })).toBeVisible();
  await expect
    .poll(async () => (await drawing()).nodes.some((each) => each.id === 'archiv'))
    .toBe(true);
  await shot(page, 'diagram-editor');
  await page.keyboard.press('Escape');
  await page.locator('.react-flow__pane').click({ position: { x: 900, y: 120 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await drawing()).nodes.some((each) => each.id === 'archiv'))
    .toBe(false);
  // Closed, the page shows it as drawn, under the line it was made on.
  await page.getByRole('button', { name: 'Diagramm schließen' }).click();
  await expect(page).toHaveURL(new RegExp(`/seite/${id}`));
  await expect(embeds).toHaveCount(3);
  await expect(embeds.filter({ hasText: 'Gezeichnet' })).toBeVisible();
  await shot(page, 'page-diagrams');
  const withDiagrams = await lines();
  expect(withDiagrams.filter((line) => line.endsWith('.diagram]]'))).toHaveLength(3);
  expect(withDiagrams.findIndex((line) => line.includes(`[[file:${drawnId}|`))).toBeGreaterThan(
    withDiagrams.indexOf('# Neuer Abschnitt'),
  );
  await page.reload();
  // A page named in the text leads to it, read first.
  await body.getByRole('link', { name: 'Protokolle', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/seite/${sub}$`));
  await expect(page.locator('.page-body')).toContainText('Alles von den Treffen.');
  // In place, as every link in the app – not in a new tab as well (Lexical's ClickableLinkPlugin).
  expect(page.context().pages()).toHaveLength(1);
  await shot(page, 'page-reloaded');

  // An area opens on its Startseite; before there is one it is empty – nothing filled in, and
  // nothing made by looking at it or clicking into it.
  await page.goto(`/w/${workspace!.id}/dateien/meine`);
  await page.getByRole('navigation').getByRole('link', { name: 'Mein Workspace' }).first().click();
  await expect(page.getByRole('link', { name: 'Dateien', exact: true }).last()).toBeVisible();
  await expect(page.locator('.page-frame .page-body')).toHaveText('');
  // Nothing to read yet: „Schreiben“ in hand; its one empty line not picked.
  await inHand('Schreiben');
  await shot(page, 'area-home-empty');
  await body.click();
  await expect(page.locator('.page-picked')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(made).toHaveLength(0);
  // Its ⋯ has the „Hintergrundbild“ already (picking one makes it), nothing of a file – opening
  // it makes nothing.
  await page.getByRole('button', { name: 'Aktionen für „Seite“' }).click();
  await expect(page.getByRole('menuitem', { name: 'Hintergrundbild hochladen …' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Herunterladen' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(made).toHaveLength(0);
  await body.click();
  // Typed into: that makes it, with what was typed – the caret stays where it was.
  await page.keyboard.type('Willkommen im Bereich');
  await expect(page.getByRole('button', { name: 'Aktionen für „Startseite“' })).toBeVisible();
  await expect(body).toHaveText('Willkommen im Bereich');
  // What is typed goes to the page's live document at once (the server writes the file from it);
  // Esc lets go of the caret – „Ansehen“ again.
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
  // The place's own page: downloaded, emptied – never deleted.
  await page.getByRole('button', { name: 'Aktionen für „Startseite“' }).click();
  await expect(page.getByRole('menuitem', { name: 'Herunterladen' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Löschen' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await shot(page, 'area-home-written');

  // „Dateien“: the area's files – its Startseite is no file among them, it is the area's page.
  // The views' labels are all of one size, each as wide as bold: a switch moves none of them.
  const labels = () =>
    page.locator('h1 [data-label]').evaluateAll((all) => {
      const first = all[0]!.getBoundingClientRect().left;
      return all.map((each) => {
        const box = each.getBoundingClientRect();
        return `${Math.round(box.left - first)}+${Math.round(box.width)}`;
      });
    });
  const standing = await labels();
  // What the other view brings comes in piece by piece – never as a wrapper round glass: fading,
  // it kept the glass from blurring (the field and pills over a cover came sharp, blurred later).
  const fadedRoundGlass = await page.evaluate(async () => {
    const glass = '.glass, .glass-control, .glass-elevated, .glass-panel, .glass-floating';
    [...document.querySelectorAll<HTMLElement>('h1 a[data-label]')]
      .find((link) => link.dataset.label === 'Dateien')!
      .click();
    const found = new Set<string>();
    for (let frame = 0; frame < 30; frame += 1) {
      await new Promise(requestAnimationFrame);
      for (const animation of document.getAnimations()) {
        // The view transition's pictures are the root's (pseudo-elements): not the page's own.
        const effect = animation.effect as KeyframeEffect | null;
        const target = effect?.pseudoElement ? null : effect?.target;
        if (target instanceof HTMLElement && !target.matches(glass) && target.querySelector(glass))
          found.add(target.className);
      }
    }
    return [...found];
  });
  expect(fadedRoundGlass).toEqual([]);
  await expect(page).toHaveURL(/\/bereich\/[^/]+\/dateien$/);
  await expect(page.getByText('Startseite', { exact: true })).toHaveCount(0);
  expect(await labels()).toEqual(standing);
  await shot(page, 'area-files');
  // „Neu“ › „Neues Diagramm“ makes one here and opens it; closed, it lies among the files.
  await page.getByRole('button', { name: 'Neu', exact: true }).first().click();
  await page.getByRole('button', { name: 'Neues Diagramm' }).click();
  await expect(page).toHaveURL(/\/diagramm\//);
  await expect(page.getByText('Wähle unten eine Form')).toBeVisible();
  await page.getByRole('button', { name: 'Diagramm schließen' }).click();
  await expect(page).toHaveURL(/\/bereich\/[^/]+\/dateien(\?|$)/);
  await page.getByText('Neues Diagramm', { exact: true }).dblclick();
  await expect(page).toHaveURL(/\/diagramm\//);
  await page.getByRole('button', { name: 'Diagramm schließen' }).click();
  await expect(page).toHaveURL(/\/bereich\/[^/]+\/dateien(\?|$)/);

  // „Notizen“: one's own pages, quickly written – the field over them makes one (its first line
  // the title) and opens it to write on; „/Seite“ makes a page from it, linked where it was typed.
  await page.getByRole('link', { name: 'Notizen', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/notizen(\?|$)/);
  await expect(page.getByRole('heading', { name: 'Noch keine Notiz' })).toBeVisible();
  await shot(page, 'notes-empty');
  await page.getByRole('form', { name: 'Neue Notiz' }).getByRole('combobox').fill('Meine Woche');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/notizen\/[^/?]+\?neu/);
  await expect(page.getByRole('button', { name: 'Aktionen für „Meine Woche“' })).toBeVisible();
  await inHand('Schreiben');
  await expect(body).toBeFocused();
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Blöcke' })).toBeVisible();
  await page.keyboard.type('Seite');
  await expect(page.getByRole('option').first()).toHaveText('Seite');
  await page.keyboard.press('Enter');
  // The page made opens to be named and written („Schreiben“ in hand); the note kept its
  // link, named as it is now.
  await expect(page).toHaveURL(/\/notizen\/[^/?]+\?neu/);
  await inHand('Schreiben');
  await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveValue('Neue Seite');
  await page.getByRole('textbox', { name: 'Titel' }).fill('Einkauf');
  await page.getByRole('textbox', { name: 'Titel' }).press('Enter');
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
  await tools.getByRole('radio', { name: 'Stift' }).click();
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
  await tools.getByRole('radio', { name: 'Schreiben', exact: true }).click();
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
  // A second stroke, lassoed and „Löschen“: gone, the first kept – no keyboard needed.
  const endAt = (await end.boundingBox())!;
  await tools.getByRole('radio', { name: 'Stift' }).click();
  // Someone else's step while the pen is down: read in once it is up – the stroke is kept.
  const pageId = /\/(?:seite|notizen)\/([^/?]+)/.exec(page.url())![1]!;
  const blocks = (await opened(pageId)).content.blocks;
  await page.mouse.move(endAt.x + 10, endAt.y + endAt.height / 2 - 2);
  await page.mouse.down();
  const strokeTo = async (points: [number, number][]) => {
    for (const [dx, dy] of points)
      await page.mouse.move(endAt.x + 10 + dx, endAt.y + endAt.height / 2 - 2 + dy);
  };
  await strokeTo(wave(4).slice(0, 5));
  const plainLine = (text: string) => ({ kind: 'text', runs: text ? [{ text }] : [] });
  const remote = await page.request.post(`/api/documents/${pageId}/edits`, {
    data: {
      operations: [
        {
          type: 'insertParagraph',
          id: 'premote1',
          afterId: blocks.at(-1)!.id,
          paragraph: plainLine(''),
        },
        {
          type: 'insertParagraph',
          id: 'premote2',
          afterId: 'premote1',
          paragraph: plainLine('Von woanders'),
        },
      ],
      clientEditId: crypto.randomUUID(),
    },
  });
  expect(remote.ok()).toBe(true);
  await page.waitForTimeout(1000);
  await strokeTo(wave(4).slice(5));
  await page.mouse.up();
  await expect(body.getByText('Von woanders')).toBeVisible();
  await expect(over).toHaveCount(2);
  await tools.getByRole('radio', { name: 'Lasso' }).click();
  await drag(endAt.x - 4, endAt.y - 1, [
    [240, 0],
    [240, endAt.height + 2],
    [0, endAt.height + 2],
    [0, 0],
  ]);
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(1);
  await shot(page, 'ink-lasso');
  // Moved by less than a unit (the page drawn four times as large): nothing moves, nothing goes.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 4000, height: viewport.height });
  await page.waitForTimeout(300);
  const heldAt = (await page.locator('.page-ink-anchor .page-ink-held').boundingBox())!;
  const grab = [heldAt.x + heldAt.width / 2, heldAt.y + heldAt.height / 2] as const;
  await page.mouse.move(grab[0], grab[1]);
  await page.mouse.down();
  await page.mouse.move(grab[0] + 6, grab[1]);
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
  await tools.getByRole('radio', { name: 'Stift' }).click();
  await drag(sheetBox.x + 40, sheetBox.y + 40, wave(16));
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  // The eraser where no ink is makes nothing – no stroke, no drawing.
  await tools.getByRole('radio', { name: 'Radierer' }).click();
  await drag(sheetBox.x + 40, sheetBox.y + sheetBox.height + 24, wave(16));
  await expect(page.locator('svg.page-ink-surface')).toHaveCount(2);
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  await expect(over).toHaveCount(1);
  await shot(page, 'ink-eraser');
  // The caret nowhere (the Pencil drew): Tab steps through the tools, ⌘Z and ⇧⌘Z go back and
  // forth, Esc lets go of what the lasso holds, then puts the tool down – „Ansehen“ again.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Tab');
  await expect(tools.getByRole('radio', { name: 'Lasso' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+Tab');
  await expect(tools.getByRole('radio', { name: 'Radierer' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('ControlOrMeta+z');
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(1);
  // Someone else's step while the drawing's own pen is down: read in once it is up, the stroke kept.
  await tools.getByRole('radio', { name: 'Stift' }).click();
  const lastBlock = (await opened(pageId)).content.blocks.at(-1)!;
  await page.mouse.move(sheetBox.x + 40, sheetBox.y + 80);
  await page.mouse.down();
  for (const [dx, dy] of wave(16).slice(0, 5))
    await page.mouse.move(sheetBox.x + 40 + dx, sheetBox.y + 80 + dy);
  const remoteInBox = await page.request.post(`/api/documents/${pageId}/edits`, {
    data: {
      operations: [
        {
          type: 'insertParagraph',
          id: 'premote3',
          afterId: lastBlock.id,
          paragraph: plainLine('Auch von woanders'),
        },
      ],
      clientEditId: crypto.randomUUID(),
    },
  });
  expect(remoteInBox.ok()).toBe(true);
  await page.waitForTimeout(1000);
  for (const [dx, dy] of wave(16).slice(5))
    await page.mouse.move(sheetBox.x + 40 + dx, sheetBox.y + 80 + dy);
  await page.mouse.up();
  await expect(body.getByText('Auch von woanders')).toBeVisible();
  await expect(sheet.locator('.page-ink-stroke')).toHaveCount(2);
  const lassoMilk = async () => {
    const milkNow = (await milk.boundingBox())!;
    // Round the words and their ink – drawn with the sheet narrower, it is wider now.
    const inkNow = (await over.first().boundingBox())!;
    const wide = Math.max(240, inkNow.x + inkNow.width - milkNow.x + 12);
    await tools.getByRole('radio', { name: 'Lasso' }).click();
    await drag(milkNow.x - 4, milkNow.y - 1, [
      [wide, 0],
      [wide, milkNow.height + 2],
      [0, milkNow.height + 2],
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
  await tools.getByRole('radio', { name: 'Stift' }).click();
  await page.setViewportSize({ width: 900, height: viewport.height });
  await expect(page.getByRole('button', { name: 'Seitenleiste einklappen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Orte zeigen' })).toHaveCount(0);
  await inHand('Stift');
  await page.setViewportSize(viewport);
  await page.waitForTimeout(300);
  // Held by the lasso as another tool is picked: let go – ⌫ deletes no ink then.
  await lassoMilk();
  await tools.getByRole('radio', { name: 'Schreiben', exact: true }).click();
  await expect(page.locator('.page-ink-anchor .page-ink-held')).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Backspace');
  await expect(page.locator('.page-ink .page-ink-stroke')).toHaveCount(2);
  await expect(over).toHaveCount(1);
  await page
    .getByRole('navigation', { name: 'Pfad' })
    .getByRole('link', { name: 'Notizen' })
    .click();
  await expect(page).toHaveURL(/\/dateien\/notizen(\?|$)/);
  await page.reload();
  // Both are notes – the page made from one lies beside it –, as tiles with the top of their words.
  const notes = page.getByRole('list', { name: 'Dateien' });
  await expect(notes.getByRole('listitem')).toHaveCount(2);
  await expect(notes.getByRole('listitem').first()).toContainText('Milch und Brot');
  await shot(page, 'notes');
  // A click opens one (its details by a right click); the notes stay at its left as they stood –
  // the field and the same tiles, one wide – and a click there goes to the next.
  const fieldAt = (await page.getByRole('form', { name: 'Neue Notiz' }).boundingBox())!;
  const tileAt = (await notes.getByRole('listitem').first().boundingBox())!;
  await notes.getByRole('link', { name: /^Einkauf(\.md)?$/ }).click();
  await expect(page).toHaveURL(/\/notizen\/[^/?]+$/);
  await expect(page.locator('.page-ink .page-ink-stroke')).toHaveCount(2);
  await expect(over).toHaveCount(1);
  const column = page.getByRole('complementary', { name: 'Notizen' });
  await expect(column.locator('[data-selected]')).toContainText('Einkauf');
  await expect(async () => {
    const field = (await column.getByRole('form', { name: 'Neue Notiz' }).boundingBox())!;
    const tile = (await column.getByRole('listitem').first().boundingBox())!;
    for (const [a, b] of [
      [field.x, fieldAt.x],
      [field.y, fieldAt.y],
      [field.height, fieldAt.height],
      [tile.x, tileAt.x],
      [tile.y, tileAt.y],
      [tile.width, tileAt.width],
      [tile.height, tileAt.height],
    ] as const) {
      near(a, b);
    }
  }).toPass();
  await shot(page, 'note-open');
  await column.getByRole('link', { name: /^Meine Woche(\.md)?$/ }).click();
  await expect(column.locator('[data-selected]')).toContainText('Meine Woche');
  await expect(page.locator('.page-body')).toContainText('Einkauf');
  // Who may only read: the page as it reads – nothing typable, no tools, T takes nothing.
  await page.route(/\/api\/documents\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { document: { permissions: { canEdit: boolean } } };
    json.document.permissions.canEdit = false;
    await route.fulfill({ response, json });
  });
  await page.reload();
  await expect(page.locator('.page-body')).toContainText('Einkauf');
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'false');
  await expect(tools).toHaveCount(0);
  await page.keyboard.press('t');
  await expect(page.locator('.page-body')).toHaveAttribute('contenteditable', 'false');
});
