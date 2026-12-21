import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  mailAutoMatchLine,
  markupHtml,
  withSignature,
  type MailAutoRule,
  type MailPerson,
} from '@slider/shared';
import { keptMailHtml } from './mail-html';
import { emailHash } from '../crypto/content-crypto';
import {
  mailAccounts,
  mailAutoRules,
  type MailAccountRow,
  type MailAttachmentRow,
  type MailAutoRuleRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, notFound } from '../http/errors';
import { cloudContext } from './cloud/context';
import { bareSubject, loginFor, mailServersOf, ownAccount } from './mail';
import { MailSignInNeeded } from '../mail/sign-in-needed';

/**
 * What a mailbox does by itself with a mail that comes in (Einstellungen › Automatisch, the user,
 * 2026-12-21): rules that answer it or pass it on. Of the answers one per mail – the most fitting
 * (an address before a domain before words in the subject before all mails, the older first);
 * every fitting forward goes. Sent straight through the mailbox's SMTP (`MailServers.send`): its
 * copy in „Gesendet“ comes in as any mail sent elsewhere – nothing marked read here.
 *
 * Only on what reads its mails here: the mailbox read every round (`syncMailAccount`), signed in.
 */

const dto = (row: MailAutoRuleRow): MailAutoRule => ({
  id: row.id,
  accountId: row.accountId,
  action: row.action,
  match: row.match,
  value: row.value,
  text: row.text,
  html: row.html ?? null,
  to: row.to,
  on: row.on,
  startsAt: row.startsAt?.toISOString() ?? null,
  endsAt: row.endsAt?.toISOString() ?? null,
  againDays: row.againDays,
  createdAt: row.createdAt.toISOString(),
});

/** An answer's words, as a rule starts (the user writes their own). */
const FIRST_REPLY =
  'Vielen Dank für Ihre Nachricht. Ich bin gerade nicht erreichbar und melde mich, sobald ich zurück bin.';

/**
 * What makes two rules of a mailbox the same (the user, 2026-12-21: no two doing one thing): an
 * answer for the same mails, a forward of the same mails to the same address. A rule not yet
 * filled in (an address, domain or words still empty; a forward without its address) is none.
 */
function sameKey(rule: Pick<MailAutoRuleRow, 'action' | 'match' | 'value' | 'to'>): string | null {
  const value = rule.value.trim().toLowerCase().replace(/^@/, '');
  if (rule.match !== 'all' && !value) return null;
  const to = rule.to.trim().toLowerCase();
  if (rule.action === 'forward' && !to) return null;
  return [rule.action, rule.match, rule.match === 'all' ? '' : value, to].join('\n');
}

/** Another rule of the mailbox doing what this one would – refused, saying which. */
async function refuseTwin(
  deps: AppDeps,
  rule: Pick<MailAutoRuleRow, 'id' | 'accountId' | 'action' | 'match' | 'value' | 'to'>,
) {
  const key = sameKey(rule);
  if (key === null) return;
  // Sealed values: compared as read, not in SQL.
  const rows = await deps.db
    .select()
    .from(mailAutoRules)
    .where(eq(mailAutoRules.accountId, rule.accountId));
  if (!rows.some((one) => one.id !== rule.id && sameKey(one) === key)) return;
  const mails = mailAutoMatchLine(rule);
  throw badRequest(
    rule.action === 'reply'
      ? `Für ${mails === 'Alle Mails' ? 'alle Mails' : `„${mails}“`} gibt es in diesem Postfach schon eine automatische Antwort.`
      : `Diese Mails gehen in diesem Postfach schon an ${rule.to.trim()}.`,
  );
}

/** One's own rule, its mailbox one's own in its workspace – or 404. */
async function ownRule(deps: AppDeps, userId: string, ruleId: string) {
  const [row] = await deps.db.select().from(mailAutoRules).where(eq(mailAutoRules.id, ruleId));
  if (!row) throw notFound('Diese Regel gibt es nicht.');
  await ownAccount(deps, userId, row.accountId).catch(() => {
    throw notFound('Diese Regel gibt es nicht.');
  });
  return row;
}

/** The rules of one's mailboxes in a workspace, mailbox by mailbox, the older first. */
export async function listMailAutoRules(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailAutoRule[]> {
  await cloudContext(deps.db, workspaceId, userId);
  const boxes = await deps.db
    .select({ id: mailAccounts.id })
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        eq(mailAccounts.calendarOnly, false),
      ),
    );
  if (boxes.length === 0) return [];
  const rows = await deps.db
    .select()
    .from(mailAutoRules)
    .where(
      inArray(
        mailAutoRules.accountId,
        boxes.map((one) => one.id),
      ),
    )
    .orderBy(asc(mailAutoRules.createdAt));
  return rows.map(dto);
}

