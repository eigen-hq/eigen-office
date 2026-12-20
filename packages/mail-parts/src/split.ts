import EmailReplyParser from 'email-reply-parser';
import { isClosing } from './closing';
import { norm, toLines, wordLines } from './lines';

/** Which sign found the signature – the surer ones first. */
export type SignatureSource = 'own' | 'marked' | 'repeated' | 'separator' | 'closing';

export interface SignatureInput {
  /** The mail's own words – its quote already cut off. */
  text: string;
  /** The mailbox's signatures, for a mail written from it: cut where one stands at its end. */
  own?: readonly string[];
  /** The first line of the signature its HTML marks (`markedSignature`). */
  marked?: string | null;
  /** The same sender's other mails (their own words): what ends them all alike is a signature. */
  others?: readonly string[];
}

export interface SignatureOptions {
  /** At most so many lines from the end for a guessed signature (separator, closing, repeated). */
  maxLines?: number;
  /** At most so many lines from the end for one it is told of (own, marked). */
  maxKnownLines?: number;
}

export interface SignatureSplit {
  /** The words without the signature (all of them where none was found). */
  body: string;
  /** The signature, from its first line on – empty where none was found. */
  signature: string;
  source: SignatureSource | null;
}

const MAX_LINES = 14;
const MAX_KNOWN_LINES = 40;
/** Lines a closing may stand above a found signature (a name, a role) and still go with it. */
const CLOSING_ABOVE = 3;
/** A signature repeated in the sender's mails: at least so many lines alike. */
const REPEATED_LINES = 2;

const parser = new EmailReplyParser();

/** The line a mailbox's signature starts on at the text's end, or -1. */
function ownCut(lines: readonly string[], signatures: readonly string[]): number {
  const words = wordLines(lines);
  for (const signature of signatures) {
    const wanted = wordLines(toLines(signature)).map((each) => each.line);
    if (wanted.length === 0 || wanted.length >= words.length) continue;
    const tail = words.slice(-wanted.length);
    if (tail.every((each, index) => each.line === wanted[index])) return tail[0]!.index;
  }
  return -1;
}

/** The marked signature's first line, the last time it stands in the text. */
function markedCut(lines: readonly string[], marked: string): number {
  const wanted = norm(marked);
  if (!wanted) return -1;
  for (let index = lines.length - 1; index >= 0; index--) {
    if (norm(lines[index]!) === wanted) return index;
  }
  return -1;
}

/** Where the lines that end this mail and one of the sender's others alike begin, or -1. */
function repeatedCut(lines: readonly string[], others: readonly string[], most: number): number {
  const words = wordLines(lines);
  let best = 0;
  for (const other of others) {
    const theirs = wordLines(toLines(other));
    let alike = 0;
    while (
      alike < words.length &&
      alike < theirs.length &&
      words[words.length - 1 - alike]!.line === theirs[theirs.length - 1 - alike]!.line
    ) {
      alike++;
    }
    // All of it alike is the same mail again (or a one-liner) – nothing of it is a signature.
    if (alike >= words.length) continue;
    if (alike > best) best = alike;
  }
  if (best < REPEATED_LINES || best > most) return -1;
  return words[words.length - best]!.index;
}

/**
 * Where the reply parser (email-reply-parser) sees a signature begin: a separator („-- “, „__“,
 * Outlook's line), „Sent from my iPhone“, „Von meinem iPhone gesendet“, „Regards“, „Cheers“ … Its
 * fragments are not the text as it was (lines trimmed), so only its first line is taken from it,
 * and found again in the text.
 */
function separatorCut(text: string, lines: readonly string[]): number {
  const fragments = parser.read(text).getFragments();
  let first: string | null = null;
  for (let index = fragments.length - 1; index >= 0; index--) {
    const fragment = fragments[index]!;
    if (fragment.isSignature()) {
      first = wordLines(toLines(fragment.getContent()))[0]?.line ?? first;
      continue;
    }
    if (fragment.getContent().trim()) break;
  }
  if (!first) return -1;
  for (let index = lines.length - 1; index >= 0; index--) {
    if (norm(lines[index]!) === first) return index;
  }
  return -1;
}

/** The last closing line („Beste Grüße“) near the end, or -1. */
function closingCut(lines: readonly string[]): number {
  for (let index = lines.length - 1; index >= 0; index--) {
    if (isClosing(norm(lines[index]!))) return index;
  }
  return -1;
}

/** A closing a few lines above a found signature goes with it („Beste Grüße / Anna / -- “). */
function withClosing(lines: readonly string[], cut: number): number {
  // It starts with its closing already: a line above that starts so is words („Danke euch!“).
  if (isClosing(norm(lines[cut]!))) return cut;
  let seen = 0;
  for (let index = cut - 1; index >= 0 && seen < CLOSING_ABOVE; index--) {
    const line = norm(lines[index]!);
    if (!line) continue;
    seen++;
    if (isClosing(line)) return index;
  }
  return cut;
}

/** A cut that leaves words above it and takes no more than `most` lines from the end. */
function fits(lines: readonly string[], cut: number, most: number): boolean {
  if (cut <= 0 || lines.length - cut > most) return false;
  const above = lines.slice(0, cut).some((line) => norm(line));
  const below = lines.slice(cut).some((line) => norm(line));
  return above && below;
}

/**
 * A mail's words and its signature. The surest sign that holds decides: the mailbox's own
 * signature, then the one its HTML marks, then what ends the sender's other mails alike, then a
 * separator or a phrase the reply parser knows, last a closing line („Beste Grüße“). Each only at
 * the end of the mail and never all of it – in doubt nothing is cut.
 */
export function splitSignature(
  input: SignatureInput,
  options: SignatureOptions = {},
): SignatureSplit {
  const most = options.maxLines ?? MAX_LINES;
  const mostKnown = options.maxKnownLines ?? MAX_KNOWN_LINES;
  const text = input.text.replace(/\r\n?/g, '\n');
  const lines = toLines(text);
  const tries: [SignatureSource, () => number, number][] = [
    ['own', () => (input.own?.length ? ownCut(lines, input.own) : -1), mostKnown],
    ['marked', () => (input.marked ? markedCut(lines, input.marked) : -1), mostKnown],
    ['repeated', () => (input.others?.length ? repeatedCut(lines, input.others, most) : -1), most],
    ['separator', () => separatorCut(text, lines), most],
    ['closing', () => closingCut(lines), most],
  ];
  for (const [source, find, limit] of tries) {
    const found = find();
    if (!fits(lines, found, limit)) continue;
    const cut = source === 'closing' ? found : withClosing(lines, found);
    const at = fits(lines, cut, limit) ? cut : found;
    return {
      body: lines.slice(0, at).join('\n').trim(),
      signature: lines.slice(at).join('\n').trim(),
      source,
    };
  }
  return { body: text.trim(), signature: '', source: null };
}
