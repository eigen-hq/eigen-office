import { expect, test } from '../support';

test('Sender: a message is formatted, answered with its quote, found from the header’s search, a message is planned for later, files are dropped on it, the conversation takes a topic, its own address opens „Kontakte“, Sender’s side bar has its own places and an area opens on its chat, and an agent opens its chat beside the list in Cloud', async ({
  page,
}) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const home = (await (
    await page.request.get(`/api/workspaces/${workspace!.id}/sender`)
  ).json()) as {
    areas: { root: boolean; channels: { id: string; name: string }[] }[];
  };
  const chat = home.areas.find((area) => area.root)!.channels[0]!;

  await page.goto(`/w/${workspace!.id}/nachrichten/kanal/${chat.id}`);
  // The field shows the formatting as it is typed (`RichField`); Markdown put in goes out as it is.
  const field = page.getByRole('combobox', { name: 'Nachricht' });
  await expect(field).toHaveAttribute('aria-placeholder', `Nachricht an ${chat.name}`);
  await field.fill('Aufbau **Montag** um `8 Uhr`\n- Banner\n- Kabel');
  await field.press('Enter');
  const sent = page.locator('[data-message]').last();
  await expect(sent.locator('strong')).toHaveText('Montag');
  await expect(sent.locator('code')).toHaveText('8 Uhr');
  await expect(sent.locator('li')).toHaveText(['Banner', 'Kabel']);

  // „Antworten“: the quote above the field, then above the answer – it survives a reload.
  await sent.hover();
  await sent.getByRole('button', { name: 'Antworten' }).click();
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

  // A right click on a message: the emoji in a row, then what one does with it.
  await answer.getByText('Ich bringe die').click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveText([
    /Daumen hoch/,
    /Herz/,
    /Lachen/,
    /Staunen/,
    /Traurig/,
    /Danke/,
    'Alle Emoji',
    'Antworten',
    'Im Thread antworten',
    'Weiterleiten …',
    'Anpinnen',
    'Kopieren',
    'Bearbeiten',
    'Löschen',
  ]);
  await page.getByRole('menuitem', { name: 'Herz' }).click();
  await expect(answer.getByRole('button', { name: /❤️/ })).toBeVisible();
  // The workspace's own emoji: added in „Bibliothek“, then in the picker and in the text.
  const here = page.url();
  await answer.hover();
  await answer.getByRole('button', { name: 'Reagieren' }).click();
  await page.getByRole('button', { name: 'Eigenes Emoji hinzufügen' }).click();
  await expect(page).toHaveURL(/\/bibliothek\?liste=emojis$/);
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hochladen' }).first().click();
  await (
    await choosing
  ).setFiles({
    name: 'Grünes Licht.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 40, height: 40 } }),
  });
  await expect(page.getByRole('textbox', { name: 'Name des Emoji' })).toHaveValue('grünes-licht');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(
    page.getByRole('grid', { name: 'Emojis' }).getByText(':grünes-licht:'),
  ).toBeVisible();
  await page.goto(here);
  await answer.hover();
  await answer.getByRole('button', { name: 'Reagieren' }).click();
  await page.getByRole('gridcell', { name: 'grünes-licht' }).click();
  await expect(
    answer.getByRole('button', { name: ':grünes-licht: (1)' }).getByAltText(':grünes-licht:'),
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
  await thread.getByRole('combobox').fill('Auch den Adapter');
  await page.keyboard.press('Enter');
  await expect(thread.getByText('Auch den Adapter')).toBeVisible();
  await expect(page.getByRole('button', { name: /1 Antwort$/ })).toBeVisible();
  await expect(page.getByText('Auch den Adapter')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(thread).toBeHidden();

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
  await field.fill('');

  // Files from the computer dropped anywhere on the conversation – or right on the field – go on
  // the message, each once; the hint shows while they hover.
  const filesOf = (...names: string[]) =>
    page.evaluateHandle((names) => {
      const data = new DataTransfer();
      for (const name of names) data.items.add(new File(['Hallo'], name, { type: 'text/plain' }));
      return data;
    }, names);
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
  await expect(page.getByRole('button', { name: 'Senden', exact: true })).toBeEnabled();
  await field.press('Enter');
  await expect(page.locator('[data-message]').last()).toContainText('Aufbauplan.txt');
  await expect(page.locator('[data-message]').last()).toContainText('Notizen.txt');

  // The topic: typed where it stands, under the name.
  await page.getByRole('button', { name: `Aktionen für ${chat.name}` }).click();
  await page.getByRole('menuitem', { name: 'Thema festlegen' }).click();
  await page.getByRole('textbox', { name: 'Thema' }).fill('Messe im März');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Messe im März', { exact: true })).toBeVisible();

  // Sender's search is the same page as Cloud's: it finds the words in messages, and the hit
  // opens the conversation.
  await page.goto(`/w/${workspace!.id}/nachrichten`);
  await expect(page.getByRole('navigation', { name: 'Sender' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+f');
  await page
    .getByRole('searchbox', { name: 'Dateien, Bereiche, Chats, Personen und Mails suchen' })
    .fill('Kabel');
  await page.getByRole('button', { name: /Ich bringe die Kabel/ }).click();
  // The area's own channel is its „Chat“ (no id of its own in the address).
  await expect(page).toHaveURL(new RegExp(`/bereich/[^/]+/chat(/${chat.id})?$`));
  await expect(page.getByText('Ich bringe die Kabel').first()).toBeVisible();

  // Sender's own address leads to its bar's first place, „Kontakte“ (no „Aktuell“ any more). Sender
  // is Cloud's side bar with its own places on (Kontakte, Post, Entwürfe – no Agenten, Aufgaben,
  // Dateien or Notizen); „Bereiche“ and „Team“ are Cloud's – a column beside an area or a chat –, an
  // area's tabs only its chat and „Dateien“, the files sent there.
  await page.goto(`/w/${workspace!.id}/nachrichten`);
  await expect(page).toHaveURL(/\/nachrichten\/kontakte$/);
  const bar = page.getByRole('navigation', { name: 'Sender' });
  await expect(bar.getByRole('link', { name: 'Kontakte' })).toBeVisible();
  await expect(bar.getByRole('link', { name: /^Aufgaben/ })).toHaveCount(0);
  await expect(bar.getByRole('link', { name: 'Notizen' })).toHaveCount(0);
  await expect(bar.getByRole('link', { name: 'Agenten' })).toHaveCount(0);
  // The areas: one entry „Bereiche“ in the bar, the column lists them, the workspace's own open.
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/nachrichten\/bereich\/[^/]+\/chat$/);
  await expect(
    page
      .getByRole('complementary', { name: 'Bereiche' })
      .getByRole('grid', { name: 'Bereiche' })
      // The first row is the line before a section, of no height.
      .getByRole('row')
      .last(),
  ).toBeVisible();
  const views = page.getByRole('tablist', { name: /^Ansichten von/ });
  await expect(views.getByRole('tab')).toHaveText(['Chat', 'Dateien']);
  await views.getByRole('tab', { name: 'Dateien' }).click();
  await expect(page).toHaveURL(/\/chat\?ansicht=dateien$/);
  // The workspace's chat: the files dropped on it above, none of the area's others.
  await expect(page.getByText('Aufbauplan.txt').first()).toBeVisible();
  // Left for another place, „Bereiche“ opens where one was last (the user, 2026-12-22); pressed
  // there, its start.
  await bar.getByRole('link', { name: 'Kontakte' }).click();
  await expect(page).toHaveURL(/\/nachrichten\/kontakte$/);
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/chat\?ansicht=dateien$/);
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/nachrichten\/bereich\/[^/]+\/chat$/);

  // „Team“ is a row of its own (the user, 2026-12-22): its column lists the people, one pressed opens
  // the chat; it and „Bereiche“ each go back to where one was last in it.
  await bar.getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/nachrichten\/team$/);
  const team = page.getByRole('complementary', { name: 'Team' });
  await team
    .getByRole('grid', { name: 'Team' })
    .getByRole('row')
    .filter({ hasText: '(du)' })
    .click();
  await expect(page).toHaveURL(/\/nachrichten\/chat\/[^/]+$/);
  await expect(bar.getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Bereiche', exact: true }).click();
  await expect(page).toHaveURL(/\/nachrichten\/bereich\/[^/]+\/chat$/);
  await expect(team).toHaveCount(0);
  await bar.getByRole('link', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/\/nachrichten\/chat\/[^/]+$/);

  // Agents are not in the side bar nor in „Team“ (the user, 2026-12-22): „Agenten“ lists
  // them, one opened stands beside the list with its chat.
  const made = await page.request.post(`/api/workspaces/${workspace!.id}/cloud/agents/own`);
  // An agent needs an AI connection (409 `ai_not_configured` without one, as in CI): this part
  // runs where one is set up (a key in `.env`).
  if (made.status() === 409) return;
  const agent = (await made.json()) as { id: string };
  await page.request.post(`/api/cloud/agents/${agent.id}/messages`, { data: { text: 'Hallo' } });
  await page.goto(`/w/${workspace!.id}/dateien`);
  const cloudBar = page.getByRole('navigation', { name: 'Workspace' });
  await expect(cloudBar.locator(`a[href$="${agent.id}"]`)).toHaveCount(0);
  await cloudBar.getByRole('link', { name: 'Agenten' }).click();
  const rows = page.getByRole('grid', { name: 'Mein Agent', exact: true });
  await rows.getByRole('row').first().click();
  await expect(page).toHaveURL(new RegExp(`/agenten/${agent.id}$`));
  await expect(page.getByRole('form', { name: 'Nachricht an den Agenten' })).toBeVisible();
  await expect(rows).toBeVisible();
});
