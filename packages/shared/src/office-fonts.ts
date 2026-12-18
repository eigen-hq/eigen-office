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
