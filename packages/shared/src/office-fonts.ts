/*
 * The fonts slides are drawn in, alike by the browser (the live editor) and the server Chrome:
 * free fonts metric-compatible with Office's, and the names a file uses for them, and the most
 * used Google Fonts, under their own names. The browser always replaces the Office names by their
 * twins, as Impress does without Office's fonts – so a line breaks in both at the same word.
 */

/** The most used Google Fonts and 80 more for slides (scripts/google-fonts.py), as themselves. */
export const GOOGLE_FONTS = [
  'Roboto',
  'Open Sans',
  'Noto Sans',
  'Montserrat',
  'Inter',
  'Lato',
  'Poppins',
  'Roboto Condensed',
  'Oswald',
  'Raleway',
  'Nunito',
  'Ubuntu',
  'Rubik',
  'Work Sans',
  'PT Sans',
  'Playfair Display',
  'Merriweather',
  'Lora',
  'Noto Serif',
  'Roboto Mono',
  'Source Sans 3',
  'Nunito Sans',
  'Fira Sans',
  'Barlow',
  'Barlow Condensed',
  'DM Sans',
  'Manrope',
  'IBM Plex Sans',
  'Karla',
  'Titillium Web',
  'Josefin Sans',
  'Libre Franklin',
  'Mulish',
  'Quicksand',
  'Archivo',
  'Space Grotesk',
  'Outfit',
  'Plus Jakarta Sans',
  'Lexend',
  'Figtree',
  'Red Hat Display',
  'Sora',
  'Urbanist',
  'Public Sans',
  'Jost',
  'Be Vietnam Pro',
  'Hanken Grotesk',
  'Geist',
  'Bricolage Grotesque',
  'Instrument Sans',
  'Cabin',
  'Exo 2',
  'Kanit',
  'Asap',
  'Bebas Neue',
  'Anton',
  'Archivo Black',
  'Fjalla One',
  'Teko',
  'Dosis',
  'Comfortaa',
  'Varela Round',
  'Fredoka',
  'Righteous',
  'Source Serif 4',
  'PT Serif',
  'Libre Baskerville',
  'EB Garamond',
  'Cormorant Garamond',
  'Crimson Pro',
  'Bitter',
  'Roboto Slab',
  'Zilla Slab',
  'Arvo',
  'DM Serif Display',
  'Spectral',
  'Alegreya',
  'Vollkorn',
  'Literata',
  'Fraunces',
  'Newsreader',
  'Frank Ruhl Libre',
  'Abril Fatface',
  'Cinzel',
  'Instrument Serif',
  'Source Code Pro',
  'Fira Code',
  'JetBrains Mono',
  'IBM Plex Mono',
  'Space Mono',
  'Inconsolata',
  'Dancing Script',
  'Caveat',
  'Pacifico',
  'Lobster',
  'Permanent Marker',
  'Indie Flower',
  'Great Vibes',
  'Amatic SC',
  'Satisfy',
] as const;

export const OFFICE_FONTS = [
  'Carlito',
  'Caladea',
  'Liberation Sans',
  'Liberation Serif',
  'Liberation Mono',
  'DejaVu Sans',
  'OpenSymbol',
  ...GOOGLE_FONTS,
] as const;
export type OfficeFont = (typeof OFFICE_FONTS)[number];

/** Font names in files and the office font that stands in for each. */
export const OFFICE_FONT_SUBSTITUTES: Readonly<Record<string, OfficeFont>> = {
  Calibri: 'Carlito',
  'Calibri Light': 'Carlito',
  Cambria: 'Caladea',
  Arial: 'Liberation Sans',
  Helvetica: 'Liberation Sans',
  'Helvetica Neue': 'Liberation Sans',
  'Times New Roman': 'Liberation Serif',
  Times: 'Liberation Serif',
  'Courier New': 'Liberation Mono',
  Courier: 'Liberation Mono',
};

/**
 * The name new text is written in for a font name: an Office font's free twin under its own
 * name (Calibri: Carlito), any other as it is. Slider never writes Microsoft's names into new
 * content – the picker and the AI offer the twins; files that name them stay as they are.
 */
export function freeFontName(name: string): string {
  const lower = name
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();
  const twin = Object.entries(OFFICE_FONT_SUBSTITUTES).find(
    ([font]) => font.toLowerCase() === lower,
  );
  return twin ? twin[1] : name;
}

/** Fonts whose characters Impress maps to other ones (Wingdings bullets): no plain text. */
export const SYMBOL_FONTS = ['symbol', 'wingdings', 'wingdings 2', 'wingdings 3', 'webdings'];

