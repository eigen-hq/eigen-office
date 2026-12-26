import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { zipEntriesAtMost, type WriterOperation, type WriterParagraphBlock } from '@slider/shared';
import { OdtDocument, OdtError } from '../src';
import { blankOdt } from '../src/blank';

const paragraph = (document: OdtDocument, id: string) => {
  const found = document
    .blocks()
    .flatMap((block) =>
      block.type === 'paragraph'
        ? [block]
        : block.rows.flatMap((row) => row.flatMap((cell) => cell.blocks)),
    )
    .find((block) => block.id === id);
  if (!found) throw new Error(`no paragraph ${id}`);
  return found;
};
const words = (block: WriterParagraphBlock) => block.runs.map((run) => run.text).join('');

const partOf = async (bytes: Uint8Array, path: string) =>
  (await (await JSZip.loadAsync(bytes)).file(path)?.async('string')) ?? '';
/** The file with places of its parts written anew, each named by its words there. */
const rewritten = async (bytes: Uint8Array, path: string, places: Record<string, string>) => {
  let xml = await partOf(bytes, path);
  for (const [from, to] of Object.entries(places)) {
    expect(xml).toContain(from);
    xml = xml.replace(from, to);
  }
  const zip = await JSZip.loadAsync(bytes);
  zip.file(path, xml);
  return zip.generateAsync({ type: 'uint8array' });
};
/** An empty paragraph of the new document, as it stands in the file. */
const emptyLine = (id: string) => `<text:p xml:id="${id}" text:style-name="Text_20_body"></text:p>`;

