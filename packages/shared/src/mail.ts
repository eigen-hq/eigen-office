import { z } from 'zod';
import { cloudNameSchema } from './cloud';

/*
 * Mail in Sender: a person's mailboxes (IMAP to read, SMTP to send, any provider) in a workspace.
 * What a colleague of the workspace mails them – signed by their domain – lands in their direct
 * conversation in Sender; everything else is a mail conversation beside the chats, with what the
 * AI makes of it (what it is about, which files belong to it, where its attachments could go).
 */

/**
 * `signin`: not to be signed in to now – the cell's mailbox while its person is signed out, or one
 * of Microsoft or Google (their sign-in is gone; `error` says so).
 */
export const MAIL_ACCOUNT_STATES = ['new', 'ok', 'error', 'signin'] as const;
export type MailAccountState = (typeof MAIL_ACCOUNT_STATES)[number];

/**
 * Who a mailbox signed in through instead of a password (OAuth) – gone: such mailboxes are kept
 * with their mails, never read again. Other services' accounts come through the platform.
 */
export const MAIL_OAUTH_PROVIDERS = ['microsoft', 'google'] as const;
export type MailOAuthProvider = (typeof MAIL_OAUTH_PROVIDERS)[number];
export const MAIL_OAUTH_LABELS: Record<MailOAuthProvider, string> = {
  microsoft: 'Microsoft',
  google: 'Google',
};
/**
 * How a mailbox signs in: its password, or – on eigen-platform – `cell`: the person's own mailbox
 * on the cell's mail server, set up by itself and signed in with their sign-in to Eigen Office.
 * `microsoft` / `google`: signed in through them before that was gone (`MAIL_OAUTH_PROVIDERS`).
 */
export type MailSignIn = 'password' | MailOAuthProvider | 'cell';

/**
 * A mailbox's picture over its page's head (its name, its path, its buttons): its link, and
 * whether it is dark where the head shows it – the head's words and buttons then light, else dark
 * (`null`: not measured, the page's own).
 */
export interface MailboxCover {
  url: string;
  dark: boolean | null;
  /**
   * One of the app's own banners (`apps/web/public/covers/<preset>-hell|-dunkel.webp`) instead of
   * an upload: the head shows its light or its dark picture with the theme (`url`: the light one).
   */
  preset?: string | null;
}

/** `GET /workspaces/:id/mail/covers`: one's mailboxes' pictures by the mailbox's id. */
export type MailboxCovers = Record<string, MailboxCover>;

/** A mailbox as its owner sees it – never its password. */
export interface MailAccount {
  id: string;
  address: string;
  /** The name mails go out under. */
  name: string;
  /** What its person called it („Arbeit“) – `null`: its default name (`mailboxLabels`). */
  label: string | null;
  /** What stands under every mail it sends (`withSignature`) – `null`: none. */
  signature: string | null;
  /** Which of one's signatures that is (`MailSignature`) – `null`: none, or one from before. */
  signatureId: string | null;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  signIn: MailSignIn;
  state: MailAccountState;
  error: string | null;
  lastSyncAt: string | null;
  /** Whether the workspace's AI reads its new mails by itself. */
  aiReads: boolean;
  /** Its folders in the order they show (`mailFolderList`): Posteingang first. */
  folders: MailFolder[];
  /**
   * Its calendars stand in the calendar too (on unless removed in „Kalender › Konten“) – each of
   * an account's uses comes and goes apart (`LinkedMailAccount`).
   */
  calendars: boolean;
}

/**
 * One's account at a mail provider as „Konto“ lists it (`GET /me/mail-accounts`): what it is
 * linked for in a workspace – its mail in Post, its calendars in the calendar. Each use is added
 * and removed apart; the account goes once neither is left. Signing in is the login's
 * (`LoginIdentity`), matched by address.
 */
export interface LinkedMailAccount {
  accountId: string;
  workspaceId: string;
  workspaceName: string;
  address: string;
  label: string | null;
  signIn: MailSignIn;
  /** A mailbox in Post. */
  mail: boolean;
  /** Its calendars in the calendar. */
  calendars: boolean;
  /** The provider ended its sign-in: „Neu anmelden“ where it is managed. */
  signedOut: boolean;
}

/**
 * The folders Slider names itself, in the order they show. Drafts are not read: an unsent draft
 * would join its conversation as if sent, and each autosave would be a mail of its own.
 */
export const MAIL_FOLDER_ROLES = ['inbox', 'later', 'archive', 'sent', 'spam', 'trash'] as const;
export type MailFolderRole = (typeof MAIL_FOLDER_ROLES)[number];
export const MAIL_FOLDER_NAMES: Record<MailFolderRole, string> = {
  inbox: 'Posteingang',
  later: 'Später',
  sent: 'Gesendet',
  archive: 'Archiv',
  spam: 'Spam',
  trash: 'Papierkorb',
};

/**
 * A folder of a mailbox: `key` is a special folder's role (`inbox`, `sent` …), else the folder's
 * path on the server; `name` as it shows („Kunden / Acme“ for a folder inside another).
 */
export interface MailFolder {
  key: string;
  name: string;
  role: MailFolderRole | null;
}

/**
 * A mailbox's folders as they show: Posteingang, Später, Gesendet and Spam always (Slider's own
 * sent mails, what the AI calls spam and what one put off lie there even without such a folder on
 * the server – „Später“ is made there as the first mail goes in), the other special ones where the
 * server has them, then its own folders by name.
 */
export function mailFolderList(kept: readonly MailFolder[]): MailFolder[] {
  const roles = MAIL_FOLDER_ROLES.flatMap((role): MailFolder[] =>
    kept.some((one) => one.role === role) ||
    role === 'inbox' ||
    role === 'later' ||
    role === 'sent' ||
    role === 'spam'
      ? [{ key: role, name: MAIL_FOLDER_NAMES[role], role }]
      : [],
  );
  const own = kept
    .filter((one) => !one.role)
    .toSorted((one, other) => one.name.localeCompare(other.name, 'de'));
  return [...roles, ...own.map(({ key, name }) => ({ key, name, role: null }))];
}