/** A new rule of one's mailbox: for all mails, on – an answer with words to change, a forward to fill in. */
export async function createMailAutoRule(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: { accountId: string; action: MailAutoRule['action'] },
): Promise<{ rule: MailAutoRule; made: boolean }> {
  const account = await ownAccount(deps, userId, input.accountId);
  if (account.workspaceId !== workspaceId) throw notFound('Dieses Postfach gibt es nicht.');
  // Nothing doubled (the user, 2026-12-21): one not filled in yet is opened instead of another;
  // a second answer starts on „Absender“, the one for all mails being there.
  const rules = await deps.db
    .select()
    .from(mailAutoRules)
    .where(eq(mailAutoRules.accountId, account.id))
    .orderBy(asc(mailAutoRules.createdAt));
  const unfinished = rules.find((one) => one.action === input.action && sameKey(one) === null);
  if (unfinished) return { rule: dto(unfinished), made: false };
  const match =
    input.action === 'reply' && rules.some((one) => one.action === 'reply' && one.match === 'all')
      ? ('from' as const)
      : ('all' as const);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(mailAutoRules)
    .values({
      id: crypto.randomUUID(),
      accountId: account.id,
      action: input.action,
      match,
      value: '',
      text: input.action === 'reply' ? FIRST_REPLY : '',
      html: null,
      to: '',
      on: true,
      onSince: now,
      replied: {},
      createdAt: now,
    })
    .returning();
  if (!row) throw new Error('Rule insert returned nothing');
  return { rule: dto(row), made: true };
}

export async function updateMailAutoRule(
  deps: AppDeps,
  userId: string,
  ruleId: string,
  patch: Partial<
    Pick<
      MailAutoRule,
      | 'accountId'
      | 'match'
      | 'value'
      | 'text'
      | 'html'
      | 'to'
      | 'on'
      | 'startsAt'
      | 'endsAt'
      | 'againDays'
    >
  >,
): Promise<MailAutoRule> {
  const row = await ownRule(deps, userId, ruleId);
  // To another of one's mailboxes – in the same workspace.
  if (patch.accountId !== undefined && patch.accountId !== row.accountId) {
    const [from, to] = await Promise.all([
      ownAccount(deps, userId, row.accountId),
      ownAccount(deps, userId, patch.accountId),
    ]);
    if (from.workspaceId !== to.workspaceId) throw notFound('Dieses Postfach gibt es nicht.');
  }
  if (
    patch.accountId !== undefined ||
    patch.match !== undefined ||
    patch.value !== undefined ||
    patch.to !== undefined
  )
    await refuseTwin(deps, {
      id: row.id,
      action: row.action,
      accountId: patch.accountId ?? row.accountId,
      match: patch.match ?? row.match,
      value: patch.value ?? row.value,
      to: patch.to ?? row.to,
    });
  const now = deps.clock.now();
  const [changed] = await deps.db
    .update(mailAutoRules)
    .set({
      ...(patch.accountId !== undefined ? { accountId: patch.accountId } : {}),
      ...(patch.match !== undefined ? { match: patch.match } : {}),
      ...(patch.value !== undefined ? { value: patch.value } : {}),
      ...(patch.text !== undefined ? { text: patch.text } : {}),
      ...(patch.html !== undefined ? { html: patch.html } : {}),
      ...(patch.to !== undefined ? { to: patch.to } : {}),
      ...(patch.on !== undefined ? { on: patch.on } : {}),
      ...(patch.startsAt !== undefined
        ? { startsAt: patch.startsAt ? new Date(patch.startsAt) : null }
        : {}),
      ...(patch.endsAt !== undefined
        ? { endsAt: patch.endsAt ? new Date(patch.endsAt) : null }
        : {}),
      ...(patch.againDays !== undefined ? { againDays: patch.againDays } : {}),
      // Switched on again: for what comes from now on; the answer new: everyone gets it once more.
      ...(patch.on && !row.on ? { onSince: now, replied: {} } : {}),
      ...((patch.text !== undefined && patch.text !== row.text) ||
      (patch.html !== undefined && patch.html !== row.html)
        ? { replied: {} }
        : {}),
    })
    .where(eq(mailAutoRules.id, row.id))
    .returning();
  return dto(changed ?? row);
}

