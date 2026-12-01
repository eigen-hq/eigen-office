import { createHash } from 'node:crypto';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFRawStream,
  PDFRef,
  type PDFObject,
} from '@cantoo/pdf-lib';

/*
 * Chrome prints every page on its own and merges them after: a picture shown on many pages – a
 * master's layer, the same photo on duplicated slides – is embedded once per page, byte for byte
 * the same (a 30-slide deck: 1.99 MB, LibreOffice's 155 KB). {@link shareIdenticalStreams} keeps
 * one of each and points every page at it: not a pixel changes, the file shrinks.
 */

/** Rounds of merging at most: a merged picture can make the forms showing it equal too. */
const MAX_ROUNDS = 4;

/**
 * The PDF with every stream that is byte-for-byte another's (its dictionary too, after merging)
 * stored once. The PDF as it was when nothing is shared or it cannot be read.
 */
export async function shareIdenticalStreams(pdf: Uint8Array): Promise<Uint8Array> {
  let document: PDFDocument;
  try {
    document = await PDFDocument.load(pdf, { updateMetadata: false });
  } catch {
    return pdf;
  }
  const context = document.context;
  /** A merged stream's reference → the one kept. */
  const merged = new Map<string, PDFRef>();
  const kept = (ref: PDFRef) => merged.get(ref.toString()) ?? ref;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const seen = new Map<string, PDFRef>();
    let found = 0;
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || merged.has(ref.toString())) continue;
      const hash = createHash('sha256');
      for (const [key, value] of object.dict.entries()) {
        hash.update(
          `${key.toString()}=${(value instanceof PDFRef ? kept(value) : value).toString()}\n`,
        );
      }
      hash.update(object.contents);
      const key = hash.digest('hex');
      const first = seen.get(key);
      if (first) {
        merged.set(ref.toString(), first);
        found++;
      } else seen.set(key, ref);
    }
    if (found === 0) break;
    // Every reference to a merged stream now names the one kept – in streams' dictionaries too,
    // so the next round sees what became equal.
    for (const [, object] of context.enumerateIndirectObjects()) repoint(object, kept);
  }
  if (merged.size === 0) return pdf;
  for (const ref of merged.keys()) {
    const [number, generation] = ref.split(' ');
    context.delete(PDFRef.of(Number(number), Number(generation)));
  }
  try {
    return await document.save({ useObjectStreams: false, updateFieldAppearances: false });
  } catch {
    return pdf;
  }
}

/** Replaces, in place, every reference inside `object` by the one `kept` gives. */
function repoint(object: PDFObject, kept: (ref: PDFRef) => PDFRef): void {
  if (object instanceof PDFRawStream) repoint(object.dict, kept);
  else if (object instanceof PDFDict) {
    for (const [key, value] of object.entries()) {
      if (value instanceof PDFRef) {
        const to = kept(value);
        if (to !== value) object.set(key, to);
      } else repoint(value, kept);
    }
  } else if (object instanceof PDFArray) {
    for (let at = 0; at < object.size(); at++) {
      const value = object.get(at);
      if (value instanceof PDFRef) {
        const to = kept(value);
        if (to !== value) object.set(at, to);
      } else repoint(value, kept);
    }
  }
}