/**
 * „Postausgang“: no folder on the server – the mails written here not yet gone (still to be taken
 * back, or refused). Shown beside the special folders while it holds any; they stand nowhere else
 * meanwhile (not in Posteingang, not in Gesendet). Its key no server path starts with.
 */
export const MAIL_OUTBOX = ':postausgang';

/**
 * Every mailbox at once – Post's „Alle“ (`?postfach=alle`), its „Übersicht“ (`mailbox` of the
 * triage: mail alone, no chats). Never an account's id; the mail list's API leaves `account` out.
 */
export const ALL_MAILBOXES = 'alle';

/** „Alle“'s folders: the special ones any of the mailboxes has – one's own stay in their mailbox. */
export const allMailboxFolders = (accounts: readonly Pick<MailAccount, 'folders'>[]) =>
  mailFolderList(accounts.flatMap((account) => account.folders.filter((one) => one.role)));

/** A mailbox's own name, at most this long – trimmed; empty: back to its default. */
export const MAX_MAILBOX_LABEL = 60;
export const mailboxLabelSchema = z
  .string()
  .trim()
  .max(MAX_MAILBOX_LABEL, `Höchstens ${MAX_MAILBOX_LABEL} Zeichen.`);

/**
 * A mailbox's default name: who it signs in through („Google“, „Microsoft“), else its provider
 * („GMX“, „iCloud“), else its domain.
 */
export function mailboxDefaultLabel(
  account: Pick<MailAccount, 'address'> & { signIn?: MailSignIn },
): string {
  const provider = mailProviderOf(account.address);
  return account.signIn === 'google'
    ? 'Google'
    : account.signIn === 'microsoft'
      ? 'Microsoft'
      : (provider?.name ?? account.address.split('@')[1] ?? account.address);
}

/**
 * What a mailbox is called among one's others: the name its person gave it, else its default
 * (`mailboxDefaultLabel`) – two of the same default by their addresses.
 */
export function mailboxLabels(
  accounts: readonly Pick<MailAccount, 'id' | 'address' | 'signIn' | 'label'>[],
): Map<string, string> {
  const named = accounts.map((account) => ({
    id: account.id,
    address: account.address,
    label: account.label,
    by: mailboxDefaultLabel(account),
  }));
  return new Map(
    named.map((one) => [
      one.id,
      one.label ||
        (named.filter((other) => !other.label && other.by === one.by).length > 1
          ? one.address
          : one.by),
    ]),
  );
}

export interface MailPerson {
  address: string;
  name: string;
  /** The workspace's person with that address – set on a conversation's `people` only. */
  userId?: string | null;
  /**
   * A mail here from this address was vouched for by its domain (`MailAuth` `pass`) – on a
   * conversation's `people` only; only then does its firm's logo stand for it.
   */
  vouched?: boolean;
}

export interface MailAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
}

/**
 * How the sender's domain vouched for a mail (the receiving server's `Authentication-Results`):
 * `pass` – DMARC, or DKIM of the sender's own domain; `fail` – it said no; `none` – nothing said.
 */
export type MailAuth = 'pass' | 'fail' | 'none';

export interface MailMessage {
  id: string;
  from: MailPerson;
  to: MailPerson[];
  cc: MailPerson[];
  subject: string;
  text: string;
  sentAt: string;
  /** Written here (a reply), not received. */
  outgoing: boolean;
  /** One's own: its reminder waiting („Erinnern, wenn keine Antwort kommt“), until then. */
  remindAt?: string;
  auth: MailAuth;
  attachments: MailAttachment[];
  /**
   * It has an HTML part: shown as the mail looks, a page of its own in a sandboxed frame
   * (`GET /mail/threads/:id/messages/:messageId/html`, `?bilder=1` with pictures from outside).
   */
  html?: boolean;
  /**
   * The first line of its signature as its HTML marks it (Gmail, Outlook, Apple Mail …) – where
   * the chat view folds it away (`@eigen/mail-parts`).
   */
  signatureLine?: string;
  /** Its blind copies – only on a mail written here. */
  bcc?: MailPerson[];
  /** Written here and not out yet (`MailOutbox`); none once sent. */
  outbox?: MailOutbox;
  /** What kind of mail it is (`MailThreadSummary.label`) – received ones only. */
  label?: string | null;
  /** `label` is the one its person gave the sender, not the rules'. */
  labelSet?: boolean;
}

/**
 * A mail in the outbox: `queued` goes out at `at` and can be taken back until then; `sending`
 * goes out right now; `failed` did not go (`error` says why) – sent again or taken back.
 */
export interface MailOutbox {
  state: 'queued' | 'sending' | 'failed';
  at: string;
  error: string | null;
}

/** How long a mail waits in the outbox before it really goes – the longest one may set. */
export const MAX_MAIL_DELAY_SECONDS = 3600;

/** One file put on a mail at most, and all of a mail's together – as mail servers take them. */
export const MAX_MAIL_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_MAIL_ATTACHED_BYTES = 25 * 1024 * 1024;
export const MAX_MAIL_UPLOADS = 20;

/** A file put on a mail being written (`POST /mail/accounts/:id/uploads`), until it goes. */
export const mailUploadSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().max(300),
  type: z.string().max(200),
  size: z.number().int().min(0),
});
export type MailUpload = z.infer<typeof mailUploadSchema>;
const mailUploadIds = z.array(z.string().min(1).max(200)).max(MAX_MAIL_UPLOADS).default([]);

/**
 * „Aktualisieren“ (Einstellungen › Mail): how often one's mailboxes are read from their servers,
 * in minutes – 1 the clock's round (the default), 0 only when asked (the button over the list).
 */