export async function deleteMailAutoRule(deps: AppDeps, userId: string, ruleId: string) {
  const row = await ownRule(deps, userId, ruleId);
  await deps.db.delete(mailAutoRules).where(eq(mailAutoRules.id, row.id));
}

// ── Doing it ─────────────────────────────────────────────────────────────────

/** A mail just come in, as `ingestMail` read it. */
export interface AutoIncoming {
  /** Its header fields, lower case (`headerPairs`). */
  headers: ReadonlyMap<string, string>;
  messageId: string;
  references: string[];
  from: MailPerson;
  to: MailPerson[];
  cc: MailPerson[];
  subject: string;
  text: string;
  html: string | null;
  attachments: MailAttachmentRow[];
  sentAt: Date;
}

const DAY_MS = 86_400_000;
/** A mail sent this long before its rule went on: from before it, not touched. */
const BEFORE_SLACK_MS = 10 * 60_000;
/** Older than this, a mail newly read is no news (a folder read anew, a late delivery). */
const NEWS_WITHIN_MS = 2 * 86_400_000;
/** At most this many mails a mailbox sends by itself an hour – a loop between two stops there. */
const MAX_AN_HOUR = 30;
/** Our own mark on what a rule sent: never acted on again, here or in another mailbox. */
const OWN_MARK = 'x-eigen-auto';
const sentLately = new Map<string, number[]>();

/** Most fitting first: an address, a domain, words in the subject, all mails. */
const RANK: Record<MailAutoRule['match'], number> = { from: 0, domain: 1, subject: 2, all: 3 };

function fits(rule: MailAutoRuleRow, mail: AutoIncoming): boolean {
  const value = rule.value.trim().toLowerCase();
  const from = mail.from.address.toLowerCase();
  if (rule.match === 'all' || !value) return rule.match === 'all';
  if (rule.match === 'from') return from === value;
  if (rule.match === 'domain') {
    const domain = value.replace(/^@/, '');
    const own = from.split('@')[1] ?? '';
    return own === domain || own.endsWith(`.${domain}`);
  }
  return mail.subject.toLowerCase().includes(value);
}

/**
 * Mail no person wrote to the mailbox – answered by nobody (RFC 3834): another automatic answer,
 * a list or newsletter, bulk, a bounce, a no-reply sender.
 */
function machineMail(mail: AutoIncoming): boolean {
  const field = (name: string) => mail.headers.get(name)?.trim().toLowerCase() ?? '';
  const auto = field('auto-submitted');
  return (
    (!!auto && auto !== 'no') ||
    !!field('list-id') ||
    !!field('list-unsubscribe') ||
    /^(bulk|list|junk|auto_reply)$/.test(field('precedence')) ||
    !!field('x-autoreply') ||
    !!field('x-autorespond') ||
    /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)([+.-]|@)/i.test(
      mail.from.address,
    )
  );
}

function withinHour(accountId: string, now: number): boolean {
  const recent = (sentLately.get(accountId) ?? []).filter((at) => now - at < 3_600_000);
  sentLately.set(accountId, recent);
  if (recent.length >= MAX_AN_HOUR) return false;
  recent.push(now);
  return true;
}

/** An answer's HTML part as a reply's (`writtenHtml` in `mail.ts`): none for plain words. */
function answerHtml(html: string | null, signature: string | null): { html: string } | null {
  const body = html ? keptMailHtml(html) : null;
  return body === null ? null : { html: body + (signature ? markupHtml(signature) : '') };
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (one) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[one]!,
  );

const personLine = (one: MailPerson) => (one.name ? `${one.name} <${one.address}>` : one.address);

/** „WG: …“ once, as one passes a mail on by hand (`forwardSubject` on the web). */
const forwardSubject = (subject: string) =>
  /^(wg|fwd?|fw)\s*:/i.test(subject.trim()) ? subject.trim() : `WG: ${subject.trim()}`;

/** Who wrote it, when, about what, to whom – over what it said, as one passes a mail on by hand. */
function forwardHead(mail: AutoIncoming): string[] {
  const when = new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  }).format(mail.sentAt);
  return [
    '---------- Weitergeleitete Nachricht ----------',
    `Von: ${personLine(mail.from)}`,
    `Datum: ${when}`,
    `Betreff: ${mail.subject}`,
    ...(mail.to.length > 0 ? [`An: ${mail.to.map(personLine).join(', ')}`] : []),
    ...(mail.cc.length > 0 ? [`Cc: ${mail.cc.map(personLine).join(', ')}`] : []),
  ];
}

