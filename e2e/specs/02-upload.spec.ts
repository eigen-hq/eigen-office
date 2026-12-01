import { commentSampleDeck, expect, sampleDeckFile, SAMPLE_SLIDES, shot, test } from '../support';

test('uploading a presentation imports it and opens the viewer and lists it on the home page – a new presentation opens in the editor without LibreOffice', async ({
  page,
}) => {
  await page.goto('/slider');
  // „Neue Präsentation“ starts new ones, on a template; a file is dropped on the presentations.
  await page.getByRole('button', { name: 'Neue Präsentation' }).first().click();
  await expect(page).toHaveURL(/\/neu/);
  await expect(page.getByRole('heading', { level: 1, name: 'Neue Präsentation' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Ohne Vorlage' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Pop Art' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Datei auswählen' })).toHaveCount(0);
  await page.goBack();

  const sample = sampleDeckFile();
  const dataTransfer = await page.evaluateHandle(
    ({ name, mimeType, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name, { type: mimeType }));
      return transfer;
    },
    { name: sample.name, mimeType: sample.mimeType, base64: sample.buffer.toString('base64') },
  );
  await page.getByRole('main').dispatchEvent('drop', { dataTransfer });

  // The deck page shows the import, then the slides.
  await expect(page).toHaveURL(/\/d\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { level: 1, name: 'slider-demo' })).toBeVisible({
    timeout: 30_000,
  });
  // The overview holds the slides only; the last ones are reached through it.
  const overview = page.getByRole('navigation', { name: 'Folienübersicht' });
  const slideButtons = overview.getByRole('button');
  await expect(slideButtons).toHaveCount(5);
  for (const [index, title] of SAMPLE_SLIDES.entries()) {
    await slideButtons.nth(index).click();
    await expect(
      page.getByRole('group', { name: `Folie ${index + 1} von 5: ${title}` }),
    ).toBeVisible();
  }
  // A comment written on it shows.
  await commentSampleDeck(page, page.url().match(/\/d\/([0-9a-f-]{36})/)![1]!);
  await expect(
    page.getByRole('region', { name: 'Kommentare' }).getByRole('article').first(),
  ).toBeVisible();
  // The slide image actually rendered (drawn by the server Chrome without LibreOffice).
  const firstSlide = page.getByRole('img', { name: SAMPLE_SLIDES[0] });
  await expect(firstSlide).toBeVisible();
  const box = await firstSlide.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  await expect
    .poll(() => firstSlide.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  await shot(page, 'viewer');

  // The minimap folds away and comes back (remembered per browser).
  await page.getByRole('button', { name: 'Folienübersicht ausblenden' }).click();
  await expect(overview).toBeHidden();
  await shot(page, 'viewer-no-minimap');
  await page.getByRole('button', { name: 'Folienübersicht einblenden' }).click();
  await expect(overview).toBeVisible();

  // Every slide of it is one the browser draws whole: it opens in the editor without LibreOffice.
  await slideButtons.nth(3).click();
  await page.getByRole('radio', { name: 'Bearbeiten' }).click();
  await expect(page.locator('[data-compose-shown]').first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'demo-editor-without-libreoffice');
  // Taken apart („Ebenen“) its group is one layer, its parts drawn by the browser – no
  // LibreOffice to draw it as one picture.
  await page.keyboard.press('l');
  const group = page.locator('[data-layer="sldemo-meilensteine"]');
  await expect(group.locator('[data-live-host]')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Die Ebenen ließen sich nicht zeichnen.')).toHaveCount(0);
  await shot(page, 'demo-ebenen-group');
  await page.keyboard.press('l');
  await page.getByRole('radio', { name: 'Besprechen' }).click();

  // Back on the home page the deck is listed.
  await page.getByRole('button', { name: 'Präsentation schließen' }).click();
  await expect(page).not.toHaveURL(/\/d\//);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Präsentationen');
  await expect(page.getByText('slider-demo').first()).toBeVisible();
  await shot(page, 'home-with-review');

  // The card's ⋯ shows on hover; a right click opens the same menu – no „Material“ any more.
  await page.getByRole('link', { name: 'slider-demo' }).first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Anpinnen' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Material' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Anpinnen' })).toHaveCount(0);

  // Without LibreOffice (this run has none) a new presentation – an ODP the browser draws whole,
  // its pictures from the server Chrome – opens in the editor and takes an edit.
  const created = await page.request.post('/api/decks/blank', { data: {} });
  expect(created.status()).toBe(201);
  const blank = (await created.json()) as { id: string };
  const editState = async () =>
    (await (await page.request.get(`/api/decks/${blank.id}/edit`)).json()) as {
      editable: boolean;
      seq: number;
      slides: { pageId: string; elements: { id: string; bbox: { x: number } }[] }[];
    };
  const opened = await editState();
  expect(opened.editable).toBe(true);
  const added = await page.request.post(`/api/decks/${blank.id}/edit/operations`, {
    data: {
      baseSeq: opened.seq,
      operations: [
        {
          type: 'addElement',
          pageId: opened.slides[0]!.pageId,
          elementId: 'slnolo01',
          kind: 'rect',
          box: { x: 0.1, y: 0.3, w: 0.25, h: 0.3 },
          fill: '#e5484d',
          stroke: null,
          paragraphs: [],
        },
      ],
    },
  });
  expect(added.ok(), await added.text()).toBe(true);
  await page.goto(`/d/${blank.id}`);
  await page.getByRole('radio', { name: 'Bearbeiten' }).click();
  await expect(page.locator('[data-compose-shown]')).toBeVisible({ timeout: 30_000 });
  // The overview's picture of the slide, as drawn at the step.
  const thumbnail = page
    .getByRole('navigation', { name: 'Folienübersicht' })
    .locator('img')
    .first();
  const drawnBefore = await thumbnail.getAttribute('src');
  // Dragged to the right on the slide: the step goes in.
  const slide = (await page.getByRole('group').first().boundingBox())!;
  const from = { x: slide.x + slide.width * 0.225, y: slide.y + slide.height * 0.45 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + slide.width * 0.04 * i, from.y);
  await page.mouse.up();
  await expect
    .poll(async () => (await editState()).slides[0]!.elements[0]?.bbox.x ?? 0, { timeout: 15_000 })
    .toBeGreaterThan(0.4);
  await page.keyboard.press('Escape');
  // Its picture drawn anew by the server Chrome, shown in the overview.
  await expect(thumbnail).not.toHaveAttribute('src', drawnBefore ?? '');
  await shot(page, 'editor-without-libreoffice');
});