export const MAIL_SYNC_MINUTES = [1, 5, 15, 60, 0] as const;
export type MailSyncMinutes = (typeof MAIL_SYNC_MINUTES)[number];
export const mailSyncSchema = z.object({
  minutes: z
    .number()
    .int()
    .refine((value) => (MAIL_SYNC_MINUTES as readonly number[]).includes(value)),
});
export interface MailSync {
  minutes: MailSyncMinutes;
}

/** A mail conversation in the side bar, beside the chats. */
/**
 * Who a rule set from a conversation is about (`addMailRule`): the sender of its latest mail that
 * came in, and the firm's domain a rule may take – `null` for a mail provider's or one's own.
 */
export interface MailRuleSender {
  address: string;
  domain: string | null;
}

/** How many of a conversation's files its row in Post's list shows (the rest a „+N“). */
export const MAIL_LISTED_FILES = 3;

export interface MailThreadSummary {
  /** The conversation's id – a row per mail (`messageId`) keeps it, for opening and its actions. */
  id: string;
  /** Listed a row per mail (`?rows=mail`): which mail of the conversation this row is. */
  messageId?: string;
  accountId: string;
  subject: string;
  /** Who it is with – the other side of its latest mail. */
  person: MailPerson;
  /** Everyone on it but the mailbox itself, colleagues with their `userId`. */
  people: MailPerson[];
  /** Its latest words, short. */
  snippet: string;
  unread: number;
  spam: boolean;
  /** Who said spam (or, with `spam` false and `ai`, that the provider's spam was none). */
  spamBy: MailSpamBy | null;
  /** Why the instance's filter moved it (`spamBy` filter): Rspamd's strongest symbols. */
  spamSymbols?: string[] | null;
  /** `null`: nobody wrote in (only one's own mails) – no rule from here. */
  ruleSender?: MailRuleSender | null;
  /**
   * What kind of mail its latest received one is (`@eigen/mail-labels`: news, promotion,
   * notification, invoice, calendar, social, person) – `null`: not sure, or only one's own.
   */
  label?: string | null;
  /** `label` is the one its person gave the sender („Label“ in the row's menu), not the rules'. */
  labelSet?: boolean;
  /** A row per mail: one's own, written here – no label, nobody's to give one. */
  outgoing?: boolean;
  /** One's own mail's further addressees in „An“ beside `person` („An Tom Becker +1“). */
  moreTo?: number;
  /** How many files its mails carry (inline pictures not). */
  attachments?: number;
  /** The first of them (`MAIL_LISTED_FILES`), the newest mail's first: what each is. */
  files?: { id: string; name: string; type: string }[];
  updatedAt: string;
  /** A row per mail in „Später“: when it comes back to the Posteingang. */
  snoozedUntil?: string;
  /** Back from „Später“ (sorted by when it came back, `updatedAt`): when it was sent, as shown. */
  sentAt?: string;
  /**
   * One's own mail, no answer by its reminder („Erinnern, wenn keine Antwort kommt“): in the
   * Posteingang until done. Its reminder still set: `snoozedUntil`, listed in „Später“.
   */
  reminded?: boolean;
  /** When its person pinned it („Anpinnen“, `senderPinSchema`): atop its list, the latest first. */
  pinnedAt?: string | null;
  /** A row per mail: when its conversation as a whole was pinned („Verlauf anpinnen“). */
  threadPinnedAt?: string | null;
}

/**
 * Who put a conversation where it is: `server` – the provider's spam folder; `filter` – the
 * instance's spam filter; `ai` – the AI (spam, or out of the provider's spam back to the inbox);
 * `rule` – its person's rule for the sender (`MailRule`); `person` – its person by hand. `null`: no
 * one, it lies where it arrived.
 */
export const MAIL_SPAM_BY = ['server', 'filter', 'ai', 'rule', 'person'] as const;
export type MailSpamBy = (typeof MAIL_SPAM_BY)[number];

export const MAIL_VERDICTS = ['ok', 'spam', 'phishing'] as const;
export type MailVerdict = (typeof MAIL_VERDICTS)[number];

/** A file or presentation the AI found belonging to a mail conversation. */
export interface MailContextDocument {
  kind: 'file' | 'deck';
  id: string;
  name: string;
  /** Where it lies („Marketing / Messe“), or the presentation's folder. */
  place: string;
  why: string;
}

/** A page outside worth a look, named for what it is („Website acme.com“). */
export interface MailContextLink {
  label: string;
  url: string;
}

/** Where the AI would put an attachment: a folder of Cloud (an area's root when `parentId` null). */
export interface MailContextFiling {
  attachmentId: string;
  areaId: string | null;
  parentId: string | null;
  place: string;
  why: string;
  /**
   * Nothing there fits yet: a folder of this name, made on „Ablegen“ in the place above (or the
   * one of that name there by then). Absent/`null`: into the place itself.
   */
  newFolder?: string | null;
  /** Put there already – its file in Cloud. */
  nodeId: string | null;
}

/** A meeting or appointment the mails fix, to be put into one's calendar with a click. */
export interface MailContextEvent {
  title: string;
  location: string;
  allDay: boolean;
  /** As a calendar event's: all-day `YYYY-MM-DD` (`end` exclusive), else ISO instants. */
  start: string;
  end: string;
  /** Put into the calendar already – that event. */
  eventId: string | null;
}