/**
 * A mail just come in to the mailbox (`ingestMail`: new, in the inbox, not spam, not on its first
 * read): its rules answer it and pass it on. A failure is logged, never thrown – the mail is in.
 */
export async function runMailAutoRules(
  deps: AppDeps,
  account: MailAccountRow,
  mail: AutoIncoming,
): Promise<void> {
  const nowDate = deps.clock.now();
  const now = nowDate.getTime();
  if (now - mail.sentAt.getTime() > NEWS_WITHIN_MS) return;
  const own = account.address.toLowerCase();
  const from = mail.from.address.toLowerCase();
  if (!from || from === own || mail.headers.has(OWN_MARK)) return;
  const rules = (
    await deps.db
      .select()
      .from(mailAutoRules)
      .where(and(eq(mailAutoRules.accountId, account.id), eq(mailAutoRules.on, true)))
      .orderBy(asc(mailAutoRules.createdAt))
  ).filter(
    (rule) =>
      (!rule.startsAt || rule.startsAt.getTime() <= now) &&
      (!rule.endsAt || rule.endsAt.getTime() >= now) &&
      mail.sentAt.getTime() >= rule.onSince.getTime() - BEFORE_SLACK_MS &&
      fits(rule, mail),
  );
  if (rules.length === 0) return;
  const servers = mailServersOf(deps);
  const send = async (what: string, out: Parameters<typeof servers.send>[1]) => {
    if (!withinHour(account.id, now)) {
      deps.log.warn('Mail: a rule sent too much this hour – held', { accountId: account.id });
      return false;
    }
    try {
      await servers.send(await loginFor(deps, account), out);
      return true;
    } catch (error) {
      if (!(error instanceof MailSignInNeeded))
        deps.log.warn(`Mail: a rule's ${what} could not go`, { accountId: account.id, error });
      return false;
    }
  };

  const answer = machineMail(mail)
    ? undefined
    : rules
        .filter((rule) => rule.action === 'reply' && rule.text.trim())
        .toSorted((a, b) => RANK[a.match] - RANK[b.match])[0];
  if (answer) {
    const hash = emailHash(from);
    const last = answer.replied[hash];
    // The same sender again only after the rule's days (`againDays`); 0: once.
    const againMs = answer.againDays * DAY_MS;
    const answered = (at: string) => !againMs || now - new Date(at).getTime() < againMs;
    if (!last || !answered(last)) {
      const subject = bareSubject(mail.subject);
      const went = await send('answer', {
        to: [mail.from.address],
        cc: [],
        subject: subject ? `Automatische Antwort: ${subject}` : 'Automatische Antwort',
        text: withSignature(answer.text, account.signature),
        // As written with fonts and colours (cleaned as any mail's HTML), the signature under it.
        ...(answerHtml(answer.html, account.signature) ?? {}),
        inReplyTo: mail.messageId,
        references: [...mail.references, mail.messageId],
        headers: {
          'Auto-Submitted': 'auto-replied',
          'X-Auto-Response-Suppress': 'All',
          'X-Eigen-Auto': 'reply',
        },
      });
      if (went) {
        // Those answered long ago go – the list stays short (answered once: all stay).
        const kept = Object.fromEntries(
          Object.entries(answer.replied).filter(([, at]) => answered(at)),
        );
        await deps.db
          .update(mailAutoRules)
          .set({ replied: { ...kept, [hash]: nowDate.toISOString() } })
          .where(eq(mailAutoRules.id, answer.id));
      }
    }
  }

  const targets = new Set(
    rules
      .filter((rule) => rule.action === 'forward')
      .map((rule) => rule.to.trim().toLowerCase())
      .filter((to) => to && to !== own && to !== from),
  );
  if (targets.size === 0) return;
  const head = forwardHead(mail);
  const attachments = [];
  for (const one of mail.attachments) {
    const content = await deps.storage.get(one.key);
    if (content) attachments.push({ name: one.name, type: one.type, content });
  }
  for (const to of targets)
    await send('forward', {
      to: [to],
      cc: [],
      subject: forwardSubject(mail.subject),
      text: `${head.join('\n')}\n\n${mail.text}`,
      ...(mail.html ? { html: `<p>${head.map(escapeHtml).join('<br>')}</p>${mail.html}` } : {}),
      inReplyTo: null,
      references: [],
      attachments,
      // Answered, it goes to who wrote it.
      replyTo: mail.from.address,
      headers: { 'X-Eigen-Auto': 'forward' },
    });
}
