import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import JSZip from 'jszip';
import {
  behindPictureOf,
  drawnPictureOf,
  elementPaintSchema,
  isFilePicture,
  layMeasure,
  picturesInFile,
  relaidConnector,
  shapeAreaSteps,
  shapeOutlinePath,
  NO_TABLE_OPTIONS,
  namedTableDesign,
  newTablePaint,
  tableWithCells,
  tableWithHeader,
  tableWithLine,
  tableWithMerge,
  tableWithoutLine,
  tableWithSizes,
  tableWithSplit,
  tableWithStyle,
  zipEntriesAtMost,
  type AddTableOperation,
  type EditableElement,
  type InsertTableLineOperation,
  type SetTableCellsOperation,
  type SetTableHeaderOperation,
  type SetTableSizesOperation,
  type SetTableStyleOperation,
  type SlideOperation,
  type SplitTableCellOperation,
  type TablePaint,
} from '@slider/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, plainParagraph } from '@slider/shared/live-text';
import {
  OdpDocument,
  OdpError,
  drawnPicture,
  imageSize,
  isPackagePath,
  stretchedSvg,
  type OdpImage,
} from '../src';
import { OdpArchive } from '../src/archive';
import { pathOutlineOf } from '../src/outline-path';
import { element } from '../src/xml';

const DEMO = new Uint8Array(readFileSync(new URL('./fixtures/demo.odp', import.meta.url)));
/**
 * The demo's note („Hinweis“) filled with a picture outside the file: a fill the browser does not
 * draw, the shape a stand-in.
 */
const unpaintedNote = (content: string) =>
  content
    .replace(
      '</office:automatic-styles>',
      '<draw:fill-image draw:name="lost" xlink:href="https://example.invalid/lost.png"/><style:style style:name="gr-lost" style:family="graphic" style:parent-style-name="gr3"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="lost"/></style:style></office:automatic-styles>',
    )
    .replace(/(draw:name="Hinweis"[^>]*?draw:style-name=)"[^"]*"/g, '$1"gr-lost"');

const open = async () => {
  const document = await OdpDocument.open(DEMO);
  document.ensureIds();
  return document;
};

/** Writes and reads a document again, like a save and a later request do. */
const roundtrip = async (document: OdpDocument) => OdpDocument.open(await document.toBytes());

const byName = (document: OdpDocument, slide: number, name: string) => {
  const found = document.slides()[slide]?.elements.find((element) => element.name === name);
  if (!found) throw new Error(`no ${name} on slide ${slide}`);
  return found;
};

const byRole = (document: OdpDocument, slide: number, role: string) => {
  const found = document.slides()[slide]?.elements.find((element) => element.role === role);
  if (!found) throw new Error(`no ${role} on slide ${slide}`);
  return found;
};

function png(width: number, height: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height, 0x80);
  for (let y = 0; y < height; y += 1) rows[y * (width * 3 + 1)] = 0;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