/** What the AI makes of a mail conversation, shown to its right. */
export interface MailContext {
  /** What it is about, 1–3 sentences. */
  summary: string;
  /** What kind of mail („Anfrage“, „Rechnung“, „Newsletter“ …). */
  kind: string;
  verdict: MailVerdict;
  /** Why it looks like spam or phishing; `null` when it does not. */
  warning: string | null;
  /** What the person should do, if anything. */
  todo: string | null;
  /**
   * Where the to-do is done – a link from the latest mail itself (the report to open), only from a
   * sender its domain vouched for and never on spam; absent on older looks.
   */
  todoLink?: MailContextLink | null;
  /**
   * Whether background helps here (a request, an offer, a customer, a meeting) – no for
   * newsletters, notifications, receipts. Only then the side column shows.
   */
  needsInfo: boolean;
  /** What to know about the sender and the matter, a few words each (from the web, where it searches). */
  facts: string[];
  /** Pages found on the web, each named for what it is. */
  links: MailContextLink[];
  documents: MailContextDocument[];
  filing: MailContextFiling[];
  /** A meeting the mails fix („Termin anlegen“) – never on spam; absent on older looks. */
  event?: MailContextEvent | null;
}

export type MailContextState = 'none' | 'working' | 'done' | 'failed';

export interface MailThread {
  id: string;
  account: { id: string; address: string };
  subject: string;
  /** Pinned atop the list by the one asking (`GET /mail/threads/:id`), as its row. */
  pinnedAt?: string | null;
  /** The workspace has an AI to write a reply (`POST /mail/threads/:id/draft`). */
  ai?: boolean;
  /** Everyone on it but the mailbox itself, colleagues with their `userId`. */
  people: MailPerson[];
  spam: boolean;
  spamBy: MailSpamBy | null;
  spamSymbols?: string[] | null;
  ruleSender?: MailRuleSender | null;
  messages: MailMessage[];
  context: MailContext | null;
  contextState: MailContextState;
}

/** Someone from outside on a mail conversation, as their mails name them. */
export interface MailPartyPerson {
  name: string;
  address: string;
}

/**
 * Who is on a conversation from outside: a firm by its domain (`acme.com`, its site at `url`),
 * with its people and the pages their signatures name – or one person at a mail provider's
 * address (`domain` null) – or a firm the mails only write about (no `people`, named by the AI).
 * `name`: the firm as the AI read it („Acme GmbH“), else its domain.
 */
export interface MailParty {
  name: string;
  domain: string | null;
  url: string | null;
  /**
   * Its firm's logo may stand for it (`/mail/logos/:domain`): a mail from it that its domain
   * vouched for, one the person wrote to it, or a firm written about whose site fits its name.
   */
  logo: boolean;
  people: MailPartyPerson[];
  links: MailContextLink[];
}

/** What the AI wrote about a conversation in the panel – kept for a while per latest mail. */
export interface MailSummary {
  /** 3–6 short bullets. */
  bullets: string[];
  /**
   * Firms from outside it names, with the domain of their site (as the mails give it or the AI
   * knows it) only where it is https, a firm's own and carries the name (`firmSite`).
   */
  organisations: { name: string; domain: string | null }[];
}

/**
 * The bullets beside a conversation: `ready`; `ask` – not made yet (made when the panel opens
 * where the mailbox lets the AI read, else on a click); `skip` – one short mail, or spam;
 * `off` – the workspace has no AI.
 */
export type MailSummaryState =
  | { state: 'ready'; bullets: string[] }
  | { state: 'ask'; auto: boolean }
  | { state: 'skip' }
  | { state: 'off' };

/**
 * The AI panel beside a mail conversation (`GET /mail/threads/:id/insights`): who is on it, the
 * workspace's files that fit, where its attachments could go – worked out on each request – and
 * the AI's bullets (`POST …/insights/summary` makes them).
 */
/** „Abbestellen“, many at once (`POST /workspaces/:id/mail/unsubscribe`). */
export const mailUnsubscribeSchema = z.object({
  threadIds: z.array(z.string().min(1).max(100)).min(1).max(200),
});

/**
 * How leaving one list went: `done` – one click (RFC 8058) or the mail to its address went;
 * `link` – only its page does it (`url`, opened by the person); `none` – nothing found.
 */
export interface MailUnsubscribed {
  threadId: string;
  result: 'done' | 'link' | 'none';
  url: string | null;
}

export interface MailInsights {
  /** The latest mail's id: the version the bullets are for. */
  version: string;
  summary: MailSummaryState;
  parties: MailParty[];
  documents: MailContextDocument[];
  filing: MailContextFiling[];
  /**
   * Where the latest mail from outside is unsubscribed from – a newsletter's own link to it, so it
   * need not be looked for in the mail. `null`: none, or spam / a mail the AI warned of.
   */
  unsubscribe: string | null;
}

/**
 * How a mail conversation shows: colleagues only – as a group chat (a colleague's mail alone goes
 * into the direct chat with them); anyone from outside on it, with colleagues or not – as mail.
 */
export const mailThreadKind = (people: readonly MailPerson[]): 'group' | 'mail' =>
  people.length > 0 && people.every((person) => person.userId) ? 'group' : 'mail';

/** What a person of a mail is called: their name, else their address. */
export const mailName = (person: Pick<MailPerson, 'name' | 'address'>) =>
  person.name.trim() || person.address;

/** A group-like mail conversation's name: its subject, else who is on it, by first name. */
export const mailGroupName = (thread: Pick<MailThreadSummary, 'people' | 'subject'>) =>
  thread.subject || thread.people.map((each) => mailName(each).split(/\s+/)[0]).join(', ');

export const MAX_MAIL_TEXT = 100_000;
/**
 * A mail's words as written with fonts, colours and places (the mail field's HTML): its styles
 * make it longer than its `text`.
 */
export const MAX_WRITTEN_MAIL_HTML = 1_000_000;
/** A mail's words with fonts, colours and places (`html` of a send, a reply, a draft). */
export const writtenMailHtml = z.string().max(MAX_WRITTEN_MAIL_HTML);
export const MAX_MAIL_SIGNATURE = 2000;

/**
 * A mail's words as they go out: its mailbox's signature under them after a blank line – added
 * on sending, so what is typed (and kept as a draft) never holds it.
 */
