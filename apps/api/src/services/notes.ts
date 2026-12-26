/** How long a note's title (its file's name) may be. */
const MAX_TITLE = 120;

/** A title as a file's name: no marks a name may not hold, one line, not too long. */
export function noteName(title: string) {
  const clean = title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  if (!clean) return 'Neue Notiz';
  return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1).trimEnd()}…` : clean;
}

/** A Markdown text as an upload into Cloud. */
export const bytesOf = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return {
    data: (async function* () {
      yield bytes;
    })(),
    size: bytes.byteLength,
    mimeType: 'text/markdown; charset=utf-8',
    checked: true,
  };
};