describe('reading', () => {
  it('lists slides with elements, kinds, titles, hidden state and normalised boxes, unique ids surviving a save – refusing other files', async () => {
    const document = await open();
    const slides = document.slides();
    expect(slides.map((slide) => slide.title)).toEqual([
      'Q4 Strategie 2026',
      'Agenda',
      'Umsatz nach Region',
      'Produkt-Roadmap',
      expect.stringContaining('Backup'),
      'Vielen Dank',
    ]);
    expect(slides.map((slide) => slide.hidden)).toEqual([false, false, false, false, true, false]);

    expect(byName(document, 2, 'Tabelle Umsatz').kind).toBe('table');
    // A table drawn by the browser: its columns and rows as shares, each cell's line as Impress
    // draws it (0.48 pt read as 0.85), its text kerned in pairs.
    const sheet = byName(document, 2, 'Tabelle Umsatz').paint?.table;
    expect(sheet?.columns).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(sheet?.rows.map((row) => row.height)).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(sheet?.rows[0]!.cells[3]).toMatchObject({
      col: 3,
      cols: 1,
      rows: 1,
      border: { top: { width: expect.closeTo(0.8467, 3), color: '#000000' } },
      live: { padding: { top: 3.6, left: 7.2 }, paragraphs: [{ runs: [{ text: 'Veränderung' }] }] },
    });
    expect(sheet?.rows[0]!.cells[3]!.live.paragraphs[0]!.runs[0]!.kerning).toBeUndefined();
    {
      // Merged cells skip what they cover; the first column below the first row takes nothing of
      // its own style's text (Impress's) – its automatic colour white over the frame's green
      // (its „standard“: a table of no template); rows without a height as high as their text.
      const merged = await open();
      merged.addStyles(
        '<style:style style:name="tt-red" style:family="table-cell"><style:text-properties fo:color="#ff0000"/></style:style>' +
          '<style:style style:name="tt-row" style:family="table-row"><style:table-row-properties style:row-height="2cm"/></style:style>' +
          '<style:style style:name="tt-frame" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#eeeeee" fo:padding="0.1cm"/><style:text-properties fo:font-size="16pt"/></style:style>',
      );
      const cell = (text: string, span = '') =>
        `<table:table-cell table:style-name="tt-red"${span}><text:p>${text}</text:p></table:table-cell>`;
      const frame = (row: string) =>
        `<draw:frame draw:name="T" svg:x="1cm" svg:y="1cm" svg:width="9cm" svg:height="4cm"><table:table><table:table-column/><table:table-column/><table:table-column/><table:table-row ${row}>${cell('a')}${cell('b', ' table:number-columns-spanned="2"')}<table:covered-table-cell/></table:table-row><table:table-row ${row}>${cell('c')}${cell('d')}${cell('e')}</table:table-row></table:table></draw:frame>`;
      merged.insertSlide(
        0,
        `<draw:page draw:name="t">${frame('table:style-name="tt-row"')}</draw:page>`,
      );
      merged.insertSlide(
        1,
        `<draw:page draw:name="u">${frame('').replace('draw:name="T"', 'draw:name="T" draw:style-name="tt-frame"')}</draw:page>`,
      );
      const rows = merged.slides()[0]!.elements[0]!.paint!.table!.rows;
      expect(rows.map((row) => row.cells.map((one) => [one.col, one.cols]))).toEqual([
        [
          [0, 1],
          [1, 2],
        ],
        [
          [0, 1],
          [1, 1],
          [2, 1],
        ],
      ]);
      const color = (r: number, c: number) => rows[r]!.cells[c]!.live.paragraphs[0]!.runs[0]!.color;
      expect([color(0, 0), color(1, 0), color(1, 1)]).toEqual(['#ff0000', '#ffffff', '#ff0000']);
      expect(rows[0]!.cells[0]!.live.fill).toBe('#18a303');
      // The frame's own style (grey, 0.1 cm, 16 pt) never reaches its cells: „standard“'s.
      const styled = merged.slides()[1]!.elements[0]!.paint!.table!.rows;
      expect(styled.map((row) => row.height)).toEqual([0.5, 0.5]);
      const under = styled[0]!.cells[0]!.live;
      expect([
        under.fill,
        under.padding.left.toFixed(3),
        under.paragraphs[0]!.runs[0]!.size,
      ]).toEqual(['#18a303', '7.087', 18]);
      // Read as Impress reads it: header rows and row groups left out, cells placed in turn (a
      // repeated one's text in its first column), one past the columns adding one as narrow as
      // its padding; a merged cell takes the text of those it covers; banded from the first
      // row, the first even; lines collapsed to the wider; dashed, double, turned text, see-
      // through, a gradient; ruby, which the editor cannot set, painted over its base.
      const plain = await open();
      plain.addStyles(
        '<style:style style:name="tt-dash" style:family="table-cell"><loext:graphic-properties draw:fill="solid" draw:fill-color="#ff0000" draw:opacity="50%"/><style:paragraph-properties fo:border="1.5pt dashed #ff0000" style:rotation-angle="90"/><style:text-properties fo:font-variant="small-caps"/></style:style>' +
          '<style:style style:name="tt-dbl" style:family="table-cell"><loext:graphic-properties draw:fill="gradient" draw:fill-gradient-name="tt-g"/><style:paragraph-properties fo:border="2pt double #0000ff" style:border-line-width="0.03cm 0.03cm 0.06cm"/></style:style>' +
          '<style:style style:name="tt-thin" style:family="table-cell"><style:paragraph-properties fo:border="0.5pt solid #000000"/></style:style>' +
          '<draw:gradient draw:name="tt-g" draw:style="linear" draw:start-color="#000000" draw:end-color="#000080" draw:angle="90deg" draw:border="0%"/>' +
          '<style:style style:name="tt-band" style:family="table-cell"><loext:graphic-properties draw:fill="solid" draw:fill-color="#00ff00"/><style:paragraph-properties fo:border="0.5pt solid #000000"/></style:style>',
      );
      const c = (text: string, extra = '') =>
        `<table:table-cell${extra}><text:p>${text}</text:p></table:table-cell>`;
      plain.insertSlide(
        0,
        `<draw:page draw:name="o"><draw:frame draw:name="O" svg:x="1cm" svg:y="1cm" svg:width="9cm" svg:height="6cm" draw:transform="rotate (0.5) translate (2cm 8cm)"><table:table table:template-name="tt-tpl" table:use-banding-rows-styles="true"><table:table-column/><table:table-column/><table:table-header-rows><table:table-row>${c('h')}</table:table-row></table:table-header-rows><table:table-row>${c('rep', ' table:number-columns-repeated="2"')}</table:table-row><table:table-row>${c('s', ' table:number-columns-spanned="2" table:style-name="tt-dash"')}${c('t')}${c('x<text:ruby><text:ruby-base>R</text:ruby-base><text:ruby-text>r</text:ruby-text></text:ruby>', ' table:style-name="tt-dbl"')}</table:table-row><table:table-row-group><table:table-row>${c('g')}</table:table-row></table:table-row-group></table:table></draw:frame></draw:page>`,
      );
      // A template is no style the editor adds: written into the file as Impress keeps it.
      const zip = await JSZip.loadAsync(await plain.toBytes());
      const styles = await zip.file('styles.xml')!.async('string');
      zip.file(
        'styles.xml',
        styles.replace(
          '</office:styles>',
          '<table:table-template table:name="tt-tpl"><table:body table:style-name="tt-thin"/><table:even-rows table:style-name="tt-band"/><table:odd-rows table:style-name="tt-thin"/></table:table-template></office:styles>',
        ),
      );
      const odd = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      const turned = odd.slides()[0]!.elements[0]!;
      expect(turned.rotation).toBeCloseTo(331.35, 1);
      const grid = turned.paint!.table!;
      expect(grid.columns).toEqual([0.5, 0.5, 0]);
      expect(grid.minWidths?.[2]).toBeCloseTo(2.835, 2);
      const texts = grid.rows.map((row) =>
        row.cells.map((one) =>
          one.live.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('|'),
        ),
      );
      expect(texts).toEqual([
        ['rep', '', ''],
        ['s|t', 'xR'],
      ]);
      expect(grid.rows[0]!.cells[0]!.live.fill).toBe('#00ff00');
      const [spanned, double] = grid.rows[1]!.cells;
      expect(spanned).toMatchObject({
        cols: 2,
        rotate: 90,
        area: { opacity: 0.5 },
        live: {
          fill: '#ff0000',
          paragraphs: [{ runs: [{ color: '#000000' }] }, {}],
        },
        border: { top: { dash: 'dash', width: expect.closeTo(2.646, 2) } },
      });
      expect(double).toMatchObject({
        area: { gradient: { type: 'gradient' } },
        live: {
          paragraphs: [{ runs: [{ color: '#ffffff' }, { text: 'R', ruby: 'r', auto: true }] }],
        },
        border: {
          top: { double: [expect.closeTo(1.5, 1), expect.closeTo(1.5, 1), expect.closeTo(3, 1)] },
        },
      });
      // The thin line above the dashed one gives way to it.
      expect(grid.rows[0]!.cells[0]!.border.bottom).toBeNull();
    }
    // A table made in Slider (`addTable`) reads back as the editor draws it at once (`@slider/
    // shared`'s `newTablePaint`, `tableWith…`): cells named, typable, lines and areas collapsed
    // alike – its text typed into a cell, cells filled and lined, rows and columns added and
    // deleted, the header taken off.
    {
      const made = await open();
      const pageId = made.pageIds()[0]!;
      const style = { ...DEFAULT_STYLE, color: '#333333' };
      const add: AddTableOperation = {
        type: 'addTable',
        pageId,
        elementId: 'sltable1',
        box: { x: 0.1, y: 0.2, w: 0.6, h: 0.4 },
        rows: 3,
        cols: 3,
        header: true,
        headerFill: '#1e40af',
        headerColor: '#ffffff',
        fill: null,
        line: { color: '#333333', width: 1 },
        text: style,
      };
      const tableOf = () =>
        made.slides()[0]!.elements.find((item) => item.id === 'sltable1')!.paint!.table!;
      // Paragraphs aside (the browser makes them its way), shares to a ten-thousandth: the
      // drawing alike.
      const share = (value: number) => Math.round(value * 1e4) / 1e4;
      const shape = (table: TablePaint) => ({
        ...table,
        columns: table.columns.map(share),
        rows: table.rows.map((row) => ({
          ...row,
          height: share(row.height),
          cells: row.cells.map((one) => ({ ...one, live: { ...one.live, paragraphs: 0 } })),
        })),
      });
      made.apply([add]);
      let table = tableOf();
      expect(made.slides()[0]!.elements.find((item) => item.id === 'sltable1')).toMatchObject({
        kind: 'table',
        name: 'Tabelle 1',
      });
      expect(shape(table)).toEqual(shape(newTablePaint(add, plainParagraph)));
      expect(table.rows[0]!.cells[0]!.live.paragraphs[0]!.mark).toMatchObject({
        color: '#ffffff',
        bold: true,
      });
      const cells: SetTableCellsOperation = {
        type: 'setTableCells',
        elementId: 'sltable1',
        cellIds: ['sltable1-c1-1', 'sltable1-c1-2'],
        fill: '#ffcc00',
        lines: { which: 'outer', line: { color: '#ff0000', width: 2 } },
        verticalAlign: 'middle',
      };
      made.apply([
        {
          type: 'setRichText',
          elementId: 'sltable1',
          cellId: 'sltable1-c1-1',
          paragraphs: [{ align: 'center', runs: [{ ...style, text: 'Hallo' }] }],
        },
        cells,
      ]);
      expect(shape(tableOf())).toEqual(shape(tableWithCells(table, cells)));
      table = tableOf();
      expect(table.rows[1]!.cells[1]).toMatchObject({
        typable: true,
        live: { paragraphs: [{ align: 'center', runs: [{ text: 'Hallo' }] }] },
      });
      const row: InsertTableLineOperation = {
        type: 'insertTableLine',
        elementId: 'sltable1',
        axis: 'row',
        cellId: 'sltable1-c1-1',
        side: 'after',
        cellIds: ['slnewaa1', 'slnewaa2', 'slnewaa3'],
      };
      const column: InsertTableLineOperation = {
        ...row,
        axis: 'column',
        side: 'before',
        cellIds: ['slnewbb1', 'slnewbb2', 'slnewbb3', 'slnewbb4'],
      };
      made.apply([row]);
      expect(shape(tableOf())).toEqual(shape(tableWithLine(table, row)!));
      table = tableOf();
      made.apply([column]);
      expect(shape(tableOf())).toEqual(shape(tableWithLine(table, column)!));
      made.apply([
        { type: 'deleteTableLine', elementId: 'sltable1', axis: 'row', cellId: 'slnewaa2' },
      ]);
      table = tableOf();
      expect(table.columns).toHaveLength(4);
      expect(table.rows.map((one) => one.cells[0]!.id)).toEqual([
        'sltable1-c0-0',
        'sltable1-c1-0',
        'sltable1-c2-0',
      ]);
      // A row under the header row looks like the rows below it.
      const under: InsertTableLineOperation = {
        ...row,
        cellId: 'sltable1-c0-0',
        cellIds: ['slnewcc1', 'slnewcc2', 'slnewcc3', 'slnewcc4'],
      };
      made.apply([under]);
      expect(shape(tableOf())).toEqual(shape(tableWithLine(table, under)!));
      expect(tableOf().rows[1]!.cells[0]!.live.fill).toBe(table.rows[1]!.cells[0]!.live.fill);
      expect(tableOf().rows[1]!.cells[0]!.live.fill).not.toBe(table.rows[0]!.cells[0]!.live.fill);
      made.apply([
        { type: 'deleteTableLine', elementId: 'sltable1', axis: 'row', cellId: 'slnewcc1' },
      ]);
      table = tableOf();
      const header: SetTableHeaderOperation = {
        type: 'setTableHeader',
        elementId: 'sltable1',
        header: false,
        fill: null,
        color: '#333333',
        bold: false,
      };
      made.apply([header]);
      expect(shape(tableOf())).toEqual(shape(tableWithHeader(table, header)));
      expect(tableOf().rows[0]!.cells[0]!.live.paragraphs[0]!.mark.bold).toBe(false);
      // A design and options (`setTableStyle`, T2): written as a template the table reads back
      // by, every cell in its place's look; options switched later restyle the cells whose
      // place changes – the header's typed text too. Rows added re-band, lines dashed between
      // cells, cells merged and split with rows and columns added and deleted across them,
      // dividers dragged: the browser's drawing each time, and again after saving.
      const step = (op: SlideOperation, drawn: (table: TablePaint) => TablePaint | null) => {
        const before = tableOf();
        made.apply([op]);
        expect(shape(tableOf())).toEqual(shape(drawn(before)!));
      };
      const design = namedTableDesign({
        line: { color: '#ffffff', width: 1 },
        body: { fill: '#dbe4f0', color: '#1f2937', bold: false },
        bandRows: { fill: '#b8c9e1', color: '#1f2937', bold: false },
        bandColumns: { fill: '#c9d6e8', color: '#1f2937', bold: false },
        firstRow: { fill: '#1e40af', color: '#ffffff', bold: true },
        lastRow: { fill: '#0f2a6b', color: '#ffffff', bold: true },
        firstColumn: { fill: '#dbe4f0', color: '#1f2937', bold: true },
        lastColumn: { fill: '#dbe4f0', color: '#1f2937', bold: true },
      });
      const styled: SetTableStyleOperation = {
        type: 'setTableStyle',
        elementId: 'sltable1',
        options: { ...NO_TABLE_OPTIONS, header: true, bandRows: true },
        design,
      };
      step(styled, (before) => tableWithStyle(before, styled));
      expect(tableOf()).toMatchObject({ header: true, bandRows: true, design });
      expect(tableOf().rows[1]!.cells[0]!.live.fill).toBe('#b8c9e1');
      made.apply([
        {
          type: 'setRichText',
          elementId: 'sltable1',
          cellId: 'sltable1-c0-1',
          paragraphs: [
            { align: 'left', runs: [{ ...style, color: '#ffffff', bold: true, text: 'Kopf' }] },
          ],
        },
      ]);
      const toggled: SetTableStyleOperation = {
        ...styled,
        design: undefined,
        options: { ...styled.options, header: false, lastRow: true, bandColumns: true },
      };
      step(toggled, (before) => tableWithStyle(before, toggled));
      expect(tableOf().rows[0]!.cells[2]!.live.paragraphs[0]!.runs[0]).toMatchObject({
        text: 'Kopf',
        color: '#1f2937',
        bold: false,
      });
      expect(tableOf().rows[2]!.cells[0]!.live.fill).toBe('#0f2a6b');
      const banded: InsertTableLineOperation = {
        ...row,
        cellId: 'sltable1-c1-0',
        cellIds: ['slnewdd1', 'slnewdd2', 'slnewdd3', 'slnewdd4'],
      };
      step(banded, (before) => tableWithLine(before, banded));
      // The rows re-band, the last row's look moved to the new last.
      expect(tableOf().rows.map((one) => one.cells[0]!.live.fill)).toEqual([
        '#dbe4f0',
        '#b8c9e1',
        '#dbe4f0',
        '#0f2a6b',
      ]);
      const dashed: SetTableCellsOperation = {
        type: 'setTableCells',
        elementId: 'sltable1',
        cellIds: ['sltable1-c1-1', 'slnewdd3'],
        lines: { which: 'innerH', line: { color: '#ff0000', width: 2, dash: 'dash' } },
      };
      step(dashed, (before) => tableWithCells(before, dashed));
      expect(tableOf().rows[2]!.cells[2]!.border.top).toMatchObject({ dash: 'dash', width: 2 });
      made.apply([
        {
          type: 'setRichText',
          elementId: 'sltable1',
          cellId: 'sltable1-c1-2',
          paragraphs: [{ align: 'left', runs: [{ ...style, text: 'Zwei' }] }],
        },
      ]);
      const merge = {
        type: 'mergeTableCells',
        elementId: 'sltable1',
        cellId: 'sltable1-c1-1',
        rows: 2,
        cols: 2,
      } as const;
      step(merge, (before) => tableWithMerge(before, merge));
      expect(tableOf().rows[1]!.cells[2]).toMatchObject({
        cols: 2,
        rows: 2,
        typable: true,
        live: { paragraphs: [{ runs: [{ text: 'Hallo' }] }, { runs: [{ text: 'Zwei' }] }] },
      });
      // A cell cut by the rectangle is refused.
      expect(() => made.apply([{ ...merge, cellId: 'sltable1-c0-1', rows: 2, cols: 1 }])).toThrow(
        OdpError,
      );
      const across: InsertTableLineOperation = {
        ...column,
        cellId: 'sltable1-c0-1',
        side: 'after',
        cellIds: ['slnewee1', 'slnewee2', 'slnewee3', 'slnewee4'],
      };
      step(across, (before) => tableWithLine(before, across));
      expect(tableOf().rows[1]!.cells[2]).toMatchObject({ cols: 3, rows: 2 });
      const through = {
        type: 'deleteTableLine',
        elementId: 'sltable1',
        axis: 'row',
        cellId: 'slnewdd1',
      } as const;
      step(through, (before) => tableWithoutLine(before, through));
      expect(tableOf().rows[1]!.cells[2]).toMatchObject({ cols: 3, rows: 1 });
      const split: SplitTableCellOperation = {
        type: 'splitTableCell',
        elementId: 'sltable1',
        cellId: 'sltable1-c1-1',
        rows: 2,
        cols: 3,
        cellIds: ['slnewff1', 'slnewff2', 'slnewff3', 'slnewff4', 'slnewff5'],
      };
      step(split, (before) => tableWithSplit(before, split));
      expect(tableOf().rows).toHaveLength(4);
      expect(tableOf().rows[2]!.cells.map((one) => one.id)).toEqual([
        'slnewff3',
        'slnewff4',
        'slnewff5',
      ]);
      const sizes: SetTableSizesOperation = {
        type: 'setTableSizes',
        elementId: 'sltable1',
        columns: [0.3, 0.1, 0.2, 0.2, 0.2],
        rows: [0.1, 0.3, 0.3, 0.3],
      };
      step(sizes, (before) => tableWithSizes(before, sizes));
      const again = await roundtrip(made);
      const saved = again.slides()[0]!.elements.find((item) => item.id === 'sltable1')!;
      expect(shape(saved.paint!.table!)).toEqual(shape(tableOf()));
      // A cell gone meanwhile is refused.
      expect(() =>
        made.apply([
          { type: 'setRichText', elementId: 'sltable1', cellId: 'slgone1', paragraphs: [] },
        ]),
      ).toThrow(OdpError);
    }
    expect(byName(document, 2, 'Hinweis')).toMatchObject({
      kind: 'shape',
      paragraphs: ['Planwerte vorbehaltlich der Budgetfreigabe im Oktober.'],
      movable: true,
    });
    expect(byName(document, 3, 'Roadmap Visual').kind).toBe('image');
    expect(byName(document, 3, 'Meilensteine')).toMatchObject({
      kind: 'group',
      movable: true,
      resizable: false,
    });
    expect(byRole(document, 1, 'outline').paragraphs?.length).toBeGreaterThan(1);
    // Normalises boxes to the page.
    {
      const document = await open();
      const size = document.pageSize();
      expect(size.width / size.height).toBeCloseTo(16 / 9, 2);
      const title = byRole(document, 2, 'title');
      expect(title.bbox.x).toBeCloseTo(2.328 / size.width, 4);
      expect(title.bbox.w).toBeCloseTo(29.209 / size.width, 4);
    }
    // Gives every element a unique id that survives writing the file.
    {
      const document = await OdpDocument.open(DEMO);
      expect(document.slides()[0]?.elements[0]?.id).toBe('');
      expect(document.ensureIds()).toBeGreaterThan(10);
      const ids = document.slides().flatMap((slide) => slide.elements.map((element) => element.id));
      expect(new Set(ids).size).toBe(ids.length);
      const again = await roundtrip(document);
      expect(
        again.slides().flatMap((slide) => slide.elements.map((element) => element.id)),
      ).toEqual(ids);
      expect(again.ensureIds()).toBe(0);
    }

    // Refuses files that are no presentation.
    await expect(OdpDocument.open(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({
      code: 'corrupt',
    });
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.oasis.opendocument.text');
    const text = await zip.generateAsync({ type: 'uint8array' });
    await expect(OdpDocument.open(text)).rejects.toMatchObject({ code: 'unsupported' });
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
      expect(zipEntriesAtMost(DEMO, 10_000)).toBe(true);
      expect(zipEntriesAtMost(new Uint8Array([1, 2, 3]), 1)).toBe(true);
    }
  });
});

describe('operations', () => {
  it('replaces and adds text keeping paragraph, run and list styles, spaces and special characters', async () => {
    const document = await open();
    const title = byRole(document, 2, 'title');
    document.apply([
      { type: 'setText', elementId: title.id, paragraphs: ['Umsatz 2026 – Rekord'] },
    ]);
    const again = await roundtrip(document);
    expect(byRole(again, 2, 'title').paragraphs).toEqual(['Umsatz 2026 – Rekord']);
    // Adds and removes paragraphs, list items included.
    {
      const document = await open();
      const outline = byRole(document, 1, 'outline');
      const before = outline.paragraphs ?? [];
      document.apply([
        {
          type: 'setText',
          elementId: outline.id,
          paragraphs: [...before, 'Neuer Punkt', 'Noch einer'],
        },
      ]);
      expect(byRole(document, 1, 'outline').paragraphs).toEqual([
        ...before,
        'Neuer Punkt',
        'Noch einer',
      ]);
      document.apply([{ type: 'setText', elementId: outline.id, paragraphs: ['Nur noch einer'] }]);
      const again = await roundtrip(document);
      expect(byRole(again, 1, 'outline').paragraphs).toEqual(['Nur noch einer']);
    }
    // Keeps spaces, tabs, line breaks and special characters.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      const text = '  A <b> & "c"\tTab   drei\nZeile 2';
      document.apply([{ type: 'setText', elementId: note.id, paragraphs: [text] }]);
      const again = await roundtrip(document);
      expect(byName(again, 2, 'Hinweis').paragraphs).toEqual([text]);
    }
  });

  it('moves, resizes, turns and mirrors elements – groups move with their parts but do not turn', async () => {
    const document = await open();
    const picture = byName(document, 3, 'Roadmap Visual');
    const box = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };
    document.apply([{ type: 'setBox', elementId: picture.id, box }]);
    const moved = byName(document, 3, 'Roadmap Visual').bbox;
    expect(moved.x).toBeCloseTo(0.2, 3);
    expect(moved.w).toBeCloseTo(0.4, 3);

    const group = byName(document, 3, 'Meilensteine');
    const target = { ...group.bbox, x: group.bbox.x - 0.1, y: group.bbox.y + 0.05 };
    document.apply([{ type: 'setBox', elementId: group.id, box: target }]);
    const shifted = byName(document, 3, 'Meilensteine').bbox;
    expect(shifted.x).toBeCloseTo(target.x, 3);
    expect(shifted.y).toBeCloseTo(target.y, 3);
    expect(shifted.w).toBeCloseTo(group.bbox.w, 3);
    // Turns an element around its centre and back, its box kept.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      expect(note.rotation).toBe(0);
      document.apply([{ type: 'setBox', elementId: note.id, box: note.bbox, rotation: 30 }]);
      const turned = byName(await roundtrip(document), 2, 'Hinweis');
      expect(turned.rotation).toBeCloseTo(30, 3);
      expect(turned.movable).toBe(true);
      expect(turned.live).not.toBeNull();
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        expect(turned.bbox[key]).toBeCloseTo(note.bbox[key], 3);
      }
      // Moved while turned: it keeps its turn.
      const box = { ...note.bbox, x: note.bbox.x + 0.1 };
      document.apply([{ type: 'setBox', elementId: note.id, box }]);
      const moved = byName(await roundtrip(document), 2, 'Hinweis');
      expect(moved.rotation).toBeCloseTo(30, 3);
      expect(moved.bbox.x).toBeCloseTo(box.x, 3);
      // -90 is 270; 360 is none – and the transform goes.
      document.apply([{ type: 'setBox', elementId: note.id, box, rotation: -90 }]);
      expect(byName(document, 2, 'Hinweis').rotation).toBeCloseTo(270, 3);
      document.apply([{ type: 'setBox', elementId: note.id, box, rotation: 360 }]);
      expect(byName(document, 2, 'Hinweis').rotation).toBe(0);
      const content = await (
        await OdpArchive.open(await document.toBytes())
      ).readText('content.xml');
      expect(content).not.toContain('rotate (');
    }
    // Does not turn a group.
    {
      const document = await open();
      const group = byName(document, 3, 'Meilensteine');
      expect(() =>
        document.apply([{ type: 'setBox', elementId: group.id, box: group.bbox, rotation: 45 }]),
      ).toThrow(OdpError);
    }
    // Mirrors pictures and drawn shapes, not text frames.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      const picture = byName(document, 3, 'Roadmap Visual');
      const title = byName(document, 2, 'Title 1');
      expect(note.flip).toEqual({ x: false, y: false });
      expect(picture.flip).toEqual({ x: false, y: false });
      expect(title.flip).toBeNull();

      document.apply([
        { type: 'setBox', elementId: note.id, box: note.bbox, flip: { x: true, y: true } },
        { type: 'setBox', elementId: picture.id, box: picture.bbox, flip: { x: true, y: false } },
      ]);
      const again = await roundtrip(document);
      expect(byName(again, 2, 'Hinweis').flip).toEqual({ x: true, y: true });
      expect(byName(again, 3, 'Roadmap Visual').flip).toEqual({ x: true, y: false });
      expect(byName(again, 3, 'Roadmap Visual').rotation).toBe(0);

      // A picture mirrored top to bottom: turned half round, mirrored left to right instead.
      const mirrored = byName(again, 3, 'Roadmap Visual');
      again.apply([
        { type: 'setBox', elementId: mirrored.id, box: mirrored.bbox, flip: { x: true, y: true } },
      ]);
      const upside = byName(await roundtrip(again), 3, 'Roadmap Visual');
      expect(upside.flip).toEqual({ x: false, y: false });
      expect(upside.rotation).toBeCloseTo(180, 3);
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        expect(upside.bbox[key]).toBeCloseTo(mirrored.bbox[key], 3);
      }

      expect(() =>
        document.apply([
          { type: 'setBox', elementId: title.id, box: title.bbox, flip: { x: true, y: false } },
        ]),
      ).toThrow(OdpError);
    }
    // Locks any element in place – as Impress's „Position und Größe schützen“ – and unlocks it.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      const title = byName(document, 2, 'Title 1');
      const picture = byName(document, 3, 'Roadmap Visual');
      const group = byName(document, 3, 'Meilensteine');
      for (const element of [note, title, picture, group]) expect(element.locked).toBeUndefined();
      document.apply(
        [note, title, picture, group].map((element) => ({
          type: 'setLocked' as const,
          elementId: element.id,
          locked: true,
        })),
      );
      const again = await roundtrip(document);
      expect(byName(again, 2, 'Hinweis').locked).toBe(true);
      expect(byName(again, 2, 'Title 1').locked).toBe(true);
      expect(byName(again, 3, 'Roadmap Visual').locked).toBe(true);
      expect(byName(again, 3, 'Meilensteine').locked).toBe(true);
      // Only the lock changed: still moved and typed in as before (by the file, the AI).
      expect(byName(again, 2, 'Hinweis').live).toEqual(note.live);
      expect(byName(again, 2, 'Hinweis').look).toEqual(note.look);
      const content = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
      expect(content).toContain('style:protect="position size"');
      again.apply([{ type: 'setLocked', elementId: note.id, locked: false }]);
      const unlocked = await roundtrip(again);
      expect(byName(unlocked, 2, 'Hinweis').locked).toBeUndefined();
      expect(byName(unlocked, 2, 'Title 1').locked).toBe(true);
      // Kept in place by whoever asks: not moved or tilted, still typed in.
      const locked = byName(unlocked, 2, 'Title 1');
      expect(() =>
        unlocked.apply([
          { type: 'setBox', elementId: locked.id, box: { ...locked.bbox, x: locked.bbox.x + 0.1 } },
        ]),
      ).toThrow('gesperrt');
      expect(() =>
        unlocked.apply([{ type: 'setTilt', elementId: locked.id, tilt: null, picture: null }]),
      ).toThrow('gesperrt');
      unlocked.apply([{ type: 'setText', elementId: locked.id, paragraphs: ['Neu'] }]);
      // A slide written from outside (the AI) keeps it where it is – or leaves it out.
      const xml = unlocked.slideXml(2);
      const tag = /<draw:frame[^>]*draw:name="Title 1"[^>]*>/.exec(xml)![0];
      const moved = xml.replace(tag, tag.replace(/svg:x="[^"]*"/, 'svg:x="0.5cm"'));
      expect(() => unlocked.replaceSlide(2, moved)).toThrow('Title 1');
      unlocked.replaceSlide(2, xml);
    }
    // What the file protected before stays: a frame protected in size is so again once unlocked.
    {
      const protectOf = async (bytes: Uint8Array) => {
        const content = await (await JSZip.loadAsync(bytes)).file('content.xml')!.async('string');
        const tag = /<draw:[a-z-]+ [^>]*draw:name="Hinweis"[^>]*>/.exec(content)![0];
        const name = /draw:style-name="([^"]+)"/.exec(tag)![1];
        const style = new RegExp(
          `<style:style [^>]*style:name="${name}"[^>]*>.*?</style:style>`,
          's',
        ).exec(content)![0];
        return { content, style, protect: /style:protect="([^"]*)"/.exec(style)?.[1] };
      };
      const document = await open();
      const first = await protectOf(await document.toBytes());
      expect(first.protect).toBeUndefined();
      const sized = first.content.replace(
        first.style,
        first.style.replace(
          '<style:graphic-properties',
          '<style:graphic-properties style:protect="size"',
        ),
      );
      const zip = await JSZip.loadAsync(await document.toBytes());
      zip.file('content.xml', sized);
      const file = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      const note = byName(file, 2, 'Hinweis');
      file.apply([{ type: 'setLocked', elementId: note.id, locked: true }]);
      expect((await protectOf(await file.toBytes())).protect).toBe('size position');
      file.apply([{ type: 'setLocked', elementId: note.id, locked: false }]);
      const after = await protectOf(await file.toBytes());
      expect(after.protect).toBe('size');
      expect(after.content).not.toContain('slider:protect-before');
    }
    // Connectors as Impress lays them (its SVG export measured): glued, their way laid anew
    // from the shapes – the file's ends and path stale –; one glued to nothing keeps its path. A
    // shape moved, those glued to it follow, written back; one glued to nothing moves whole.
    {
      const document = await open();
      const style = (name: string, props: string) =>
        `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties ${props}/></style:style>`;
      document.addStyles(
        style('cb', 'svg:stroke-width="0.03cm" draw:fill="solid"') +
          style('ct', 'svg:stroke-width="0.1cm"') +
          style('cn', 'draw:stroke="none"') +
          style('cl', 'svg:stroke-width="0.05cm" draw:fill="none"') +
          style(
            'cw',
            'svg:stroke-width="0.04cm" draw:start-line-spacing-horizontal="0.8cm" draw:start-line-spacing-vertical="0.8cm" draw:end-line-spacing-horizontal="0.2cm" draw:end-line-spacing-vertical="0.2cm"',
          ),
      );
      const at = (name: string, x: number, y: number, w = 3, h = 2) =>
        `xml:id="c-${name}" draw:id="c-${name}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${w}cm" svg:height="${h}cm"`;
      const custom = (name: string, x: number, y: number, look = 'cb', more = '', inner = '') =>
        `<draw:custom-shape draw:style-name="${look}" ${at(name, x, y)}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" ${more || 'draw:type="rectangle"'}/>${inner}</draw:custom-shape>`;
      const ellipse = (name: string, x: number, y: number, look = 'cb') =>
        custom(
          name,
          x,
          y,
          look,
          'draw:type="ellipse" draw:glue-points="10800 0 3163 3163 0 10800 3163 18437 10800 21600 18437 18437 21600 10800 18437 3163"',
        );
      const glued = (side: string, [shape, point]: [string, number?]) =>
        ` draw:${side}-shape="c-${shape}"${point === undefined ? '' : ` draw:${side}-glue-point="${point}"`}`;
      const connector = (
        name: string,
        type: string,
        start?: [string, number?],
        end?: [string, number?],
        more = '',
      ) =>
        `<draw:connector xml:id="c-${name}" draw:style-name="cl" draw:type="${type}" svg:x1="0cm" svg:y1="0cm" svg:x2="1cm" svg:y2="1cm" svg:d="M0 0L1000 1000"${start ? glued('start', start) : ''}${end ? glued('end', end) : ''}${more}/>`;
      document.insertSlide(
        document.slides().length,
        `<draw:page draw:master-page-name="Title_20_and_20_Content">${[
          custom('a', 1, 1.2),
          `<draw:rect draw:style-name="cb" ${at('b', 6.5, 3.8)}/>`,
          connector('ab', 'standard', ['a', 2], ['b', 3]),
          ellipse('c', 12, 1, 'ct'),
          `<draw:ellipse draw:style-name="ct" ${at('d', 18, 3.8)}/>`,
          connector('cd', 'curve', ['c'], ['d']).replace(' svg:d="M0 0L1000 1000"', ''),
          `<draw:frame draw:style-name="cb" ${at('e', 23, 1.2, 3.5, 1.6)}><draw:text-box/></draw:frame>`,
          custom('f', 29.5, 3.8, 'cn').replace(
            'svg:width="3cm" svg:height="2cm"',
            'svg:width="3.5cm" svg:height="1.6cm"',
          ),
          connector('ef', 'lines', ['e', 1], ['f', 3]),
          custom(
            'i',
            12,
            8,
            'cb',
            '',
            '<draw:glue-point draw:id="4" svg:x="0.75cm" svg:y="-1cm" draw:escape-direction="up"/>',
          ),
          ellipse('j', 18, 9.8),
          connector('ij', 'standard', ['i', 4], ['j', 3]),
          custom('k', 23, 7, 'ct'),
          custom('l', 29.5, 10.5),
          connector('kl', 'standard', ['k', 2], ['l', 0], ' draw:line-skew="0.6cm"').replace(
            '"cl"',
            '"cw"',
          ),
          custom('m', 1, 13.5),
          connector('mfree', 'standard', ['m', 1]).replace(
            'svg:x2="1cm" svg:y2="1cm"',
            'svg:x2="9cm" svg:y2="17.8cm"',
          ),
          `<draw:connector xml:id="c-free" draw:style-name="cl" draw:type="curve" svg:x1="12cm" svg:y1="14cm" svg:x2="20cm" svg:y2="17.5cm" svg:d="M12000 14000c4000 0 0 3500 8000 3500"/>`,
          custom('n', 29.5, 13.2),
          ellipse('o', 23.5, 16),
          connector('no', 'standard', ['n'], ['o']),
        ].join('')}</draw:page>`,
      );
      const last = () => document.slides().at(-1)!.elements;
      const ways = () =>
        Object.fromEntries(
          last()
            .filter((element) => element.connector)
            .map((element) => [element.id.slice(2), element.paint?.path?.d]),
        );
      // Impress's export's points, joined as `routePath` writes them.
      expect(ways()).toEqual({
        ab: 'M2500 3200L2500 4800L6500 4800',
        cd: 'M15000 2000C15751 2000 16501 2700 16501 3400C16501 4100 17251 4800 18000 4800',
        ef: 'M26500 2000L27015 2000L29000 4600L29500 4600',
        ij: 'M13725 8800L13725 7485L16500 7485L16500 10800L18000 10800',
        kl: 'M24500 9000L24500 10668L31000 10668L31000 10500',
        mfree: 'M4000 14500L6758 14500L6758 17800L9000 17800',
        free: 'M12000 14000C16000 14000 12000 17500 20000 17500',
        no: 'M29500 14200L28001 14200L28001 17000L26500 17000',
      });
      const ab = last().find((element) => element.id === 'c-ab')!;
      expect([ab.kind, ab.movable, ab.resizable, ab.look?.fill, ab.paint?.outline]).toEqual([
        'other',
        false,
        false,
        null,
        'path',
      ]);
      expect(ab.paint?.path?.viewBox).toEqual([2500, 3200, 4000, 1600]);
      expect(ab.bbox.x * document.pageSize().width).toBeCloseTo(2.5, 3);
      // The census counts them drawn by the browser.
      expect(
        document
          .census()
          .filter(
            (entry) =>
              entry.tag === 'draw:connector' && entry.page === `Folie ${document.slides().length}`,
          )
          .map((entry) => entry.drawnBy),
      ).toEqual(Array(8).fill('browser'));
      // Its shape moved 1 cm to the right: it follows (also its shares in the editor,
      // `relaidConnector`), its ends and path written as Impress would.
      const a = last().find((element) => element.id === 'c-a')!;
      const page = document.pageSize();
      const box = { ...a.bbox, x: a.bbox.x + 1 / page.width };
      document.apply([{ type: 'setBox', elementId: 'c-a', box }]);
      expect(ways().ab).toBe('M3500 3200L3500 4800L6500 4800');
      expect(
        relaidConnector(
          ab,
          (id) => (id === 'c-a' ? box : last().find((e) => e.id === id)?.bbox),
          page,
        ).paint?.path?.d,
      ).toBe('M3500 3200L3500 4800L6500 4800');
      const saved = new TextDecoder().decode(
        await (
          await JSZip.loadAsync(await document.toBytes())
        )
          .file('content.xml')!
          .async('uint8array'),
      );
      expect(/<draw:connector xml:id="c-ab"[^>]*>/.exec(saved)![0]).toMatch(
        /svg:x1="3.5cm" svg:y1="3.2cm" svg:x2="6.5cm" svg:y2="4.8cm" svg:d="M3500 3200L3500 4800L6500 4800" .*svg:viewBox="0 0 3001 1601"/,
      );
      // Glued, it moves with its shapes only; glued to nothing, whole – its path too.
      expect(() => document.apply([{ type: 'setBox', elementId: 'c-ab', box: ab.bbox }])).toThrow(
        'Ein angeklebter Verbinder folgt seinen Formen.',
      );
      const free = last().find((element) => element.id === 'c-free')!;
      expect(free.movable).toBe(true);
      document.apply([
        {
          type: 'setBox',
          elementId: 'c-free',
          box: { ...free.bbox, y: free.bbox.y - 1 / page.height },
        },
      ]);
      expect(ways().free).toBe('M12000 13000C16000 13000 12000 16500 20000 16500');
      // Its shape turned: its glue points turn with it, the editor lays it as the file does.
      const b = last().find((element) => element.id === 'c-b')!;
      document.apply([{ type: 'setBox', elementId: 'c-b', box: b.bbox, rotation: 330 }]);
      const turnedAt = (id: string) => {
        const element = last().find((e) => e.id === id);
        return element && { ...element.bbox, rotation: element.rotation };
      };
      expect(ways().ab).not.toBe('M3500 3200L3500 4800L6500 4800');
      expect(relaidConnector(ab, turnedAt, page).paint?.path?.d).toBe(ways().ab);
    }
  });

  it('tilts an element: unseen in the file, its picture over it and kept with copies of it and its slide', async () => {
    const document = await open();
    const note = byName(document, 2, 'Hinweis');
    const count = document.slides()[2]!.elements.length;
    const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
    const box = { x: 0.1, y: 0.1, w: 0.3, h: 0.2 };
    document.apply(
      [
        {
          type: 'setTilt',
          elementId: note.id,
          tilt: { x: 20, y: -30 },
          picture: { imageId: 'tilted', box },
        },
      ],
      new Map([['tilted', image]]),
    );
    const again = await roundtrip(document);
    const tilted = byName(again, 2, 'Hinweis');
    expect(tilted.tilt).toEqual({ x: 20, y: -30 });
    // Typed on the slide all the same, tilted – drawn whole by the browser (CSS 3D), plain as it is.
    expect(tilted.live).not.toBeNull();
    expect(tilted.paint?.outline).toBe('rect');
    // Its picture typed over leaves out its tilted picture too.
    const blank = await roundtrip(again);
    expect(blank.blankText(note.id)).not.toBeNull();
    const blanked = await (await OdpArchive.open(await blank.toBytes())).readText('content.xml');
    expect(blanked).not.toContain('Hinweis (3D)');
    // The picture is no element of its own.
    expect(again.slides()[2]!.elements).toHaveLength(count);
    const content = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
    expect(content).toContain('draw:display="none"');
    expect(content).toContain('Hinweis (3D)');

    // Moved and stacked with it, deleted with it.
    again.apply([{ type: 'moveElement', elementId: note.id, to: 0 }]);
    expect(byName(again, 2, 'Hinweis').tilt).toEqual({ x: 20, y: -30 });
    again.apply([{ type: 'setTilt', elementId: note.id, tilt: null, picture: null }]);
    const flat = byName(await roundtrip(again), 2, 'Hinweis');
    expect(flat.tilt).toBeNull();
    expect(flat.live).not.toBeNull();
    const after = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
    expect(after).not.toContain('Hinweis (3D)');
    expect(after).not.toContain('draw:display="none"');
    // Keeps a tilted element’s picture with its copy when the slide is duplicated.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
      document.apply(
        [
          {
            type: 'setTilt',
            elementId: note.id,
            tilt: { x: 10, y: 10 },
            picture: { imageId: 'tilted', box: note.bbox },
          },
          {
            type: 'duplicateSlide',
            pageId: document.pageIds()[2]!,
            newPageId: 'sl-copy',
            after: document.pageIds()[2]!,
          },
        ],
        new Map([['tilted', image]]),
      );
      const copy = byName(document, 3, 'Hinweis');
      expect(copy.id).not.toBe(note.id);
      expect(copy.tilt).toEqual({ x: 10, y: 10 });
      expect(document.slides()[3]!.elements).toHaveLength(document.slides()[2]!.elements.length);
    }
    // Copies a tilted element with a picture of its own.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
      const pageId = document.pageIds()[1]!;
      document.apply(
        [
          {
            type: 'setTilt',
            elementId: note.id,
            tilt: { x: 10, y: 10 },
            picture: { imageId: 'tilted', box: note.bbox },
          },
          {
            type: 'copyElement',
            elementId: note.id,
            pageId,
            newElementId: 'sl-tilt',
            box: note.bbox,
          },
        ],
        new Map([['tilted', image]]),
      );
      const again = await roundtrip(document);
      const copy = again.slides()[1]!.elements.find((element) => element.id === 'sl-tilt');
      expect(copy?.tilt).toEqual({ x: 10, y: 10 });
      // A pasted copy keeps who it was, for the morph transition.
      expect(copy?.morphKey).toBe(note.id);
      expect(byName(again, 2, 'Hinweis').tilt).toEqual({ x: 10, y: 10 });
      const content = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
      expect(content.match(/Hinweis \(3D\)/g)).toHaveLength(2);
    }
  });

  it('copies, deletes and restacks elements, copies getting ids of their own', async () => {
    const document = await open();
    const note = byName(document, 2, 'Hinweis');
    const group = byName(document, 3, 'Meilensteine');
    const box = { ...note.bbox, x: note.bbox.x + 0.02, y: note.bbox.y + 0.03 };
    const pageIds = document.pageIds();
    document.apply([
      {
        type: 'copyElement',
        elementId: note.id,
        pageId: pageIds[2]!,
        newElementId: 'sl-note',
        box,
      },
      {
        type: 'copyElement',
        elementId: group.id,
        pageId: pageIds[0]!,
        newElementId: 'sl-group',
        box: group.bbox,
      },
    ]);
    const again = await roundtrip(document);
    const copy = again.slides()[2]!.elements.at(-1)!;
    expect(copy.id).toBe('sl-note');
    expect(copy.paragraphs).toEqual(note.paragraphs);
    expect(copy.bbox.x).toBeCloseTo(box.x, 3);
    expect(copy.bbox.y).toBeCloseTo(box.y, 3);
    expect(byName(again, 2, 'Hinweis').id).toBe(note.id);
    const groupCopy = again.slides()[0]!.elements.at(-1)!;
    expect(groupCopy.id).toBe('sl-group');
    expect(groupCopy.kind).toBe(group.kind);
    expect(groupCopy.bbox.w).toBeCloseTo(group.bbox.w, 3);
    // No id twice in the file.
    const content = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
    const ids = [...content.matchAll(/xml:id="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    // An id taken, a source gone: does not fit.
    expect(() =>
      again.apply([
        {
          type: 'copyElement',
          elementId: note.id,
          pageId: pageIds[2]!,
          newElementId: 'sl-note',
          box,
        },
      ]),
    ).toThrow(OdpError);
    expect(() =>
      again.apply([
        { type: 'copyElement', elementId: 'gone', pageId: pageIds[2]!, newElementId: 'sl-x', box },
      ]),
    ).toThrow(OdpError);
    // Deletes an element.
    {
      const document = await open();
      const note = byName(document, 2, 'Hinweis');
      document.apply([{ type: 'deleteElement', elementId: note.id }]);
      const again = await roundtrip(document);
      expect(again.slides()[2]?.elements.some((element) => element.name === 'Hinweis')).toBe(false);
    }
    // Copied back once gone (cut, or deleted after ⌘C): from the file before, its picture along –
    // which the file lost on saving without it.
    {
      const document = await open();
      const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
      const page = document.pageIds()[1]!;
      const photoBox = { x: 0.1, y: 0.2, w: 0.3, h: 0.3 };
      document.apply(
        [{ type: 'addImage', pageId: page, elementId: 'sl-photo', box: photoBox, imageId: 'new' }],
        new Map([['new', image]]),
      );
      const before = await document.toBytes();
      const cut = await OdpDocument.open(before);
      const note = byName(cut, 2, 'Hinweis');
      cut.apply([
        { type: 'deleteElement', elementId: 'sl-photo' },
        { type: 'deleteElement', elementId: note.id },
      ]);
      const cutBytes = await cut.toBytes();
      const picturesOf = async (file: Uint8Array) =>
        Object.keys((await JSZip.loadAsync(file)).files).filter((path) =>
          path.startsWith('Pictures/'),
        );
      const kept = await picturesOf(cutBytes);
      const lost = (await picturesOf(before)).filter((path) => !kept.includes(path));
      expect(lost).toHaveLength(1);
      const now = await OdpDocument.open(cutBytes);
      const earlier = await OdpDocument.open(before);
      const sources = new Map();
      for (const id of ['sl-photo', note.id]) sources.set(id, await earlier.elementSource(id));
      expect(await now.elementSource('sl-photo')).toBeNull();
      now.apply(
        [
          {
            type: 'copyElement',
            elementId: 'sl-photo',
            pageId: page,
            newElementId: 'sl-back',
            box,
          },
          { type: 'copyElement', elementId: note.id, pageId: page, newElementId: 'sl-note2', box },
        ],
        new Map(),
        new Map(),
        sources,
      );
      const bytes = await now.toBytes();
      const back = await OdpDocument.open(bytes);
      const elements = back.slides()[1]!.elements;
      expect(elements.find((element) => element.id === 'sl-back')?.kind).toBe('image');
      expect(elements.find((element) => element.id === 'sl-note2')?.paragraphs).toEqual(
        note.paragraphs,
      );
      const zip = await JSZip.loadAsync(bytes);
      expect(await picturesOf(bytes)).toContain(lost[0]);
      expect(await zip.file('content.xml')!.async('string')).toContain(lost[0]);
      expect(await zip.file('META-INF/manifest.xml')?.async('string')).toContain(lost[0]);
    }
    // Moves an element in its slide's stacking order.
    {
      const document = await open();
      const names = (doc: OdpDocument) => doc.slides()[2]!.elements.map((element) => element.name);
      const before = names(document);
      expect(before.slice(0, 3)).toEqual(['Title 1', 'Tabelle Umsatz', 'Hinweis']);
      const title = byName(document, 2, 'Title 1');
      // To the top: after every other element, still before notes and animations.
      document.apply([{ type: 'moveElement', elementId: title.id, to: before.length - 1 }]);
      let again = await roundtrip(document);
      expect(names(again)).toEqual([...before.slice(1), 'Title 1']);
      // And to the bottom again.
      again.apply([{ type: 'moveElement', elementId: title.id, to: 0 }]);
      again = await roundtrip(again);
      expect(names(again)).toEqual(before);
      const hint = byName(again, 2, 'Hinweis');
      again.apply([{ type: 'moveElement', elementId: hint.id, to: 1 }]);
      expect(names(again).slice(0, 3)).toEqual(['Title 1', 'Hinweis', 'Tabelle Umsatz']);
      expect(() =>
        again.apply([{ type: 'moveElement', elementId: hint.id, to: before.length }]),
      ).toThrow(/Ebenen/);
    }
    // Groups elements into a `draw:g` where the topmost was, each keeping its id and place – a
    // turned one too, the group still moving –, and takes it apart again in their order.
    {
      let document = await open();
      const ids = (doc: OdpDocument) => doc.slides()[2]!.elements.map((element) => element.id);
      const before = ids(document);
      const title = byName(document, 2, 'Title 1');
      const hint = byName(document, 2, 'Hinweis');
      document.apply([{ type: 'setBox', elementId: hint.id, box: hint.bbox, rotation: 30 }]);
      document = await roundtrip(document);
      document.apply([
        { type: 'groupElements', elementIds: [hint.id, title.id], newElementId: 'sl-group1' },
      ]);
      let again = await roundtrip(document);
      const group = again.slides()[2]!.elements.find((element) => element.id === 'sl-group1')!;
      expect(group).toMatchObject({ kind: 'group', name: 'Gruppe 1', movable: true });
      expect(group.members).toEqual([title.id, hint.id]);
      // Laid out as a row (Figma's auto layout): Slider's own mark on the `draw:g`, read back after
      // a round trip, gone again when placed freely; only a group has one.
      const flow = { direction: 'row', gap: 0.5, align: 'center' } as const;
      again.apply([{ type: 'setFlow', elementId: 'sl-group1', flow }]);
      again = await roundtrip(again);
      const flowing = again.slides()[2]!.elements.find((element) => element.id === 'sl-group1')!;
      expect(flowing.flow).toEqual(flow);
      // In a frame of its own: that is its box, not the one round its parts.
      const frame = { x: 0.05, y: 0.1, w: 0.9, h: 0.8 };
      again.apply([
        { type: 'setFlow', elementId: 'sl-group1', flow: { ...flow, gap: 'auto', frame } },
      ]);
      again = await roundtrip(again);
      const inFrame = again.slides()[2]!.elements.find((element) => element.id === 'sl-group1')!;
      expect(inFrame.bbox).toEqual(frame);
      expect(inFrame.flow?.gap).toBe('auto');
      again.apply([{ type: 'setFlow', elementId: 'sl-group1', flow: null }]);
      expect(
        again.slides()[2]!.elements.find((element) => element.id === 'sl-group1')!.flow,
      ).toBeUndefined();
      expect(() => again.apply([{ type: 'setFlow', elementId: hint.id, flow }])).toThrow(/Gruppe/);
      // A slide's own layout grid on its `draw:page`, read back; `null` back to its layout's.
      const pageId = again.pageIds()[2]!;
      const grid = {
        columns: { count: 4, gutter: 0.4, margin: 1.2 },
        rows: { count: 0, gutter: 0, margin: 0 },
      };
      again.apply([{ type: 'setSlideGrid', pageId, grid }]);
      again = await roundtrip(again);
      expect(again.slides()[2]!.grid).toEqual(grid);
      again.apply([{ type: 'setSlideGrid', pageId, grid: null }]);
      expect(again.slides()[2]!.grid).toBeNull();
      expect(ids(again)).toEqual(
        before
          .filter((id) => id !== title.id && id !== hint.id)
          .toSpliced(before.indexOf(hint.id) - 1, 0, 'sl-group1'),
      );
      again.apply([
        { type: 'setBox', elementId: 'sl-group1', box: { ...group.bbox, x: group.bbox.x + 0.05 } },
      ]);
      // Entered (a double click, Figma): its parts are elements of their own, by their ids –
      // moved, typed in, pasted into it, restacked in it, deleted; its box the one round them.
      expect(group.children?.map((child) => child.id)).toEqual([title.id, hint.id]);
      expect(group.children?.[1]?.rotation).toBeCloseTo(30, 3);
      const part = group.children![0]!;
      const lower = { ...part.bbox, x: part.bbox.x + 0.05, y: part.bbox.y + 0.1 };
      again.apply([
        { type: 'setBox', elementId: title.id, box: lower },
        { type: 'setText', elementId: title.id, paragraphs: ['In der Gruppe'] },
        {
          type: 'copyElement',
          elementId: title.id,
          pageId: again.slides()[2]!.pageId!,
          newElementId: 'sl-part-copy',
          box: part.bbox,
          groupId: 'sl-group1',
        },
        { type: 'moveElement', elementId: 'sl-part-copy', to: 0 },
      ]);
      const entered = await roundtrip(again);
      const inside = entered.slides()[2]!.elements.find((element) => element.id === 'sl-group1')!;
      expect(inside.children?.map((child) => child.id)).toEqual([
        'sl-part-copy',
        title.id,
        hint.id,
      ]);
      expect(inside.children?.[1]?.paragraphs).toEqual(['In der Gruppe']);
      expect(inside.children?.[1]?.bbox.y).toBeCloseTo(lower.y, 3);
      expect(inside.bbox.y + inside.bbox.h).toBeGreaterThanOrEqual(lower.y + lower.h - 1e-3);
      expect(() =>
        again.apply([{ type: 'moveElement', elementId: 'sl-part-copy', to: 3 }]),
      ).toThrow(/Gruppe/);
      // Composed, the group is drawn from its parts – no picture of the group itself.
      const drawing = await entered.toLayerBytes(2, () => null, { compose: true });
      expect(drawing.elementIds).toEqual(
        expect.arrayContaining(['sl-part-copy', title.id, hint.id]),
      );
      expect(drawing.elementIds).not.toContain('sl-group1');
      // Saved by Impress, its parts' ids gone: the browser draws them all, still from its
      // parts; with a part the browser does not draw (the note with ruby text), one picture of
      // the group under its own id – theirs could not be told apart (`drawnWhole`).
      const withoutPartIds = async (document: OdpDocument, ids: string[], undrawn = false) => {
        const zip = await JSZip.loadAsync(await document.toBytes());
        const content = await zip.file('content.xml')!.async('string');
        const unnamed = content.replace(new RegExp(` xml:id="(?:${ids.join('|')})"`, 'g'), '');
        zip.file('content.xml', undrawn ? unpaintedNote(unnamed) : unnamed);
        return OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      };
      const partIds = ['sl-part-copy', title.id, hint.id];
      const painted = await withoutPartIds(again, partIds);
      const withTable = await roundtrip(again);
      const table = withTable.slides()[2]!.elements.find((item) => item.kind === 'table')!;
      expect((await painted.toLayerBytes(2, () => null, { compose: true })).elementIds).toEqual([
        table.id,
        '',
        '',
        '',
      ]);
      withTable.apply([
        {
          type: 'copyElement',
          elementId: table.id,
          pageId: withTable.slides()[2]!.pageId!,
          newElementId: 'sl-part-table',
          box: table.bbox,
          groupId: 'sl-group1',
        },
      ]);
      const drawnWhole = await withoutPartIds(withTable, [...partIds, 'sl-part-table'], true);
      expect((await drawnWhole.toLayerBytes(2, () => null, { compose: true })).elementIds).toEqual([
        table.id,
        'sl-group1',
      ]);
      // Copied (⌘C ⌘V): its parts under the ids the editor gave them – one not named, the file's.
      const source = await roundtrip(again);
      const copyGroup = (newElementId: string, partIds: Record<string, string>) =>
        source.apply([
          {
            type: 'copyElement',
            elementId: 'sl-group1',
            pageId: source.slides()[2]!.pageId!,
            newElementId,
            box: inside.bbox,
            partIds,
          },
        ]);
      copyGroup('sl-group-copy', { [title.id]: 'sl-copy-title', [hint.id]: 'sl-copy-hint' });
      const copied = (await roundtrip(source)).slides()[2]!.elements.at(-1)!;
      const copiedParts = copied.children!.map((child) => child.id);
      expect(copied.id).toBe('sl-group-copy');
      expect(copiedParts.slice(1)).toEqual(['sl-copy-title', 'sl-copy-hint']);
      expect(copiedParts[0]).not.toBe('sl-part-copy');
      expect(() => copyGroup('sl-group-copy2', { [title.id]: hint.id })).toThrow(/gibt es schon/);
      again.apply([{ type: 'deleteElement', elementId: 'sl-part-copy' }]);
      again.apply([{ type: 'ungroupElements', elementId: 'sl-group1' }]);
      again = await roundtrip(again);
      const apart = again.slides()[2]!.elements;
      expect(apart.map((element) => element.id)).toEqual(
        before.filter((id) => id !== title.id).toSpliced(before.indexOf(hint.id) - 1, 0, title.id),
      );
      const turned = apart.find((element) => element.id === hint.id)!;
      expect(turned.rotation).toBeCloseTo(30, 3);
      expect(turned.bbox.x).toBeCloseTo(hint.bbox.x + 0.05, 3);
      expect(() => again.apply([{ type: 'ungroupElements', elementId: hint.id }])).toThrow(
        /keine Gruppe/,
      );
      expect(() =>
        again.apply([
          {
            type: 'groupElements',
            elementIds: [hint.id, group.members![0]!],
            newElementId: hint.id,
          },
        ]),
      ).toThrow(/gibt es schon/);
      // A group whose last part is deleted goes with it.
      again.apply([
        { type: 'groupElements', elementIds: [hint.id, title.id], newElementId: 'sl-group2' },
        { type: 'deleteElement', elementId: hint.id },
        { type: 'deleteElement', elementId: title.id },
      ]);
      expect(again.slideOf('sl-group2')).toBeNull();
    }
  });

  it('changes the fingerprint of the changed slide only and refuses operations that do not fit', async () => {
    const document = await open();
    const before = document.fingerprints();
    document.apply([
      { type: 'setText', elementId: byRole(document, 2, 'title').id, paragraphs: ['Neu'] },
    ]);
    const after = document.fingerprints();
    expect(after.map((value, index) => value !== before[index])).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
    // Refuses operations that do not fit.
    {
      const document = await open();
      const picture = byName(document, 3, 'Roadmap Visual');
      expect(() =>
        document.apply([{ type: 'setText', elementId: picture.id, paragraphs: ['x'] }]),
      ).toThrow(OdpError);
      expect(() => document.apply([{ type: 'deleteElement', elementId: 'nope' }])).toThrow(
        /gibt es nicht mehr/,
      );
      expect(() =>
        document.apply([{ type: 'replaceImage', elementId: picture.id, imageId: 'missing' }]),
      ).toThrow(/nochmal hochladen/);
    }
  });

  it('swaps a picture and adds picture frames, fitted into their box, the unused old picture dropped', async () => {
    const document = await open();
    const picture = byName(document, 3, 'Roadmap Visual');
    const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
    document.apply(
      [{ type: 'replaceImage', elementId: picture.id, imageId: 'new' }],
      new Map([['new', image]]),
    );
    const bytes = await document.toBytes();
    const zip = await JSZip.loadAsync(bytes);
    const pictures = Object.keys(zip.files).filter(
      (path) => path.startsWith('Pictures/') && path.endsWith('.png'),
    );
    expect(pictures).toHaveLength(1);
    expect(await zip.file('META-INF/manifest.xml')?.async('string')).toContain(pictures[0]);
    expect(await zip.file('content.xml')?.async('string')).toContain(pictures[0]);

    const again = await OdpDocument.open(bytes);
    const size = again.pageSize();
    const fitted = byName(again, 3, 'Roadmap Visual').bbox;
    // Square picture in a wide frame: as high as before, centred horizontally.
    expect(fitted.h).toBeCloseTo(picture.bbox.h, 3);
    expect(fitted.w * size.width).toBeCloseTo(fitted.h * size.height, 2);
    expect(fitted.x + fitted.w / 2).toBeCloseTo(picture.bbox.x + picture.bbox.w / 2, 3);
    // Adds a picture frame – a placeholder filling the box, or an image fitted into it.
    {
      const document = await open();
      const box = { x: 0.1, y: 0.2, w: 0.4, h: 0.3 };
      const image: OdpImage = { bytes: png(40, 40), mediaType: 'image/png', width: 40, height: 40 };
      const page = document.pageIds()[1]!;
      document.apply(
        [
          { type: 'addImage', pageId: page, elementId: 'sl-empty', box, imageId: null },
          { type: 'addImage', pageId: page, elementId: 'sl-photo', box, imageId: 'new' },
        ],
        new Map([['new', image]]),
      );
      const bytes = await document.toBytes();
      const zip = await JSZip.loadAsync(bytes);
      const svg = Object.keys(zip.files).filter((path) => path.endsWith('.svg'));
      expect(svg).toHaveLength(1);
      expect(await zip.file('META-INF/manifest.xml')?.async('string')).toContain(svg[0]);

      const again = await OdpDocument.open(bytes);
      const elements = again.slides()[1]!.elements;
      const empty = elements.find((element) => element.id === 'sl-empty');
      const photo = elements.find((element) => element.id === 'sl-photo');
      expect(empty).toMatchObject({
        kind: 'image',
        name: 'Bild 1',
        movable: true,
        resizable: true,
      });
      expect(photo).toMatchObject({ kind: 'image', name: 'Bild 2' });
      // An SVG shown whole: drawn by the browser, stretched (`drawnPicture`).
      expect(empty?.paint?.outline).toBe('picture');
      expect(empty!.bbox.x).toBeCloseTo(box.x, 3);
      expect(empty!.bbox.w).toBeCloseTo(box.w, 3);
      // Square image in a wide box: as high as the box, centred.
      const size = again.pageSize();
      expect(photo!.bbox.h).toBeCloseTo(box.h, 3);
      expect(photo!.bbox.w * size.width).toBeCloseTo(photo!.bbox.h * size.height, 2);
      expect(photo!.bbox.x + photo!.bbox.w / 2).toBeCloseTo(box.x + box.w / 2, 3);
      // On top of the slide's elements.
      expect(elements.slice(-2).map((element) => element.id)).toEqual(['sl-empty', 'sl-photo']);

      // The placeholder can be swapped for a picture like any other.
      again.apply(
        [{ type: 'replaceImage', elementId: 'sl-empty', imageId: 'new' }],
        new Map([['new', image]]),
      );
      expect(again.slides()[1]!.elements.find((element) => element.id === 'sl-empty')?.kind).toBe(
        'image',
      );
      expect(() =>
        again.apply([
          { type: 'addImage', pageId: page, elementId: 'sl-gone', box, imageId: 'missing' },
        ]),
      ).toThrow(/nochmal hochladen/);
    }
    // Filled (cut to the frame, `fo:clip` in the picture's own size) or stretched – kept so when
    // the frame is resized; an imported picture's size is read ahead.
    {
      const document = await open();
      const page = document.pageIds()[1]!;
      // 400 × 200 px at 96 dpi: 10.5833 × 5.2917 cm.
      const wide: OdpImage = {
        bytes: png(400, 200),
        mediaType: 'image/png',
        width: 400,
        height: 200,
      };
      const box = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
      document.apply(
        [{ type: 'addImage', pageId: page, elementId: 'sl-wide', box, imageId: 'w' }],
        new Map([['w', wide]]),
      );
      const shown = () => document.slides()[1]!.elements.find((item) => item.id === 'sl-wide')!;
      const clips = async () =>
        [
          ...(
            (await (
              await JSZip.loadAsync(await document.toBytes())
            )
              .file('content.xml')
              ?.async('string')) ?? ''
          ).matchAll(/fo:clip="([^"]+)"/g),
        ].map((m) => m[1]);
      expect(shown().picture).toMatchObject({ fit: 'fill', focus: null });
      expect(shown().picture!.aspect).toBeCloseTo(2, 5);
      expect(shown().picture!.src).toMatch(/^Pictures\//);
      // Made square: its middle half shown, not squeezed.
      const size = document.pageSize();
      const square = { ...shown().bbox, w: (shown().bbox.h * size.height) / size.width };
      document.apply([{ type: 'setBox', elementId: 'sl-wide', box: square }]);
      expect(await clips()).toContain('rect(0cm, 2.6458cm, 0cm, 2.6458cm)');
      // Its left edge, zoomed in twice.
      document.apply([
        {
          type: 'setImageFit',
          elementId: 'sl-wide',
          fit: 'fill',
          focus: { x: 0, y: 0.5, zoom: 2 },
        },
      ]);
      expect(await clips()).toContain('rect(1.3229cm, 7.9375cm, 1.3229cm, 0cm)');
      // Cut as Slider fits it: still drawn by the browser in Bearbeiten (`shownCrop` is the clip).
      expect(shown().paint?.outline).toBe('picture');
      const again = await roundtrip(document);
      expect(
        again.slides()[1]!.elements.find((item) => item.id === 'sl-wide')!.picture,
      ).toMatchObject({
        fit: 'fill',
        focus: { x: 0, y: 0.5, zoom: 2 },
      });
      // Stretched: nothing cut off, resized as it is.
      document.apply([{ type: 'setImageFit', elementId: 'sl-wide', fit: 'stretch' }]);
      document.apply([{ type: 'setBox', elementId: 'sl-wide', box }]);
      expect(await clips()).toContain('rect(0cm, 0cm, 0cm, 0cm)');
      expect(shown().picture).toMatchObject({ fit: 'stretch', focus: null });
      // Filled again: from its middle.
      document.apply([{ type: 'setImageFit', elementId: 'sl-wide', fit: 'fill' }]);
      expect(shown().picture!.focus).toBeNull();
      // An imported picture: its size read first, else refused.
      const roadmap = byName(document, 3, 'Roadmap Visual');
      expect(roadmap.picture).toMatchObject({ fit: 'stretch', aspect: null });
      const fill = [{ type: 'setImageFit' as const, elementId: roadmap.id, fit: 'fill' as const }];
      expect(() => document.apply(fill)).toThrow(/unbekannt/);
      await document.preparePictures(fill);
      document.apply(fill);
      expect(byName(document, 3, 'Roadmap Visual').picture).toMatchObject({ fit: 'fill' });
      expect(byName(document, 3, 'Roadmap Visual').picture!.aspect).toBeGreaterThan(0);
    }
  });
});