export function withSignature(text: string, signature: string | null | undefined): string {
  return signature ? `${text.trimEnd()}\n\n${signature}` : text;
}

/** The words as typed again – a mail taken back from the outbox goes into the form without it. */
export function withoutSignature(text: string, signature: string | null | undefined): string {
  const tail = signature ? `\n\n${signature}` : '';
  return tail && text.endsWith(tail) ? text.slice(0, -tail.length) : text;
}

const host = z
  .string()
  .trim()
  .min(1, 'Gib den Server an.')
  .max(253)
  .regex(/^[a-z0-9.-]+$/i, 'Das ist kein Servername.');
const port = z.coerce.number().int().min(1).max(65535);

const mailAccountFields = {
  address: z.string().trim().email('Das ist keine E-Mail-Adresse.').max(320),
  name: z.string().trim().max(200),
  imapHost: host,
  imapPort: port,
  imapSecure: z.boolean(),
  smtpHost: host,
  smtpPort: port,
  smtpSecure: z.boolean(),
  username: z.string().trim().min(1, 'Gib den Benutzernamen an.').max(320),
  password: z.string().min(1, 'Gib das Passwort an.').max(1000),
  /** Absent: on (a new mailbox), unchanged (a change). */
  aiReads: z.boolean().optional(),
  /** Its own name; empty: its default. Absent: unchanged. */
  label: mailboxLabelSchema.optional(),
  /** What stands under every mail it sends; empty: none. Absent: unchanged. */
  signature: z.string().trim().max(MAX_MAIL_SIGNATURE).optional(),
  /**
   * Its signature among one's own (`MailSignature`) – its words go under its mails; `null`:
   * none. Absent: unchanged.
   */
  signatureId: z.string().max(100).nullable().optional(),
};

/**
 * One of a person's mail signatures (Einstellungen › Signaturen, the user, 2026-12-20): as many
 * as they like; a mailbox takes one as its own (`MailAccount.signatureId`).
 */
export interface MailSignature {
  id: string;
  name: string;
  text: string;
  /** The mailboxes whose own it is. */
  mailboxes: string[];
}

export const MAX_MAIL_SIGNATURE_NAME = 80;
export const mailSignatureInputSchema = z.object({
  name: z.string().trim().min(1, 'Gib der Signatur einen Namen.').max(MAX_MAIL_SIGNATURE_NAME),
  text: z.string().trim().max(MAX_MAIL_SIGNATURE),
});
export const mailSignaturePatchSchema = mailSignatureInputSchema.partial();

/**
 * What a mailbox does by itself with a mail that comes in (Einstellungen › Automatisch, the user,
 * 2026-12-21): answer it or pass it on.
 */
export type MailAutoAction = 'reply' | 'forward';
/** Which mails: all, from one address, from a domain, or with words in the subject. */
export type MailAutoMatch = 'all' | 'from' | 'domain' | 'subject';
export const MAIL_AUTO_MATCHES: readonly MailAutoMatch[] = ['all', 'from', 'domain', 'subject'];

/**
 * One of a mailbox's rules. Of the answers, one per mail – the most fitting (`from` before
 * `domain` before `subject` before `all`, the older first); every fitting forward goes.
 */
export interface MailAutoRule {
  id: string;
  /** The mailbox it is of. */
  accountId: string;
  action: MailAutoAction;
  match: MailAutoMatch;
  /** The address, the domain or the words – empty with `all`. */
  value: string;
  /** An answer's words. */
  text: string;
  /**
   * An answer's words with fonts, colours and places, as a reply's field writes them (`html` of a
   * send); `null`: the plain words alone.
   */
  html: string | null;
  /** Where a forward goes. */
  to: string;
  /** Off: kept, does nothing. */
  on: boolean;
  /** Only from or until then (ISO): an absence. */
  startsAt: string | null;
  endsAt: string | null;
  /**
   * An answer: the same sender gets it again only after this many days (one of
   * `MAIL_AUTO_AGAIN_DAYS`); 0 – once, until the rule is switched on anew or its words change.
   */
  againDays: number;
  createdAt: string;
}

/** How soon the same sender is answered again (the user, 2026-12-21): once, a day, four (Gmail's), a week. */
export const MAIL_AUTO_AGAIN_DAYS = [0, 1, 4, 7] as const;
export const DEFAULT_MAIL_AUTO_AGAIN_DAYS = 4;

export const MAX_MAIL_AUTO_TEXT = 5000;
export const MAX_MAIL_AUTO_VALUE = 200;
export const mailAutoRuleInputSchema = z.object({
  accountId: z.string().min(1).max(100),
  action: z.enum(['reply', 'forward']),
});
export const mailAutoRulePatchSchema = z
  .object({
    /** Another of one's mailboxes in the workspace. */
    accountId: z.string().min(1).max(100),
    match: z.enum(['all', 'from', 'domain', 'subject']),
    value: z.string().trim().max(MAX_MAIL_AUTO_VALUE),
    text: z.string().trim().max(MAX_MAIL_AUTO_TEXT),
    html: writtenMailHtml.nullable(),
    to: z.union([
      z.literal(''),
      z.string().trim().toLowerCase().email('Das ist keine E-Mail-Adresse.').max(320),
    ]),
    on: z.boolean(),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    againDays: z.number().int().min(0).max(365),
  })
  .partial();

/**
 * What makes two rules of a mailbox do the same (the user, 2026-12-21): an answer for the same
 * mails, a forward of the same mails to the same address. `null`: not filled in yet (an address,
 * domain or words still empty; a forward without its address) – the same as nothing.
 */
