import { inflateEntry, zipEntriesAtMost } from '@slider/shared';
import { tableOdt, textOdt } from '@slider/odt';
import JSZip from 'jszip';
import type { AppDeps } from '../deps';
import {
  ConversionFailed,
  ConversionTimedOut,
  type DocumentToPdf,
  type OfficeDocumentKind,
} from '../import/libreoffice';
import { markPdfMaker } from '../import/pdf-maker';
import type { Logger } from '../logger';
import { documentPdf, DocumentPagesLater } from './document-pages';
import { xmlWords } from './mail-attachment-text';
import { csvRows } from './ods';

/*
 * Text, CSV and sheets without LibreOffice: made a text document (`textOdt`, `tableOdt`) and
 * printed by the server Chrome as Writer prints (`documentPdf`). Only what a file says is read –
 * no formula is evaluated, no macro or link opened – and capped going in (bytes, zip parts,
 * unpacked bytes) and coming out (rows, columns, characters).
 */

/** Characters of a text file drawn, at most (about 400 pages). */
const MAX_TEXT_CHARS = 1_000_000;
/** Rows and columns of a table drawn, at most – a preview, not the sheet. */
const MAX_ROWS = 1000;
const MAX_COLUMNS = 30;
/** A cell's characters, at most. */
const MAX_CELL_CHARS = 2000;
const MAX_ZIP_PARTS = 2000;
const MAX_PART_BYTES = 40 * 1024 * 1024;

/** Text without a byte order mark and control characters (tabs and line ends kept). */
export const cleanText = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/^\uFEFF/, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

/** A text file's text: UTF-8 (what cannot be read as a replacement character), capped. */
export const plainText = (bytes: Uint8Array): string =>
  cleanText(new TextDecoder().decode(bytes.subarray(0, MAX_TEXT_CHARS * 4))).slice(
    0,
    MAX_TEXT_CHARS,
  );

/** CSV (`csvRows`: comma, semicolon or tab, double quotes) as rows of cells, capped. */
const cappedCsv = (text: string): string[][] =>
  csvRows(text)
    .slice(0, MAX_ROWS)
    .map((row) => row.slice(0, MAX_COLUMNS).map((cell) => cell.slice(0, MAX_CELL_CHARS)));

/** One part of an OpenDocument file, capped; `null` when it is not there or too large. */
export async function zipPart(bytes: Uint8Array, path: string): Promise<Uint8Array | null> {
  if (!zipEntriesAtMost(bytes, MAX_ZIP_PARTS)) return null;
  const zip = await JSZip.loadAsync(bytes).catch(() => null);
  const entry = zip?.file(path);
  if (!entry) return null;
  return inflateEntry(path, entry, MAX_PART_BYTES, (message) => new Error(message)).catch(
    () => null,
  );
}

const repeated = (tag: string, name: string, max: number) =>
  Math.min(max, Math.max(1, Number(new RegExp(`\\b${name}="(\\d+)"`).exec(tag)?.[1] ?? 1) || 1));

/**
 * An OpenDocument sheet's tables (content.xml) as rows of the cells' values as shown – never a
 * formula – each under its name; repeated rows and cells spelled out up to the caps, the empty
 * ones at the end of a row or a table left out.
 */
export function sheetTables(content: string): { name: string; rows: string[][] }[] {
  return content
    .split(/<table:table[\s>]/)
    .slice(1)
    .map((table) => {
      const name = xmlWords(`<x>${/^[^>]*\btable:name="([^"]*)"/.exec(table)?.[1] ?? ''}</x>`);
      const rows: string[][] = [];
      for (const row of table.split(/(?=<table:table-row[\s>/])/).slice(1)) {
        if (rows.length >= MAX_ROWS) break;
        const rowTag = /^<table:table-row\b[^>]*>/.exec(row)?.[0] ?? '';
        const cells: string[] = [];
        for (const cell of row.split(/(?=<table:(?:covered-)?table-cell[\s>/])/).slice(1)) {
          if (cells.length >= MAX_COLUMNS) break;
          const cellTag = /^<[^>]*>/.exec(cell)?.[0] ?? '';
          const value = cellTag.endsWith('/>')
            ? ''
            : xmlWords(`<x>${cell.slice(cellTag.length)}`).slice(0, MAX_CELL_CHARS);
          const times = repeated(cellTag, 'table:number-columns-repeated', MAX_COLUMNS);
          for (let n = 0; n < times && cells.length < MAX_COLUMNS; n += 1) cells.push(value);
        }
        while (cells.length > 0 && cells.at(-1) === '') cells.pop();
        const times = repeated(rowTag, 'table:number-rows-repeated', MAX_ROWS);
        for (let n = 0; n < times && rows.length < MAX_ROWS; n += 1) rows.push(cells);
      }
      while (rows.length > 0 && rows.at(-1)!.length === 0) rows.pop();
      return { name, rows };
    })
    .filter((table) => table.rows.length > 0);
}

/** An OpenDocument sheet (.ods) as a text document of its tables; `null` when it does not read. */
export async function sheetOdt(bytes: Uint8Array): Promise<Uint8Array | null> {
  const content = await zipPart(bytes, 'content.xml');
  if (!content) return null;
  return tableOdt(sheetTables(new TextDecoder().decode(content)));
}

/** A text, Markdown or CSV file as a text document, as LibreOffice's import made it. */
export function plainOdt(bytes: Uint8Array, kind: OfficeDocumentKind): Promise<Uint8Array> {
  const text = plainText(bytes);
  return kind === 'csv' ? tableOdt([{ rows: cappedCsv(text) }]) : textOdt(text);
}

/**
 * {@link DocumentToPdf} by the server Chrome: the file made a text document and printed. A file
 * it cannot draw is {@link ConversionFailed}; the Chrome busy, slow or down
 * {@link ConversionTimedOut} – worth another try, as with LibreOffice.
 */
export function chromeDocumentPdf(
  deps: Pick<AppDeps, 'renderer'> & { log: Logger },
): DocumentToPdf {
  return async (bytes, kind) => {
    const odt = await plainOdt(bytes, kind);
    const pdf = await documentPdf(deps, odt).catch((error: unknown) => {
      if (error instanceof DocumentPagesLater) throw new ConversionTimedOut(0);
      throw error;
    });
    if (!pdf) throw new ConversionFailed(`The server Chrome could not draw a .${kind} file`);
    return markPdfMaker(pdf, 'eigen');
  };
}

/**
 * Text files as PDF: LibreOffice's (where it runs, `LIBREOFFICE_LAYERS` on), else the server
 * Chrome's; `null` with neither.
 */
export const documentPdfOf = (
  deps: Partial<Pick<AppDeps, 'documentPdf' | 'renderer'>> & { log: Logger },
): DocumentToPdf | null =>
  deps.documentPdf ??
  (deps.renderer ? chromeDocumentPdf({ renderer: deps.renderer, log: deps.log }) : null);