describe('slides as XML', () => {
  it('reads, finds in and replaces slides as XML, with styles, catalog, unique ids and valid animations', async () => {
    const document = await open();
    const xml = document.slideXml(2);
    expect(xml).toMatch(/^<draw:page draw:name="Umsatz nach Region"/);
    const names = document.styleNamesOf(2);
    expect(names).toEqual(expect.arrayContaining(['dp1', 'pr4', 'P7']));
    expect(names).not.toContain('Title_20_and_20_Content');
    const { xml: styles, missing } = document.stylesXml(['pr4', 'nope']);
    expect(styles[0]).toMatch(/^<style:style style:name="pr4"/);
    expect(missing).toEqual(['nope']);
    expect(document.styleCatalog()).toContain('style:master-page Title_20_and_20_Content');
    expect(() => document.slideXml(9)).toThrow(OdpError);
    // Finds text and XML in slides and styles, any case.
    {
      const document = await open();
      const { places, total } = document.search('umsatz nach region');
      expect(total).toBeGreaterThan(0);
      expect(places.map((place) => place.where)).toContain('slide 3');
      expect(places[0]?.excerpt).toMatch(/Umsatz nach Region/);
      expect(document.search('Pictures/1000000000000140000000B4BC9E3B02').places[0]?.where).toBe(
        'slide 4',
      );
      expect(
        document
          .search('style:master-page')
          .places.some((place) => place.where.startsWith('style:master-page')),
      ).toBe(true);
      expect(document.search('nicht-im-deck').total).toBe(0);
      expect(document.search('').total).toBe(0);
      const capped = document.search('draw:', 3);
      expect(capped.places).toHaveLength(3);
      expect(capped.total).toBeGreaterThan(3);
    }
    // Replaces a slide with new styles, keeping ids unique and animations valid.
    {
      const document = await open();
      const before = document.slides();
      const xml = document
        .slideXml(2)
        .replace('>Umsatz nach Region<', '>Umsatz im Blick<')
        .replace('draw:style-name="gr2"', 'draw:style-name="aiFill"')
        // A copy of another slide's id must not clash with it.
        .replace(/xml:id="[^"]+"/, `xml:id="${before[0]!.elements[0]!.id}"`);
      expect(
        document.addStyles(
          '<style:style style:name="aiFill" style:family="graphic" style:parent-style-name="objectwithoutfill"><style:graphic-properties draw:fill="solid" draw:fill-color="#2a6f4e"/></style:style>',
        ),
      ).toEqual(['aiFill']);
      document.replaceSlide(2, xml);
      const again = await roundtrip(document);
      const slides = again.slides();
      expect(slides[2]!.title).toBe('Umsatz im Blick');
      expect(again.slideXml(2)).toContain('draw:style-name="aiFill"');
      expect(again.stylesXml(['aiFill']).xml[0]).toContain('#2a6f4e');
      const ids = slides.flatMap((slide) => slide.elements.map((element) => element.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every(Boolean)).toBe(true);
      expect(slides[0]!.fingerprint).toBe(before[0]!.fingerprint);
    }
    // Takes a slide back as it was, without checks.
    {
      const document = await open();
      const before = document.slideXml(2);
      document.replaceSlide(2, before.replace('>Umsatz nach Region<', '>Neu<'));
      document.replaceSlide(2, before, { trusted: true });
      expect(document.slideXml(2)).toBe(before);
    }
  });

  it('fills a shape with a picture and lists and adds pictures once, with who shows them', async () => {
    const document = await open();
    const picture = 'Pictures/1000000000000140000000B4BC9E3B02.png';
    expect(
      document.addStyles(
        `<draw:fill-image draw:name="aiPhoto" xlink:href="${picture}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
          '<style:style style:name="aiRound" style:family="graphic"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="aiPhoto" style:repeat="stretch" draw:stroke="none"/></style:style>',
      ),
    ).toEqual(['aiPhoto', 'aiRound']);
    document.replaceSlide(
      2,
      document
        .slideXml(2)
        .replace(
          '</draw:page>',
          '<draw:rect draw:style-name="aiRound" draw:corner-radius="0.5cm" svg:x="2cm" svg:y="2cm" svg:width="8cm" svg:height="4.5cm"/></draw:page>',
        ),
    );
    const again = await roundtrip(document);
    expect(again.slideXml(2)).toContain('draw:corner-radius="0.5cm"');
    expect(again.stylesXml(['aiPhoto']).xml[0]).toContain(picture);
    expect(await again.picture(picture)).not.toBeNull();
    // A picture not in the file cannot fill a shape.
    expect(() =>
      document.addStyles('<draw:fill-image draw:name="aiNone" xlink:href="Pictures/x.png"/>'),
    ).toThrow(/no such file/);
    // Lists the pictures, who shows them and how large they are.
    {
      const document = await open();
      const pictures = await document.pictures();
      const roadmap = pictures.find((picture) => picture.path.endsWith('B4BC9E3B02.png'));
      expect(roadmap).toMatchObject({
        mediaType: 'image/png',
        width: 320,
        height: 180,
        usedBy: ['slide 4'],
      });
      expect(roadmap?.bytes).toBeGreaterThan(0);
      expect(await document.picture(roadmap?.path ?? '')).toBeInstanceOf(Uint8Array);
      expect(await document.picture('content.xml')).toBeNull();
      expect(await document.picture('Pictures/../content.xml')).toBeNull();
    }
    // A converter's pictures outside `Pictures/` (`media/image1.png`) are the file's too – only
    // pictures the package holds, never its XML or a path out of it; of several versions the one
    // Impress draws (vector over raster), none of its own when embedded as data.
    {
      const archive = await OdpArchive.open(await (await open()).toBytes());
      archive.write('media/image1.png', png(320, 180), false);
      const content = (await archive.readText('content.xml')).replace(
        'Pictures/1000000000000140000000B4BC9E3B02.png',
        'media/image1.png',
      );
      archive.write('content.xml', content);
      const document = await OdpDocument.open(await archive.toBytes());
      expect(await document.picture('media/image1.png')).toBeInstanceOf(Uint8Array);
      expect(
        await OdpDocument.pictureOf(await archive.toBytes(), 'media/image1.png'),
      ).not.toBeNull();
      for (const path of [
        'META-INF/manifest.xml',
        'mimetype',
        'styles.xml',
        'media/../content.xml',
        'media\\image1.png',
        './media/image1.png',
        'media/missing.png',
      ])
        expect(await document.picture(path)).toBeNull();
      const shown = document.slides()[3]!.elements.find((element) => element.kind === 'image')!;
      expect(shown.picture?.src).toBe('media/image1.png');
      expect(shown.paint?.outline).toBe('picture');
      expect(picturesInFile([shown])).toBe(true);
      // Its frame filled with one of them too: drawn under the picture (no stand-in).
      archive.write(
        'content.xml',
        content
          .replace(
            '</office:automatic-styles>',
            '<draw:fill-image draw:name="m" xlink:href="media/image1.png"/><style:style style:name="m-behind" style:family="graphic"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="m" style:repeat="stretch"/></style:style></office:automatic-styles>',
          )
          .replace(
            /(<draw:frame[^>]*?draw:style-name=)"[^"]*"([^>]*><draw:image xlink:href="media\/image1\.png")/,
            '$1"m-behind"$2',
          ),
      );
      const behindMedia = (await OdpDocument.open(await archive.toBytes())).slides()[3]!.elements;
      expect(behindMedia.find((element) => element.kind === 'image')?.paint?.behind).toEqual({
        picture: 'media/image1.png',
      });
      const versions = (inner: string) =>
        content.replace(/<draw:image xlink:href="media\/image1\.png".*?<\/draw:image>/, (image) =>
          inner.replace('$', image),
        );
      archive.write('content.xml', versions('$<draw:image xlink:href="Pictures/x.svg"/>'));
      const twin = (await OdpDocument.open(await archive.toBytes())).slides()[3]!.elements;
      expect(twin.find((element) => element.kind === 'image')?.picture?.src).toBe('Pictures/x.svg');
      archive.write(
        'content.xml',
        versions('<draw:image><office:binary-data>iVBORw0K</office:binary-data></draw:image>'),
      );
      const embedded = (await OdpDocument.open(await archive.toBytes())).slides()[3]!.elements;
      expect(embedded.find((element) => element.kind === 'image')?.paint).toBeUndefined();
    }
    // Adds a picture once, for a slide written to show it.
    {
      const document = await open();
      const bytes = png(40, 30);
      const path = document.addPicture(bytes, 'image/png');
      expect(document.addPicture(bytes, 'image/png')).toBe(path);
      expect(() => document.addPicture(bytes, 'image/svg+xml')).toThrow(OdpError);
      // Read back from the same document before writing (an AI run lists what it just added).
      expect(await document.picture(path)).toEqual(bytes);
      expect((await document.pictures()).find((picture) => picture.path === path)).toMatchObject({
        bytes: bytes.length,
        width: 40,
        height: 30,
      });
      const xml = document
        .slideXml(3)
        .replace(/Pictures\/1000000000000140000000B4BC9E3B02\.png/, path);
      document.replaceSlide(3, xml);
      const again = await roundtrip(document);
      const listed = await again.pictures();
      expect(listed.find((picture) => picture.path === path)).toMatchObject({
        width: 40,
        height: 30,
        usedBy: ['slide 4'],
      });
      // The old picture no slide shows any more is gone.
      expect(listed.some((picture) => picture.path.endsWith('B4BC9E3B02.png'))).toBe(false);
    }
  });

  it('embeds the fonts the file names for drawing, and keeps them in the drawing', async () => {
    const document = await open();
    const bytes = new Uint8Array(
      readFileSync(new URL('../../../fonts/google/NotoSans-Regular.ttf', import.meta.url)),
    );
    const face = { weight: 400 as const, italic: false, format: 'ttf' as const, bytes };
    expect(
      document.embedFonts([
        { ...face, family: 'noto sans' },
        { ...face, family: 'Noto Sans', weight: 700 },
        // Named nowhere in the file: not embedded.
        { ...face, family: 'Pacifico' },
      ]),
    ).toBe(2);
    const drawn = await JSZip.loadAsync(await document.toDrawingBytes([0], () => null));
    const fonts = Object.keys(drawn.files).filter(
      (name) => name.startsWith('Fonts/') && !name.endsWith('/'),
    );
    expect(fonts.sort()).toEqual(['Fonts/slider-1-400.ttf', 'Fonts/slider-1-700.ttf']);
    const styles = await drawn.file('styles.xml')!.async('string');
    expect(styles).toContain(
      'style:name="Slider embedded 1" svg:font-family="&apos;noto sans&apos;"',
    );
    expect(styles).toContain('<svg:font-face-uri xlink:href="Fonts/slider-1-400.ttf"');
    expect(await drawn.file('META-INF/manifest.xml')!.async('string')).toContain(
      'manifest:full-path="Fonts/slider-1-700.ttf"',
    );
  });

  it('refuses unknown styles, namespaces and files and cleans scripts, events, embedded data and links out', async () => {
    const document = await open();
    const page = document.slideXml(2);
    expect(() =>
      document.replaceSlide(
        2,
        page.replace('presentation:style-name="pr4"', 'presentation:style-name="nope"'),
      ),
    ).toThrow(/nope.*no such style/);
    expect(() =>
      document.replaceSlide(2, page.replace('</draw:page>', '<foo:frame/></draw:page>')),
    ).toThrow(/Unknown namespace/);
    expect(() =>
      document.replaceSlide(
        2,
        page.replace(
          '</draw:page>',
          '<draw:frame><draw:image xlink:href="Pictures/x.png"/></draw:frame></draw:page>',
        ),
      ),
    ).toThrow(/no such file/);
    expect(() => document.replaceSlide(2, '<draw:frame/>')).toThrow(/exactly one <draw:page>/);
    expect(() => document.replaceSlide(2, '<draw:page>')).toThrow(OdpError);
    expect(() =>
      document.addStyles('<style:style style:name="pr4" style:family="presentation"/>'),
    ).toThrow(/exists already/);
    // Several styles one after another, as the AI writes them and as a stored change holds them.
    expect(
      document.addStyles(
        '<?xml version="1.0"?><style:style style:name="a1" style:family="graphic"/>\n<style:style style:name="a2" style:family="paragraph"/>',
      ),
    ).toEqual(['a1', 'a2']);
    // Written in the same session, it may be written again; stored, it is skipped.
    document.addStyles('<style:style style:name="mine" style:family="graphic"/>');
    expect(
      document.addStyles('<style:style style:name="mine" style:family="paragraph"/>', {
        replace: new Set(['mine']),
      }),
    ).toEqual(['mine']);
    expect(document.stylesXml(['mine']).xml).toHaveLength(1);
    expect(
      document.addStyles('<style:style style:name="mine" style:family="graphic"/>', {
        keepExisting: true,
      }),
    ).toEqual([]);
    expect(() => document.addStyles('<draw:frame draw:name="x"/>')).toThrow(/cannot be added/);
    // A parent among the automatic styles, which Impress ignores: what it meant is taken in,
    // and a file that has one anyway is read as Impress draws it (without the parent).
    {
      const document = await open();
      document.addStyles(
        '<style:style style:name="aiBigP" style:family="paragraph"><style:text-properties fo:font-size="66pt" fo:color="#111111"/></style:style>' +
          '<style:style style:name="aiBigTextP" style:family="paragraph" style:parent-style-name="aiBigP"><style:text-properties fo:color="#fef3c7"/></style:style>',
      );
      const frame = (style: string) =>
        `<draw:frame draw:layer="layout" svg:x="1cm" svg:y="1cm" svg:width="10cm" svg:height="3cm"><draw:text-box><text:p text:style-name="${style}">Halloween</text:p></draw:text-box></draw:frame></draw:page>`;
      document.replaceSlide(2, document.slideXml(2).replace('</draw:page>', frame('aiBigTextP')));
      const run = () => document.slides()[2]!.elements.at(-1)!.live!.paragraphs[0]!.runs[0]!;
      expect(run()).toMatchObject({ size: 66, color: '#fef3c7' });
      expect(document.stylesXml(['aiBigTextP']).xml.join('')).not.toContain('parent-style-name');

      const zip = await JSZip.loadAsync(await document.toBytes());
      const content = await zip.file('content.xml')!.async('string');
      zip.file(
        'content.xml',
        content
          .replace(
            '</office:automatic-styles>',
            '<style:style style:name="aiLostP" style:family="paragraph" style:parent-style-name="aiBigP"/></office:automatic-styles>',
          )
          .replace('<text:p text:style-name="aiBigTextP">', '<text:p text:style-name="aiLostP">'),
      );
      const raw = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      expect(raw.slides()[2]!.elements.at(-1)!.live!.paragraphs[0]!.runs[0]!.size).not.toBe(66);
    }
    // Cleans what it is given: scripts, events, embedded data, links out.
    {
      const document = await open();
      const page = document
        .slideXml(2)
        .replace(
          '>Umsatz nach Region<',
          '><text:a xlink:href="javascript:alert(1)">A</text:a><text:a xlink:href="https://example.com">B</text:a><',
        )
        .replace(
          '</draw:page>',
          '<office:event-listeners><presentation:event-listener script:event-name="dom:click" xlink:href="vnd.sun.star.script:x"/></office:event-listeners><draw:frame draw:layer="layout" svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm"><draw:image xlink:href="https://example.com/track.png"><office:binary-data>AAAA</office:binary-data></draw:image></draw:frame></draw:page>',
        );
      document.replaceSlide(2, page);
      const xml = document.slideXml(2);
      expect(xml).not.toContain('javascript:');
      expect(xml).toContain('xlink:href="https://example.com"');
      expect(xml).not.toContain('event-listener');
      expect(xml).not.toContain('binary-data');
      expect(xml).not.toContain('track.png');
    }
  });
});

describe('slides moving', () => {
  const titles = (document: OdpDocument) => document.slides().map((slide) => slide.title);

  it('gives slides page ids that survive rewriting and arranges slides by them', async () => {
    const document = await open();
    const ids = document.pageIds();
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    expect(ids.every((id) => id.startsWith('sl'))).toBe(true);
    expect((await open()).pageIds()).toEqual(ids);
    expect(document.slides()[2]?.pageId).toBe(ids[2]);
    const fingerprints = (await OdpDocument.open(DEMO)).fingerprints();
    expect(document.fingerprints()).toEqual(fingerprints);
    document.replaceSlide(2, document.slideXml(2).replace(/ xml:id="[^"]*"/, ''));
    expect(document.pageIds()[2]).toBe(ids[2]);
    // Arranges slides by page id – rewritten, put back, left out.
    {
      const document = await open();
      const ids = document.pageIds();
      const removed = document.slideXml(4);
      const changed = document.slideXml(2).replace('>Umsatz nach Region<', '>Anders<');
      document.removeSlide(4);
      document.arrange(
        [ids[2]!, ids[0]!, ids[4]!, ids[1]!],
        new Map([
          [ids[2]!, changed],
          [ids[4]!, removed],
        ]),
      );
      const again = await roundtrip(document);
      expect(again.pageIds()).toEqual([ids[2], ids[0], ids[4], ids[1]]);
      expect(titles(again)[0]).toBe('Anders');
      expect(titles(again)[2]).toBe('Backup: Detailzahlen pro Land');
      expect(() => document.arrange(['nope'], new Map())).toThrow(/gibt es nicht mehr/);
      expect(() => document.arrange([], new Map())).toThrow(OdpError);
    }
  });

  it('inserts, removes and moves slides, also as operations naming slides that moved – keeping the last one', async () => {
    const document = await open();
    const ids = document.pageIds();
    const xml = document
      .slideXml(1)
      .replace('draw:name="Agenda"', 'draw:name="Neu"')
      .replace(/ xml:id="[^"]*"/g, '');
    const added = document.insertSlide(1, xml);
    expect(document.pageIds()).toEqual([ids[0], added, ...ids.slice(1)]);
    expect(ids).not.toContain(added);
    document.removeSlide(4);
    document.moveSlide(0, 4);
    const again = await roundtrip(document);
    expect(again.pageIds()).toEqual([added, ids[1], ids[2], ids[4], ids[0], ids[5]]);
    expect(titles(again)[4]).toBe('Q4 Strategie 2026');
    expect(() => document.insertSlide(9, xml)).toThrow(/position/);
    expect(() => document.insertSlide(0, xml.replace('dp1', 'nope'))).toThrow(/nope/);
    expect(() => document.insertSlide(0, xml, { trusted: true })).toThrow(/es gibt sie schon/);
    expect(() => document.moveSlide(0, 6)).toThrow(/position/);
    // Keeps the last slide.
    {
      const document = await open();
      for (let i = 0; i < 5; i += 1) document.removeSlide(0);
      expect(() => document.removeSlide(0)).toThrow(/letzte Folie/);
    }
    // Deletes and moves slides as operations, page ids staying.
    {
      // A file without page ids gets those every reading of it gets.
      const document = await OdpDocument.open(DEMO);
      const ids = (await open()).pageIds();
      document.apply([
        { type: 'moveSlide', pageId: ids[0]!, after: ids[2]! },
        { type: 'deleteSlide', pageId: ids[5]! },
      ]);
      expect(document.pageIds()).toEqual([ids[1], ids[2], ids[0], ids[3], ids[4]]);
      // Back towards the front, and first.
      document.apply([{ type: 'moveSlide', pageId: ids[4]!, after: ids[1]! }]);
      expect(document.pageIds()).toEqual([ids[1], ids[4], ids[2], ids[0], ids[3]]);
      document.apply([{ type: 'moveSlide', pageId: ids[3]!, after: null }]);
      expect(document.pageIds()).toEqual([ids[3], ids[1], ids[4], ids[2], ids[0]]);
      for (const id of [ids[3], ids[1], ids[4], ids[2]]) {
        document.apply([{ type: 'deleteSlide', pageId: id! }]);
      }
      expect(() => document.apply([{ type: 'deleteSlide', pageId: ids[0]! }])).toThrow(
        /letzte Folie/,
      );
      expect(() => document.apply([{ type: 'deleteSlide', pageId: ids[1]! }])).toThrow(
        /gibt es nicht mehr/,
      );
      expect(() =>
        document.apply([{ type: 'moveSlide', pageId: ids[0]!, after: ids[0]! }]),
      ).toThrow(OdpError);
    }
    // Finds the slide an operation names after others moved or came before it.
    {
      const document = await open();
      const ids = document.pageIds();
      const box = { x: 0.1, y: 0.1, w: 0.3, h: 0.2 };
      // Someone else moved slide 4 to the front and added one before it meanwhile.
      document.apply([
        { type: 'moveSlide', pageId: ids[3]!, after: null },
        { type: 'addSlide', like: ids[0]!, newPageId: 'sl-theirs', after: null },
      ]);
      // An edit made on the old order still lands on slide 4.
      document.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-mine',
          kind: 'rect',
          shape: 'ellipse',
          box,
          fill: '#ff0000',
          stroke: null,
          paragraphs: [],
        },
      ]);
      const slide = document.slides().find((item) => item.pageId === ids[3]);
      expect(slide!.index).toBe(1);
      expect(slide!.elements.find((element) => element.id === 'sl-mine')?.name).toBe('Ellipse 1');
      // The outline is Impress's preset, named only.
      expect(document.slideXml(1)).toMatch(/draw:type="ellipse"/);
      // An ellipse's frame is its box (its outline only cuts a fill drawn over it); a triangle's
      // follows the triangle.
      expect(slide!.elements.find((element) => element.id === 'sl-mine')?.outline).toEqual({
        type: 'ellipse',
      });
      document.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-peak',
          kind: 'rect',
          shape: 'isosceles-triangle',
          box,
          fill: '#ff0000',
          stroke: null,
          paragraphs: [],
        },
      ]);
      const peak = document
        .slides()
        .find((item) => item.pageId === ids[3])!
        .elements.find((element) => element.id === 'sl-peak');
      expect(peak?.outline).toEqual({ type: 'isosceles-triangle' });
      expect(shapeOutlinePath(peak!.outline!, 100, 50)).toBe('M50 0 L100 50 L0 50 Z');
      expect(shapeOutlinePath(peak!.outline!, 100, 50, { x: false, y: true })).toBe(
        'M50 50 L100 0 L0 0 Z',
      );
      // An outline of its own (PowerPoint's cloud as Impress imports it): its path, formulas and
      // views read – what a fill drawn over it is cut to (`shapeAreaSteps`), its arcs inside it
      // apart; the frame stays its box.
      const paths = await OdpDocument.open(
        new Uint8Array(readFileSync(new URL('./fixtures/own-paths.odp', import.meta.url))),
      );
      const cloud = paths.slides()[0]!.elements.find((element) => element.id === 'slpath-cloud')!;
      expect(cloud.outline).toMatchObject({
        type: 'ooxml-cloud',
        path: {
          path: expect.stringMatching(/^M 3900 14370 G /),
          subViews: '43200 43200 43200 43200',
        },
      });
      expect(cloud.outline!.path!.equations?.f10).toBe('(-11429249)/60000.0');
      const area = shapeAreaSteps(cloud.outline!.path!, 'ooxml-cloud', undefined, 10, 5)!;
      expect([area[0]!.op, area.at(-1)!.op, area.filter((step) => step.op === 'M').length]).toEqual(
        ['M', 'Z', 1],
      );
      expect(
        shapeAreaSteps(cloud.outline!.path!, 'ooxml-cloud', undefined, 10, 5, true)!.length,
      ).toBeGreaterThan(0);
      expect(shapeOutlinePath(cloud.outline!, 100, 50)).toBeNull();
      // Drawn by the browser in Bearbeiten (`paint`): the ellipse and the triangle (a preset with
      // its apex), turned and mirrored too; a Slider dash or dots on a box (`custom`: a custom
      // shape, Impress's soft edge laid twice).
      const drawn = (id: string) =>
        document
          .slides()
          .find((item) => item.pageId === ids[3])!
          .elements.find((element) => element.id === id);
      expect(drawn('sl-mine')?.paint).toEqual({ outline: 'ellipse', radius: 0, custom: true });
      expect(peak?.paint).toEqual({
        outline: 'preset',
        radius: 0,
        preset: { type: 'isosceles-triangle' },
        custom: true,
      });
      document.apply([
        { type: 'setBox', elementId: 'sl-peak', box, rotation: 30, flip: { x: false, y: true } },
        {
          type: 'setShapeStyle',
          elementId: 'sl-mine',
          fills: [{ type: 'solid', color: '#ff0000', opacity: 0.5, visible: true }],
        },
      ]);
      expect(drawn('sl-peak')?.paint?.outline).toBe('preset');
      // Mirrored once and turned: the editor's turn the shown one (Impress mirrors after turning),
      // the file's the other way – read and written back, moved, it stays.
      expect(drawn('sl-peak')?.rotation).toBeCloseTo(30, 3);
      document.apply([{ type: 'setBox', elementId: 'sl-peak', box: { ...box, x: box.x + 0.01 } }]);
      expect(drawn('sl-peak')?.rotation).toBeCloseTo(30, 3);
      expect(drawn('sl-mine')?.paint?.fillOpacity).toBeCloseTo(0.5, 2);
      document.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-dashed',
          kind: 'rect',
          box,
          fill: null,
          stroke: { color: '#112233', width: 2, dash: 'dash' },
          paragraphs: [],
        },
      ]);
      expect(drawn('sl-dashed')?.look?.stroke?.dash).toBe('dash');
      expect(drawn('sl-dashed')?.paint?.outline).toBe('rect');
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: 'sl-dashed',
          stroke: { color: '#112233', width: 2, dash: 'dot' },
        },
      ]);
      expect(drawn('sl-dashed')?.paint?.outline).toBe('rect');
      // A text box growing with its text, see-through: drawn as the editor draws it (`boxCss`).
      document.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-grows',
          kind: 'text',
          box,
          fill: '#ff0000',
          stroke: null,
          paragraphs: [
            { ...plainParagraph(DEFAULT_STYLE), runs: [{ ...DEFAULT_STYLE, text: 'Hi' }] },
          ],
        },
        {
          type: 'setShapeStyle',
          elementId: 'sl-grows',
          fills: [{ type: 'solid', color: '#ff0000', opacity: 0.5, visible: true }],
        },
      ]);
      expect([drawn('sl-grows')?.live?.autoGrow, drawn('sl-grows')?.paint?.fillOpacity]).toEqual([
        true,
        0.5,
      ]);
      // The census says who draws it and why not the browser (`apps/web/scripts/census.ts`).
      const counted = document.census();
      expect(counted.filter((entry) => entry.drawnBy === 'browser').length).toBeGreaterThan(0);
      expect(counted.every((entry) => (entry.drawnBy === 'browser') === (entry.why === null))).toBe(
        true,
      );
      // Nothing the editor made here gets a stand-in.
      expect(
        ['sl-mine', 'sl-peak', 'sl-dashed', 'sl-grows'].map((id) => drawn(id)?.paint !== undefined),
      ).toEqual([true, true, true, true]);
      // Shapes of their own geometry are drawn by the browser as paths (`paint.path`): over their
      // view box's size from their curves' corner (Impress's), an arc against the clock, an
      // open path unfilled, with the file's ends, corners and dashes (on curves too) – a polygon
      // holding text gets a stand-in.
      document.addStyles(
        '<draw:stroke-dash draw:name="own-dash" draw:style="rect" draw:dots1="2" draw:dots1-length="100%" draw:dots2="1" draw:dots2-length="300%" draw:distance="150%"/>' +
          '<style:style style:name="own-shape" style:family="graphic"><style:graphic-properties draw:stroke="solid" svg:stroke-width="0.1cm" svg:stroke-color="#112233" draw:fill="solid" draw:fill-color="#ffcc00" svg:stroke-linecap="round" draw:stroke-linejoin="bevel"/></style:style>' +
          '<style:style style:name="own-dashed" style:family="graphic"><style:graphic-properties draw:stroke="dash" draw:stroke-dash="own-dash" svg:stroke-width="0.1cm" svg:stroke-color="#112233" draw:fill="none"/></style:style>' +
          '<style:style style:name="own-measure" style:family="graphic"><style:graphic-properties draw:stroke="solid" svg:stroke-color="#112233" draw:unit="cm" draw:show-unit="true" draw:decimal-places="1" fo:padding-bottom="0.25cm"/></style:style>',
      );
      const ownBox = 'svg:x="1cm" svg:y="1cm" svg:width="4cm" svg:height="2cm"';
      const own = document.insertSlide(
        document.slides().length,
        `<draw:page draw:master-page-name="${document.slideXml(0).match(/draw:master-page-name="([^"]*)"/)![1]}">` +
          `<draw:polygon draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 100 100" draw:points="10,20 100,20 50,100"/>` +
          `<draw:path draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 100 100" svg:d="M0 100C20 0 80 0 100 100"/>` +
          `<draw:ellipse draw:style-name="own-shape" ${ownBox} draw:kind="arc" draw:start-angle="0" draw:end-angle="90"/>` +
          `<draw:polyline draw:style-name="own-dashed" ${ownBox} svg:viewBox="0 0 100 100" draw:points="0,0 100,50 0,100"/>` +
          `<draw:path draw:style-name="own-dashed" ${ownBox} svg:viewBox="0 0 100 100" svg:d="M0 100Q50 0 100 100"/>` +
          `<draw:polygon draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 100 100" draw:points="0,0 100,0 50,100"><text:p>Hi</text:p></draw:polygon>` +
          `<draw:line draw:style-name="own-shape" svg:x1="1cm" svg:y1="5cm" svg:x2="5cm" svg:y2="6cm"/>` +
          `<draw:polyline draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 2000 0" draw:points="0,0 2000,0"/>` +
          `<draw:path draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 100 100" svg:d="M0 0${'L1 1'.repeat(6000)}"/>` +
          `<draw:ellipse draw:style-name="own-dashed" ${ownBox}/>` +
          `<draw:rect draw:style-name="own-dashed" ${ownBox} draw:corner-radius="0.5cm"/>` +
          `<draw:regular-polygon draw:style-name="own-shape" ${ownBox} draw:corners="6"/>` +
          `<draw:regular-polygon draw:style-name="own-shape" ${ownBox} draw:corners="5" draw:concave="true" draw:sharpness="50%"/>` +
          `<draw:caption draw:style-name="own-shape" ${ownBox} draw:caption-point-x="-2cm" draw:caption-point-y="4cm"><text:p>Hi</text:p></draw:caption>` +
          `<draw:path draw:style-name="own-shape" ${ownBox} svg:viewBox="0 0 100 100" svg:d="M0 100A50 50 0 0 1 100 100"/>` +
          `<draw:a xlink:type="simple" xlink:href="https://example.com/"><draw:rect draw:style-name="own-shape" draw:name="linked" ${ownBox}><svg:title>Example</svg:title></draw:rect></draw:a>` +
          `<draw:measure draw:style-name="own-measure" svg:x1="2cm" svg:y1="3cm" svg:x2="12.04cm" svg:y2="3cm"><text:p><text:measure text:kind="value">7,0</text:measure> <text:measure text:kind="unit">mm</text:measure></text:p></draw:measure>` +
          `<draw:measure svg:x1="12cm" svg:y1="3cm" svg:x2="2cm" svg:y2="3cm" draw:transform="rotate(0.3) translate(1cm 1cm)"/>` +
          `<draw:custom-shape draw:style-name="objectwithoutfill" ${ownBox}><text:p>Fontwork</text:p><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:text-path="true" draw:text-path-scale="shape" draw:mirror-horizontal="true" draw:enhanced-path="M 0 0 L 21600 0 N M 0 21600 L 21600 21600 N"/></draw:custom-shape>` +
          [
            'M 0 0 L 21600 0 21600 21600 Z N',
            'M 0 0 L 21600 0 21600 21600 0 21600 Z N M 0 0 L 21600 21600 F N',
            'M 0 0 L 21600 21600 0 21600 Z N" draw:mirror-horizontal="true',
            'M 0 10800 L 21600 10800 Z N" drawooo:enhanced-path="M 0 10800 G 10800 10800 180 180 Z N',
            'M 0 0 L 21600 0 21600 21600 Z H N',
          ]
            .map(
              (path) =>
                `<draw:custom-shape draw:style-name="own-shape" ${ownBox}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="non-primitive" draw:enhanced-path="${path}"/></draw:custom-shape>`,
            )
            .join('') +
          '</draw:page>',
      );
      const [
        polygon,
        curve,
        arc,
        zigzag,
        dashedCurve,
        worded,
        capped,
        flat,
        long,
        dashedRing,
        dashedBox,
        hexagon,
        star,
        caption,
        halfRing,
        linked,
        measure,
        backwards,
        fontwork,
        ...custom
      ] = document.slides().find((item) => item.pageId === own)!.elements;
      // A regular polygon (ODF's own, Impress reads none), a star by its sharpness; a callout's
      // box and tail as Impress lays it (angled, leaving the side nearest its point, half way
      // down), through the path of line ends so its tail is never filled; an arc (`A`) bounded.
      expect(hexagon?.paint?.path?.d.startsWith('M0.5 0L0.933013 0.25L0.933013 0.75L0.5 1')).toBe(
        true,
      );
      expect(star?.paint?.path?.d.match(/L/g)?.length).toBe(9);
      expect(star?.paint?.path?.d).toContain('L0.646946 0.297746L0.975528 0.345492');
      expect([
        caption?.paint?.path,
        caption?.paint?.markers,
        caption?.live?.paragraphs.length,
      ]).toEqual([
        {
          d: 'M0 0L4000 0L4000 2000L0 2000L0 0ZM-2000 4000L-1000 1000L0 1000',
          viewBox: [0, 0, 4000, 2000],
          closed: true,
        },
        {},
        1,
      ]);
      expect(halfRing?.paint?.path?.viewBox).toEqual([0, 50, 100, 100]);
      // A shape in a hyperlink (`draw:a`) is an element: its link, its alt text; restacked,
      // grouped, ungrouped and deleted with the link around it.
      expect([linked?.name, linked?.link, linked?.alt]).toEqual([
        'linked',
        { url: 'https://example.com/' },
        'Example',
      ]);
      {
        const ids = () =>
          document
            .slides()
            .find((item) => item.pageId === own)!
            .elements.map((e) => e.id);
        const linkedId = linked!.id;
        const xml = () => document.slideXml(document.pageIds().indexOf(own));
        document.apply([{ type: 'moveElement', elementId: linkedId, to: 0 }]);
        expect(ids()[0]).toBe(linkedId);
        expect(xml()).toMatch(/^<draw:page[^>]*><draw:a [^>]*><draw:rect/);
        document.apply([
          {
            type: 'groupElements',
            elementIds: [linkedId, polygon!.id],
            newElementId: 'sl-linkgroup',
          },
        ]);
        expect(xml()).toMatch(/<draw:g [^>]*><draw:a [^>]*><draw:rect/);
        document.apply([{ type: 'ungroupElements', elementId: 'sl-linkgroup' }]);
        expect(ids().slice(0, 2)).toEqual([linkedId, polygon!.id]);
        const count = ids().length;
        document.apply([{ type: 'deleteElement', elementId: linkedId }]);
        expect([ids().length, ids().includes(linkedId), xml().includes('<draw:a ')]).toEqual([
          count - 1,
          false,
          false,
        ]);
      }
      // A dimension line, laid out as Impress lays it once its label is measured: its value in the
      // style's unit and decimals (the file's stale field replaced), the main line 0.8 cm off the
      // points, the help lines 0.1 cm short of them and 0.2 cm past it, the label above, padded.
      // Drawn backwards it is turned: its line below, its label turned the right way up – in the
      // UI's unit (inches) without one; its `draw:transform` left out, as Impress leaves it.
      const cents = (n: number) => Math.round(n * 100) / 100;
      const ink = { left: 0, right: 20, ascent: 10, descent: 0 };
      const lay = (paint: EditableElement['paint']) => {
        const laid = layMeasure(paint!.measure!, { start: null, end: null }, 0, ink);
        return [
          ...laid.parts.flatMap((part) => [part.from, part.to]).flatMap((p) => [p.x, p.y]),
          laid.label.x,
          laid.label.y,
          laid.label.rotate,
        ].map(cents);
      };
      expect([
        measure?.paint?.outline,
        measure?.paint?.measure?.label.map((run) => run.text),
      ]).toEqual(['measure', ['10 cm']]);
      expect(lay(measure?.paint)).toEqual([
        56.69, 62.36, 341.29, 62.36, 56.69, 82.2, 56.69, 56.69, 341.29, 82.2, 341.29, 56.69, 188.99,
        55.28, 0,
      ]);
      expect(backwards?.paint?.measure?.label.map((run) => run.text).join('')).toBe('3.94 ');
      expect(lay(backwards?.paint).slice(1, 2).concat(lay(backwards?.paint).slice(-3))).toEqual([
        107.72, 188.43, 104.17, 360,
      ]);
      // Fontwork: its letters along its paths, open (never drawn); their fill and line from its
      // own style and the document's default alone – Impress skips the common styles there (one
      // without fill: the letters filled as `standard`).
      // Mirrored: laid on its paths unmirrored, mirrored whole by its `flip`.
      expect(fontwork?.paint?.path?.d).toBe('M0 0L4000 0M0 2000L4000 2000');
      expect(fontwork?.flip).toEqual({ x: true, y: false });
      expect(fontwork?.paint?.fontwork).toMatchObject({
        lines: [[{ text: 'Fontwork', size: 18 }]],
        scaleX: true,
        fill: '#18a303',
        stroke: { color: '#127a02' },
      });
      // Growing with its text, as a custom shape does by default: as high as its line of 18 pt
      // and the padding (0.959 cm of 2 cm; Impress 0.962 cm).
      expect(fontwork?.paint?.fontwork?.grow).toBe(0.4796);
      // Custom shapes of their own geometry (`enhanced-geometry.ts`): over their box in 1/100 mm,
      // parts with their own area and line (`F`), mirrored, an arc by its angles (`G`); a shaded
      // one a stand-in.
      expect(custom.map((element) => element.paint?.path)).toEqual([
        { d: 'M0 0L4000 0L4000 2000Z', viewBox: [0, 0, 4000, 2000], closed: true },
        {
          d: 'M0 0L4000 0L4000 2000L0 2000Z',
          viewBox: [0, 0, 4000, 2000],
          closed: true,
          parts: [
            { d: 'M0 0L4000 0L4000 2000L0 2000Z', fill: true, stroke: true },
            { d: 'M0 0L4000 2000', fill: false, stroke: true },
          ],
        },
        { d: 'M4000 0L0 2000L4000 2000Z', viewBox: [0, 0, 4000, 2000], closed: true },
        expect.objectContaining({ d: expect.stringMatching(/^M0 1000C/), closed: true }),
        undefined,
      ]);
      expect(polygon?.paint).toMatchObject({
        outline: 'path',
        path: { d: 'M10 20L100 20L50 100Z', viewBox: [10, 20, 100, 100], closed: true },
        cap: 'round',
        join: 'bevel',
      });
      expect(curve?.paint?.path).toEqual({
        d: 'M0 100C20 0 80 0 100 100',
        viewBox: [0, 25, 100, 100],
        closed: false,
      });
      expect(arc?.paint?.path).toEqual({
        d: 'M1 0.5A0.5 0.5 0 0 0 0.5 0',
        viewBox: [0, 0, 1, 1],
        closed: false,
      });
      // The same angle at both ends sweeps nothing (Impress 26.8): no arc, a pie's radius,
      // a cut's dot – a progress ring at 100 % (`-270` to `90`) is not a whole ring.
      const zero = (kind: string) =>
        pathOutlineOf(
          element('draw:ellipse', {
            'draw:kind': kind,
            'draw:start-angle': '-270',
            'draw:end-angle': '90',
          }),
        )?.d;
      expect(['arc', 'section', 'cut'].map(zero)).toEqual(['M0.5 0', 'M0.5 0L0.5 0.5Z', 'M0.5 0Z']);
      // 0.1 cm wide: dots of its width, a dash of three, gaps of one and a half (in points).
      expect(zigzag?.paint?.dashes).toEqual([2.835, 4.252, 2.835, 4.252, 8.505, 4.252]);
      // Dashed along a curve: the file's dashes (`strokeDashes`), laid over the curve.
      expect(dashedCurve?.paint?.dashes).toEqual([2.835, 4.252, 2.835, 4.252, 8.505, 4.252]);
      // A whole ellipse and a rounded box dashed by the file: their paths from where Impress
      // starts them (the bottom, round to the left; the bottom's middle, to the right).
      expect([dashedRing?.paint?.path?.d, dashedBox?.paint?.path]).toEqual([
        'M0.5 1A0.5 0.5 0 0 1 0 0.5A0.5 0.5 0 0 1 0.5 0A0.5 0.5 0 0 1 1 0.5A0.5 0.5 0 0 1 0.5 1Z',
        {
          d: 'M2000 2000L3500 2000A500 500 0 0 0 4000 1500L4000 500A500 500 0 0 0 3500 0L500 0A500 500 0 0 0 0 500L0 1500A500 500 0 0 0 500 2000Z',
          viewBox: [0, 0, 4000, 2000],
          closed: true,
        },
      ]);
      expect(dashedBox?.paint?.dashes).toEqual(dashedCurve?.paint?.dashes);
      // A polygon with text: drawn, its text typed in its box (like a `draw:rect`'s).
      expect([worded?.paint?.outline, worded?.live?.paragraphs[0]?.runs[0]?.text]).toEqual([
        'path',
        'Hi',
      ]);
      expect(capped?.paint).toMatchObject({ outline: 'line', cap: 'round' });
      // A view box of no height (a rule) drawn as Impress does; a path past the model's bound
      // is not.
      expect([flat?.paint?.path?.viewBox, long?.paint]).toEqual([[0, 0, 2000, 1], undefined]);
      for (const drawn of [polygon, curve, arc, zigzag, dashedCurve, capped])
        expect(elementPaintSchema.safeParse(drawn?.paint).success).toBe(true);
      const ownWhy = document
        .census()
        .filter((entry) => entry.page === `Folie ${document.slides().length}`);
      expect(ownWhy.some((entry) => entry.why?.endsWith('– Pfad schattiert'))).toBe(true);
      expect(ownWhy.some((entry) => entry.why === 'Form nicht live: draw:polygon')).toBe(false);
      document.removeSlide(document.slides().findIndex((item) => item.pageId === own));
      // Slanted and turned (`drawnFrameOf`, Impress's mirrored angles): drawn where it lies,
      // never moved; dashed it gets a stand-in. A line so transformed: its ends moved through it
      // (`drawnLineOf`), the turn mirrored – (2, 0) turned up.
      const slanted = document.insertSlide(
        document.slides().length,
        `<draw:page draw:master-page-name="${document.slideXml(0).match(/draw:master-page-name="([^"]*)"/)![1]}">` +
          `<draw:polygon draw:style-name="own-shape" svg:width="4cm" svg:height="2cm" draw:transform="skewX (-0.2) rotate (0.1) translate (3cm 4cm)" svg:viewBox="0 0 100 100" draw:points="0,0 100,0 50,100"/>` +
          `<draw:path draw:style-name="own-dashed" svg:width="4cm" svg:height="2cm" draw:transform="skewX (-0.2) translate (3cm 4cm)" svg:viewBox="0 0 100 100" svg:d="M0 0L100 100"/>` +
          `<draw:line draw:style-name="own-shape" svg:x1="0cm" svg:y1="0cm" svg:x2="2cm" svg:y2="0cm" draw:transform="rotate (${Math.PI / 2}) translate (3cm 4cm)"/>` +
          '</draw:page>',
      );
      const [leaning, leaningDashed, laidLine] = document
        .slides()
        .find((item) => item.pageId === slanted)!.elements;
      expect(leaning).toMatchObject({ movable: false, paint: { outline: 'path' } });
      expect(leaning?.paint?.skew).toBeCloseTo((Math.atan(Math.tan(0.2)) * 180) / Math.PI, 4);
      expect(leaning?.rotation).toBeCloseTo(360 - (0.1 * 180) / Math.PI, 3);
      expect(elementPaintSchema.safeParse(leaning?.paint).success).toBe(true);
      expect(leaningDashed?.paint).toMatchObject({ outline: 'path' });
      expect(elementPaintSchema.safeParse(leaningDashed?.paint).success).toBe(true);
      const pageSize = document.pageSize();
      const { x, y, w, h } = laidLine!.bbox;
      expect(
        [x * pageSize.width, y * pageSize.height, w * pageSize.width, h * pageSize.height].map(
          (n) => Math.round(n * 1000) / 1000,
        ),
      ).toEqual([3, 2, 0, 2]);
      expect(laidLine).toMatchObject({
        movable: false,
        flip: { x: false, y: true },
        paint: { outline: 'line' },
      });
      document.removeSlide(document.slides().findIndex((item) => item.pageId === slanted));
      // A picture fill of the file's: tiled at its size from its reference point (the middle when
      // not said), moved by a share of a tile, or stretched; laid once there; without a size at the
      // picture's own, every other row moved along.
      const ownPicture = document.addPicture(png(4, 4), 'image/png');
      document.addStyles(
        `<draw:fill-image draw:name="own-picture" xlink:href="${ownPicture}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
          [
            [
              'own-tiled',
              'style:repeat="repeat" draw:fill-image-width="1cm" draw:fill-image-height="0.5cm"',
            ],
            [
              'own-moved',
              'style:repeat="repeat" draw:fill-image-width="1cm" draw:fill-image-height="0.5cm" draw:fill-image-ref-point="top-left" draw:fill-image-ref-point-x="30%"',
            ],
            ['own-stretched', 'style:repeat="stretch"'],
            [
              'own-once',
              'style:repeat="no-repeat" draw:fill-image-width="1cm" draw:fill-image-height="0.5cm" draw:fill-image-ref-point="bottom"',
            ],
            ['own-rows', 'style:repeat="repeat" draw:tile-repeat-offset="50% horizontal"'],
          ]
            .map(
              ([name, extra]) =>
                `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="bitmap" draw:fill-image-name="own-picture" ${extra}/></style:style>`,
            )
            .join('') +
          '<style:style style:name="own-adjusted" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" draw:luminance="4%" draw:gamma="110%" draw:blue="-7%" draw:image-opacity="99%"/></style:style>' +
          '<style:style style:name="own-greyed" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" draw:color-mode="greyscale"/></style:style>' +
          '<style:style style:name="own-behind" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="bitmap" draw:fill-image-name="own-picture" style:repeat="stretch" draw:opacity="60%"/></style:style>' +
          '<style:style style:name="own-behind-tiled" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="bitmap" draw:fill-image-name="own-picture" style:repeat="repeat"/></style:style>' +
          '<style:style style:name="own-cut" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" fo:clip="rect(0.01cm, 0.02cm, 0.03cm, auto)"/></style:style>' +
          '<style:style style:name="own-ground" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" loext:fill-use-slide-background="true"/></style:style>',
      );
      const filled = document.insertSlide(
        document.slides().length,
        `<draw:page draw:master-page-name="${document.slideXml(0).match(/draw:master-page-name="([^"]*)"/)![1]}">` +
          ['own-tiled', 'own-moved', 'own-stretched', 'own-once', 'own-rows']
            .map(
              (style) =>
                `<draw:custom-shape draw:style-name="${style}" ${ownBox}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="ellipse"/></draw:custom-shape>`,
            )
            .join('') +
          ['own-adjusted', 'own-greyed', 'own-behind', 'own-behind-tiled']
            .map(
              (style) =>
                `<draw:frame draw:style-name="${style}" ${ownBox}><draw:image xlink:href="${ownPicture}"/></draw:frame>`,
            )
            .join('') +
          `<draw:frame draw:style-name="own-cut" ${ownBox}><draw:image xlink:href="${ownPicture}"/></draw:frame>` +
          `<draw:rect draw:style-name="own-ground" ${ownBox}/>` +
          '</draw:page>',
      );
      const ownFilled = document.slides().find((item) => item.pageId === filled)!.elements;
      const fillsOf = ownFilled.slice(0, 5);
      const [adjusted, greyed, behind, behindTiled, cut, grounded] = ownFilled.slice(5);
      // Filled with the slide's background: the browser lays the slide's ground there.
      expect(grounded?.paint?.slideGround).toBe(true);
      // Cut by another program (`fo:clip`, lengths of the picture's own 4 px at 96 dpi): the part
      // left stretched over the frame; a metafile the browser cannot draw: the version beside it
      // it can, alone a placeholder.
      const ownSize = (4 / 96) * 2.54;
      expect(cut?.paint?.crop).toEqual({
        x: 0,
        y: Math.round((0.01 / ownSize) * 1e4) / 1e4,
        w: Math.round(((ownSize - 0.02) / ownSize) * 1e4) / 1e4,
        h: Math.round(((ownSize - 0.04) / ownSize) * 1e4) / 1e4,
      });
      const metafiles = document.insertSlide(
        document.slides().length,
        `<draw:page xml:id="metafiles" draw:master-page-name="${document.slideXml(0).match(/draw:master-page-name="([^"]*)"/)![1]}">` +
          [['Pictures/drawn.wmf'], ['Pictures/drawn.wmf', ownPicture]]
            .map(
              (hrefs) =>
                `<draw:frame ${ownBox}>${hrefs.map((href) => `<draw:image xlink:href="${href}"/>`).join('')}</draw:frame>`,
            )
            .join('') +
          '</draw:page>',
        { trusted: true },
      );
      const [metafile, replaced] = document.slides().at(-1)!.elements;
      expect([metafile?.paint?.object, replaced?.paint?.pictureSrc]).toEqual([
        { type: 'placeholder', kind: 'picture' },
        ownPicture,
      ]);
      expect(drawnPictureOf(replaced!)).toBe(ownPicture);
      document.removeSlide(document.slides().findIndex((item) => item.pageId === metafiles));
      // A picture's colours adjusted as Impress does, see-through: drawn by the browser
      // (`adjust`, `pictureOpacity`); greyed it gets a stand-in.
      expect([adjusted?.paint, greyed?.paint]).toEqual([
        {
          outline: 'picture',
          radius: 0,
          adjust: { luminance: 0.04, contrast: 0, red: 0, green: 0, blue: -0.07, gamma: 1.1 },
          pictureOpacity: 0.99,
        },
        undefined,
      ]);
      expect(elementPaintSchema.safeParse(adjusted?.paint).success).toBe(true);
      // A fill behind a picture in its frame: drawn under it, a picture stretched over the frame
      // see-through by `draw:opacity` (`behindPictureOf`), or tiled as a shape's.
      expect([behind?.paint?.behind, behindTiled?.paint?.behind]).toEqual([
        { picture: ownPicture, opacity: 0.6 },
        { picture: ownPicture, tile: { w: 3, h: 3, at: [0.5, 0.5], shift: [0, 0] } },
      ]);
      expect(elementPaintSchema.safeParse(behindTiled?.paint).success).toBe(true);
      expect(behindPictureOf(behind!)).toBe(ownPicture);
      expect(fillsOf.map((element) => element.paint?.fillPicture)).toEqual([
        { tile: { w: 28.346, h: 14.173, at: [0.5, 0.5], shift: [0, 0] } },
        { tile: { w: 28.346, h: 14.173, at: [0, 0], shift: [0.3, 0] } },
        {},
        { tile: { w: 28.346, h: 14.173, at: [0.5, 1], shift: [0, 0], once: true } },
        { tile: { w: 3, h: 3, at: [0.5, 0.5], shift: [0, 0], offset: [0.5, 0] } },
      ]);
      expect(elementPaintSchema.safeParse(fillsOf[1]?.paint).success).toBe(true);
      expect(
        document.census().filter((entry) => entry.why?.startsWith('Bild mit Füllung dahinter')),
      ).toHaveLength(0);
      // An embedded object without its part or a picture the browser shows: a placeholder; with
      // its picture beside it in the frame that picture – an object either way, moved like a
      // frame, never a picture to crop or swap.
      document.insertSlide(
        document.slides().length,
        `<draw:page xml:id="charts" draw:master-page-name="${document.slideXml(0).match(/draw:master-page-name="([^"]*)"/)![1]}">` +
          [
            '<draw:object xlink:href="./Object_9"/>',
            `<draw:object xlink:href="./Object_9"/><draw:image xlink:href="${ownPicture}"/>`,
          ]
            .map((inner) => `<draw:frame ${ownBox}>${inner}</draw:frame>`)
            .join('') +
          `<draw:frame draw:style-name="own-behind" ${ownBox}><draw:object xlink:href="./Object_9"/></draw:frame>` +
          '</draw:page>',
        { trusted: true },
      );
      expect(
        document
          .slides()
          .at(-1)!
          .elements.map((item) => [item.kind, item.paint?.object, item.movable]),
      ).toEqual([
        ['other', { type: 'placeholder', kind: 'object' }, true],
        ['other', { type: 'picture', src: ownPicture }, true],
        ['other', { type: 'placeholder', kind: 'object' }, true],
      ]);
      document.removeSlide(document.slides().findIndex((item) => item.pageId === filled));
      // One gradient as the editor writes it: drawn by the browser, turned too (upright over the
      // turned outline's bounds) – an ellipsoid of more than two colours too.
      const gradient = (kind: 'linear' | 'ellipsoid', colours: string[]) => ({
        type: 'gradient' as const,
        kind,
        angle: 90,
        stops: colours.map((color, i) => ({ color, at: i / (colours.length - 1) })),
        opacity: 1,
        visible: true,
      });
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: 'sl-mine',
          fills: [gradient('linear', ['#112233', '#ffeedd'])],
        },
      ]);
      expect(drawn('sl-mine')?.paint?.gradient).toBe(true);
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: 'sl-mine',
          fills: [gradient('ellipsoid', ['#112233', '#445566', '#ffeedd'])],
        },
      ]);
      expect(drawn('sl-mine')?.paint?.gradient).toBe(true);
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: 'sl-mine',
          fills: [gradient('linear', ['#112233', '#ffeedd'])],
        },
        { type: 'setBox', elementId: 'sl-mine', box, rotation: 10 },
      ]);
      expect(drawn('sl-mine')?.paint?.gradient).toBe(true);
      // A slide's styles take its gradient along (carried into another file with the slide).
      const mine = document
        .slides()
        .findIndex((slide) => slide.elements.some((element) => element.id === 'sl-mine'));
      expect(document.styleNamesOf(mine).some((name) => name.includes('Gradient'))).toBe(true);
      // A rectangle's corners: rounded by a radius (pt) and sharp again – no ellipse's or
      // triangle's. Kept through the file, the text area following the rounding.
      document.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-box',
          kind: 'rect',
          box,
          fill: '#ff0000',
          stroke: null,
          paragraphs: [],
        },
      ]);
      const boxOf = (file: OdpDocument) =>
        file
          .slides()
          .find((item) => item.pageId === ids[3])!
          .elements.find((element) => element.id === 'sl-box')!;
      expect(boxOf(document).cornerRadius).toBe(0);
      expect(peak?.cornerRadius).toBeUndefined();
      expect(() =>
        document.apply([{ type: 'setCornerRadius', elementId: 'sl-peak', radius: 5 }]),
      ).toThrow(/Rechteck/);
      document.apply([{ type: 'setCornerRadius', elementId: 'sl-box', radius: 12 }]);
      const rounded = await roundtrip(document);
      expect(boxOf(rounded).cornerRadius).toBeCloseTo(12, 0);
      // Its rounding drawn by the browser too.
      expect(boxOf(rounded).paint?.outline).toBe('rect');
      expect(boxOf(rounded).paint?.radius).toBeCloseTo(12, 0);
      expect(boxOf(rounded).live?.textArea).toBeTruthy();
      expect(rounded.slideXml(1)).toMatch(/draw:type="round-rectangle" draw:modifiers="\d+"/);
      // Never rounder than half the shorter side.
      rounded.apply([{ type: 'setCornerRadius', elementId: 'sl-box', radius: 2000 }]);
      const short = Math.min(box.w * rounded.pageSize().width, box.h * rounded.pageSize().height);
      expect(boxOf(rounded).cornerRadius).toBeCloseTo((short / 2) * (72 / 2.54), 0);
      rounded.apply([{ type: 'setCornerRadius', elementId: 'sl-box', radius: 0 }]);
      expect(boxOf(rounded).cornerRadius).toBe(0);
      expect(boxOf(rounded).live?.textArea).toBeUndefined();
      // A new rounded box (no modifier written): Impress's default rounding, the browser's too.
      rounded.apply([
        {
          type: 'addElement',
          pageId: ids[3]!,
          elementId: 'sl-round',
          kind: 'rect',
          shape: 'round-rectangle',
          box,
          fill: '#ff0000',
          stroke: null,
          paragraphs: [],
        },
      ]);
      const round = (await roundtrip(rounded))
        .slides()
        .find((item) => item.pageId === ids[3])!
        .elements.find((element) => element.id === 'sl-round')!;
      expect(round.cornerRadius).toBeCloseTo((3600 / 21600) * short * (72 / 2.54), 1);
      expect(round.paint?.radius).toBeCloseTo(round.cornerRadius!, 2);
    }
  });

  it('copies a slide with ids of its own, also at a gap as an operation', async () => {
    const document = await open();
    const ids = document.pageIds();
    document.apply([
      { type: 'duplicateSlide', pageId: ids[3]!, newPageId: 'sl-copy', after: ids[0]! },
    ]);
    const again = await roundtrip(document);
    const pageIds = again.pageIds();
    expect(pageIds).toEqual([ids[0], 'sl-copy', ...ids.slice(1)]);
    expect(again.slides()[1]!.title).toBe(again.slides()[4]!.title);
    // First, too; the new id must be free and the slides named there.
    document.apply([
      { type: 'duplicateSlide', pageId: ids[0]!, newPageId: 'sl-first', after: null },
    ]);
    expect(document.pageIds()[0]).toBe('sl-first');
    expect(() =>
      document.apply([
        { type: 'duplicateSlide', pageId: ids[0]!, newPageId: 'sl-copy', after: null },
      ]),
    ).toThrow(/gibt es schon/);
    expect(() =>
      document.apply([
        { type: 'duplicateSlide', pageId: ids[0]!, newPageId: 'sl-other', after: 'sl-gone' },
      ]),
    ).toThrow(/gibt es nicht mehr/);
    // Variants: hidden copies marked with their slide, one taking its slide's place; speaker
    // notes written and read back – neither changes what is drawn (the fingerprint).
    {
      const document = await open();
      const ids = document.pageIds();
      const drawn = document.slides()[0]!.fingerprint;
      document.apply([
        { type: 'setSlideNotes', pageId: ids[0]!, text: 'Erst begrüßen.\n  Dann  zeigen.' },
        { type: 'addVariant', pageId: ids[0]!, newPageId: 'sl-variant-a' },
        { type: 'addVariant', pageId: 'sl-variant-a', newPageId: 'sl-variant-b' },
      ]);
      const again = await roundtrip(document);
      const slides = again.slides();
      expect(slides[0]!.notes).toBe('Erst begrüßen.\n  Dann  zeigen.');
      expect(slides[0]!.fingerprint).toBe(drawn);
      expect(again.pageIds().slice(0, 4)).toEqual([ids[0], 'sl-variant-a', 'sl-variant-b', ids[1]]);
      expect(slides.slice(0, 3).map((slide) => [slide.hidden, slide.variantOf])).toEqual([
        [false, null],
        [true, ids[0]],
        [true, ids[0]],
      ]);
      // The copy carries the notes; emptied, the notes go.
      expect(slides[1]!.notes).toBe(slides[0]!.notes);
      // Formatted notes: spans and lists in the file, read back as written; plain text alike.
      const rich = [
        {
          runs: [
            { text: 'Erst ' },
            { text: 'laut', bold: true },
            { text: ' und klar', italic: true },
          ],
        },
        { runs: [{ text: 'Punkt', underline: true }], list: { kind: 'bullet' as const, level: 1 } },
        { runs: [{ text: 'tiefer', strike: true }], list: { kind: 'bullet' as const, level: 2 } },
        { runs: [{ text: 'Eins' }], list: { kind: 'number' as const, level: 1 } },
        { runs: [] },
      ];
      const text = 'Erst laut und klar\nPunkt\ntiefer\nEins';
      again.apply([{ type: 'setSlideNotes', pageId: ids[1]!, text, paragraphs: rich }]);
      const formatted = await roundtrip(again);
      const notesSlide = formatted.slides().find((slide) => slide.pageId === ids[1])!;
      expect(notesSlide.notes).toBe(text);
      expect(notesSlide.notesRich).toEqual(rich.slice(0, 4));
      const notesXml = formatted.slideXml(notesSlide.index);
      expect(notesXml).toMatch(/<text:list text:style-name="[^"]+"><text:list-item><text:p>/);
      expect(notesXml).toMatch(/<text:span text:style-name="[^"]+">laut<\/text:span>/);
      // The same again changes nothing; old notes are plain paragraphs.
      expect(() =>
        formatted.apply([{ type: 'setSlideNotes', pageId: ids[1]!, text, paragraphs: rich }]),
      ).not.toThrow();
      expect(slides[0]!.notesRich).toEqual([
        { runs: [{ text: 'Erst begrüßen.' }] },
        { runs: [{ text: '  Dann  zeigen.' }] },
      ]);
      again.apply([{ type: 'useVariant', pageId: 'sl-variant-b' }]);
      expect(again.pageIds().slice(0, 3)).toEqual(['sl-variant-b', ids[0], 'sl-variant-a']);
      expect(
        again
          .slides()
          .slice(0, 3)
          .map((slide) => [slide.hidden, slide.variantOf]),
      ).toEqual([
        [false, null],
        [true, 'sl-variant-b'],
        [true, 'sl-variant-b'],
      ]);
      expect(() => again.apply([{ type: 'useVariant', pageId: 'sl-variant-b' }])).toThrow(
        /keine Variante/,
      );
      again.apply([{ type: 'setSlideNotes', pageId: 'sl-variant-b', text: '' }]);
      expect(again.slides()[0]!.notes).toBe('');
      // Its slide deleted, a variant is a hidden slide like others.
      again.apply([{ type: 'deleteSlide', pageId: 'sl-variant-b' }]);
      expect(again.slides()[0]).toMatchObject({ hidden: true, variantOf: null });
    }
    // Copies a slide with ids of its own, animations following.
    {
      const document = await open();
      const target = byRole(document, 2, 'title').id;
      const animated = document
        .slideXml(2)
        .replace(
          '</draw:page>',
          `<anim:par presentation:node-type="timing-root"><anim:seq presentation:node-type="main-sequence"><anim:par presentation:node-type="on-click"><anim:set smil:targetElement="${target}" smil:attributeName="visibility" smil:to="visible"/></anim:par></anim:seq></anim:par></draw:page>`,
        );
      document.replaceSlide(2, animated);
      const copy = document.duplicateSlide(2);
      const again = await roundtrip(document);
      expect(again.pageIds()[3]).toBe(copy);
      const original = again.slides()[2]!;
      const copied = again.slides()[3]!;
      expect(copied.name).toBe('Umsatz nach Region (2)');
      expect(copied.title).toBe(original.title);
      const ids = (slide: typeof original) => slide.elements.map((element) => element.id);
      expect(ids(copied).some((id) => ids(original).includes(id))).toBe(false);
      const copiedTitle = copied.elements.find((element) => element.role === 'title')!.id;
      expect(again.slideXml(3)).toContain(`smil:targetElement="${copiedTitle}"`);
      expect(again.slideXml(2)).toContain(`smil:targetElement="${target}"`);
    }
  });

  it('adds slides of a layout, their placeholders empty to type into', async () => {
    const document = await open();
    const ids = document.pageIds();
    const master = (index: number) =>
      document.slideXml(index).match(/draw:master-page-name="([^"]*)"/)?.[1];
    document.apply([{ type: 'addSlide', like: ids[2]!, newPageId: 'sl-new', after: ids[2]! }]);
    const again = await roundtrip(document);
    const pageIds = again.pageIds();
    expect(pageIds).toEqual([...ids.slice(0, 3), 'sl-new', ...ids.slice(3)]);
    // „Neue Folie“: completely empty – no placeholder, none of the master's shapes – on the
    // slide's master and background.
    expect(again.slides()[3]!.elements).toEqual([]);
    expect(again.slideXml(3)).not.toContain('presentation:placeholder');
    expect(again.slides()[3]!.hidden).toBe(false);
    expect(master(3)).toBe(master(2));
    expect(again.slides()[3]!.background).toBe(again.slides()[2]!.background);
    const pageStyle = again.slideXml(3).match(/draw:style-name="([^"]*)"/)?.[1];
    const content = await (await OdpArchive.open(await again.toBytes())).readText('content.xml');
    expect(content).toMatch(
      new RegExp(
        `style:name="${pageStyle}"[^>]*>\\s*<style:drawing-page-properties[^>]*presentation:background-objects-visible="false"`,
      ),
    );
    // In the design of a hidden slide, it still shows.
    document.apply([{ type: 'addSlide', like: ids[5]!, newPageId: 'sl-top', after: null }]);
    expect(document.slides()[0]!.hidden).toBe(false);
    expect(() =>
      document.apply([{ type: 'addSlide', like: 'sl-gone', newPageId: 'sl-more', after: null }]),
    ).toThrow(/gibt es nicht mehr/);
    // Adds a slide of a layout, its placeholders empty.
    {
      const document = await open();
      const [master] = document.masterPages();
      const [first] = document.pageIds();
      document.apply([
        {
          type: 'addSlide',
          like: first!,
          newPageId: 'sl-layout',
          after: first!,
          master: master!.name,
        },
      ]);
      const xml = (await roundtrip(document)).slideXml(1);
      expect(xml).toContain(`draw:master-page-name="${master!.name}"`);
      const kinds = [...xml.matchAll(/presentation:class="(\w+)"/g)].map((match) => match[1]);
      expect(kinds.length).toBeGreaterThan(0);
      expect(kinds).toEqual(
        master!.placeholders
          .filter(
            (frame) =>
              !(
                frame.kind === 'outline' &&
                master!.placeholders.some((other) => other.kind === 'subtitle')
              ),
          )
          .map((frame) => frame.kind),
      );
      expect(xml.match(/presentation:placeholder="true"/g)).toHaveLength(kinds.length);
      expect(() =>
        document.apply([
          { type: 'addSlide', like: first!, newPageId: 'sl-nope', after: first!, master: 'nope' },
        ]),
      ).toThrow(/Layout/);
    }
  });

  it('hides a slide and gives it a background and a transition of its own', async () => {
    const document = await open();
    const hidden = () => document.slides().map((slide) => slide.hidden);
    const ids = document.pageIds();
    document.apply([{ type: 'setSlideHidden', pageId: ids[1]!, hidden: true }]);
    expect(hidden()).toEqual([false, true, false, false, true, false]);
    document.apply([{ type: 'setSlideHidden', pageId: ids[4]!, hidden: false }]);
    expect(hidden()).toEqual([false, true, false, false, false, false]);
    const fingerprint = document.slides()[2]!.fingerprint;
    document.apply([{ type: 'setSlideHidden', pageId: ids[2]!, hidden: false }]);
    expect(document.slides()[2]!.fingerprint).toBe(fingerprint);
    const again = await roundtrip(document);
    expect(again.slides().map((slide) => slide.hidden)).toEqual(hidden());
    // Gives a slide a background colour of its own and the master's back.
    {
      const document = await open();
      const ids = document.pageIds();
      const backgrounds = () => document.slides().map((slide) => slide.background);
      expect(backgrounds()).toEqual([null, null, null, null, null, null]);
      const fingerprint = document.slides()[1]!.fingerprint;
      document.apply([{ type: 'setSlideBackground', pageId: ids[1]!, color: '#FF0000' }]);
      expect(backgrounds()).toEqual([null, '#ff0000', null, null, null, null]);
      expect(document.slides()[1]!.fingerprint).not.toBe(fingerprint);
      // Hidden as it was: only the fill changes.
      expect(document.slides()[4]!.hidden).toBe(true);
      document.apply([{ type: 'setSlideBackground', pageId: ids[4]!, color: '#0f172a' }]);
      expect(document.slides()[4]).toMatchObject({ hidden: true, background: '#0f172a' });
      const again = await roundtrip(document);
      expect(again.slides().map((slide) => slide.background)).toEqual(backgrounds());
      expect(document.slides().map((slide) => slide.ownBackground)).toEqual([
        false,
        true,
        false,
        false,
        true,
        false,
      ]);
      document.apply([{ type: 'setSlideBackground', pageId: ids[1]!, color: null }]);
      expect(backgrounds()[1]).toBeNull();
      expect(document.slides()[1]!.ownBackground).toBe(false);
    }
    // Gives a slide a transition, in its style and in the transition Impress keeps.
    {
      const document = await open();
      const ids = document.pageIds();
      const transitions = () => document.slides().map((slide) => slide.transition);
      expect(transitions()).toEqual(['none', 'none', 'none', 'none', 'none', 'none']);
      document.apply([{ type: 'setSlideTransition', pageId: ids[1]!, transition: 'fadeBlack' }]);
      // The slides shared a page style: the others keep none.
      expect(transitions()).toEqual(['none', 'fadeBlack', 'none', 'none', 'none', 'none']);
      expect(document.slides()[4]!.hidden).toBe(true);
      const again = await roundtrip(document);
      expect(again.slides().map((slide) => slide.transition)).toEqual(transitions());
      document.apply([{ type: 'setSlideTransition', pageId: ids[1]!, transition: 'none' }]);
      expect(transitions()[1]).toBe('none');

      // As Impress saves it: the timing root's transition wins over the style – and follows.
      const zip = await JSZip.loadAsync(await document.toBytes());
      const content = (await zip.file('content.xml')!.async('string')).replace(
        /(<draw:page [^>]*>)/,
        '$1<anim:par presentation:node-type="timing-root"><anim:par smil:begin="p.begin"><anim:transitionFilter smil:dur="2s" smil:type="pushWipe" smil:subtype="fromRight"/></anim:par><anim:seq presentation:node-type="main-sequence"/></anim:par>',
      );
      zip.file('content.xml', content);
      const saved = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      expect(saved.slides()[0]!.transition).toBe('push');
      saved.apply([{ type: 'setSlideTransition', pageId: ids[0]!, transition: 'dissolve' }]);
      const written = await (
        await JSZip.loadAsync(await saved.toBytes())
      )
        .file('content.xml')!
        .async('string');
      expect(written).toContain(
        '<anim:transitionFilter smil:dur="2s" smil:type="dissolve" smil:subtype="defaultSubtype"/>',
      );
      saved.apply([{ type: 'setSlideTransition', pageId: ids[0]!, transition: 'none' }]);
      expect(saved.slides()[0]!.transition).toBe('none');
      expect(
        await (await JSZip.loadAsync(await saved.toBytes())).file('content.xml')!.async('string'),
      ).not.toContain('anim:transitionFilter');

      // Morph: a crossfade for Impress and PowerPoint, marked for Slider – a plain crossfade
      // stays one. Elements copied with their slide keep who they were, a copy of the copy too.
      saved.apply([{ type: 'setSlideTransition', pageId: ids[2]!, transition: 'morph' }]);
      saved.apply([{ type: 'setSlideTransition', pageId: ids[3]!, transition: 'fade' }]);
      const morphed = await roundtrip(saved);
      expect(
        morphed
          .slides()
          .map((slide) => slide.transition)
          .slice(2, 4),
      ).toEqual(['morph', 'fade']);
      const morphXml = await (
        await JSZip.loadAsync(await saved.toBytes())
      )
        .file('content.xml')!
        .async('string');
      expect(morphXml).toMatch(
        /smil:type="fade" smil:subtype="crossfade" slider:transition="morph"/,
      );
      const source = saved.slides()[2]!.elements;
      expect(source.length).toBeGreaterThan(0);
      expect(source.every((element) => element.morphKey === undefined)).toBe(true);
      saved.apply([
        { type: 'duplicateSlide', pageId: ids[2]!, newPageId: 'slcopy-one', after: ids[2]! },
      ]);
      saved.apply([
        {
          type: 'duplicateSlide',
          pageId: 'slcopy-one',
          newPageId: 'slcopy-two',
          after: 'slcopy-one',
        },
      ]);
      const keys = (at: number) => saved.slides()[at]!.elements.map((element) => element.morphKey);
      expect(keys(3)).toEqual(source.map((element) => element.id));
      expect(keys(4)).toEqual(keys(3));
      expect(saved.slides()[3]!.elements.map((element) => element.id)).not.toEqual(
        source.map((element) => element.id),
      );

      // Entrances: each after the one before or with it, in the main sequence next to the
      // transition, as Impress writes its presets – copied with the slide, gone with the
      // element.
      const [first, second] = source as [EditableElement, EditableElement];
      saved.apply([
        { type: 'setEntrance', elementId: first.id, entrance: { effect: 'rise', start: 'after' } },
        {
          type: 'setEntrance',
          elementId: second.id,
          entrance: { effect: 'fly', start: 'with', from: 'left' },
        },
        { type: 'setEntrance', elementId: first.id, entrance: { effect: 'fade', start: 'after' } },
      ]);
      const comes = (at: number) => saved.slides()[at]!.elements.map((element) => element.entrance);
      expect(comes(2).slice(0, 2)).toEqual([
        { effect: 'fade', start: 'after', order: 0 },
        { effect: 'fly', start: 'with', from: 'left', order: 1 },
      ]);
      const animated = await (
        await JSZip.loadAsync(await saved.toBytes())
      )
        .file('content.xml')!
        .async('string');
      expect(animated).toContain(
        `<anim:par smil:begin="next"><anim:par smil:begin="0s"><anim:par smil:begin="0s" smil:fill="hold" presentation:node-type="after-previous" presentation:preset-class="entrance" presentation:preset-id="ooo-entrance-fade-in">`,
      );
      expect(animated).toContain('presentation:preset-sub-type="from-left"');
      expect((await roundtrip(saved)).slides()[2]!.elements[1]!.entrance?.effect).toBe('fly');
      // Carried as XML into a file that never declared animations (a blank deck): declared then.
      const bare = await JSZip.loadAsync(await saved.toBytes());
      bare.file(
        'content.xml',
        (await bare.file('content.xml')!.async('string')).replace(
          / xmlns:(smil|anim)="[^"]*"/g,
          '',
        ),
      );
      const plain = await OdpDocument.open(await bare.generateAsync({ type: 'uint8array' }));
      plain.replaceSlide(2, saved.slideXml(2));
      expect(plain.slides()[2]!.elements[1]!.entrance?.effect).toBe('fly');
      saved.apply([
        { type: 'duplicateSlide', pageId: ids[2]!, newPageId: 'slcopy-three', after: ids[2]! },
      ]);
      expect(
        comes(3)
          .slice(0, 2)
          .map((entrance) => entrance?.effect),
      ).toEqual(['fade', 'fly']);
      saved.apply([
        { type: 'deleteElement', elementId: first.id },
        { type: 'setEntrance', elementId: second.id, entrance: null },
      ]);
      expect(comes(2).every((entrance) => entrance === undefined)).toBe(true);
      expect(comes(3)[0]?.effect).toBe('fade');
    }
  });
});

