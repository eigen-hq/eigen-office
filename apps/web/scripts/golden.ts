/**
 * Golden pictures (docs/plan-eigenes-format.md, Phase 0): LibreOffice draws the corpus
 * (`corpus.ts`) once, as the product draws a slide today (PDF from soffice, pdf.js, 3840 px WebP),
 * so later comparisons need no LibreOffice. Slider's templates are drawn one slide per layout
 * (`odpLayoutDeck`, their content is on the master pages); every other file its visible slides.
 *
 *   bun apps/web/scripts/golden.ts [--force]
 *
 * Writes `$SLIDER_GOLDEN` (default `~/.slider-golden/`): `<group>/<name>/NN.webp` (NN = slide
 * index in the drawn deck, from 01) and a `manifest.json` each – the file's SHA-256, which
 * slides were drawn, LibreOffice's version. A file whose manifest names the same bytes is
 * skipped unless `--force`. Needs LibreOffice.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { OdpDocument } from '../../../packages/odp/src/index';
import { odpLayoutDeck } from '../../api/src/import/master-deck';
import { createLibreOfficePdf, findSoffice } from '../../api/src/import/libreoffice';
import { rasterizePdf } from '../../api/src/import/pdf-pages';
import { silentLogger } from '../../api/src/logger';
import { loadCorpus } from './corpus';

const force = process.argv.includes('--force');
const out = path.resolve(process.env.SLIDER_GOLDEN ?? path.join(os.homedir(), '.slider-golden'));
const binary = await findSoffice({ configured: process.env.LIBREOFFICE_PATH || null });
if (!binary) throw new Error('soffice not found');
const version = (await Bun.$`${binary} --version`.quiet().nothrow()).stdout.toString().trim();
const toPdf = createLibreOfficePdf({ binary, log: silentLogger });

const slug = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'unbenannt';

let drawn = 0;
let skipped = 0;
const failed: string[] = [];
for (const file of await loadCorpus()) {
  const dir = path.join(out, file.group, slug(file.name));
  const sha256 = createHash('sha256').update(file.bytes).digest('hex');
  const manifestPath = path.join(dir, 'manifest.json');
  if (!force && existsSync(manifestPath)) {
    const kept = JSON.parse(await readFile(manifestPath, 'utf8')) as { sha256?: string };
    if (kept.sha256 === sha256) {
      skipped++;
      continue;
    }
  }
  try {
    const document = await OdpDocument.open(file.bytes);
    let deck: OdpDocument;
    if (file.group === 'templates') {
      deck = await OdpDocument.open(await odpLayoutDeck(document));
    } else {
      // LibreOffice draws a presentation; a template would open as a new, unnamed one.
      deck = document;
      deck.markAsPresentation();
    }
    const bytes = await deck.toBytes();
    const slides = (await OdpDocument.open(bytes)).slides();
    const visible = slides.filter((slide) => !slide.hidden).map((slide) => slide.index);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    let page = 0;
    await rasterizePdf(await toPdf(bytes), async (images) => {
      const index = visible[page++] ?? slides.length + page;
      await writeFile(path.join(dir, `${String(index + 1).padStart(2, '0')}.webp`), images.image);
    });
    if (page !== visible.length)
      throw new Error(`${page} Seiten, ${visible.length} sichtbare Folien`);
    await writeFile(
      manifestPath,
      JSON.stringify(
        {
          group: file.group,
          name: file.name,
          sha256,
          drawn: file.group === 'templates' ? 'layouts' : 'slides',
          slides: visible.map((index) => index + 1),
          libreoffice: version,
          width: 3840,
          created: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    drawn++;
    console.info(`${file.group}/${file.name}: ${visible.length} Folien`);
  } catch (error) {
    failed.push(`${file.group}/${file.name}: ${String(error).slice(0, 160)}`);
  }
}
console.info(
  `\n${drawn} gezeichnet, ${skipped} unverändert übersprungen, ${failed.length} Fehler → ${out}`,
);
for (const line of failed) console.info(`  ${line}`);
process.exit(failed.length ? 1 : 0);
