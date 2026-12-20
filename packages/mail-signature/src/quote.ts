import EmailReplyParser from 'email-reply-parser';
import { norm, toLines } from './lines';

export interface QuoteSplit {
  /** The mail's own words (all of it where nothing is quoted). */
  fresh: string;
  /** What it quotes below them, from its head („Am … schrieb …:“) on – empty where none. */
  quoted: string;
}

/**
 * A forwarded mail's head, which the reply parser does not know (Gmail's, Apple Mail's): what
 * follows it is the forwarded mail.
 */
const FORWARDED =
  /^-{2,}\s*(weitergeleitete nachricht|forwarded message|original message|ursprüngliche nachricht)\b/i;
const FORWARDED_APPLE =
  /^(anfang der weitergeleiteten (nachricht|e-mail)|begin forwarded message):$/i;

const parser = new EmailReplyParser();

/** Where the parser's quote at the mail's end starts, as a line of the text – or -1. */
function parsedCut(text: string, lines: readonly string[]): number {
  const fragments = parser.read(text).getFragments();
  // The quote is what ends the mail: quoted parts, with the signatures and blank parts among them.
  let from = -1;
  for (let index = fragments.length - 1; index >= 0; index--) {
    const fragment = fragments[index]!;
    if (fragment.isQuoted()) from = index;
    else if (!fragment.isSignature() && fragment.getContent().trim()) break;
  }
  if (from < 0) return -1;
  const first = toLines(fragments[from]!.getContent()).map(norm).find(Boolean);
  if (!first) return -1;
  // The parser joins a head wrapped over lines into one, and trims lines: its first line is found
  // again near where its line count puts it.
  const count = fragments
    .slice(from)
    .reduce((sum, fragment) => sum + toLines(fragment.getContent()).length, 0);
  const near = lines.length - count;
  for (let index = Math.min(lines.length - 1, near + 2); index >= Math.max(0, near - 5); index--) {
    const line = norm(lines[index]!);
    if (line && first.startsWith(line)) return index;
  }
  return -1;
}

/** A forwarded mail's head (`FORWARDED`), or -1. */
function forwardedCut(lines: readonly string[]): number {
  return lines.findIndex((line) => FORWARDED.test(norm(line)) || FORWARDED_APPLE.test(norm(line)));
}

/**
 * A mail's own words and what it quotes below them – „Am … schrieb …:“, „On … wrote:“, Outlook's
 * „Von: … Gesendet: …“ in many languages, „> …“ lines at its end ([email-reply-parser]), a
 * forwarded mail's head. Quotes answered between (`> …` lines with words in between) stay: only
 * what ends the mail is a quote. Never all of it.
 */
export function splitQuote(text: string): QuoteSplit {
  const clean = text.replace(/\r\n?/g, '\n');
  const lines = toLines(clean);
  const found = [parsedCut(clean, lines), forwardedCut(lines)].filter((cut) => cut > 0);
  const cut = found.length > 0 ? Math.min(...found) : -1;
  if (cut <= 0 || !lines.slice(0, cut).some((line) => norm(line))) {
    return { fresh: clean.trim(), quoted: '' };
  }
  return {
    fresh: lines.slice(0, cut).join('\n').trim(),
    quoted: lines.slice(cut).join('\n').trim(),
  };
}