export function mailAutoRuleKey(
  rule: Pick<MailAutoRule, 'action' | 'match' | 'value' | 'to'>,
): string | null {
  const value = rule.value.trim().toLowerCase().replace(/^@/, '');
  if (rule.match !== 'all' && !value) return null;
  const to = rule.to.trim().toLowerCase();
  if (rule.action === 'forward' && !to) return null;
  return [rule.action, rule.match, rule.match === 'all' ? '' : value, to].join('\n');
}

/**
 * The older rule of the same mailbox doing what this one does: it covers this one, which then does
 * nothing (a blocker over its form says so). `rules`: the mailbox's, the older first.
 */
export function mailAutoRuleCoveredBy<
  T extends Pick<MailAutoRule, 'id' | 'accountId' | 'action' | 'match' | 'value' | 'to'>,
>(rule: T, rules: readonly T[]): T | null {
  const key = mailAutoRuleKey(rule);
  if (key === null) return null;
  const first = rules.find(
    (one) => one.accountId === rule.accountId && mailAutoRuleKey(one) === key,
  );
  return first && first.id !== rule.id ? first : null;
}

/** How a rule names the mails it is for, in a row and over its form. */
export function mailAutoMatchLine(rule: Pick<MailAutoRule, 'match' | 'value'>): string {
  const value = rule.value.trim();
  if (rule.match === 'all' || !value) return 'Alle Mails';
  if (rule.match === 'from') return `Von ${value}`;
  if (rule.match === 'domain') return `Von @${value.replace(/^@/, '')}`;
  return `Betreff enthält „${value}“`;
}

/**
 * One of a person's own contacts – someone outside the workspace kept by their address (the
 * user, 2026-12-20: „Als Kontakt speichern“ on a person of a mail). Each person keeps their own.
 */
export interface MailContact {
  id: string;
  name: string;
  address: string;
  company: string;
  phone: string;
  note: string;
}

export const MAX_MAIL_CONTACT_FIELD = 200;
export const MAX_MAIL_CONTACT_NOTE = 4000;
export const mailContactInputSchema = z.object({
  name: z.string().trim().max(MAX_MAIL_CONTACT_FIELD),
  address: z.string().trim().toLowerCase().email('Das ist keine E-Mail-Adresse.').max(320),
  company: z.string().trim().max(MAX_MAIL_CONTACT_FIELD).default(''),
  phone: z.string().trim().max(MAX_MAIL_CONTACT_FIELD).default(''),
  note: z.string().trim().max(MAX_MAIL_CONTACT_NOTE).default(''),
});
export const mailContactPatchSchema = z.object({
  name: z.string().trim().max(MAX_MAIL_CONTACT_FIELD).optional(),
  address: z
    .string()
    .trim()
    .toLowerCase()
    .email('Das ist keine E-Mail-Adresse.')
    .max(320)
    .optional(),
  company: z.string().trim().max(MAX_MAIL_CONTACT_FIELD).optional(),
  phone: z.string().trim().max(MAX_MAIL_CONTACT_FIELD).optional(),
  note: z.string().trim().max(MAX_MAIL_CONTACT_NOTE).optional(),
});

export const mailAccountInputSchema = z.object({
  ...mailAccountFields,
  name: mailAccountFields.name.default(''),
  imapPort: port.default(993),
  imapSecure: z.boolean().default(true),
  smtpPort: port.default(465),
  smtpSecure: z.boolean().default(true),
});
export type MailAccountInput = z.infer<typeof mailAccountInputSchema>;

/**
 * A change: only what is sent – no defaults (zod 4 fills a default in even where the field is
 * optional, so a rename set the name empty and the ports back to 993/465). The password only
 * when it changes.
 */
export const mailAccountPatchSchema = z.object(mailAccountFields).partial();

// An address has no space or line break in it (`email`): none can carry a header along.
const mailAddress = z.string().trim().max(320).email('Das ist keine E-Mail-Adresse.');
const mailAddresses = z.array(mailAddress).max(50);
/** Seconds in the outbox before it goes – taken back meanwhile, it never does. */
const mailDelay = z.number().int().min(0).max(MAX_MAIL_DELAY_SECONDS).default(0);

/** The AI's reply into the field: the person's notes there say what it is to say. */
export const mailDraftSchema = z.object({ notes: z.string().max(MAX_MAIL_TEXT).default('') });
export interface MailDraft {
  text: string;
}

export const mailReplySchema = z.object({
  text: z.string().trim().min(1, 'Schreib etwas.').max(MAX_MAIL_TEXT),
  /** To everyone on the last mail, not only its sender. */
  all: z.boolean().default(false),
  /**
   * Whom it goes to, as one set them – given, in place of who `all` would pick (at least one in
   * `to`).
   */
  to: mailAddresses.min(1, 'Gib an, an wen sie geht.').optional(),
  cc: mailAddresses.optional(),
  bcc: mailAddresses.optional(),
  /** Files put on it (`MailUpload`): its attachments. */
  uploads: mailUploadIds,
  delay: mailDelay,
  /**
   * The mail of the conversation it answers (its id): its subject and its place in the thread –
   * none, the latest that came in.
   */
  answers: z.string().uuid().optional(),
  /** Under it: one of one's signatures (`MailSignature`); `null`, none; not given, the mailbox's. */
  signatureId: z.string().max(100).nullable().optional(),
  /** Its words written with marks (`markup`): it goes out with an HTML part made of them. */
  rich: z.boolean().default(false),
  /**
   * Its words as written with fonts, colours and places: its HTML part, cleaned (in place of one
   * made of `text`, which goes as its plain part).
   */
  html: writtenMailHtml.optional(),
  /** Its subject as one typed it; none, the conversation's with „Re:“. */
  subject: z
    .string()
    .trim()
    .max(500)
    .refine((subject) => !CONTROL.test(subject), 'Der Betreff hat nur eine Zeile.')
    .optional(),
});

/** A line break or other control sign: in a header it would start a header of its own. */
// eslint-disable-next-line no-control-regex -- control characters are what it refuses
const CONTROL = /[\u0000-\u001f\u007f]/;

