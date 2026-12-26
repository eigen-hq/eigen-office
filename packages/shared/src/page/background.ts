import { splitUnits, type Line } from './units';
import { newLineId } from './write';

/*
 * What the page's sheet shows under its words and ink: nothing, dots, or a grid in one of three
 * sizes – the page's own, the same for everyone on it. In the file a line of its front matter
 * (`background: grid-medium`), none for nothing; while the page is open beside its nodes in the
 * Yjs document (`collab.ts`).
 */

export const PAGE_BACKGROUNDS = [
  'none',
  'dots',
  'grid-small',
  'grid-medium',
  'grid-large',
] as const;
export type PageBackground = (typeof PAGE_BACKGROUNDS)[number];

const LINE = /^background:\s*(\S+)\s*$/;

/** The page's background as its name; nothing for a name the page does not know. */
export const pageBackground = (name: unknown): PageBackground =>
  PAGE_BACKGROUNDS.find((each) => each === name) ?? 'none';

const frontOf = (lines: readonly Line[]) => {
  const first = splitUnits(lines).units[0];
  return first?.kind === 'front' ? first.lines : [];
};

/** The background the file names. */
export const backgroundOf = (lines: readonly Line[]): PageBackground =>
  pageBackground(
    frontOf(lines)
      .map((line) => LINE.exec(line.text)?.[1])
      .find(Boolean),
  );

/**
 * The file's lines naming this background, every other line as it stood: as they are where they
 * say so already; its front matter made for it, and gone again with it.
 */
export function withBackground(lines: readonly Line[], background: PageBackground): Line[] {
  if (backgroundOf(lines) === background) return [...lines];
  const text = `background: ${background}`;
  const front = frontOf(lines);
  const rest = lines.slice(front.length);
  const made = (said: string): Line => ({ id: newLineId(), text: said });
  if (front.length === 0) return [made('---'), made(text), made('---'), made(''), ...rest];
  const at = front.findIndex((line) => LINE.test(line.text));
  if (background !== 'none') {
    const next = [...front];
    if (at < 0) next.splice(-1, 0, made(text));
    else next[at] = { ...next[at]!, text };
    return [...next, ...rest];
  }
  const left = front.filter((_line, index) => index !== at);
  if (left.length > 2) return [...left, ...rest];
  return rest[0]?.text.trim() === '' ? rest.slice(1) : rest;
}
