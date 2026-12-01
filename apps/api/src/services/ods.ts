import JSZip from 'jszip';

/*
 * A sheet an agent writes as CSV, made the real OpenDocument spreadsheet (.ods) when it is taken
 * over: one table, numbers as numbers, everything else as text – formulas stay text, nothing is
 * computed. (Excel files are not written since Word and Excel went, 2026-11-30.)
 */

const ODS_MIME = 'application/vnd.oasis.opendocument.spreadsheet';

const esc = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

/** The separator of a CSV: `,` – or `;` or a tab when its first line has more of them. */
function separatorOf(text: string): string {
  const first = (text.split('\n', 1)[0] ?? '').replace(/"[^"]*"/g, '');
  const count = (char: string) => first.split(char).length;
  return [';', '\t'].reduce((best, char) => (count(char) > count(best) ? char : best), ',');
}

/** A CSV's rows of cells – quoted cells may hold separators, quotes (`""`) and line breaks. */
export function csvRows(text: string): string[][] {
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell]);
  return rows;
}

function cellXml(value: string): string {
  if (value === '') return '<table:table-cell/>';
  const lines = value
    .split(/\r?\n/)
    .map((line) => `<text:p>${esc(line)}</text:p>`)
    .join('');
  return NUMBER.test(value.trim())
    ? `<table:table-cell office:value-type="float" office:value="${Number(value)}">${lines}</table:table-cell>`
    : `<table:table-cell office:value-type="string">${lines}</table:table-cell>`;
}

/** A CSV as the bytes of an .ods file with one table. */
export async function odsFromCsv(csv: string): Promise<Uint8Array> {
  const rows = csvRows(csv);
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const body = (rows.length > 0 ? rows : [['']])
    .map((row) => `<table:table-row>${row.map(cellXml).join('')}</table:table-row>`)
    .join('');
  const content =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"' +
    ' xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"' +
    ' xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3">' +
    '<office:body><office:spreadsheet><table:table table:name="Tabelle1">' +
    `<table:table-column table:number-columns-repeated="${columns}"/>${body}` +
    '</table:table></office:spreadsheet></office:body></office:document-content>';
  const manifest =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">' +
    `<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${ODS_MIME}"/>` +
    '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>' +
    '</manifest:manifest>';
  const zip = new JSZip();
  // The mimetype first and unpacked: how a reader knows the file (ODF 1.3, part 2, 3.3).
  zip.file('mimetype', ODS_MIME, { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', manifest);
  zip.file('content.xml', content);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
