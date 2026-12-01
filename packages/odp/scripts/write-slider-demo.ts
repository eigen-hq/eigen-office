/**
 * Writes `e2e/fixtures/slider-demo.odp`, the German demo deck („Q4 Strategie 2026“) the e2e suite
 * and api tests upload: five visible slides and one hidden, a picture, a group of three boxes.
 * Built from the blank deck with the editor's own steps, so every element is one the browser
 * draws whole (`browserDrawsWhole`) – the editor opens it without LibreOffice.
 *
 *   cd packages/odp && bun scripts/write-slider-demo.ts
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { RichParagraph, SlideOperation } from '@slider/shared';
import { blankOdp } from '../src/blank';
import { OdpDocument, type OdpImage } from '../src/document';

const OUT = new URL('../../../e2e/fixtures/slider-demo.odp', import.meta.url);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** A PNG of `width` × `height`, each pixel's RGB from `pixel`. */
function png(width: number, height: number, pixel: (x: number, y: number) => number[]): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set(pixel(x, y), y * (width * 3 + 1) + 1 + x * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** A soft blue-to-violet gradient with a horizon line, standing in for a product screenshot. */
const roadmap: OdpImage = {
  bytes: png(320, 180, (x, y) => {
    const t = x / 319;
    if (Math.abs(y - 120) < 2) return [255, 255, 255];
    return [Math.round(37 + t * 102), Math.round(99 - t * 7), Math.round(235 + t * 11)];
  }),
  mediaType: 'image/png',
  width: 320,
  height: 180,
};

const run = (text: string, size: number, more: { bold?: boolean; color?: string } = {}) => ({
  text,
  font: 'Inter',
  size,
  color: more.color ?? '#1e293b',
  bold: more.bold ?? false,
  italic: false,
  underline: false,
});
const lines = (texts: string[], size: number, more?: { bold?: boolean; color?: string }) =>
  texts.map((text): RichParagraph => ({ align: 'left', runs: [run(text, size, more)] }));

let ids = 0;
const text = (pageId: string, box: Box, paragraphs: RichParagraph[]) =>
  ({
    type: 'addElement',
    pageId,
    elementId: `sldemo-${++ids}`,
    kind: 'text',
    box,
    fill: null,
    stroke: null,
    paragraphs,
  }) satisfies SlideOperation;
const rect = (pageId: string, box: Box, fill: string, paragraphs: RichParagraph[] = []) =>
  ({
    type: 'addElement',
    pageId,
    elementId: `sldemo-${++ids}`,
    kind: 'rect',
    box,
    fill,
    stroke: null,
    paragraphs,
  }) satisfies SlideOperation;
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const title = (pageId: string, words: string) =>
  text(pageId, { x: 0.07, y: 0.08, w: 0.86, h: 0.14 }, lines([words], 36, { bold: true }));

const slides: { name: string; hidden?: boolean; build: (pageId: string) => SlideOperation[] }[] = [
  {
    name: 'Q4 Strategie 2026',
    build: (page) => [
      text(page, { x: 0.07, y: 0.32, w: 0.86, h: 0.18 }, lines(['Q4 Strategie 2026'], 48, { bold: true })),
      text(page, { x: 0.07, y: 0.52, w: 0.86, h: 0.1 }, lines(['Vertriebs- und Produktplanung | Führungskreis'], 22, { color: '#475569' })),
    ],
  },
  {
    name: 'Agenda',
    build: (page) => [
      title(page, 'Agenda'),
      text(
        page,
        { x: 0.07, y: 0.28, w: 0.86, h: 0.55 },
        lines(
          [
            'Rückblick Q3: Ziele und Ergebnisse',
            'Umsatz nach Region',
            'Produkt-Roadmap bis Jahresende',
            'Nächste Schritte und Verantwortlichkeiten',
          ],
          24,
        ),
      ),
    ],
  },
  {
    name: 'Umsatz nach Region',
    build: (page) => [
      title(page, 'Umsatz nach Region'),
      text(
        page,
        { x: 0.07, y: 0.28, w: 0.86, h: 0.42 },
        lines(
          [
            'DACH: 12,4 Mio. € in Q3, 13,8 Mio. € geplant für Q4 (+11 %)',
            'Nordeuropa: 6,1 Mio. € in Q3, 6,9 Mio. € geplant für Q4 (+13 %)',
            'Südeuropa: 4,7 Mio. € in Q3, 4,9 Mio. € geplant für Q4 (+4 %)',
            'Gesamt: 23,2 Mio. € in Q3, 25,6 Mio. € geplant für Q4 (+10 %)',
          ],
          20,
        ),
      ),
      rect(
        page,
        { x: 0.07, y: 0.76, w: 0.86, h: 0.1 },
        '#f1f5f9',
        lines(['Planwerte vorbehaltlich der Budgetfreigabe im Oktober.'], 16, { color: '#334155' }),
      ),
    ],
  },
  {
    name: 'Produkt-Roadmap',
    build: (page) => {
      const boxes = [
        rect(page, { x: 0.65, y: 0.28, w: 0.28, h: 0.17 }, '#2563eb', lines(['Oktober: Beta für Pilotkunden'], 16, { bold: true, color: '#ffffff' })),
        rect(page, { x: 0.65, y: 0.48, w: 0.28, h: 0.17 }, '#0ea5e9', lines(['November: Rollout DACH'], 16, { bold: true, color: '#ffffff' })),
        rect(page, { x: 0.65, y: 0.68, w: 0.28, h: 0.17 }, '#10b981', lines(['Dezember: Allgemeine Verfügbarkeit'], 16, { bold: true, color: '#ffffff' })),
      ];
      return [
        title(page, 'Produkt-Roadmap'),
        {
          type: 'addImage',
          pageId: page,
          elementId: `sldemo-${++ids}`,
          box: { x: 0.07, y: 0.28, w: 0.53, h: 0.57 },
          imageId: 'roadmap',
        },
        ...boxes,
        {
          type: 'groupElements',
          elementIds: boxes.map((box) => box.elementId),
          newElementId: 'sldemo-meilensteine',
        },
      ];
    },
  },
  {
    name: 'Backup: Detailzahlen pro Land',
    hidden: true,
    build: (page) => [
      title(page, 'Backup: Detailzahlen pro Land'),
      text(
        page,
        { x: 0.07, y: 0.28, w: 0.86, h: 0.4 },
        lines(['Deutschland 8,9 Mio. €', 'Österreich 2,1 Mio. €', 'Schweiz 1,4 Mio. €'], 22),
      ),
    ],
  },
  {
    name: 'Vielen Dank',
    build: (page) => [
      text(page, { x: 0.07, y: 0.34, w: 0.86, h: 0.16 }, lines(['Vielen Dank'], 48, { bold: true })),
      text(page, { x: 0.07, y: 0.52, w: 0.86, h: 0.1 }, lines(['Fragen & Diskussion'], 22, { color: '#475569' })),
      rect(page, { x: 0.45, y: 0.66, w: 0.1, h: 0.01 }, '#2563eb'),
    ],
  },
];

const document = await OdpDocument.open(await blankOdp(new Date('2026-12-01T00:00:00Z')));
document.ensureIds();
const first = document.pageIds()[0]!;
const operations: SlideOperation[] = [];
const pages = slides.map((_, index) => (index === 0 ? first : `sldemo-page${index + 1}`));
for (const [index, page] of pages.entries()) {
  if (index > 0) {
    operations.push({ type: 'addSlide', like: first, newPageId: page, after: pages[index - 1]! });
  }
}
for (const [index, slide] of slides.entries()) {
  operations.push(...slide.build(pages[index]!));
  if (slide.hidden) operations.push({ type: 'setSlideHidden', pageId: pages[index]!, hidden: true });
}
document.apply(operations, new Map([['roadmap', roadmap]]));
// Each slide named by its title: the deck's slides are listed and announced by it.
for (const [index, slide] of slides.entries()) {
  const xml = document.slideXml(index);
  document.replaceSlide(index, xml.replace(/draw:name="[^"]*"/, `draw:name="${slide.name}"`), {
    trusted: true,
  });
}
writeFileSync(OUT, await document.toBytes());
console.log(`wrote ${OUT.pathname}`);
