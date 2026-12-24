import { expect, test } from '../support';

test('a click on a file shows its details, Esc and „Löschen“ end them', async ({ page }) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const workspaceId = workspace!.id;

  // One click on a file picks it and shows its details – never a toast, never opening; a file
  // the app does not open offers the download there, and Enter downloads it, as the Finder opens.
  const uploaded = await page.request.post(
    `/api/workspaces/${workspaceId}/cloud/files?name=${encodeURIComponent('Vision.key')}`,
    { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from('keynote') },
  );
  expect(uploaded.status()).toBe(201);
  // The bare domain is the start; an address that is none leads there, the starts before too –
  // and the start goes on to the bar's first place.
  for (const address of ['/', '/workspace', '/cloud', `/w/${workspaceId}/dateien/gibt/es/nicht`]) {
    await page.goto(address);
    await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}/dateien/agenten$`));
  }
  await page.goto(`/w/${workspaceId}/dateien/meine`);
  // Come to it from another page of Cloud: one Esc still ends details and pick together.
  await page.getByRole('link', { name: 'Entwürfe' }).click();
  await page.getByRole('treegrid').getByRole('link', { name: 'Dateien', exact: true }).click();
  // Its name without the ending, as „Dateiendungen zeigen“ is off by default. A row of the list:
  // a click picks it (its details beside), a double click or Enter opens it, as in the Finder.
  const key = page.getByRole('row', { name: 'Vision', exact: true });
  await key.click();
  const details = page.getByRole('complementary', { name: 'Details zu „Vision.key“' });
  const open = details.getByRole('button', { name: 'Öffnen', exact: true });
  await expect(open).toBeDisabled();
  await expect(open).toHaveAttribute('title', 'Eigen Office kann .key-Dateien nicht öffnen');
  await expect(key).toBeFocused();
  // The picked file is the selection, Esc ends it and the details together. Its details stand
  // beside with its actions: no „1 ausgewählt“ over the list, its „Löschen“ an icon in their head.
  await expect(page.locator('[role="row"][data-selected]')).toHaveCount(1);
  await expect(page.locator('[data-selection-bar]')).toHaveCount(0);
  await expect(details.getByRole('button', { name: 'Löschen', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await download).suggestedFilename()).toBe('Vision.key');
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(page.locator('[role="row"][data-selected]')).toHaveCount(0);
  // Deleted right after the click, before its details came: they never ask for it (no 404).
  // Into the „Papierkorb“ at once, nothing asked.
  await key.click();
  await page.keyboard.press('Delete');
  await expect(key).toHaveCount(0);
  await expect(details).toHaveCount(0);
});