describe('a text document', () => {
  it('reads as paragraphs with ids and writes steps back into the file: formats, lists, cells – the rest stays', async () => {
    const blank = await blankOdt(new Date(0), 'Bericht');
    // Counts a zip's entries in its bytes, before any is read – whatever its end record claims.
    {
      const many = new JSZip();
      for (let index = 0; index < 30; index += 1) many.file(`p${index}.xml`, '');
      const bytes = await many.generateAsync({ type: 'uint8array' });
      expect(zipEntriesAtMost(bytes, 30)).toBe(true);
      expect(zipEntriesAtMost(bytes, 29)).toBe(false);
      const end = bytes.length - 22;
      const forged = bytes.slice();
      // „One entry, a directory of 50 bytes“.
      forged.set([1, 0, 1, 0, 50, 0, 0, 0], end + 8);
      expect(zipEntriesAtMost(forged, 29)).toBe(false);
      // „Look in the zip64 record“, with none where one is looked for.
      forged.set([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255], end + 8);
      expect(zipEntriesAtMost(forged, 29)).toBe(false);
      expect(zipEntriesAtMost(new Uint8Array([1, 2, 3]), 1)).toBe(true);
    }
    expect((await OdtDocument.open(blank)).page()).toMatchObject({ numbers: false });
    // A head, a foot with the page's number and a table, as another program writes them.
    const cell = (id: string) =>
      `<table:table-cell office:value-type="string"><text:p xml:id="${id}"/></table:table-cell>`;
    const table = `<table:table table:name="t1" table:style-name="Eigen"><table:table-column table:number-columns-repeated="2"/><table:table-row>${cell('c1')}${cell('c2')}</table:table-row><table:table-row>${cell('c5')}${cell('c6')}</table:table-row></table:table>`;
    const bytes = await rewritten(
      await rewritten(blank, 'content.xml', { [emptyLine('w3')]: `${emptyLine('w3')}${table}` }),
      'styles.xml',
      {
        'fo:margin-left="2.5cm"': 'fo:margin-left="3cm"',
        '<style:master-page style:name="Standard" style:page-layout-name="Mpm1"/>':
          '<style:master-page style:name="Standard" style:page-layout-name="Mpm1"><style:header><text:p text:style-name="Header">Angebot<text:s/>Müller</text:p></style:header><style:footer><text:p text:style-name="Footer">Vertraulich</text:p><text:p text:style-name="Footer"><text:page-number text:select-page="current">1</text:page-number></text:p></style:footer></style:master-page>',
      },
    );
    const document = await OdtDocument.open(bytes);
    const page = { numbers: true, header: 'Angebot Müller', footer: 'Vertraulich' };
    expect(document.page()).toMatchObject(page);
    expect(document.page().width).toBeCloseTo(595.3, 0);
    expect(document.page().marginLeft).toBeCloseTo(85, 0);
    expect(document.blocks().map((block) => block.id)).toEqual([
      'w1',
      'w2',
      'w3',
      't1',
      'w4',
      'w5',
      'w6',
      'w7',
      'w8',
      'w9',
    ]);
    expect(paragraph(document, 'w1')).toMatchObject({ kind: 'title', look: { size: 28 } });
    expect(paragraph(document, 'w2')).toMatchObject({ kind: 'heading', level: 1 });

    const operations: WriterOperation[] = [
      {
        type: 'setParagraph',
        id: 'w3',
        paragraph: {
          kind: 'text',
          runs: [
            { text: 'Hallo ' },
            { text: 'fett', bold: true },
            { text: '  und ' },
            { text: 'Link', link: 'https://example.org' },
            { text: ' Ende ' },
          ],
        },
      },
      {
        type: 'insertParagraph',
        id: 'a1',
        afterId: 'w3',
        paragraph: { kind: 'text', list: { kind: 'bullet', level: 0 }, runs: [{ text: 'Eins' }] },
      },
      {
        type: 'insertParagraph',
        id: 'a2',
        afterId: 'a1',
        paragraph: {
          kind: 'text',
          list: { kind: 'bullet', level: 1 },
          runs: [{ text: 'Zwei', italic: true, color: '#aa0000' }],
        },
      },
      {
        type: 'insertParagraph',
        id: 'a3',
        afterId: 'a2',
        paragraph: { kind: 'text', list: { kind: 'number', level: 0 }, runs: [{ text: 'Drei' }] },
      },
      // In the middle of a list: the list parts there.
      {
        type: 'insertParagraph',
        id: 'a4',
        afterId: 'a1',
        paragraph: { kind: 'quote', align: 'center', runs: [{ text: 'Zitat', italic: true }] },
      },
      {
        type: 'setParagraph',
        id: 'c1',
        paragraph: { kind: 'text', runs: [{ text: 'Zelle', highlight: '#ffff00' }] },
      },
      {
        type: 'setParagraph',
        id: 'c2',
        paragraph: { kind: 'preformatted', runs: [{ text: 'const a = 1;' }] },
      },
      { type: 'setParagraph', id: 'gone', paragraph: { kind: 'text', runs: [] } },
      { type: 'remove', id: 'w5' },
      {
        type: 'setParagraph',
        id: 'w4',
        paragraph: {
          kind: 'heading',
          level: 3,
          breakBefore: true,
          runs: [{ text: 'Neue Seite', bold: true }],
        },
      },
    ];
    // What names a paragraph that is gone is left out; the others go in.
    expect(document.apply(operations)).toEqual([7]);
    expect(document.changed).toBe(true);
    expect(() =>
      document.apply([
        { type: 'insertParagraph', id: 'a1', paragraph: { kind: 'text', runs: [] } },
      ]),
    ).toThrow(OdtError);

    const written = await document.toBytes();
    const again = await OdtDocument.open(written);
    expect(again.page()).toMatchObject(page);
    expect(again.blocks().map((block) => block.id)).toEqual([
      'w1',
      'w2',
      'w3',
      'a1',
      'a4',
      'a2',
      'a3',
      't1',
      'w4',
      'w6',
      'w7',
      'w8',
      'w9',
    ]);
    const third = paragraph(again, 'w3');
    expect(words(third)).toBe('Hallo fett  und Link Ende ');
    expect(third.runs[1]).toMatchObject({ text: 'fett', bold: true });
    expect(third.runs[3]).toMatchObject({ link: 'https://example.org', underline: true });
    expect(paragraph(again, 'a1').list).toEqual({ kind: 'bullet', level: 0 });
    expect(paragraph(again, 'a2')).toMatchObject({
      list: { kind: 'bullet', level: 1 },
      runs: [{ italic: true, color: '#aa0000' }],
    });
    expect(paragraph(again, 'a3').list).toEqual({ kind: 'number', level: 0 });
    expect(paragraph(again, 'a4')).toMatchObject({ kind: 'quote', align: 'center' });
    expect(paragraph(again, 'a4').list).toBeUndefined();
    expect(paragraph(again, 'w4')).toMatchObject({ kind: 'heading', level: 3, breakBefore: true });
    const cells = again.blocks().find((block) => block.type === 'table');
    expect(
      cells?.type === 'table' && cells.rows.map((row) => row.map((cell) => cell.blocks[0]?.id)),
    ).toEqual([
      ['c1', 'c2'],
      ['c5', 'c6'],
    ]);
    expect(paragraph(again, 'c1').runs[0]).toMatchObject({ highlight: '#ffff00' });
    // Writer's own styles beyond headings: added on demand, read back as their kind.
    expect(paragraph(again, 'c2')).toMatchObject({
      kind: 'preformatted',
      look: { font: 'Liberation Mono' },
    });
    expect(again.text()).toContain('Neue Seite');
    expect(await partOf(written, 'content.xml')).toContain('table:style-name="Eigen"');

    // A write-protected section (Writer's „Schreibschutz“): nothing in it is changed or deleted,
    // what is put beside it stays outside. A block of the file is never moved.
    const section = (inner: string) =>
      `<text:section text:name="Gesperrt" text:protected="true">${inner}</text:section>`;
    const locked = await OdtDocument.open(
      await rewritten(bytes, 'content.xml', {
        [table]: section(table),
        [emptyLine('w9')]: section(emptyLine('w9')),
      }),
    );
    expect(locked.blocks().filter((block) => block.protect)).toMatchObject([
      { id: 't1' },
      { id: 'w9' },
    ]);
    const no = { kind: 'text' as const, runs: [{ text: 'Nein' }] };
    expect(
      locked.apply([
        { type: 'setParagraph', id: 'w9', paragraph: no },
        { type: 'setParagraph', id: 'c1', paragraph: no },
        { type: 'remove', id: 'w9' },
        { type: 'remove', id: 't1' },
        { type: 'moveBlock', id: 'w1', afterId: 'w2' },
        { type: 'insertParagraph', id: 'n1', afterId: 't1', paragraph: no },
      ]),
    ).toEqual([0, 1, 2, 3, 4]);
    const kept = await OdtDocument.open(await locked.toBytes());
    expect(kept.blocks().map((block) => [block.id, block.protect ?? false])).toEqual([
      ['w1', false],
      ['w2', false],
      ['w3', false],
      ['t1', true],
      ['n1', false],
      ['w4', false],
      ['w5', false],
      ['w6', false],
      ['w7', false],
      ['w8', false],
      ['w9', true],
    ]);
    expect(kept.text().match(/Nein/g)).toHaveLength(1);

    // Pictures are read, never written: one alone in its paragraph (with who took it, as on a
    // slide), one in a line as one character of it, one beside the text.
    const path = 'Pictures/a.png';
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const credit = {
      name: 'Ana Berg',
      profileUrl: 'https://unsplash.com/@ana',
      photoUrl: 'https://unsplash.com/photos/abc',
    };
    const frame = (anchor: string, more = '') =>
      `<draw:frame text:anchor-type="${anchor}" svg:width="40pt" svg:height="20pt"><draw:image xlink:href="${path}"/>${more}</draw:frame>`;
    const filled = (id: string, inner: string) => emptyLine(id).replace('></', `>${inner}</`);
    const pictures = await JSZip.loadAsync(
      await rewritten(blank, 'content.xml', {
        [emptyLine('w5')]: filled(
          'w5',
          frame(
            'as-char',
            `<svg:desc>Foto von ${credit.name} (${credit.profileUrl}) auf Unsplash (${credit.photoUrl})</svg:desc>`,
          ),
        ),
        [emptyLine('w7')]: filled('w7', `vor ${frame('as-char')} nach`),
        [emptyLine('w9')]: filled('w9', `${frame('paragraph')}daneben`),
      }),
    );
    pictures.file(path, png);
    const shown = await OdtDocument.open(await pictures.generateAsync({ type: 'uint8array' }));
    const picture = { path, width: 40, height: 20 };
    expect(paragraph(shown, 'w5')).toMatchObject({
      locked: true,
      runs: [],
      pictures: [{ ...picture, credit }],
    });
    const inLine = paragraph(shown, 'w7');
    expect(inLine.locked).toBeUndefined();
    expect(inLine.pictures).toBeUndefined();
    expect(inLine.runs).toEqual([{ text: 'vor ' }, { text: '\uFFFC', picture }, { text: ' nach' }]);
    expect(paragraph(shown, 'w9')).toMatchObject({ pictures: [picture] });
    // The one beside the text stays through new words, and so do the bytes of all.
    expect(shown.apply([{ type: 'setParagraph', id: 'w9', paragraph: no }])).toEqual([]);
    const shownBytes = await shown.toBytes();
    const besides = paragraph(await OdtDocument.open(shownBytes), 'w9');
    expect(besides).toMatchObject({ pictures: [picture], runs: [{ text: 'Nein' }] });
    expect(await (await JSZip.loadAsync(shownBytes)).file(path)?.async('uint8array')).toEqual(png);

    {
      // A font and a size set by hand: written into the stretch's style, a font the file did not
      // name yet declared – read back the same; the paragraph's own write no style at all.
      const own = paragraph(again, 'w9').look!;
      const runs = [
        { text: 'gross', font: 'Comic Neue', size: 21.5 },
        { text: ' eigen', font: own.font, size: own.size },
        { text: ' fett', bold: true, size: 9 },
      ];
      expect(
        again.apply([{ type: 'setParagraph', id: 'w9', paragraph: { kind: 'text', runs } }]),
      ).toEqual([]);
      const fontBytes = await again.toBytes();
      const fontXml = await partOf(fontBytes, 'content.xml');
      expect(fontXml).toMatch(
        /<office:font-face-decls>.*<style:font-face style:name="Comic Neue" svg:font-family="&apos;Comic Neue&apos;"\/>.*<\/office:font-face-decls>\s*<office:automatic-styles>/s,
      );
      expect(fontXml).toMatch(/style:font-name="Comic Neue"[^>]*fo:font-size="21\.5pt"/);
      expect(fontXml).toMatch(/style:font-size-asian="21\.5pt"/);
      expect(fontXml).toMatch(/>gross<\/text:span><text:s\/>eigen<text:span/);
      const fonts = await OdtDocument.open(fontBytes);
      expect(paragraph(fonts, 'w9').runs.map(({ style: _style, ...run }) => run)).toEqual([
        { text: 'gross', font: 'Comic Neue', size: 21.5 },
        { text: ' eigen' },
        { text: ' fett', bold: true, size: 9 },
      ]);
      // Set back to the paragraph's own: no font, no size is left on the words.
      expect(
        fonts.apply([
          {
            type: 'setParagraph',
            id: 'w9',
            paragraph: { kind: 'text', runs: [{ text: 'gross eigen fett' }] },
          },
        ]),
      ).toEqual([]);
      const plain = paragraph(await OdtDocument.open(await fonts.toBytes()), 'w9');
      expect(plain.runs).toEqual([{ text: 'gross eigen fett' }]);
    }

    // A file of another program: its paragraphs get ids, the same ones each time it is read.
    const foreign = new JSZip();
    foreign.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
    foreign.file(
      'content.xml',
      '<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:p>Eins <text:span>zwei</text:span><text:s text:c="2"/>drei</text:p><text:list><text:list-item><text:p>Punkt</text:p></text:list-item></text:list><text:p><text:date>heute</text:date></text:p></office:text></office:body></office:document-content>',
    );
    const other = await OdtDocument.open(await foreign.generateAsync({ type: 'uint8array' }));
    // Its merged cells read as merged: the covered ones are no cells, the columns still count.
    const cellXml = (inner: string) =>
      `<table:table-cell ${inner}><text:p>x</text:p></table:table-cell>`;
    foreign.file(
      'content.xml',
      `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"><office:body><office:text><table:table table:name="T"><table:table-column table:number-columns-repeated="3"/><table:table-row>${cellXml('table:number-columns-spanned="2"')}<table:covered-table-cell/>${cellXml('table:number-rows-spanned="2"')}</table:table-row><table:table-row>${cellXml('')}${cellXml('')}<table:covered-table-cell/></table:table-row></table:table><text:p/></office:text></office:body></office:document-content>`,
    );
    const spans = await OdtDocument.open(await foreign.generateAsync({ type: 'uint8array' }));
    const read = spans.blocks()[0];
    expect(read?.type === 'table' && read.columns).toHaveLength(3);
    expect(
      read?.type === 'table' &&
        read.rows.map((row) => row.map((cell) => [cell.colSpan ?? 1, cell.rowSpan ?? 1])),
    ).toEqual([
      [
        [2, 1],
        [1, 2],
      ],
      [
        [1, 1],
        [1, 1],
      ],
    ]);
    expect(other.blocks().map((block) => block.id)).toEqual(['w1', 'w2', 'w3']);
    expect(words(paragraph(other, 'w1'))).toBe('Eins zwei  drei');
    expect(paragraph(other, 'w2').list).toEqual({ kind: 'bullet', level: 0 });
    // A date the program fills in: shown, never rewritten by hand.
    expect(paragraph(other, 'w3')).toMatchObject({ locked: true });
    // A format and a link it has no styles for: they are added to it.
    other.apply([
      {
        type: 'setParagraph',
        id: 'w1',
        paragraph: { kind: 'preformatted', runs: [{ text: 'a', link: 'https://example.org' }] },
      },
    ]);
    expect(paragraph(await OdtDocument.open(await other.toBytes()), 'w1')).toMatchObject({
      kind: 'preformatted',
      look: { font: 'Liberation Mono', size: 10 },
      runs: [{ text: 'a', link: 'https://example.org', underline: true, color: '#003399' }],
    });
    await expect(OdtDocument.open(new Uint8Array([1, 2, 3]))).rejects.toThrow(OdtError);

    // A line spacing of its own is the paragraph's word; its look stays the format's.
    {
      const fresh = await OdtDocument.open(blank);
      const before = { text: paragraph(fresh, 'w3').look, heading: paragraph(fresh, 'w2').look };
      expect(
        fresh.apply([
          {
            type: 'setParagraph',
            id: 'w3',
            paragraph: { kind: 'text', lineHeight: 2, runs: [{ text: 'Weit' }] },
          },
          {
            type: 'setParagraph',
            id: 'w2',
            paragraph: {
              kind: 'heading',
              level: 1,
              lineHeight: 1.15,
              runs: [
                { text: 'Eng', italic: true },
                { text: ' fett', bold: true, italic: true },
              ],
            },
          },
        ]),
      ).toEqual([]);
      const read = await OdtDocument.open(await fresh.toBytes());
      expect(paragraph(read, 'w3')).toMatchObject({ lineHeight: 2 });
      expect(paragraph(read, 'w3').look).toEqual(before.text);
      const head = paragraph(read, 'w2');
      expect(head.lineHeight).toBeCloseTo(1.15, 2);
      expect(head.look).toEqual(before.heading);
      expect(head.runs.map(({ style: _style, ...run }) => run)).toEqual([
        { text: 'Eng', italic: true },
        { text: ' fett', bold: true, italic: true },
      ]);
      // „Wie das Format“: its own spacing goes, the format's shows again.
      expect(
        read.apply([
          { type: 'setParagraph', id: 'w3', paragraph: { kind: 'text', runs: [{ text: 'Weit' }] } },
        ]),
      ).toEqual([]);
      const plain = await OdtDocument.open(await read.toBytes());
      expect(paragraph(plain, 'w3').lineHeight).toBeUndefined();
    }
  });
});