export const mailSendSchema = z.object({
  accountId: z.string().min(1).max(200),
  to: mailAddresses.min(1, 'Gib an, an wen sie geht.'),
  cc: mailAddresses.default([]),
  bcc: mailAddresses.default([]),
  /** Passed on: that mail's attachments go along (its words are in `text` already). */
  forward: z.object({ threadId: z.string().min(1), messageId: z.string().min(1) }).optional(),
  uploads: mailUploadIds,
  delay: mailDelay,
  subject: z
    .string()
    .trim()
    .max(500)
    .refine((subject) => !CONTROL.test(subject), 'Der Betreff hat nur eine Zeile.')
    .default(''),
  text: z.string().trim().min(1, 'Schreib etwas.').max(MAX_MAIL_TEXT),
  /** Its words written with marks (`markup`): it goes out with an HTML part made of them. */
  rich: z.boolean().default(false),
  /** As `mailReplySchema`'s: its HTML part as written, `text` its plain one. */
  html: writtenMailHtml.optional(),
  /** Under it: one of one's signatures (`MailSignature`); `null`, none; not given, the mailbox's. */
  signatureId: z.string().max(100).nullable().optional(),
});

/** Puts an attachment into Cloud – where the AI said, or where the person picked. */
export const mailFileSchema = z.object({
  attachmentId: z.string().min(1),
  areaId: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  /** Into a folder of this name in that place – made there unless one is. */
  newFolder: cloudNameSchema.nullable().optional(),
});

/** „Termin anlegen“: the meeting the AI found, into this calendar. */
export const mailEventSchema = z.object({ calendarId: z.string().min(1).max(100) });

export const mailSpamSchema = z.object({ spam: z.boolean() });
/**
 * Put off („Später“, `/mail/threads/:id/snooze`, `?mail=` one mail alone): back in the inbox at
 * `until`; `null` takes it back to the inbox now.
 */
export const mailSnoozeSchema = z.object({
  until: z.iso.datetime({ offset: true }).nullable(),
  /** „Rückgängig“: one's own named come back as reminded now (they were, before „Später“). */
  again: z.boolean().optional(),
});
/** Archived, or back in the inbox (`/mail/threads/:id/archive`, `?mail=` one mail alone). */
export const mailArchiveSchema = z.object({ archive: z.boolean() });

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu', 'or', 'ne', 'go']);

/** The domain a firm goes by: `mail.acme.com` → `acme.com`, `shop.acme.co.uk` → `acme.co.uk`. */
export function orgDomain(domain: string): string {
  const labels = domain.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const top = labels.at(-1) ?? '';
  const take = top.length === 2 && SECOND_LEVEL.has(labels.at(-2) ?? '') ? 3 : 2;
  return labels.slice(-take).join('.');
}

/**
 * One's own rule for a sender, in all one's mailboxes of a workspace: `block` – its mails go to
 * spam; `trust` – they never do, where its domain vouched for it (`MailAuth` `pass`), else a
 * forged sender would get through. `address` – that one address; `domain` – everyone at the firm
 * (never a mail provider's domain, where anyone has an address). The address rule wins.
 */
/** A label for a conversation's sender (`PUT /mail/threads/:id/label`) – `null`: the rules' again. */
export const mailSenderLabelSchema = z.object({
  label: z
    .string()
    .regex(/^[a-z]{2,20}$/)
    .nullable(),
  /** A row per mail: that mail's sender. */
  messageId: z.string().min(1).max(100).optional(),
});

export const MAIL_RULE_KINDS = ['block', 'trust'] as const;
export type MailRuleKind = (typeof MAIL_RULE_KINDS)[number];
export const MAIL_RULE_MATCHES = ['address', 'domain'] as const;
export type MailRuleMatch = (typeof MAIL_RULE_MATCHES)[number];

export interface MailRule {
  id: string;
  kind: MailRuleKind;
  match: MailRuleMatch;
  /** The address or the domain, lower case. */
  value: string;
  createdAt: string;
}

/** `POST /mail/threads/:id/rule`: for the sender of its latest mail that came in. */
export const mailRuleSchema = z.object({
  kind: z.enum(MAIL_RULE_KINDS),
  match: z.enum(MAIL_RULE_MATCHES),
});

/** What a new rule did: the rule, and how many conversations it moved. */
export interface MailRuleAdded {
  rule: MailRule;
  moved: number;
}

/** A colleague's mail in a chat: its subject, so one sees it came as a mail. */
export interface SenderMessageMail {
  subject: string;
}

/**
 * Where checking a mailbox stopped, in order: its inbox server (IMAP) reached, the connection
 * encrypted, signed in – then the same for the outbox server (SMTP). The steps before it went
 * through.
 */
export const MAIL_CHECK_STEPS = [
  // Signed in through the provider only: access allowed there, the right account.
  'oauth-consent',
  'oauth-account',
  'imap-server',
  'imap-tls',
  'imap-login',
  'smtp-server',
  'smtp-tls',
  'smtp-login',
] as const;
export type MailCheckStep = (typeof MAIL_CHECK_STEPS)[number];

/** Why a mailbox was not let in, beside the sentence: the step, and the server's own words. */
export interface MailCheckFailure {
  step: MailCheckStep;
  /** What the server answered – never the password or the username; only to a sign-in. */
  serverSays?: string;
  /** Signed in through Microsoft or Google: its steps come first. */
  via?: MailOAuthProvider;
}

/**
 * A mailbox an agent got ready for its person (`prepare_mailbox`): everything but the password,
 * which the person types into the form on „Neues Postfach“ – it fills in from this. `GET
 * /workspaces/:id/mail/prepared`, the person's latest, kept in memory for half an hour.
 */
