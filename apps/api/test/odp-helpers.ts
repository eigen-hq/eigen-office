import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import type { DeckToPdf } from '../src/import/libreoffice';
import { makeSlidesPdf, type PdfPage } from './pdf';

/** Helpers for tests of ODP decks (BER-177). */

export const DEMO_ODP = new Uint8Array(
  readFileSync(new URL('../../../packages/odp/test/fixtures/demo.odp', import.meta.url)),
);

/**
 * The demo deck with an element only LibreOffice draws: its table's rows name no height (how
 * LibreOffice spreads them is its own), so a slide holds a part the browser cannot draw.
 */
export async function demoWithDrawnPart(): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(DEMO_ODP);
  const content = await zip.file('content.xml')!.async('string');
  zip.file('content.xml', content.replace(/(<table:table-row) table:style-name="[^"]*"/g, '$1'));
  return zip.generateAsync({ type: 'uint8array' });
}

const page = (text: string): PdfPage => ({ texts: [{ text, x: 80, y: 60, size: 40 }] });

/** A stand-in for LibreOffice: one page per visible slide (5 of the demo's 6), or the pages asked for. */
export function fakeOdpPdf(calls: { pages: readonly number[] | null }[] = []): DeckToPdf {
  const toPdf: DeckToPdf = async () => {
    calls.push({ pages: null });
    return makeSlidesPdf([1, 2, 3, 4, 5].map((n) => page(`Seite ${n}`)));
  };
  toPdf.pages = async (_deck, pages) => {
    calls.push({ pages });
    return makeSlidesPdf(pages.map((n) => page(`Seite ${n} neu`)));
  };
  return toPdf;
}

export const odpForm = (bytes: Uint8Array, name = 'Strategie.odp') => {
  const body = new FormData();
  body.append('file', new File([bytes as Uint8Array<ArrayBuffer>], name));
  return body;
};
