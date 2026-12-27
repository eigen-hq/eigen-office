import { expect, shot, test } from '../support';

test('a click picks a file, a double click opens, „Info“ shows its details, Esc and „Löschen“ end them', async ({
  page,
}) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const workspaceId = workspace!.id;

  // One click on a file or folder picks it and nothing else, a double click opens it: a file
  // the app does not open shows its details, as its menu's „Info“, and offers the download there.
  const uploaded = await page.request.post(
    `/api/workspaces/${workspaceId}/cloud/files?name=${encodeURIComponent('Vision.key')}`,
    { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from('keynote') },
  );
  expect(uploaded.status()).toBe(201);
  const second = await page.request.post(
    `/api/workspaces/${workspaceId}/cloud/files?name=Zweite.txt`,
    { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from('zwei') },
  );
  expect(second.status()).toBe(201);
  // The bare domain is the start; an address that is none leads there, the starts before too –
  // and the start goes on to „Bereiche“, wide straight to an area.
  for (const address of ['/', '/workspace', '/cloud', `/w/${workspaceId}/dateien/gibt/es/nicht`]) {
    await page.goto(address);
    await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}/dateien/bereich/[^/]+/chat$`));
  }
  await page.goto(`/w/${workspaceId}/dateien/meine`);
  // Come to it from another page of Cloud: one Esc still ends details and pick together.
  await page.getByRole('link', { name: 'Entwürfe' }).click();
  await page.getByRole('treegrid').getByRole('link', { name: 'Dateien', exact: true }).click();
  // The workspace's file system, with no choice of areas: at its top the areas
  // as folders – the workspace's own among them, its Unterbereiche in it alone –, one's own opened
  // by a double click, the path leading back up. A file lies on the workspace itself too, in no area.
  const home = (await (await page.request.get(`/api/workspaces/${workspaceId}/cloud`)).json()) as {
    areas: { id: string; root: boolean }[];
    top: { id: string };
  };
  const root = home.areas.find((area) => area.root)!;
  const onTop = await page.request.post(
    `/api/workspaces/${workspaceId}/cloud/files?name=Oben.txt&areaId=${home.top.id}`,
    { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from('oben') },
  );
  expect(onTop.status()).toBe(201);
  const madeUnder = await page.request.post(`/api/workspaces/${workspaceId}/cloud/areas`, {
    data: { name: 'Einkauf', color: 'cyan', parentId: root.id },
  });
  expect(madeUnder.status()).toBe(201);
  await page.reload();
  const files = page.getByRole('grid', { name: 'Dateien', exact: true });
  const own = files.getByRole('row', { name: 'Mein Bereich', exact: true });
  const loose = files.getByRole('row', { name: 'Oben', exact: true });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dateien');
  await expect(loose).toBeVisible();
  await expect(files.getByRole('row', { name: 'Vision', exact: true })).toHaveCount(0);
  const ofWorkspace = files.getByRole('row', { name: 'Mein Workspace', exact: true });
  const under = files.getByRole('row', { name: 'Einkauf', exact: true });
  await expect(ofWorkspace).toBeVisible();
  await expect(under).toHaveCount(0);
  await shot(page, 'files-top');
  await ofWorkspace.dblclick();
  await expect(under).toBeVisible();
  await expect(loose).toHaveCount(0);
  await expect(own).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Pfad' })
    .getByRole('link', { name: 'Dateien' })
    .click();
  await expect(under).toHaveCount(0);
  // Dropped onto an area's folder, a file goes there.
  await loose.dragTo(own);
  await expect(loose).toHaveCount(0);
  // A click picks the folder, Esc lets it go, a double click goes there.
  await own.click();
  await expect(own).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dateien');
  await page.keyboard.press('Escape');
  await expect(own).toHaveAttribute('aria-selected', 'false');
  // An area among the files has its „Info“ too, and so has the place open, by a right click on its
  // ground: one panel, the same for both.
  await own.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Info', exact: true }).click();
  const ofOwn = page.getByRole('complementary', { name: 'Details zu „Mein Bereich“' });
  await expect(ofOwn.getByRole('region', { name: 'Wer es sieht' })).toContainText('Nur ');
  await page.getByRole('heading', { level: 1 }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Info', exact: true }).click();
  const ofTop = page.getByRole('complementary', { name: 'Details zu „Dateien“' });
  await expect(ofTop).toContainText('Bereiche');
  await expect(ofOwn).toHaveCount(0);
  await ofTop.getByRole('button', { name: 'Details schließen (Esc)' }).click();
  await expect(ofTop).toHaveCount(0);
  await own.dblclick();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mein Bereich');
  await expect(loose).toBeVisible();
  await shot(page, 'files-own');
  // „Verschieben …“ walks the same way: the Unterbereich in its area alone, the path up into that –
  // and a long name stays inside the dialog.
  await loose.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Verschieben …', exact: true }).click();
  const move = page.getByRole('dialog');
  const target = (name: string) => move.getByRole('row', { name, exact: true });
  await expect(target('Mein Workspace')).toBeVisible();
  await expect(target('Einkauf')).toHaveCount(0);
  await target('Mein Workspace').click();
  await target('Einkauf').click();
  await expect(target('Einkauf')).toHaveCount(0);
  await expect(move.getByRole('button', { name: 'Hierher verschieben' })).toBeEnabled();
  await move
    .getByRole('navigation', { name: 'Wohin' })
    .getByRole('link', { name: 'Mein Workspace' })
    .click();
  await expect(target('Einkauf')).toBeVisible();
  // As tiles the same places, as columns each one's beside the one before.
  await move.getByRole('tab', { name: 'Kacheln' }).click();
  await expect(target('Einkauf')).toBeVisible();
  await expect(target('Mein Workspace')).toHaveCount(0);
  await move.getByRole('tab', { name: 'Spalten' }).click();
  await expect(target('Einkauf')).toBeVisible();
  await expect(target('Mein Workspace')).toBeVisible();
  await move.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(move).toHaveCount(0);
  // A file's details stay beside, the same ones, on the way to another place – Esc closes them.
  await loose.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Info', exact: true }).click();
  const beside = page.getByRole('complementary', { name: 'Details zu „Oben.txt“' });
  await expect(beside).toBeVisible();
  await beside.evaluate((element) => element.setAttribute('data-same', ''));
  const path = page.getByRole('navigation', { name: 'Pfad' });
  await path.getByRole('link', { name: 'Dateien' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dateien');
  await expect(beside).toHaveAttribute('data-same', '');
  await own.dblclick();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mein Bereich');
  await expect(beside).toHaveAttribute('data-same', '');
  await page.keyboard.press('Escape');
  await expect(beside).toHaveCount(0);
  await path.getByRole('link', { name: 'Dateien' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dateien');
  // „Zurück“ and „Vor“ before the path: the way one came, forward only after a step back.
  const onward = page.getByRole('button', { name: 'Vor', exact: true });
  await expect(onward).toBeDisabled();
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mein Bereich');
  await onward.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dateien');
  await expect(onward).toBeDisabled();
  // As columns the area opens beside, its files in it.
  await page.getByRole('tab', { name: 'Spalten' }).click();
  await own.click();
  await expect(page.getByRole('row', { name: 'Oben', exact: true })).toBeVisible();
  await shot(page, 'files-columns');
  // A double click goes there.
  await own.dblclick();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mein Bereich');
  await path.getByRole('link', { name: 'Dateien' }).click();
  await page.getByRole('tab', { name: 'Kacheln' }).click();
  await shot(page, 'files-tiles');
  await page.getByRole('tab', { name: 'Liste' }).click();
  await own.dblclick();
  // Its name without the ending, as „Dateiendungen zeigen“ is off by default. A row of the list:
  // a click picks it, its details stay away; a double click or Enter shows them.
  const key = page.getByRole('row', { name: 'Vision', exact: true });
  await key.click();
  const details = page.getByRole('complementary', { name: 'Details zu „Vision.key“' });
  await expect(page.locator('[role="row"][data-selected]')).toHaveCount(1);
  await expect(details).toHaveCount(0);
  // The bar of what is picked comes with the second one, at the page's foot – none for one.
  const bar = page.getByRole('toolbar', { name: 'Ausgewählte Dateien' });
  await expect(bar).toHaveCount(0);
  await page.getByRole('row', { name: 'Zweite', exact: true }).click({ modifiers: ['Shift'] });
  await expect(bar).toContainText('2 ausgewählt');
  await expect(bar).toBeInViewport({ ratio: 1 });
  await shot(page, 'files-picked');
  await key.click();
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(details).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await key.dblclick();
  await expect(details.getByRole('button', { name: 'Zu Favoriten', exact: true })).toBeVisible();
  await expect(key).toBeFocused();
  // The picked file is the selection, Esc ends it and the details together. Its details stand
  // beside with its actions: no „1 ausgewählt“ over the list, its „Löschen“ an icon at their foot.
  await expect(page.locator('[role="row"][data-selected]')).toHaveCount(1);
  await expect(page.locator('[data-selection-bar]')).toHaveCount(0);
  await expect(details.getByRole('button', { name: 'Löschen', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await details.getByRole('button', { name: 'Herunterladen', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('Vision.key');
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(page.locator('[role="row"][data-selected]')).toHaveCount(0);
  // Deleted right after the click: its details never ask for it (no 404).
  // Into the „Papierkorb“ at once, nothing asked.
  await key.click();
  await page.keyboard.press('Delete');
  await expect(key).toHaveCount(0);
  await expect(details).toHaveCount(0);
});
