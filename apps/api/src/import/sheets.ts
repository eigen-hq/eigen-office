import { extensionOf, inflateEntry, zipEntriesAtMost } from '@slider/shared';
import JSZip from 'jszip';
import { read, type WorkBook } from 'xlsx';

/*
 * Spreadsheets read for their values (a mail's attachment for the AI): SheetJS 0.20.3, pinned
 * as the CDN tarball (npm `xlsx` is stale); formulas never run.
 */

/** Rows of a sheet read at most. */
export const MAX_SHEET_ROWS = 50_000;

const MAX_WORKBOOK_PARTS = 5000;
const MAX_WORKBOOK_UNPACKED = 256 * 1024 ** 2;

/**
 * A zipped workbook with every part unpacked under one budget and packed anew without
 * compression. The spreadsheet reader has a zip reader of its own that unpacks whatever the
 * file's local headers lead to, whatever its directory declares – handed this, there is nothing
 * left for it to inflate.
 */
async function unpackedWorkbook(bytes: Uint8Array): Promise<Uint8Array> {
  const tooMuch = () => new Error('The workbook unpacks to more than is read.');
  if (!zipEntriesAtMost(bytes, MAX_WORKBOOK_PARTS)) throw tooMuch();
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_WORKBOOK_PARTS) throw tooMuch();
  const plain = new JSZip();
  let left = MAX_WORKBOOK_UNPACKED;
  for (const entry of entries) {
    const part = await inflateEntry(entry.name, entry, left, tooMuch);
    left -= part.length;
    plain.file(entry.name, part);
  }
  return plain.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

/** The workbook of a spreadsheet or CSV file – values as shown, never formulas run. */
export async function readWorkbook(bytes: Uint8Array, name: string): Promise<WorkBook> {
  const extension = extensionOf(name);
  const options = {
    sheetRows: MAX_SHEET_ROWS,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    dense: true,
  } as const;
  if (extension === 'csv' || extension === 'tsv') {
    // UTF-8 text, so umlauts stay; SheetJS finds the separator.
    return read(new TextDecoder().decode(bytes), { ...options, type: 'string', raw: false });
  }
  // `PK`: a zip (xlsx, ods) – the old binary formats are read as they are.
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return read(zipped ? await unpackedWorkbook(bytes) : bytes, { ...options, type: 'array' });
}
