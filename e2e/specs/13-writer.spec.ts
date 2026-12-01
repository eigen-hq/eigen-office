import { readFile } from 'node:fs/promises';
import { expect, shot, test } from '../support';

// Without a server Chrome (CI) the document's PDF is refused: its 400 is expected.
test.use({ allowConsoleErrors: [/status of 400 .*\/api\/documents\/[^/]+\/pdf\)$/] });

test('Writer keeps what is typed, and a comment on it takes replies and offers the AI', async ({
  page,
}) => {
  const [workspace] = (await (await page.request.get('/api/workspaces')).json()) as {
    id: string;
  }[];
  const made = await page.request.post('/api/documents', {
    data: { workspaceId: workspace!.id, title: 'Notiz', template: 'plain' },
  });
  expect(made.status()).toBe(201);
  const document = (await made.json()) as { id: string };

  await page.goto(`/t/${document.id}`);
  const first = page.locator('.writer-stack .writer-flow [data-p]').first();
  await first.click();
  await page.keyboard.type('Hallo Writer');
  type Opened = { content: { blocks: { id: string; runs?: { text: string }[] }[] } };
  // Saved is said by nothing (only offline is): the file holds the words.
  await expect
    .poll(async () => {
      const read = (await (
        await page.request.get(`/api/documents/${document.id}`)
      ).json()) as Opened;
      return read.content.blocks[0]?.runs?.map((run) => run.text).join('');
    })
    .toBe('Hallo Writer');
  // „Als PDF herunterladen“ in the pill: its pages as the server's Chrome prints them (W1). CI
  // has no server Chrome (and e2e no LibreOffice): there the PDF is refused, said in a toast.
  const pdfButton = page.getByRole('button', { name: 'Als PDF herunterladen' });
  await expect(pdfButton).toBeVisible();
  const asked = await page.request.get(`/api/documents/${document.id}/pdf`);
  if (asked.status() === 200) {
    const [pdf] = await Promise.all([page.waitForEvent('download'), pdfButton.click()]);
    expect(pdf.suggestedFilename()).toBe('Notiz.pdf');
    const bytes = (await readFile(await pdf.path())).toString('latin1');
    expect(bytes.startsWith('%PDF')).toBe(true);
    expect(bytes.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
    expect(bytes).toMatch(/\/MediaBox\s*\[0 0 59\d\.\d+ 84\d\.\d+\]/);
  } else {
    expect(asked.status()).toBe(400);
    await pdfButton.click();
    await expect(
      page.getByText('Aus diesem Dokument lässt sich gerade kein PDF machen.'),
    ).toBeVisible();
  }
  await shot(page, 'writer-pdf');
  const opened = (await (await page.request.get(`/api/documents/${document.id}`)).json()) as Opened;
  const commented = await page.request.post(`/api/documents/${document.id}/comments`, {
    data: {
      id: crypto.randomUUID(),
      parentId: null,
      body: 'Bitte freundlicher',
      anchor: { paragraphId: opened.content.blocks[0]!.id, start: 0, end: 5, quote: 'Hallo' },
    },
  });
  expect(commented.status()).toBe(201);

  await page.reload();
  await expect(page.locator('.writer-stack .writer-flow [data-p]').first()).toHaveText(
    'Hallo Writer',
  );
  await page.locator('[data-thread]').first().click();
  // A combobox, as on a slide: it suggests people after `@`.
  const reply = page.getByRole('combobox', { name: 'Antwort senden' });
  await reply.fill('Mach das bitte');
  // Offered, not asked: the instance's AI is not part of this suite.
  await expect(
    page.getByRole('button', { name: 'Senden und die KI den Text ändern lassen' }),
  ).toBeEnabled();
  await reply.press('Enter');
  await expect(page.getByText('Mach das bitte')).toBeVisible();
  await expect(page.locator('[data-ai-proposal]')).toHaveCount(0);
  await shot(page, 'writer-comment');

  // „Seitenfarbe“: dark sheets at once, and still so after a reload.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Seitenfarbe/ }).click();
  await page.getByRole('button', { name: 'Dunkel', exact: true }).click();
  await expect(page.locator('[data-pages]')).toHaveAttribute('data-pages', 'dark');
  await page.reload();
  await expect(page.locator('[data-pages]')).toHaveAttribute('data-pages', 'dark');
});
