/*
 * The fenced blocks a page draws instead of showing them as code: a ```mermaid flowchart (the
 * page's own diagram) and a drawing by hand (```ink). Read the same in the browser and on the
 * server, where the page's file is cut into its blocks (`units.ts`).
 */
import { ACCENT_COLORS } from '../model';

/** The first line of a drawing's fence: ```ink, its height after it (0: ink over the text). */
export const INK_OPEN = /^\s{0,3}(`{3,}|~{3,})\s*ink(?:\s+(\d+))?\s*$/i;

/** Whether the block's lines are a drawing: ```ink, closed. */
export function isInkFence(lines: readonly string[]): boolean {
  const open = INK_OPEN.exec(lines[0] ?? '');
  if (!open || lines.length < 2) return false;
  const close = lines.at(-1)!.trim();
  return close.startsWith(open[1]!) && /^[`~]+$/.test(close);
}

/** Ink over the text (```ink 0): no room of its own, it lies over the block after it. */
export function isOverInk(text: string): boolean {
  const end = text.indexOf('\n');
  const open = INK_OPEN.exec(end < 0 ? text : text.slice(0, end));
  return open?.[2] !== undefined && Number(open[2]) === 0;
}

/** Whether a ```mermaid block's text is a flowchart (its first line that says something). */
export function isFlowchart(body: string): boolean {
  for (const raw of body.split('\n').slice(0, 40)) {
    const line = raw.trim();
    if (!line || line.startsWith('%%')) continue;
    if (line === '---')
      return /^---[\s\S]*?\n---\s*\n\s*(?:%%.*\n\s*)*(flowchart|graph)\b/.test(body.trimStart());
    return /^(flowchart|graph)\b/.test(line);
  }
  return false;
}

/**
 * An address written out, as GFM reads one: without what ends a sentence after it, a `)` only
 * where it closes a `(` in it (`…/Foo_(Bar)` whole, `(siehe https://x.de)` without its `)`).
 */
export const WEB_URL = String.raw`https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))*(?:[^\s<>().,;:!?\]"']|\([^\s<>()]*\))`;

const BARE_WEB_URL = new RegExp(`^${WEB_URL}$`);
/** All of it read back as the address when written bare (not `…/a.`, not `…)` unopened). */
export const isBareWebUrl = (url: string) => BARE_WEB_URL.test(url);

/** The tag before words in a colour, as the page writes it (`textColor`, `schema.ts`). */
export const TEXT_COLOR_OPEN = new RegExp(
  `<span style="color:\\s?(${ACCENT_COLORS.join('|')});?">`,
);

/** The tag before words on a colour (`highlight`, `schema.ts`). */
export const HIGHLIGHT_OPEN = new RegExp(
  `<mark style="background:\\s?(${ACCENT_COLORS.join('|')});?">`,
);

/** A page's words without the tags of what is underlined, in a colour or on one. */
export const withoutInlineTags = (text: string) =>
  text.replace(
    /<\/?u>|<span style="color:[^"<>]*">|<\/span>|<mark style="background:[^"<>]*">|<\/mark>/gi,
    '',
  );
