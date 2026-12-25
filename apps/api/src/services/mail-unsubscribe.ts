import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { PRODUCT_NAME, type MailUnsubscribed } from '@slider/shared';
import {
  mailMessages,
  type MailAccountRow,
  type MailMessageRow,
  type MailUnsubscribeRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { topField } from '../mail/dkim';
import { leaveByMail, unsubscribeOf } from '../mail/unsubscribe';
import { dnsLookup, safeFetch } from '../sources/safe-fetch';
import {
  colleaguesByAddress,
  loginFor,
  mailServersOf,
  ownThread,
  readMailThread,
  sendNewMail,
} from './mail';

/*
 * „Abbestellen“ for newsletters, many at once: what the sender's `List-Unsubscribe` offers –
 * one click (RFC 8058: a POST, no page) or a mail to its address – is done here; where it only
 * names a page (or the mail only links one), the page is handed back to be opened. Mails kept
 * before 0179 lack the header: it is asked from the server once (`MailServers.headers`).
 */

/** The answer of a one-click POST is not read – a little is enough to know it went. */
const MAX_ANSWER_BYTES = 64 * 1024;

const decoded = (text: string) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** What a link to unsubscribe says in its words or its address. */
const UNSUBSCRIBE = /abmeld|abbestell|austragen|unsubscri|opt.?out/i;

/** A mail's HTML links (sanitized: attributes quoted, `services/mail-html.ts`) with their words. */
const anchors = (html: string | null) =>
  [...(html ?? '').matchAll(/<a\b[^>]*?\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(
    ([, href, inner]) => ({
      href: decoded(href!),
      words: decoded(inner!.replace(/<[^>]*>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim(),
    }),
  );

const TEXT_URL = /https:\/\/[^\s<>"')\]]+/g;
const textUrl = (url: string) => url.replace(/[.,;:!?]+$/, '');

const https = (url: string): URL | null => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Where a newsletter is unsubscribed from: its HTML's https link whose words say so, else one
 * whose address does, else such an address in its text (or right after words that say so).
 * `null`: none – no newsletter.
 */
export function unsubscribeLink(row: Pick<MailMessageRow, 'html' | 'text'>): string | null {
  const links = anchors(row.html).filter(({ href }) => https(href));
  const hit =
    links.find(({ words }) => UNSUBSCRIBE.test(words)) ??
    links.find(({ href }) => UNSUBSCRIBE.test(href));
  if (hit) return https(hit.href)!.href;
  for (const found of row.text.matchAll(TEXT_URL)) {
    const before = row.text.slice(Math.max(0, found.index - 80), found.index);
    const url = https(textUrl(found[0]));
    if (url && UNSUBSCRIBE.test(`${before} ${url.href}`)) return url.href;
  }
  return null;
}

async function unsubscribeHeader(
  deps: AppDeps,
  account: Awaited<ReturnType<typeof ownThread>>['account'],
  message: { id: string; folder: string; uid: number | null },
): Promise<MailUnsubscribeRow | null> {
  const servers = mailServersOf(deps);
  if (!servers.headers || message.uid === null) return null;
  const path =
    account.folders.find((one) => one.key === message.folder)?.path ??
    (message.folder === 'inbox' ? 'INBOX' : null);
  if (!path) return null;
  try {
    const [found] = await servers.headers(
      await loginFor(deps, account),
      [{ path, uid: message.uid }],
      ['list-unsubscribe', 'list-unsubscribe-post'],
    );
    if (!found) return null;
    const row = unsubscribeOf(
      topField(found.header, 'list-unsubscribe'),
      topField(found.header, 'list-unsubscribe-post'),
    );
    if (row)
      await deps.db
        .update(mailMessages)
        .set({ unsubscribe: row })
        .where(eq(mailMessages.id, message.id));
    return row;
  } catch (error) {
    deps.log.info(`Unsubscribe: headers not read: ${String(error)}`);
    return null;
  }
}

async function oneClick(deps: AppDeps, url: string): Promise<boolean> {
  const network = deps.senderLogos ?? {};
  try {
    const { response } = await safeFetch(
      new URL(url),
      {
        fetch: network.fetch ?? globalThis.fetch,
        lookup: network.lookup ?? dnsLookup,
        maxBytes: MAX_ANSWER_BYTES,
      },
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': `Mozilla/5.0 (compatible; ${PRODUCT_NAME})`,
        },
        body: 'List-Unsubscribe=One-Click',
      },
    );
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    deps.log.info(`Unsubscribe: one click failed: ${String(error)}`);
    return false;
  }
}

/** A colleague's address, or one at the mailbox's own domain. */
async function ofTheFirm(deps: AppDeps, account: MailAccountRow, address: string) {
  const domain = (of: string) => of.slice(of.lastIndexOf('@') + 1).toLowerCase();
  if (domain(address) === domain(account.address)) return true;
  return (await colleaguesByAddress(deps, account.workspaceId, [address])).size > 0;
}

/**
 * How the list of one mail conversation is left, as its latest mail offers it: a click at `click`,
 * else – or where that fails – a mail (`leave`), else only its page. Decided here alone: an
 * agent's card names it, its pin holds it, and the deed does it.
 */
async function wayOut(deps: AppDeps, userId: string, threadId: string) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const nothing = { account, click: null, leave: null, page: null };
  const [latest] = await deps.db
    .select({
      id: mailMessages.id,
      folder: mailMessages.folder,
      uid: mailMessages.uid,
      unsubscribe: mailMessages.unsubscribe,
      html: mailMessages.html,
      text: mailMessages.text,
    })
    .from(mailMessages)
    .where(
      and(
        eq(mailMessages.threadId, thread.id),
        eq(mailMessages.outgoing, false),
        isNotNull(mailMessages.sentAt),
      ),
    )
    .orderBy(desc(mailMessages.sentAt))
    .limit(1);
  if (!latest) return { ...nothing, empty: true };
  // Never for spam: a click there tells the sender the address is read.
  if (thread.spam) return { ...nothing, empty: false };
  const header = latest.unsubscribe ?? (await unsubscribeHeader(deps, account, latest));
  const leave = header?.mailto ? leaveByMail(header.mailto) : null;
  return {
    account,
    click: header?.http && header.oneClick ? header.http : null,
    // Never to someone of the firm: no list is left there, and they would take it for the person's.
    leave: leave && !(await ofTheFirm(deps, account, leave.to)) ? leave : null,
    page: header?.http ?? unsubscribeLink(latest),
    empty: false,
  };
}

/** Where „Abbestellen“ would go, for the card that asks: a site's host or a mail address. */
export async function unsubscribeGoesTo(
  deps: AppDeps,
  userId: string,
  threadId: string,
): Promise<{ click: string | null; mail: string | null; page: string | null }> {
  const { click, leave, page } = await wayOut(deps, userId, threadId);
  const host = (url: string | null) => (url ? new URL(url).host : null);
  return { click: host(click), mail: leave?.to ?? null, page: host(page) };
}

/**
 * Leaves the list one mail conversation came from. `done`: one click or the mail went – read;
 * `link`: only a page does it (`url` to open) – still unread; `none`: nothing found – read.
 */
export async function unsubscribeMailThread(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  threadId: string,
): Promise<MailUnsubscribed> {
  const { account, click, leave, page, empty } = await wayOut(deps, userId, threadId);
  if (empty) return { threadId, result: 'none', url: null };
  if (click && (await oneClick(deps, click))) {
    await readMailThread(deps, userId, threadId);
    return { threadId, result: 'done', url: null };
  }
  if (leave) {
    await sendNewMail(deps, userId, workspaceId, {
      accountId: account.id,
      to: [leave.to],
      cc: [],
      bcc: [],
      subject: leave.subject,
      text: leave.text,
      signatureId: null,
      delay: 0,
    });
    await readMailThread(deps, userId, threadId);
    return { threadId, result: 'done', url: null };
  }
  // Only its page does it: left unread, so it stays on the list until that is done.
  if (page) return { threadId, result: 'link', url: page };
  await readMailThread(deps, userId, threadId);
  return { threadId, result: 'none', url: null };
}
