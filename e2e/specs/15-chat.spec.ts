import type { Locator } from '@playwright/test';
import { expect, test } from '../support';

// One long way through the messages: 40 s on a quick CI machine, over 60 s on a slow one – and a
// retry finds the first run's messages, so it can't pass.
test.describe.configure({ timeout: 120_000 });

test('Messages: a message is formatted, answered with its quote, found from the header’s search, a message is planned for later, files are dropped on it, the conversation takes a topic, an area has its views as tabs, „Bereiche“ and „Team“ open where one was last, and an agent opens its chat beside the list in Cloud', async ({
  page,
}) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const home = (await (await page.request.get(`/api/workspaces/${workspace!.id}/chat`)).json()) as {
    areas: { id: string; root: boolean; channels: { id: string; name: string }[] }[];
  };
  const root = home.areas.find((area) => area.root)!;
  const chat = root.channels[0]!;

  await page.goto(`/w/${workspace!.id}/dateien/bereich/${root.id}/chat`);
  // The field shows the formatting as it is typed (`RichField`); Markdown put in goes out as it is.
  const field = page.getByRole('combobox', { name: 'Nachricht' });
  // By the keys, as a person does: `fill('')` deletes before the editor has seen its selection – on a
  // slow machine the words stayed. Not by ⌫: in Chrome on a Mac Lexical drops what is put in without
  // a key (`fill`) in the same moment after ⌘A – every key but ⌫ ends that.
  const empty = async () => {
    await field.press('ControlOrMeta+a');
    await field.press('Delete');
  };
  await expect(field).toHaveAttribute('aria-placeholder', `Nachricht an ${chat.name}`);
  await field.fill('Aufbau **Montag** um `8 Uhr`\n- Banner\n- Kabel');
  await field.press('Enter');
  const sent = page.locator('[data-message]').last();
  await expect(sent.locator('strong')).toHaveText('Montag');
  await expect(sent.locator('code')).toHaveText('8 Uhr');
  await expect(sent.locator('li')).toHaveText(['Banner', 'Kabel']);

  // „Antworten“: the quote above the field, then above the answer – it survives a reload.
  // Its menu by a right click, beside it in its row too: nothing else stands by a message.
  const [box, log] = [await sent.boundingBox(), await page.getByRole('log').boundingBox()];
  await page.mouse.click(log!.x + 20, box!.y + box!.height / 2, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Antworten', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Nicht antworten' })).toBeVisible();
  // Typed Markdown turns into its formatting at once; ⌘B formats too.
  await field.pressSequentially('Ich bringe die **Kabel** ');
  await expect(field.locator('strong, .font-semibold')).toHaveText('Kabel');
  await field.press('ControlOrMeta+b');
  await field.pressSequentially('mit');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: 'Nicht antworten' })).toBeHidden();
  await page.reload();
  const answer = page.locator('[data-message]').last();
  await expect(answer).toContainText('Ich bringe die Kabel mit');
  await expect(answer.locator('strong')).toHaveText(['Kabel', 'mit']);
  await expect(answer).toContainText('Aufbau');
  // The field's tools come and go over it in a room of their own: nothing in the chat moves.
  const fieldTools = page.getByRole('toolbar', { name: 'Werkzeuge', includeHidden: true });
  const where = async () => [await answer.boundingBox(), await field.boundingBox()];
  await field.focus();
  await expect(fieldTools.locator('xpath=ancestor::*[@inert]')).toHaveCount(0);
  const withTools = await where();
  // The emoji stands at the field's start, the format bar after it; „+“ left of the field. A link's address set
  // there does not send the message.
  const formats = page.getByRole('toolbar', { name: 'Text formatieren' });
  const fieldBox = await page.locator('form [data-slot=input-group]').last().boundingBox();
  const formatsBox = await formats.boundingBox();
  const toolsBox = await fieldTools.boundingBox();
  expect(toolsBox!.x).toBeCloseTo(fieldBox!.x, 0);
  expect(formatsBox!.x).toBeGreaterThanOrEqual(toolsBox!.x + toolsBox!.width);
  const plus = await page.getByRole('button', { name: 'Hinzufügen', exact: true }).boundingBox();
  expect(plus!.x + plus!.width).toBeLessThan(fieldBox!.x);
  expect([plus!.y, plus!.height]).toEqual([fieldBox!.y, fieldBox!.height]);
  const count = await page.locator('[data-message]').count();
  // The emoji: three rows over the tools, the chat going up with them; their search stands in the
  // tools' row. ↵ there sends nothing, picked they are gone and the chat is back in its place.
  const smiley = fieldTools.getByRole('button', { name: 'Emoji' });
  const emojiRows = page.getByRole('group', { name: 'Emoji' });
  const emojiSearch = page.getByRole('searchbox', { name: 'Emoji suchen' });
  // Closed again before they are drawn, then opened: they unfold with the emoji in them, never empty.
  await smiley.evaluate((button: HTMLElement) => button.click());
  await smiley.evaluate((button: HTMLElement) => button.click());
  await expect(emojiSearch).toHaveCount(0);
  const unfoldedEmpty = await smiley.evaluate(async (button: HTMLElement) => {
    button.click();
    for (let frame = 0; frame < 300; frame++) {
      await new Promise(requestAnimationFrame);
      const rows = document.querySelector('[role=group][aria-label=Emoji]');
      const height = rows?.parentElement?.getBoundingClientRect().height ?? 0;
      if (height > 1) return !rows?.querySelector('[role=row] [role=gridcell]');
    }
    return 'never unfolded';
  });
  expect(unfoldedEmpty).toBe(false);
  await expect(emojiSearch).toBeFocused();
  await expect(formats).toBeHidden();
  await expect
    .poll(async () => (await answer.boundingBox())!.y)
    .toBeCloseTo(withTools[0]!.y - 3 * 36, 0);
  expect(await field.boundingBox()).toEqual(withTools[1]);
  await emojiSearch.press('Enter');
  await emojiSearch.fill('qqqq');
  await expect(emojiRows).toContainText('Nichts gefunden.');
  await emojiSearch.press('Enter');
  await expect(emojiSearch).toBeFocused();
  await emojiSearch.fill('geburtstagskuchen');
  await emojiRows.getByRole('gridcell').first().click();
  await expect(emojiSearch).toHaveCount(0);
  await expect(field).toHaveText('🎂');
  await expect(field).toBeFocused();
  // „+“: the three rows are the place to drop a picture for an own one; ↵ in its name sends nothing.
  await smiley.click();
  const add = page.getByRole('button', { name: 'Eigenes Emoji hinzufügen' });
  await add.click();
  await expect(emojiSearch).toHaveCount(0);
  await expect(emojiRows).toContainText('Bild hierher ziehen');
  await add.press('Escape');
  await expect(emojiSearch).toBeFocused();
  await add.click();
  // A real drag of a file (React Aria takes none of a made-up `DataTransfer`): the chat's own place for
  // files does not show meanwhile.
  const file = test.info().outputPath('Blaues Licht.png');
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 40, height: 40 } });
  const mouse = await page.context().newCDPSession(page);
  const drag = async (type: 'dragEnter' | 'dragOver' | 'drop', over: Locator) => {
    const box = (await over.boundingBox())!;
    await mouse.send('Input.dispatchDragEvent', {
      type,
      x: box.x + box.width / 2,
      y: box.y + 10,
      data: { items: [], files: [file], dragOperationsMask: 1 },
    });
  };
  const zone = page.locator('[data-slot=drop-zone]');
  await drag('dragEnter', answer);
  await drag('dragOver', answer);
  await expect(page.getByText('Zum Anhängen loslassen')).toHaveCount(0);
  await drag('dragOver', zone);
  await expect(zone).toHaveAttribute('data-drop-target', 'true');
  await drag('drop', zone);
  const emojiName = page.getByRole('textbox', { name: 'Name des Emoji' });
  await expect(emojiName).toHaveValue('blaues-licht');
  await emojiName.press('Enter');
  await expect(emojiRows.getByRole('gridcell').first()).toHaveAccessibleName('blaues-licht');
  await expect(emojiSearch).toBeFocused();
  await emojiSearch.press('Escape');
  await expect(field).toBeFocused();
  await expect.poll(where).toEqual(withTools);
  await empty();
  expect(await page.locator('[data-message]').count()).toBe(count);
  await field.fill('Plan');
  await expect(field).toHaveText('Plan');
  await field.press('ControlOrMeta+a');
  await formats.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByRole('textbox', { name: 'Adresse des Links' }).fill('https://example.com');
  await page.keyboard.press('Enter');
  await expect(field.locator('a')).toHaveText('Plan');
  expect(await page.locator('[data-message]').count()).toBe(count);
  await empty();
  await field.blur();
  await expect(fieldTools.locator('xpath=ancestor::*[@inert]')).toHaveCount(1);
  expect(await where()).toEqual(withTools);
  // One button beside it: the mic, and „Senden“ in its very place once something is written.
  const micButton = page.getByRole('button', { name: 'Sprachnachricht aufnehmen' });
  const sendButton = page.getByRole('button', { name: 'Senden', exact: true });
  await expect(sendButton).toHaveCount(0);
  const mic = await micButton.boundingBox();
  await field.fill('Eins');
  await expect(micButton).toHaveCount(0);
  const send = await sendButton.boundingBox();
  expect(send).toEqual(mic);
  await empty();
  // All of it one row: the field, its buttons and the side bar's last one.
  const row = await page.locator('form [data-slot=input-group]').last().boundingBox();
  const fold = await page.getByRole('button', { name: 'Seitenleiste einklappen' }).boundingBox();
  expect([row!.y, row!.height]).toEqual([send!.y, send!.height]);
  expect(row!.y + row!.height / 2).toBe(fold!.y + fold!.height / 2);
  // Its bar takes the words' place and is no higher: the chat stays (here without a microphone).
  await micButton.click();
  await expect(page.getByRole('button', { name: 'Erneut' })).toBeVisible();
  expect(await answer.boundingBox()).toEqual(withTools[0]);
  await page.getByRole('button', { name: 'Sprachmemo löschen' }).click();
  // It grows by whole rows, four at most; „Senden“ stays at its foot.
  const grown = async (words: string) => {
    await (words ? field.fill(words) : empty());
    const box = await page.locator('form [data-slot=input-group]').last().boundingBox();
    return [box!.height, box!.y + box!.height];
  };
  const foot = send!.y + send!.height;
  expect(await grown('Eins\nZwei')).toEqual([2 * 36 - 4, foot]);
  expect(await sendButton.boundingBox()).toEqual(send);
  expect(await grown('Zeile\n'.repeat(12))).toEqual([4 * 36 - 4, foot]);
  expect(await grown('')).toEqual([32, foot]);
  expect(await micButton.boundingBox()).toEqual(mic);

  // A right click on a message: the emoji in a row, then what one does with it.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveText([
    /Daumen hoch/,
    /Herz/,
    /Lachen/,
    /Rakete/,
    /Haken/,
    /Kreuz/,
    'Alle Emoji',
    'Antworten',
    'Im Thread antworten',
    'Weiterleiten …',
    'Als Aufgabe festlegen',
    'Anpinnen',
    'Kopieren',
    'Bearbeiten',
    'Löschen',
  ]);
  await page.getByRole('menuitem', { name: 'Herz' }).click();
  // In the message's own box, under its words.
  await expect(
    answer.locator('[data-hold-ground=true]').getByRole('button', { name: /❤️/ }),
  ).toBeVisible();
  // „Als Aufgabe festlegen“: in the „Eingang“, by its sender; the menu opens it from then on, and
  // its „Nachricht“ goes back to the message.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Als Aufgabe festlegen' }).click();
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Aufgabe öffnen' }).click();
  await expect(page).toHaveURL(/[?&]aufgabe=/);
  const task = page.getByRole('complementary', { name: /^Aufgabe / });
  await expect(task.getByRole('textbox').first()).toHaveValue('Ich bringe die Kabel mit');
  await expect(task.getByRole('button', { name: 'Annehmen' })).toBeVisible();
  await task.getByRole('link', { name: 'Nachricht' }).click();
  await expect(answer).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(task).toBeHidden();
  // The workspace's own emoji: added right in the picker, then picked there.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Alle Emoji' }).click();
  await page.getByRole('button', { name: 'Eigenes Emoji hinzufügen' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hochladen' }).click();
  await (
    await choosing
  ).setFiles({
    name: 'Grünes Licht.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 40, height: 40 } }),
  });
  await expect(page.getByRole('textbox', { name: 'Name des Emoji' })).toHaveValue('grünes-licht');
  await page.getByRole('dialog').getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await page.getByRole('gridcell', { name: 'grünes-licht' }).click();
  await expect(
    answer.getByRole('button', { name: ':grünes-licht: (1)' }).getByAltText(':grünes-licht:'),
  ).toBeVisible();
  // „Umbenennen“ in „Bibliothek“, typed where the name stands: the reaction goes along, and what is
  // written with the former name (the answer in the thread, below) still shows its picture.
  const here = page.url();
  await page.goto(`/w/${workspace!.id}/dateien/bibliothek?liste=emojis`);
  const emojis = page.getByRole('grid', { name: 'Emojis' });
  await emojis.getByText(':grünes-licht:').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
  const renamed = emojis.getByRole('textbox', { name: 'Name des Emoji' });
  await expect(renamed).toHaveValue(':grünes-licht:');
  await renamed.fill('Los gehts');
  await renamed.press('Enter');
  await expect(emojis.getByText(':los-gehts:')).toBeVisible();
  await page.goto(here);
  await expect(
    answer.getByRole('button', { name: ':los-gehts: (1)' }).getByAltText(':los-gehts:'),
  ).toBeVisible();
  // „Anpinnen“: a line above the conversation, for everyone, until „Lösen“.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Anpinnen' }).click();
  const pins = page.getByRole('region', { name: 'Angepinnte Nachrichten' });
  await expect(pins).toContainText('Ich bringe die Kabel mit');
  await expect(answer).toContainText('Angepinnt von');
  await pins.getByRole('button', { name: 'Lösen' }).click();
  await expect(pins).toBeHidden();
  // „Im Thread antworten“: beside the chat, counted under its message, not in the list; Esc closes.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Im Thread antworten' }).click();
  const thread = page.getByRole('complementary', { name: 'Thread' });
  await thread.getByRole('combobox').fill('Auch den Adapter :grünes-licht:');
  await page.keyboard.press('Enter');
  await expect(thread.getByText('Auch den Adapter')).toBeVisible();
  await expect(thread.getByRole('img', { name: ':grünes-licht:' })).toBeVisible();
  await expect(page.getByRole('button', { name: /1 Antwort$/ })).toBeVisible();
  await expect(page.getByText('Auch den Adapter')).toHaveCount(1);
  // A to-do made of an answer: its thread takes the to-do's place and leads back to it, from there
  // on to the to-dos.
  await thread.getByText('Auch den Adapter').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Als Aufgabe festlegen' }).click();
  await thread.getByText('Auch den Adapter').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Aufgabe öffnen' }).click();
  await task.getByRole('link', { name: 'Nachricht' }).click();
  await expect(thread.getByText('Auch den Adapter')).toBeVisible();
  await thread.getByRole('button', { name: 'Zurück zur Aufgabe' }).click();
  await expect(task.getByRole('textbox').first()).toHaveValue('Auch den Adapter :grünes-licht:');
  await expect(thread).toBeHidden();
  await expect(task.getByRole('button', { name: 'Zu den Aufgaben' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(task).toBeHidden();

  // „Später senden“ (right click on „Senden“): above the field until sent, not in the
  // conversation; „Bearbeiten“ puts it back into the field.
  await field.fill('Erinnerung an die Kabel');
  await page.getByRole('button', { name: 'Senden', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Morgen um 9:00' }).click();
  const planned = page.getByRole('list', { name: 'Geplante Nachrichten' });
  await expect(planned).toContainText('Geht morgen um 9:00');
  await expect(field).toHaveText('');
  await expect(page.locator('[data-message]').last()).not.toContainText('Erinnerung');
  await planned.getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(field).toHaveText('Erinnerung an die Kabel');
  await expect(planned).toBeHidden();
  await empty();

  // Files from the computer dropped anywhere on the conversation – or right on the field – go on
  // the message, each once; the hint shows while they hover.
  const filesOf = (...names: string[]) =>
    page.evaluateHandle((names) => {
      const data = new DataTransfer();
      for (const name of names) data.items.add(new File(['Hallo'], name, { type: 'text/plain' }));
      return data;
    }, names);
  let uploaded = () => {};
  const upload = new Promise<void>((done) => (uploaded = done));
  await page.route(/\/api\/workspaces\/[^/]+\/attachments/, async (route) => {
    await upload;
    await route.continue();
  });
  const list = page.locator('[data-message]').first();
  const plan = await filesOf('Aufbauplan.txt');
  await list.dispatchEvent('dragover', { dataTransfer: plan });
  await expect(page.getByText('Zum Anhängen loslassen')).toBeVisible();
  await list.dispatchEvent('drop', { dataTransfer: plan });
  await expect(page.getByText('Zum Anhängen loslassen')).toBeHidden();
  await field.dispatchEvent('drop', { dataTransfer: await filesOf('Notizen.txt') });
  const form = page.getByRole('form', { name: 'Nachricht schreiben' });
  await expect(form.getByText('Aufbauplan.txt')).toHaveCount(1);
  await expect(form.getByText('Notizen.txt')).toHaveCount(1);
  // Sent while they still go up: the message goes by itself once they are there.
  await expect(form.getByText('0 %')).toHaveCount(2);
  await field.press('Enter');
  await expect(form.getByRole('button', { name: 'Geht los, sobald' })).toBeVisible();
  uploaded();
  await expect(page.locator('[data-message]').last()).toContainText('Aufbauplan.txt');
  await expect(page.locator('[data-message]').last()).toContainText('Notizen.txt');

  // The topic: typed where it stands, under the name.
  await page.getByRole('button', { name: `Aktionen für ${chat.name}` }).click();
  await page.getByRole('menuitem', { name: 'Thema festlegen' }).click();
  await page.getByRole('textbox', { name: 'Thema' }).fill('Messe im März');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Messe im März', { exact: true })).toBeVisible();

  // Something typed is a draft only once one leaves the chat – kept all the same, over a reload too.
  const drafts = page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: /^Entwürfe/ });
  await field.fill('Noch nicht fertig');
  await page.reload();
  await expect(field).toHaveText('Noch nicht fertig');
  await expect(drafts).toHaveText('Entwürfe');
  await drafts.click();
  await expect(drafts).toHaveText('Entwürfe1');
  const draft = page.getByRole('grid', { name: 'Entwürfe' }).getByRole('row');
  await expect(draft).toContainText('Noch nicht fertig');
  await draft.dblclick();
  await expect(field).toHaveText('Noch nicht fertig');
  await expect(drafts).toHaveText('Entwürfe');
  await empty();

  // The workspace's own address leads to „Bereiche“ (the user, 2026-12-25), wide on to an area;
  // every place is on at first, in this order. An area's views are tabs under its name.
  await page.route(/\/mail\/inbox-count/, (route) =>
    route.fulfill({ json: { count: 6, unread: 2 } }),
  );
  // The message field comes late here: typing elsewhere by then keeps the focus.
  let fieldComes = () => {};
  const held = new Promise<void>((come) => (fieldComes = come));
  await page.route(/\/RichField[.-]/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/w/${workspace!.id}/dateien`);
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/chat$/);
  const bar = page.getByRole('navigation', { name: 'Workspace' });
  await expect(bar.getByLabel('Orte', { exact: true }).getByRole('link')).toHaveText([
    /^Agenten/,
    /^Bereiche/,
    /^Team/,
    /^Aufgaben/,
    /^Dateien/,
    /^Notizen/,
    /^Post/,
    /^Kontakte/,
    // Its icon has the day in it.
    /Kalender$/,
    /^Bibliothek/,
    /^Entwürfe/,
  ]);
  // „Schnellwechsel“ (the user, 2026-12-25): the app's name is a button through up to three profiles of
  // the bar. With one alone a press does nothing, the menu comes by a right click; one made has every place on and takes its name in the bar.
  const placeLinks = bar.getByLabel('Orte', { exact: true }).getByRole('link');
  const quick = page.getByRole('menu', { name: 'Schnellwechsel' });
  const appName = bar.getByRole('button', { name: /^Schnellwechsel/ });
  await appName.click();
  await expect(quick).toHaveCount(0);
  await appName.click({ button: 'right' });
  await expect(quick.getByRole('menuitemradio')).toHaveText(['Standard']);
  await quick.getByRole('menuitem', { name: 'Neues Profil' }).click();
  const profileName = bar.getByRole('textbox', { name: 'Name des Profils' });
  await expect(profileName).toBeFocused();
  fieldComes();
  await expect(field).toBeVisible();
  await expect(profileName).toBeFocused();
  await profileName.fill('Fokus');
  await profileName.press('Enter');
  await bar.getByRole('switch', { name: 'Agenten' }).click({ force: true });
  await bar.getByRole('button', { name: 'Fertig' }).click();
  await expect(placeLinks).toHaveCount(10);
  await expect(bar.getByText('Fokus')).toBeVisible();
  // A press goes round, the page stays.
  await appName.click();
  await expect(appName).toHaveAccessibleName('Schnellwechsel | Standard');
  await expect(placeLinks).toHaveCount(11);
  await appName.click();
  await expect(placeLinks).toHaveCount(10);
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/chat$/);
  // Held with the mouse the menu opens, let go it neither goes round nor closes it.
  await appName.hover();
  await page.mouse.down();
  await expect(quick).toBeVisible();
  await page.mouse.up();
  await expect(quick.getByRole('menuitemradio', { name: 'Fokus' })).toBeChecked();
  // The third is the last one.
  await quick.getByRole('menuitem', { name: 'Neues Profil' }).click();
  await profileName.press('Escape');
  await appName.click({ button: 'right' });
  await expect(quick).toHaveCount(1);
  await expect(quick.getByRole('menuitemradio')).toHaveText(['Standard', 'Fokus', 'Profil 2']);
  await expect(quick.getByRole('menuitem', { name: 'Neues Profil' })).toHaveCount(0);
  // Deleted (it asks), the first is on again; the others stay after a reload.
  await quick.getByRole('menuitem', { name: 'Löschen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(appName).toHaveAccessibleName('Schnellwechsel | Standard');
  // Reloaded at once, before the server answered: gone all the same.
  await page.reload();
  await appName.click();
  await expect(appName).toHaveAccessibleName('Schnellwechsel | Fokus');
  await expect(placeLinks).toHaveCount(10);
  await appName.click();
  await expect(placeLinks).toHaveCount(11);
  // „Post“ counts every mail in the Posteingang; folded to its icons a dot is on the
  // icon's corner – under the pointer the number, whole (nothing of
  // the bar cuts it).
  await expect(bar.getByRole('link', { name: 'Post' })).toHaveText('Post6');
  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
  const news = bar
    .getByRole('link', { name: 'Post, 6, 2 ungelesen' })
    .locator('[data-slot="icon-dot"]');
  await expect(news).toHaveCSS('height', '8px');
  await news.locator('..').hover();
  await expect(news).toHaveCSS('height', '20px');
  await expect(news).toHaveText('6');
  await expect(news).toBeInViewport({ ratio: 1 });
  // Folded, a row's name stands beside its icon.
  await expect(page.getByRole('tooltip')).toHaveText('Post');
  // The places are one stop for Tab, their names shown or not: from the row on past them all.
  await bar.getByRole('link', { name: /^Post/ }).focus();
  await page.keyboard.press('Tab');
  await expect(bar.getByRole('grid').or(bar.getByRole('treegrid')).locator(':focus')).toHaveCount(
    0,
  );
  // Folded each leads where it does open, „Bereiche“ with its floating column too.
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/chat$/);
  await page.getByRole('button', { name: 'Seitenleiste ausklappen' }).click();
  await bar.getByRole('link', { name: 'Agenten' }).click();
  await expect(page).toHaveURL(/\/dateien\/agenten$/);
  // The areas: one entry „Bereiche“ in the bar, the column lists them, the one open last in it.
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/chat$/);
  await expect(
    page
      .getByRole('complementary', { name: 'Bereiche' })
      .getByRole('grid', { name: 'Bereiche' })
      // The first row is the line before a section, of no height.
      .getByRole('row')
      .last(),
  ).toBeVisible();
  const views = page.getByRole('tablist', { name: /^Ansichten von/ });
  await expect(views.getByRole('tab')).toHaveText([
    'Seite',
    'Team',
    'Dateien',
    'Notizen',
    'Aufgaben',
    'Agenten',
  ]);
  // Over the whole page from its chat too, on which it opens – the column goes, and comes back.
  const areaColumn = page.getByRole('complementary', { name: 'Bereiche' });
  await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
  await expect(areaColumn).toHaveCount(0);
  // Meanwhile it floats out of the bar under the pointer on „Bereiche“, and goes as that leaves.
  const floating = page.locator('[data-slot=hover-card-content]');
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).hover();
  await expect(floating.getByRole('complementary', { name: 'Bereiche' })).toBeVisible();
  await page.mouse.move(900, 500, { steps: 4 });
  await expect(floating).toHaveCount(0);
  await page.getByRole('button', { name: 'Verkleinern', exact: true }).click();
  await expect(areaColumn).toBeVisible();
  await views.getByRole('tab', { name: 'Seite' }).click();
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/seite$/);
  // The address is there before the page: left before it shows, there is nothing to come back to.
  await expect(views.getByRole('tab', { name: 'Seite' })).toHaveAttribute('aria-selected', 'true');
  // Left for another place, „Bereiche“ opens where one was last (the user, 2026-12-22).
  await bar.getByRole('link', { name: 'Agenten' }).click();
  await expect(page).toHaveURL(/\/dateien\/agenten$/);
  await expect(bar.getByRole('link', { name: 'Agenten' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/seite$/);

  // „Team“ is a row of its own (the user, 2026-12-22): its column lists the people, one pressed opens
  // the chat; it and „Bereiche“ each go back to where one was last in it.
  await bar.getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/team$/);
  const team = page.getByRole('complementary', { name: 'Team' });
  await team
    .getByRole('grid', { name: 'Team' })
    .getByRole('row')
    .filter({ hasText: '(du)' })
    .click();
  await expect(page).toHaveURL(/\/dateien\/chat\/[^/]+$/);
  await expect(bar.getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  // Where one was last is kept once the chat stands there.
  await expect(field).toBeVisible();
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/seite$/);
  await expect(team).toHaveCount(0);
  await bar.getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/dateien\/chat\/[^/]+$/);

  // The chat's search goes to the word, not only to its message (the user, 2026-12-31): the newest one's
  // as it is typed, the one clicked in the whole chat – marked there until the next click.
  const lines = Array.from({ length: 40 }, (_, line) => `Zeile ${line}`);
  await field.fill([...lines, 'Hier steht der Fundort', ...lines].join('\n'));
  await field.press('Enter');
  await field.fill('Danach');
  await field.press('Enter');
  await expect(page.locator('[data-message]').last()).toContainText('Danach');
  const chatLog = page.getByRole('log');
  const found = chatLog.getByText('Hier steht der Fundort');
  // The words marked that are in sight between the head and the field.
  const marked = () =>
    page.evaluate(() => {
      const list = document.querySelector('[role=log]')!.parentElement!.getBoundingClientRect();
      const ranges = [...(CSS.highlights.get('chat-search') ?? [])] as Range[];
      return ranges.map((range) => {
        const { top, bottom } = range.getBoundingClientRect();
        return `${String(range)} ${top > list.top && bottom < list.bottom - 60 ? 'in sight' : 'out of sight'}`;
      });
    });
  await page.keyboard.press('ControlOrMeta+f');
  const chatSearch = page.getByRole('searchbox', { name: 'Chat durchsuchen' });
  await chatSearch.fill('fundort');
  await expect(chatLog.getByText('Danach')).toHaveCount(0);
  await expect.poll(marked).toEqual(['Fundort in sight']);
  await found.click();
  await expect(chatSearch).toHaveCount(0);
  await expect(chatLog.getByText('Danach')).toHaveCount(1);
  await expect.poll(marked).toEqual(['Fundort in sight']);
  await found.click();
  await expect.poll(marked).toEqual([]);

  // Agents are not in the side bar nor in „Team“ (the user, 2026-12-22): „Agenten“ lists
  // them, one opened stands beside the list with its chat.
  const made = await page.request.post(`/api/workspaces/${workspace!.id}/cloud/agents/own`);
  const agent = (await made.json()) as { id: string };
  await page.request.post(`/api/cloud/agents/${agent.id}/messages`, { data: { text: 'Hallo' } });
  await page.goto(`/w/${workspace!.id}/dateien`);
  // It goes on to the place one was last in: a click before that is lost.
  await expect(page).toHaveURL(/\/dateien\/bereich\/[^/]+\/seite$/);
  await expect(page.locator('.page-head h1')).toHaveText('Mein Workspace');
  await expect(bar.locator(`a[href$="${agent.id}"]`)).toHaveCount(0);
  await bar.getByRole('link', { name: 'Agenten' }).click();
  const rows = page.getByRole('grid', { name: 'Mein Agent', exact: true });
  await rows.getByRole('row').first().click();
  await expect(page).toHaveURL(new RegExp(`/agenten/${agent.id}$`));
  await expect(page.getByRole('form', { name: 'Nachricht an den Agenten' })).toBeVisible();
  await expect(rows).toBeVisible();
});
