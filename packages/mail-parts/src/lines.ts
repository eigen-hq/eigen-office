/** A mail's text as lines, whatever its line ends. */
export const toLines = (text: string): string[] => text.replace(/\r\n?/g, '\n').split('\n');

/** A line as compared: no space at its ends, runs of space as one (a non-breaking one too). */
export const norm = (line: string): string => line.replace(/[\s ]+/g, ' ').trim();

/** Its lines with words, each with where it stands among all lines. */
export function wordLines(lines: readonly string[]): { index: number; line: string }[] {
  const out: { index: number; line: string }[] = [];
  lines.forEach((line, index) => {
    const n = norm(line);
    if (n) out.push({ index, line: n });
  });
  return out;
}
