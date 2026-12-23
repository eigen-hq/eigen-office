import type { MailUnsubscribeRow } from '../db/schema';

/**
 * A mail's `List-Unsubscribe` (RFC 2369) and `List-Unsubscribe-Post` (RFC 8058) as far as Slider
 * can use them: the first https address, the first mail address, and whether a POST to the https
 * one leaves the list without a page (`oneClick`). `null`: nothing usable.
 */
export function unsubscribeOf(list: string, post: string): MailUnsubscribeRow | null {
  let http: string | null = null;
  let mailto: string | null = null;
  for (const [, inner] of list.matchAll(/<([^>]+)>/g)) {
    const value = inner?.trim() ?? '';
    try {
      const url = new URL(value);
      if (!http && url.protocol === 'https:') http = url.href;
      else if (!mailto && url.protocol === 'mailto:' && leaveByMail(url.href)) mailto = url.href;
    } catch {
      // Not an address.
    }
  }
  if (!http && !mailto) return null;
  return { http, mailto, oneClick: !!http && /list-unsubscribe\s*=\s*one-click/i.test(post) };
}

/** A short single line without a link, else the plain word. */
const said = (text: string | null) =>
  text && text.length <= 100 && !/[\r\n]|:\/\/|www\./i.test(text) ? text : 'unsubscribe';

/**
 * The mail that leaves a list. Its header is written by whoever sent the mail, and it goes out in
 * the person's name: to one plain address only, with a word or a list's key – never a text.
 */
export function leaveByMail(mailto: string): { to: string; subject: string; text: string } | null {
  try {
    const url = new URL(mailto);
    const to = decodeURIComponent(url.pathname).trim();
    if (!/^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/.test(to)) return null;
    return {
      to,
      subject: said(url.searchParams.get('subject')),
      text: said(url.searchParams.get('body')),
    };
  } catch {
    return null;
  }
}