export interface MailPrepared {
  address: string;
  name: string;
  label: string;
  username: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  aiReads: boolean;
  /** Always `password` – a provider's own sign-in is gone. */
  signIn: MailSignIn;
  /** When it was got ready – the form takes each one once. */
  at: string;
}

/**
 * Presets for the big providers: one types the address and the password (an app password where
 * the provider wants one), the servers fill in. `hint` stands under the password before trying,
 * `refused` says what to try once the sign-in was refused; `noPassword`: the provider lets no
 * password in at all (only its own sign-in, OAuth) – said under the address at once.
 */
export const MAIL_PROVIDERS: readonly {
  name: string;
  domains: readonly string[];
  /** Further domains of the provider (its countries' ones). */
  match?: RegExp;
  imapHost: string;
  smtpHost: string;
  hint?: string;
  refused?: string;
  noPassword?: string;
}[] = [
  {
    name: 'Gmail',
    domains: ['gmail.com', 'googlemail.com'],
    imapHost: 'imap.gmail.com',
    smtpHost: 'smtp.gmail.com',
    hint: 'Ein App-Passwort, nicht das normale – es gibt sie erst mit der Bestätigung in zwei Schritten (Google-Konto › Sicherheit › App-Passwörter).',
    refused:
      'Gmail nimmt nur ein App-Passwort an, nicht das normale Passwort – es gibt sie erst mit der Bestätigung in zwei Schritten (Google-Konto › Sicherheit › App-Passwörter).',
  },
  {
    name: 'Outlook',
    domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.de', 'hotmail.de'],
    match: /^(outlook|hotmail|live|windowslive)\.[a-z]{2,3}(\.[a-z]{2})?$/,
    // Microsoft's settings for Outlook.com: IMAP 993 with TLS, SMTP 587 with STARTTLS.
    imapHost: 'outlook.office365.com',
    smtpHost: 'smtp-mail.outlook.com',
    noPassword:
      'Outlook.com, Hotmail und Live lassen sich derzeit nicht verbinden – Microsoft nimmt dort kein Passwort und kein App-Passwort an.',
  },
  {
    name: 'iCloud',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    imapHost: 'imap.mail.me.com',
    smtpHost: 'smtp.mail.me.com',
    hint: 'Ein app-spezifisches Passwort, nicht das des Apple Accounts (account.apple.com › Anmeldung und Sicherheit).',
    refused:
      'iCloud nimmt nur ein app-spezifisches Passwort an, nicht das des Apple Accounts (account.apple.com › Anmeldung und Sicherheit › App-spezifische Passwörter).',
  },
  {
    name: 'GMX',
    domains: ['gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch'],
    imapHost: 'imap.gmx.net',
    smtpHost: 'mail.gmx.net',
    hint: 'Vorher bei GMX unter Einstellungen › POP3/IMAP Abruf den Zugriff erlauben.',
    refused:
      'Ist bei GMX unter Einstellungen › POP3/IMAP Abruf der Zugriff erlaubt? Mit Zwei-Faktor-Anmeldung braucht es ein App-Passwort.',
  },
  {
    name: 'WEB.DE',
    domains: ['web.de'],
    imapHost: 'imap.web.de',
    smtpHost: 'smtp.web.de',
    hint: 'Vorher bei WEB.DE unter Einstellungen › POP3/IMAP Abruf den Zugriff erlauben.',
    refused:
      'Ist bei WEB.DE unter Einstellungen › POP3/IMAP Abruf der Zugriff erlaubt? Mit Zwei-Faktor-Anmeldung braucht es ein App-Passwort.',
  },
  { name: 'IONOS', domains: ['ionos.de'], imapHost: 'imap.ionos.de', smtpHost: 'smtp.ionos.de' },
  {
    name: 'Posteo',
    domains: ['posteo.de', 'posteo.net'],
    imapHost: 'posteo.de',
    smtpHost: 'posteo.de',
  },
  {
    name: 'mailbox.org',
    domains: ['mailbox.org'],
    imapHost: 'imap.mailbox.org',
    smtpHost: 'smtp.mailbox.org',
  },
];

/**
 * Whether a mail server is of the address's own domain (`imap.firma.de` for `info@firma.de` or
 * `info@mail.firma.de`). Servers elsewhere – a hoster's, or someone else's – the person checks
 * before typing a password: the form says so where an agent filled them in.
 */
export function mailHostOfDomain(address: string, host: string): boolean {
  const labels = (address.split('@')[1] ?? '').trim().toLowerCase().split('.').filter(Boolean);
  // `firma.co.uk`: three labels are the firm's, not two.
  const second = labels.length > 2 && labels.at(-1)!.length === 2 ? labels.at(-2)! : '';
  const base = labels.slice(/^(co|com|net|org|ac|gov|edu|or|ne)$/.test(second) ? -3 : -2).join('.');
  const name = host.trim().toLowerCase().replace(/\.$/, '');
  return base.includes('.') && (name === base || name.endsWith(`.${base}`));
}

/**
 * Of what an agent got ready, the servers the person checks before typing a password: those not
 * of the address's domain – none for a known provider (its own servers, always) nor for a
 * sign-in without a password.
 */
export function mailServersToCheck(
  prepared: Pick<MailPrepared, 'address' | 'imapHost' | 'smtpHost' | 'signIn'>,
): string[] {
  if (prepared.signIn !== 'password' || mailProviderOf(prepared.address)) return [];
  const hosts = [prepared.imapHost, prepared.smtpHost].map((host) => host.trim());
  return [...new Set(hosts.filter((host) => !mailHostOfDomain(prepared.address, host)))];
}

/** The preset for an address's domain, if it has one. */
export function mailProviderOf(address: string) {
  const domain = address.split('@')[1]?.trim().toLowerCase() ?? '';
  return (
    MAIL_PROVIDERS.find(
      (provider) => provider.domains.includes(domain) || !!provider.match?.test(domain),
    ) ?? null
  );
}
