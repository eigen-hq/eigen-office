/**
 * Recognises the links Slider can import: plain https URLs that point straight at an ODP or PDF
 * file.
 * Runs in the browser (instant feedback in the input) and on the server (authoritative check).
 */

export type ShareLinkKind = 'url';

export interface ParsedShareLink {
  kind: ShareLinkKind;
  url: URL;
  host: string;
}

/** A URL to a deck file: a PowerPoint or a PDF. */
function pointsAtDeckFile(url: URL): boolean {
  let pathname = url.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Malformed escapes: judge the raw path.
  }
  return /\.(odp|pdf)$/i.test(pathname);
}

/** Why a link with a user name or password in it is refused (`linkHasCredentials`). */
export const LINK_CREDENTIALS_MESSAGE =
  'Links mit Benutzername oder Passwort darin können wir nicht übernehmen – nimm einen Freigabelink ohne Zugangsdaten.';

const parseUrl = (input: string): URL | null => {
  try {
    return new URL(input.trim());
  } catch {
    return null;
  }
};

/**
 * `https://user:pass@host/…`: the link would become the deck's source, stored and shown to every
 * member – password included. Such links are refused (`parseShareLink` returns null); this tells
 * the caller to say why.
 */
export function linkHasCredentials(input: string): boolean {
  const url = parseUrl(input);
  return !!url && (url.username !== '' || url.password !== '');
}

/**
 * The link without a user name or password in it, for showing it: decks linked before such links
 * were refused still store them (sync keeps using the stored one).
 */
export function withoutCredentials(input: string): string {
  const url = parseUrl(input);
  if (!url || (url.username === '' && url.password === '')) return input;
  url.username = '';
  url.password = '';
  return url.toString();
}

export function parseShareLink(input: string): ParsedShareLink | null {
  const url = parseUrl(input);
  if (!url) return null;
  // Credentials in the link: refused, see `linkHasCredentials`.
  if (url.username !== '' || url.password !== '') return null;
  if (url.protocol !== 'https:') return null;
  if (pointsAtDeckFile(url)) return { kind: 'url', url, host: url.hostname.toLowerCase() };
  return null;
}