describe('writing', () => {
  it('writes mimetype first and uncompressed, tells ODPs by their bytes and reads image sizes', async () => {
    const document = await open();
    const bytes = await document.toBytes();
    // Local file header: name at offset 30, compression method at offset 8 (0 = stored).
    expect(new TextDecoder().decode(bytes.slice(30, 38))).toBe('mimetype');
    expect(bytes[8]).toBe(0);

    // Tells an ODP by its first bytes.
    const { isOdpBytes } = await import('../src');
    expect(isOdpBytes(DEMO)).toBe(true);
    expect(isOdpBytes(await (await open()).toBytes())).toBe(true);
    expect(isOdpBytes(new TextEncoder().encode('%PDF-1.7'))).toBe(false);

    // Reads PNG, GIF, JPEG and WebP headers.
    expect(imageSize(png(64, 48))).toEqual({ mediaType: 'image/png', width: 64, height: 48 });
    const gif = new Uint8Array([...Buffer.from('GIF89a'), 10, 0, 20, 0]);
    expect(imageSize(gif)).toEqual({ mediaType: 'image/gif', width: 10, height: 20 });
    // SOI, an APP0 segment, then SOF0 with height 300, width 400.
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c,
      0x01, 0x90, 0x03, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(imageSize(jpeg)).toEqual({ mediaType: 'image/jpeg', width: 400, height: 300 });
    const webp = new Uint8Array(30);
    webp.set(Buffer.from('RIFF'), 0);
    webp.set(Buffer.from('WEBPVP8X'), 8);
    webp.set([199, 0, 0], 24); // width − 1
    webp.set([99, 0, 0], 27); // height − 1
    expect(imageSize(webp)).toEqual({ mediaType: 'image/webp', width: 200, height: 100 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
    // An SVG drawn stretched over its frame as Impress draws it: a view box from its size.
    const svgOf = (text: string) =>
      new TextDecoder().decode(stretchedSvg(new TextEncoder().encode(text)) ?? new Uint8Array());
    expect(
      svgOf('<!-- <svg> --><svg width="2cm" height="10" preserveAspectRatio="xMinYMin"/>'),
    ).toBe(
      `<!-- <svg> --><svg width="2cm" height="10" viewBox="0 0 ${96 / 1.27} 10" preserveAspectRatio="none"/>`,
    );
    expect(svgOf('<svg viewBox="0 0 4 3"><rect/></svg>')).toBe(
      '<svg viewBox="0 0 4 3" preserveAspectRatio="none"><rect/></svg>',
    );
    expect(stretchedSvg(png(4, 4))).toBeNull();
    expect(drawnPicture(png(4, 4), 'Pictures/a.svg')?.mediaType).toBe('image/png');
    expect(drawnPicture(new TextEncoder().encode('<svg/>'), 'Pictures/a.svg')?.mediaType).toBe(
      'image/svg+xml',
    );
  });

  it('removes links Impress could follow, keeping web links, and tells package paths from links', async () => {
    const zip = await JSZip.loadAsync(DEMO);
    const content = (await zip.file('content.xml')!.async('string'))
      .replace('Pictures/1000000000000140000000B4BC9E3B02.png', 'https://example.com/track.png')
      .replace(
        'Planwerte vorbehaltlich',
        '<text:a xlink:type="simple" xlink:href="https://example.com">Planwerte</text:a> vorbehaltlich',
      );
    zip.file('content.xml', content);
    const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
    // The linked picture, plus the (empty) scripts element Impress always writes.
    expect(document.removeExternalLinks()).toBe(2);
    const written = await (
      await JSZip.loadAsync(await document.toBytes())
    )
      .file('content.xml')!
      .async('string');
    expect(written).not.toContain('track.png');
    expect(written).toContain('xlink:href="https://example.com"');
    // Removes links out of embedded objects and click actions to anything but the web.
    {
      const zip = await JSZip.loadAsync(DEMO);
      const content = (await zip.file('content.xml')!.async('string')).replace(
        'Planwerte vorbehaltlich',
        '<text:a xlink:type="simple" xlink:href="vnd.sun.star.script:Standard.M.Main?language=Basic&amp;location=document">Planwerte</text:a> vorbehaltlich',
      );
      zip.file(
        'content.xml',
        content.replace(
          '</draw:page>',
          '<office:event-listeners><presentation:event-listener script:event-name="dom:click" presentation:action="execute" xlink:href="calc.exe"/><presentation:event-listener script:event-name="dom:click" presentation:action="show" xlink:href="https://example.com/next"/><presentation:event-listener script:event-name="dom:click" presentation:action="show" xlink:href="file:///etc/passwd"/></office:event-listeners></draw:page>',
        ),
      );
      zip.file(
        'Object 1/content.xml',
        '<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"><office:body><draw:image xlink:href="file:///etc/passwd"/><draw:image xlink:href="Pictures/a.png"/><draw:image xmlns:x="http://www.w3.org/1999/xlink" x:href="file:///etc/shadow"/><d:image xmlns:d="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:y="http://www.w3.org/1999/xlink" y:href="http://intern/"/><o:dde-source xmlns:o="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/></office:body></office:document-content>',
      );
      const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      document.removeExternalLinks();
      const written = await JSZip.loadAsync(await document.toBytes());
      const main = await written.file('content.xml')!.async('string');
      expect(main).not.toContain('vnd.sun.star.script');
      expect(main).not.toContain('calc.exe');
      expect(main).not.toContain('file:///etc/passwd');
      expect(main).toContain('xlink:href="https://example.com/next"');
      const object = await written.file('Object 1/content.xml')!.async('string');
      expect(object).not.toContain('file:///');
      // Whatever prefix the file gives the namespace: a link is one by its namespace.
      expect(object).not.toContain('http://intern/');
      expect(object).not.toContain('dde-source');
      expect(object).toContain('xlink:href="Pictures/a.png"');
    }

    // Embedded objects as the browser draws them (E6): a chart from its own table and styles,
    // else the file's picture of it by the format its bytes have (a metafile is none the browser
    // shows), a formula as MathML, else a placeholder – the objects written back untouched.
    {
      const zip = await JSZip.loadAsync(DEMO);
      const ns =
        'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
      const cell = (value: string | number) =>
        typeof value === 'number'
          ? `<table:table-cell office:value-type="float" office:value="${value}"/>`
          : `<table:table-cell office:value-type="string"><text:p>${value}</text:p></table:table-cell>`;
      const row = (...cells: (string | number)[]) =>
        `<table:table-row>${cells.map(cell).join('')}</table:table-row>`;
      const chart = (kind: string, plot: string) =>
        `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns}><office:automatic-styles>` +
        '<style:style style:name="pa" style:family="chart"><style:chart-properties chart:stacked="true"/></style:style>' +
        '<style:style style:name="s1" style:family="chart"><style:graphic-properties draw:fill-color="#2499be"/></style:style>' +
        '<style:style style:name="white" style:family="chart"><style:graphic-properties draw:fill-color="#ffffff"/></style:style>' +
        '<style:style style:name="grid" style:family="chart"><style:graphic-properties svg:stroke-color="#ffffff" svg:stroke-opacity="30%"/></style:style>' +
        `</office:automatic-styles><office:body><office:chart><chart:chart svg:width="18cm" svg:height="10cm" chart:class="chart:${kind}"><chart:legend chart:legend-position="bottom"/>` +
        `<chart:plot-area chart:style-name="pa">${plot}</chart:plot-area>` +
        `<table:table table:name="local-table"><table:table-header-rows>${row('', 'Plan', '')}</table:table-header-rows>` +
        `<table:table-rows>${row('2016', 25, 1)}${row('2017', 15, 2.5)}<table:table-row table:number-rows-repeated="2">${cell('2018')}${cell(40)}<table:table-cell/></table:table-row></table:table-rows></table:table>` +
        '</chart:chart></office:chart></office:body></office:document-content>';
      zip.file(
        'Object 2/content.xml',
        chart(
          'bar',
          '<chart:axis chart:dimension="x" chart:name="primary-x"><chart:categories table:cell-range-address="local-table.$A$2:.$A$5"/></chart:axis>' +
            '<chart:axis chart:dimension="y" chart:name="primary-y"><chart:grid chart:class="major" chart:style-name="grid"/></chart:axis>' +
            '<chart:series chart:style-name="s1" chart:values-cell-range-address="local-table.$B$2:.$B$5" chart:label-cell-address="local-table.$B$1"><chart:data-point chart:repeated="2" chart:style-name="white"/></chart:series>' +
            // Lower case, as some writers have it; an empty cell is no value.
            '<chart:series chart:values-cell-range-address="local-table.$c$2:.$c$5" chart:label-cell-address="local-table.$C$1"/>',
        ),
      );
      // A class Slider draws no chart of, its series in a table of another name.
      zip.file(
        'Object 3/content.xml',
        chart('stock', '<chart:series chart:values-cell-range-address="other.$B$2:.$B$5"/>'),
      );
      zip.file(
        'Object 4/content.xml',
        '<math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><msup><mi mathvariant="normal" onclick="x()">e</mi><mn>2</mn></msup><mo>=</mo><mtext>y</mtext><script>bad()</script></mrow><annotation encoding="StarMath 5.0">e^2 = "y"</annotation></semantics></math>',
      );
      const emf = new Uint8Array(64);
      new DataView(emf.buffer).setUint32(0, 1, true);
      emf.set(new TextEncoder().encode(' EMF'), 40);
      zip.file('ObjectReplacements/Object 3', emf);
      zip.file('ObjectReplacements/Object 4', emf);
      zip.file('ObjectReplacements/Object 5', png(2, 2));
      zip.file(
        'ObjectReplacements/Object 6',
        '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>',
      );
      const box = 'svg:x="1cm" svg:y="1cm" svg:width="10cm" svg:height="5cm"';
      const frames =
        [
          'draw:object xlink:href="./Object 2"',
          'draw:object xlink:href="./Object 3/"',
          'draw:object xlink:href="Object 4"',
          'draw:object-ole xlink:href="./Object 5"',
          'draw:object-ole xlink:href="./Object 6"',
          'draw:object-ole xlink:href="./Object 7"',
        ]
          .map((object) => `<draw:frame ${box}><${object}/></draw:frame>`)
          .join('') +
        `<draw:frame presentation:class="chart" presentation:placeholder="true" ${box}><draw:object/></draw:frame>` +
        '<dr3d:scene xmlns:dr3d="urn:oasis:names:tc:opendocument:xmlns:dr3d:1.0" svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm"/>';
      const content = await zip.file('content.xml')!.async('string');
      zip.file('content.xml', content.replace('</draw:page>', `${frames}</draw:page>`));
      const bytes = await zip.generateAsync({ type: 'uint8array' });
      const document = await OdpDocument.open(bytes);
      const objects = document
        .slides()[0]!
        .elements.filter((item) => item.paint?.outline === 'object');
      const [bar, stock, formula, ole, svg, missing, scene] = objects.map(
        (item) => item.paint?.object,
      );
      // An empty chart placeholder: nothing drawn, as in a show.
      expect(document.slides()[0]!.elements.find((item) => item.role === 'chart')?.paint).toEqual({
        outline: 'rect',
        radius: 0,
      });
      // Moved and sized as frames – a 3D scene (its own transform) not.
      expect(objects.map((item) => [item.kind, item.movable])).toEqual([
        ...Array.from({ length: 6 }, () => ['other', true]),
        ['other', false],
      ]);
      expect(objects.every((item) => elementPaintSchema.safeParse(item.paint).success)).toBe(true);
      expect(bar).toMatchObject({
        type: 'chart',
        chart: {
          kind: 'bar',
          grouping: 'stacked',
          width: 510.236,
          categories: ['2016', '2017', '2018', '2018'],
          legend: { position: 'bottom' },
          y: { grid: { color: '#ffffff', opacity: 0.3 } },
          series: [
            {
              name: 'Plan',
              values: [25, 15, 40, 40],
              look: { fill: '#2499be', stroke: null },
              points: [{ look: { fill: '#ffffff' } }, { look: { fill: '#ffffff' } }],
            },
            // No name in its header: Impress's; a colour of its palette.
            { name: 'Series2', values: [1, 2.5, null, null], look: { fill: '#ff420e' } },
          ],
        },
      });
      expect([stock, formula, ole, svg, missing, scene]).toEqual([
        // A chart Slider does not draw, its replacement an EMF (no picture the browser shows).
        { type: 'placeholder', kind: 'chart' },
        {
          type: 'formula',
          size: 12,
          math: {
            tag: 'math',
            children: [
              {
                tag: 'mrow',
                children: [
                  {
                    tag: 'msup',
                    children: [
                      { tag: 'mi', attributes: { mathvariant: 'normal' }, children: ['e'] },
                      { tag: 'mn', children: ['2'] },
                    ],
                  },
                  { tag: 'mo', children: ['='] },
                  { tag: 'mtext', children: ['y'] },
                ],
              },
            ],
          },
        },
        { type: 'picture', src: 'ObjectReplacements/Object 5' },
        { type: 'picture', src: 'ObjectReplacements/Object 6' },
        { type: 'placeholder', kind: 'ole' },
        { type: 'placeholder', kind: 'scene' },
      ]);
      // A replacement is a picture of the file the server serves – by its bytes, no ending.
      expect(
        [ole, svg].map((object) => object?.type === 'picture' && isFilePicture(object.src)),
      ).toEqual([true, true]);
      expect(picturesInFile(objects)).toBe(true);
      const served = await OdpDocument.pictureOf(bytes, 'ObjectReplacements/Object 6');
      expect(drawnPicture(served!, 'ObjectReplacements/Object 6')?.mediaType).toBe('image/svg+xml');
      expect(drawnPicture(emf, 'ObjectReplacements/Object 3')).toBeNull();
      // Written back as they were.
      const written = await JSZip.loadAsync(await document.toBytes());
      expect(await written.file('Object 4/content.xml')!.async('string')).toContain(
        '<script>bad()</script>',
      );
      expect(written.file('ObjectReplacements/Object 3')).not.toBeNull();
    }

    // Tells package paths from links.
    expect(isPackagePath('Pictures/a.png')).toBe(true);
    expect(isPackagePath('./Object 1')).toBe(true);
    expect(isPackagePath('../secret.png')).toBe(false);
    expect(isPackagePath('/etc/passwd')).toBe(false);
    expect(isPackagePath('file:///etc/passwd')).toBe(false);
    expect(isPackagePath('https://example.com/a.png')).toBe(false);
    expect(isPackagePath(' http://127.0.0.1/a.png')).toBe(false);
    expect(isPackagePath('\thttp://127.0.0.1/a.png')).toBe(false);
  });
});
