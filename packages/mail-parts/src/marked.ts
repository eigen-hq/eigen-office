import { norm } from './lines';

/**
 * Where mail programs mark the signature they put in, as a class or an id of its element. Only
 * the mailbox's own signature is marked so – a mail with one of these says exactly where it starts.
 */
export const SIGNATURE_MARKERS: readonly string[] = [
  'gmail_signature', // Gmail (class)
  'Signature', // Outlook on the web and Windows (id)
  'ms-outlook-mobile-signature', // Outlook for iOS and Android (id)
  'AppleMailSignature', // Apple Mail on iPhone and iPad (id)
  'moz-signature', // Thunderbird (class)
  'protonmail_signature_block', // Proton Mail (class)
];

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
const ATTRIBUTE = /\b(class|id)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const VOID = new Set(['br', 'hr', 'img', 'wbr', 'meta', 'link', 'input', 'col', 'area', 'base']);
const BLOCK =
  /<\/?(?:div|p|br|tr|li|ul|ol|table|tbody|h[1-6]|blockquote|pre|section|article|header|footer)\b[^>]*>/gi;

function marks(attributes: string, markers: readonly string[]): boolean {
  for (const match of attributes.matchAll(ATTRIBUTE)) {
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    const tokens = match[1]!.toLowerCase() === 'class' ? value.split(/\s+/) : [value];
    if (tokens.some((token) => markers.includes(token))) return true;
  }
  return false;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** An element's HTML as lines of text: its blocks and breaks as line ends, no tags. */
function textOf(html: string): string[] {
  return decode(
    html
      .replace(/<(style|script|head|title)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(BLOCK, '\n')
      .replace(/<[^>]*>/g, ''),
  ).split('\n');
}

/**
 * The first line of the signature a mail's HTML marks (`SIGNATURE_MARKERS`), as text – or `null`
 * where none is marked or the marked one is empty. Its first marked element only: a quoted mail
 * further down may carry its own.
 */
export function markedSignature(
  html: string,
  markers: readonly string[] = SIGNATURE_MARKERS,
): string | null {
  TAG.lastIndex = 0;
  let start = -1;
  let name = '';
  let depth = 0;
  for (let match = TAG.exec(html); match; match = TAG.exec(html)) {
    const closing = match[1] === '/';
    const tag = match[2]!.toLowerCase();
    if (start < 0) {
      if (closing || VOID.has(tag) || !marks(match[3] ?? '', markers)) continue;
      start = match.index;
      name = tag;
      depth = 1;
      continue;
    }
    if (tag !== name || match[3]?.trimEnd().endsWith('/')) continue;
    depth += closing ? -1 : 1;
    if (depth === 0) {
      const first = textOf(html.slice(start, match.index)).map(norm).find(Boolean);
      return first ?? null;
    }
  }
  // Never closed (cut HTML): what follows it is too unsure to go by.
  return null;
}
