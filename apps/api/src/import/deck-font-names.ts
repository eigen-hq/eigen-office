import JSZip from 'jszip';
import { inflateEntry, zipEntriesAtMost } from '@slider/shared';

/** Entries a deck's zip may list before it is opened to look for fonts (the import refuses more). */
const MAX_DECK_ZIP_ENTRIES = 20_000;

/** One XML part may unpack to this much, and all of a file's together. */
const MAX_FONT_XML_PART = 64 * 1024 * 1024;
const MAX_FONT_XML_TOTAL = 256 * 1024 * 1024;

/**
 * An XML part's text within a budget (`inflateEntry`: never more than the part declares): a
 * small upload must not unpack to gigabytes here.
 */
async function xmlText(name: string, entry: object, budget: { left: number }): Promise<string> {
  const bytes = await inflateEntry(
    name,
    entry,
    Math.min(MAX_FONT_XML_PART, budget.left),
    (message) => new Error(message),
  );
  budget.left -= bytes.length;
  return new TextDecoder().decode(bytes);
}

/** Font names a deck (an ODP) uses – at most a few hundred, from its XML parts. */
export async function deckFonts(bytes: Uint8Array): Promise<string[]> {
  let zip: JSZip;
  try {
    if (!zipEntriesAtMost(bytes, MAX_DECK_ZIP_ENTRIES)) return [];
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return [];
  }
  const fonts = new Set<string>();
  const pattern = /(?:fo:font-family|svg:font-family|style:font-name|typeface)="([^"]{1,100})"/g;
  const budget = { left: MAX_FONT_XML_TOTAL };
  for (const file of Object.values(zip.files)) {
    if (file.dir || !file.name.endsWith('.xml')) continue;
    let xml: string;
    try {
      xml = await xmlText(file.name, file, budget);
    } catch {
      // Too large to be read for its fonts: what was found so far stands.
      return [...fonts];
    }
    for (const match of xml.matchAll(pattern)) {
      const name = (match[1] as string).replace(/&apos;|&quot;|['"]/g, '').trim();
      // `+mn-lt`: a theme font, named in the theme itself.
      if (name && !name.startsWith('+')) fonts.add(name);
      if (fonts.size >= 300) return [...fonts];
    }
  }
  return [...fonts];
}