/** Wingdings' characters most used (bullets, ticks, arrows, faces) as Unicode's. */
const WINGDINGS: Record<number, string> = {
  0x46: '☞',
  0x4a: '☺',
  0x4b: '😐',
  0x4c: '☹',
  0x6c: '●',
  0x6d: '❍',
  0x6e: '■',
  0x6f: '□',
  0x71: '❑',
  0x72: '❒',
  0x73: '⬧',
  0x74: '⧫',
  0x75: '◆',
  0x76: '❖',
  0x77: '⬥',
  0x78: '⌧',
  0x9f: '•',
  0xa1: '○',
  0xa7: '▪',
  0xa8: '◻',
  0xd8: '➢',
  0xe8: '➔',
  0xf0: '⇨',
  0xfb: '✗',
  0xfc: '✓',
  0xfd: '☒',
  0xfe: '☑',
};

/** Symbol's characters as Unicode's: Greek for Latin letters, its signs. */
const SYMBOL: Record<number, string> = {
  ...Object.fromEntries([...'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'].map((char, i) => [0x41 + i, char])),
  ...Object.fromEntries([...'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'].map((char, i) => [0x61 + i, char])),
  0x22: '∀',
  0x24: '∃',
  0x27: '∋',
  0x2d: '−',
  0x40: '≅',
  0x5c: '∴',
  0x5e: '⊥',
  0xa3: '≤',
  0xa5: '∞',
  0xa8: '♣',
  0xa9: '♦',
  0xaa: '♥',
  0xab: '♠',
  0xac: '←',
  0xad: '↑',
  0xae: '→',
  0xaf: '↓',
  0xb0: '°',
  0xb1: '±',
  0xb3: '≥',
  0xb4: '×',
  0xb6: '∂',
  0xb7: '•',
  0xb8: '÷',
  0xb9: '≠',
  0xba: '≡',
  0xbb: '≈',
  0xc6: '∅',
  0xc7: '∩',
  0xc8: '∪',
  0xce: '∈',
  0xcf: '∉',
  0xd6: '√',
  0xdb: '⇔',
  0xdc: '⇐',
  0xde: '⇒',
  0xe5: '∑',
  0xf2: '∫',
};

/**
 * Text in a symbol font (`SYMBOL_FONTS`) as the characters it shows, as Impress converts them
 * for OpenSymbol: Wingdings' and Symbol's best-known by a table, their private-use copies
 * (U+F0xx) alike – others as they are (drawn in OpenSymbol, else the browser's fallback).
 */
export function symbolText(font: string, text: string): string {
  const lower = font.trim().toLowerCase();
  const table = lower === 'wingdings' ? WINGDINGS : lower === 'symbol' ? SYMBOL : null;
  if (!table) return text;
  return [...text]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      return table[code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code] ?? char;
    })
    .join('');
}

const WEIGHT_SUFFIX =
  /\s+(?:(?:extra|ultra|semi|demi)[\s-]?)?(?:thin|hairline|light|regular|book|medium|bold|heavy|black)(?:\s+italic)?$/;
const MONO = /mono|courier|consol|menlo|monaco|typewriter|\bcode\b|fixed/i;
const SERIF =
  /serif|roman|times|garamond|georgia|cambria|caslon|baskerville|bodoni|palatino|antiqua|century|minion|didot|playfair|merriweather|lora|slab|rockwell|charter|cochin|hoefler|bookman|libertine|frank ruhl/i;

/**
 * The office font the browser and the server Chrome draw a file's font name in, `null` for a
 * symbol font (drawn in OpenSymbol, `officeFont`). An office font stays itself, Office's fonts
 * take their twins (`OFFICE_FONT_SUBSTITUTES`), and any other font – one a server may or may not
 * have – a free one of its kind, guessed from its name: monospaced, serif, else sans (Liberation,
 * metric-compatible with Courier, Times and Helvetica/Arial). So a slide looks the same on every
 * server and in the browser, instead of in whatever the computer falls back to.
 */
export function officeFontFor(name: string): OfficeFont | null {
  const trimmed = name.trim().replace(/^['"]|['"]$/g, '');
  const lower = trimmed.toLowerCase();
  if (SYMBOL_FONTS.includes(lower) || lower === 'opensymbol' || lower === 'starsymbol') {
    return lower === 'opensymbol' ? 'OpenSymbol' : null;
  }
  const own = OFFICE_FONTS.find((font) => font.toLowerCase() === lower);
  if (own) return own;
  // A cut of one of them named as a family of its own ("Montserrat SemiBold"): the family.
  const family = lower.replace(WEIGHT_SUFFIX, '');
  const cut = family !== lower && OFFICE_FONTS.find((font) => font.toLowerCase() === family);
  if (cut) return cut;
  const twin = Object.entries(OFFICE_FONT_SUBSTITUTES).find(
    ([font]) => font.toLowerCase() === lower,
  );
  if (twin) return twin[1];
  if (MONO.test(trimmed)) return 'Liberation Mono';
  if (SERIF.test(trimmed) && !/sans/i.test(trimmed)) return 'Liberation Serif';
  return 'Liberation Sans';
}
