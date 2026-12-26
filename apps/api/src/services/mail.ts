import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  not,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import {
  API_PREFIX,
  MAIL_LISTED_FILES,
  cloudFileType,
  MAIL_OUTBOX,
  MAIL_SYNC_MINUTES,
  mailFolderList,
  MAX_MAIL_ATTACHED_BYTES,
  MAX_MAIL_UPLOAD_BYTES,
  PRODUCT_NAME,
  searchFold,
  markupHtml,
  markupMailText,
  markupPlain,
  withoutSignature,
  withSignature,
} from '@slider/shared';
import type {
  LinkedMailAccount,
  MailAccount,
  MailAccountInput,
  MailAuth,
  MailMessage,
  MailPerson,
  MailSync,
  MailThread,
  MailRuleSender,
  MailThreadSummary,
  MailUpload,
} from '@slider/shared';
import {
  calendars,
  mailAccounts,
  mailMessages,
  mailThreads,
  mailUploads,
  users,
  workspaceMembers,
  workspaces,
  type MailAccountRow,
  type MailAttachmentRow,
  type MailFolderEntry,
  type MailInlineImageRow,
  type MailMessageRow,
  type MailSyncState,
  type MailThreadRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { CELL_MAIL_AWAY, cellMailToken } from '../mail/cell-mailbox';
import { alignedWith, dkimDomains, topField } from '../mail/dkim';
import { unsubscribeOf } from '../mail/unsubscribe';
import { ApiError, badRequest, notFound } from '../http/errors';
import {
  ARCHIVE_FOLDER,
  MailCheckError,
  MAX_RAW_BYTES,
  realMailServers,
  type FetchedMail,
  type ImapSearchField,
  type MailLogin,
  type MailServers,
  type OlderWanted,
  type SeenFlag,
  type SeenMark,
} from '../mail/servers';
import { MailSignInNeeded, OAUTH_MAILBOX_GONE } from '../mail/sign-in-needed';
import { dropAccountCalendars, syncMailCalendars } from './calendar/mail-calendars';
import { cloudContext } from './cloud/context';
import { filePreview } from './cloud/pictures';
import { assertClean } from './malware-scan';
import { requireRole } from './workspaces/roles';
import { mailboxSignature, signaturesOf, takeOverOldSignatures } from './mail-signatures';
import { filterCheck, filterLearn } from './mail-filter';
import { headerPairs, keptLabelOf, labelOf } from './mail-label';
import { runMailAutoRules } from './mail-auto';
import { senderLabelOf, senderLabels } from './mail-sender-labels';
import { ruleDomain } from './mail-domains';
import { senderRule } from './mail-rules';
import { pushPlaces } from './mail-snooze';
import { markedSignature } from '@eigen/mail-parts';
import { postFromMail, chatLive } from './chat';
import { deleteBlobs, storageBlobs } from './blob-deletions';
import {
  fetchMailImage,
  INLINE_IMAGE_TYPES,
  keptMailHtml,
  mailHtmlDocument,
  mailHtmlView,
  MAX_MAIL_IMAGE_BYTES,
} from './mail-html';

/*
 * Mail: a person's mailboxes in a workspace, read every minute. A colleague's mail –
 * from an address of someone in the workspace, vouched for by its domain – goes into their direct
 * conversation; every other mail into a mail conversation of its own, beside the chats.
 */

/** An attachment larger than this is not kept (the mail still is, naming it). */
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
/** A mailbox whose last round failed is tried again only this long after. */
const RETRY_FAILED_MS = 10 * 60_000;
/** The words of a list row: enough for its longest „Vorschau“ (3 lines, „Einstellungen“ › Post). */
const SNIPPET = 400;
/** The pictures a mail's HTML shows from itself, at most. */
const MAX_INLINE_IMAGES = 30;
/** A mailbox reads its inbox's latest mails again for their HTML only right after a good round. */
const HTML_READ_WITHIN_MS = 60 * 60_000;

export const mailServersOf = (deps: Pick<AppDeps, 'mailServers'>): MailServers =>
  deps.mailServers ?? realMailServers;

// ── Mailboxes ──────────────────────────────────────────────────────────────

export function accountDto(row: MailAccountRow): MailAccount {
  return {
    id: row.id,
    address: row.address,
    name: row.name,
    label: row.label || null,
    signature: row.signature || null,
    signatureId: row.signatureId,
    imapHost: row.imapHost,
    imapPort: row.imapPort,
    imapSecure: row.imapSecure,
    smtpHost: row.smtpHost,
    smtpPort: row.smtpPort,
    smtpSecure: row.smtpSecure,
    username: row.username,
    signIn: row.auth,
    state: row.state,
    error: row.error,
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    folders: mailFolderList(row.folders),
    calendars: row.withCalendars,
  };
}

/**
 * Where new mail arrives: the inbox, and the server's spam folder. Only what came in there counts
 * as new (unread), is read by the AI by itself, goes to a colleague's chat; what is first seen in
 * another folder (Gesendet, Archiv, one's own …) is taken in quietly – it was there before.
 */
const ARRIVES = ['inbox', 'spam'];

const loginOf = (row: MailLogin): MailLogin => ({
  address: row.address,
  name: row.name,
  imapHost: row.imapHost,
  imapPort: row.imapPort,
  imapSecure: row.imapSecure,
  smtpHost: row.smtpHost,
  smtpPort: row.smtpPort,
  smtpSecure: row.smtpSecure,
  username: row.username,
  password: row.password,
});

/**
 * How the servers are signed in to: the password, or – the cell's mailbox – the person's token at
 * the platform (`MailSignInNeeded` while there is none). One signed in through Microsoft or
 * Google is not read any more (`OAUTH_MAILBOX_GONE`).
 */
export async function loginFor(deps: AppDeps, row: MailAccountRow): Promise<MailLogin> {
  if (row.auth === 'password') return loginOf(row);
  if (row.auth === 'cell') {
    // The person's own token, while they are signed in; the servers as the platform names them now.
    const box = deps.config.cellMailboxes;
    const cell = box ? await cellMailToken(deps, row.userId) : null;
    // A shared mailbox is read with the person's own login (`username`), its address another.
    if (!box || !cell || cell.address !== row.username.toLowerCase())
      throw new MailSignInNeeded(CELL_MAIL_AWAY);
    const shared = row.address.toLowerCase() !== cell.address ? row.address : undefined;
    return {
      ...(shared ? { shared } : {}),
      ...loginOf(row),
      imapHost: box.imapHost,
      imapPort: box.imapPort,
      imapSecure: true,
      smtpHost: box.smtpHost,
      smtpPort: box.smtpPort,
      smtpSecure: true,
      password: '',
      accessToken: cell.token,
      internal: true,
    };
  }
  throw new MailSignInNeeded(OAUTH_MAILBOX_GONE);
}

/** One's mailbox – a calendar alone (`calendarOnly`) only where `calendar` says so (deleting). */
export async function ownAccount(
  deps: AppDeps,
  userId: string,
  accountId: string,
  { calendar = false } = {},
) {
  const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
  if (!row || row.userId !== userId || (row.calendarOnly && !calendar))
    throw notFound('Dieses Postfach gibt es nicht.');
  // Only while one is in its workspace, and not while that is blocked (BER-167).
  await requireRole(deps.db, row.workspaceId, userId);
  return row;
}

export async function listMailAccounts(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailAccount[]> {
  await cloudContext(deps.db, workspaceId, userId);
  await ensureCellMailbox(deps, userId, workspaceId);
  // Signatures from before the list (0213) made ones of it: every mailbox's is one.
  await takeOverOldSignatures(deps, userId, workspaceId);
  const rows = await deps.db
    .select()
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        // Calendars alone are no mailbox (`calendar/mail-calendars.ts` has them).
        eq(mailAccounts.calendarOnly, false),
      ),
    )
    .orderBy(mailAccounts.createdAt);
  return rows.map(accountDto);
}

/** Who was looked at for a mailbox of the cell lately (`ensureCellMailbox`), until when. */
const cellLooked = new Map<string, number>();
/** How long one look holds: a token lacking the scope may have it a sign-in later. */
const CELL_LOOK_MS = 10 * 60_000;

/**
 * The person's own mailbox on the cell (`Config.cellMailboxes`) is there by itself: once their
 * token says they have one, it is added – no form, no password – and read at once. Nothing when
 * it is there already (its address with a password counts) or nobody can sign in to it now.
 */
async function ensureCellMailbox(deps: AppDeps, userId: string, workspaceId: string) {
  const box = deps.config.cellMailboxes;
  if (!box) return;
  const key = `${userId}:${workspaceId}`;
  const now = deps.clock.now();
  if ((cellLooked.get(key) ?? 0) > now.getTime()) return;
  cellLooked.set(key, now.getTime() + CELL_LOOK_MS);
  const mine = await deps.db
    .select({ auth: mailAccounts.auth, address: mailAccounts.address })
    .from(mailAccounts)
    .where(and(eq(mailAccounts.workspaceId, workspaceId), eq(mailAccounts.userId, userId)));
  const cell = await cellMailToken(deps, userId).catch(() => null);
  if (!cell) return;
  if (!mine.some((one) => one.auth === 'cell' && one.address.toLowerCase() === cell.address)) {
    if (mine.some((one) => one.address.toLowerCase() === cell.address)) return;
    await addCellMailbox(deps, userId, workspaceId, cell.address, cell.address);
  }
  // An IMAP round: in the background, the list of mailboxes never waits for the mail server.
  later(deps, () => ensureSharedMailboxes(deps, userId, workspaceId, cell.address));
}

/**
 * The shared mailboxes of the cell the person reads (eigen-platform E-573: an address such as
 * contact@ an admin lets them read) are there by themselves, each as a mailbox of its own, read
 * and sent from with their own login; one whose access ended goes. Nothing when the server
 * cannot be asked now.
 */
async function ensureSharedMailboxes(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  own: string,
) {
  const servers = mailServersOf(deps);
  if (!servers.sharedOf) return;
  const rows = await deps.db
    .select()
    .from(mailAccounts)
    .where(and(eq(mailAccounts.workspaceId, workspaceId), eq(mailAccounts.userId, userId)));
  const ownRow = rows.find((one) => one.auth === 'cell' && one.address.toLowerCase() === own);
  if (!ownRow) return;
  // Unknown (the server away, no shared namespace): nothing added, nothing taken away.
  const addresses = await loginFor(deps, ownRow)
    .then((login) => servers.sharedOf!(login))
    .catch(() => null);
  if (!addresses) return;
  const shared = rows.filter(
    (one) => one.auth === 'cell' && one.username.toLowerCase() === own && one !== ownRow,
  );
  for (const address of addresses)
    if (!rows.some((one) => one.address.toLowerCase() === address))
      await addCellMailbox(deps, userId, workspaceId, address, own);
  for (const gone of shared)
    if (!addresses.includes(gone.address.toLowerCase())) await dropAccount(deps, gone);
}

/** A mailbox of the cell added for the person: their own, or a shared one read with `login`. */
async function addCellMailbox(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  address: string,
  login: string,
) {
  const box = deps.config.cellMailboxes;
  if (!box) return;
  const now = deps.clock.now();
  const [person] = await deps.db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId));
  const [row] = await deps.db
    .insert(mailAccounts)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      userId,
      address,
      name: address === login ? person?.name || address : address,
      imapHost: box.imapHost,
      imapPort: box.imapPort,
      imapSecure: true,
      smtpHost: box.smtpHost,
      smtpPort: box.smtpPort,
      smtpSecure: true,
      username: login,
      password: '',
      auth: 'cell',
      state: 'new',
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (row) later(deps, () => syncMailAccount(deps, row.id));
}

/** Tries a mailbox's sign-in; the SMTP way that worked instead of the one given goes into it. */
async function checked(deps: AppDeps, login: MailLogin) {
  try {
    Object.assign(login, await mailServersOf(deps).check(login));
  } catch (error) {
    // The form shows the step where it stopped and what the server said.
    if (error instanceof MailCheckError)
      throw new ApiError(400, 'bad_request', error.message, { mailCheck: error.failure });
    throw badRequest(error instanceof Error ? error.message : String(error));
  }
}

/** Adds a mailbox once both servers let it in; its latest mails come at once. */
export async function addMailAccount(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: MailAccountInput,
): Promise<MailAccount> {
  await cloudContext(deps.db, workspaceId, userId);
  const { label, signature, signatureId, ...rest } = input;
  const login = { ...rest, name: input.name || input.address };
  // One of one's own signatures, its words with it – or words of its own (made one of the list
  // once the list is read, `listMailSignatures`).
  const signed = signatureId
    ? await mailboxSignature(deps, userId, workspaceId, signatureId)
    : { signature: signature || null };
  await checked(deps, login);
  const now = deps.clock.now();
  // Its calendars here already (the mailbox removed, they stayed): the same account again.
  const [calendarsAlone] = await deps.db
    .select()
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        eq(mailAccounts.auth, 'password'),
        eq(mailAccounts.calendarOnly, true),
      ),
    )
    .then((rows) =>
      rows.filter((one) => one.address.toLowerCase() === login.address.toLowerCase()),
    );
  const [row] = calendarsAlone
    ? await deps.db
        .update(mailAccounts)
        .set({
          ...login,
          ...(label ? { label } : {}),
          ...(signed.signature ? signed : {}),
          calendarOnly: false,
          state: 'ok',
          error: null,
          updatedAt: now,
        })
        .where(eq(mailAccounts.id, calendarsAlone.id))
        .returning()
    : await deps.db
        .insert(mailAccounts)
        .values({
          id: crypto.randomUUID(),
          workspaceId,
          userId,
          ...login,
          label: label || null,
          ...signed,
          state: 'ok',
          createdAt: now,
          updatedAt: now,
        })
        .returning();
  if (!row) throw new Error('Mail account insert returned nothing');
  later(deps, () => syncMailAccount(deps, row.id));
  return accountDto(row);
}

/** Changes a mailbox; a change of its sign-in or servers is tried before it is kept. */
/** Server names are the same whatever their case. */
const sameServer = (one: string | number, other: string | number) =>
  String(one).trim().toLowerCase() === String(other).trim().toLowerCase();

export async function updateMailAccount(
  deps: AppDeps,
  userId: string,
  accountId: string,
  { label, signature, signatureId, ...patch }: Partial<MailAccountInput>,
): Promise<MailAccount> {
  // A calendar alone („Kalender › Konten“) changes its own name only.
  const row = await ownAccount(deps, userId, accountId, {
    calendar: Object.values(patch).every((value) => value === undefined),
  });
  // Its own name: trimmed by the schema; empty is its default again. Its signature one of one's
  // own (`signatureId`, its words with it), or words of its own – then none of the list.
  const named = {
    ...(label !== undefined ? { label: label || null } : {}),
    ...(signature !== undefined ? { signature: signature || null, signatureId: null } : {}),
    ...(signatureId !== undefined
      ? await mailboxSignature(deps, userId, row.workspaceId, signatureId)
      : {}),
  };
  if (row.auth !== 'password') {
    // Signed in through the provider: address, servers and sign-in are its – only its names
    // change here (ports and TLS fill in by default: not looked at).
    const fixed = (['address', 'imapHost', 'smtpHost', 'username', 'password'] as const).some(
      (key) => patch[key] !== undefined && !sameServer(patch[key], row[key]),
    );
    if (fixed)
      throw badRequest(
        'Dieses Postfach meldet sich über seinen Anbieter an – Adresse und Server stehen fest.',
      );
    const [saved] = await deps.db
      .update(mailAccounts)
      .set({
        ...(patch.name !== undefined ? { name: patch.name || row.address } : {}),
        ...named,
        updatedAt: deps.clock.now(),
      })
      .where(eq(mailAccounts.id, accountId))
      .returning();
    if (!saved) throw notFound('Dieses Postfach gibt es nicht.');
    return accountDto(saved);
  }
  // The kept password goes to no other server: whoever moves the mailbox types it again.
  const moves = (['imapHost', 'imapPort', 'smtpHost', 'smtpPort'] as const).some(
    (key) => patch[key] !== undefined && !sameServer(patch[key], row[key]),
  );
  if (moves && !patch.password)
    throw badRequest('Der Server ändert sich – gib das Passwort noch einmal ein.');
  const next = { ...loginOf(row), ...patch };
  const reaches = (
    [
      'imapHost',
      'imapPort',
      'imapSecure',
      'smtpHost',
      'smtpPort',
      'smtpSecure',
      'username',
      'password',
      'address',
    ] as const
  ).some((key) => patch[key] !== undefined && patch[key] !== row[key]);
  if (reaches) await checked(deps, next);
  const [saved] = await deps.db
    .update(mailAccounts)
    .set({
      ...next,
      ...named,
      ...(reaches ? { state: 'ok' as const, error: null } : {}),
      updatedAt: deps.clock.now(),
    })
    .where(eq(mailAccounts.id, accountId))
    .returning();
  if (!saved) throw notFound('Dieses Postfach gibt es nicht.');
  if (reaches) later(deps, () => syncMailAccount(deps, saved.id));
  return accountDto(saved);
}

/**
 * Signs in to both servers as the mailbox is kept, changing nothing – the form's check, for an
 * agent (`check_mailbox`); refused as the form is (`mailCheck`).
 */
export async function checkMailAccount(deps: AppDeps, userId: string, accountId: string) {
  const row = await ownAccount(deps, userId, accountId);
  await checked(deps, await loginFor(deps, row));
}

/** One's calendars changed in a workspace: its views fetch them anew. */
function tellCalendars(row: Pick<MailAccountRow, 'workspaceId' | 'userId'>) {
  if (chatLive.open(row.workspaceId))
    chatLive.publish(row.workspaceId, new Set([row.userId]), { type: 'calendar' });
}

/** Neither mail nor calendars left: the account goes – its token, its calendars, its mails. */
async function dropAccount(deps: AppDeps, row: MailAccountRow) {
  await deps.db.delete(mailAccounts).where(eq(mailAccounts.id, row.id));
  dropAccountCalendars(row.id);
  await deps.storage.deletePrefix(`mail/${row.id}/`);
  if (!row.calendarOnly) tell(row, null);
  tellCalendars(row);
}

/**
 * Removes a mailbox here („Post › Postfächer“ › „Entfernen“) – its mails here and their
 * attachments; on the server all stays. Its calendars on and there, the account stays for them
 * (a calendar alone from now on); else it goes. A calendar alone („Kalender › Konten“ before its
 * own way, older pages) goes with its calendars.
 */
export async function deleteMailAccount(deps: AppDeps, userId: string, accountId: string) {
  const row = await ownAccount(deps, userId, accountId, { calendar: true });
  // It comes with one's account at the firm: there by itself, it would only be back.
  if (row.auth === 'cell')
    throw badRequest(
      row.address.toLowerCase() === row.username.toLowerCase()
        ? 'Dein Postfach der Firma bleibt – es gehört zu deinem Konto.'
        : 'Das gemeinsame Postfach bleibt, solange die Firma es dir freigibt.',
    );
  const [calendar] = row.withCalendars
    ? await deps.db
        .select({ id: calendars.id })
        .from(calendars)
        .where(eq(calendars.mailAccountId, row.id))
        .limit(1)
    : [];
  if (row.calendarOnly || !calendar) return dropAccount(deps, row);
  await deps.db.transaction(async (tx) => {
    await tx.delete(mailUploads).where(eq(mailUploads.accountId, row.id));
    await tx.delete(mailMessages).where(eq(mailMessages.accountId, row.id));
    await tx.delete(mailThreads).where(eq(mailThreads.accountId, row.id));
    // Its servers stay noted (added again, the sign-in is tried there); its password stays for
    // the calendars (CalDAV), a provider's token likewise.
    await tx
      .update(mailAccounts)
      .set({
        calendarOnly: true,
        sync: {},
        folders: [],
        htmlRead: false,
        lastSyncAt: null,
        ...(row.state === 'signin' ? {} : { state: 'ok' as const, error: null }),
        updatedAt: deps.clock.now(),
      })
      .where(eq(mailAccounts.id, row.id));
  });
  await deps.storage.deletePrefix(`mail/${row.id}/`);
  tell(row, null);
  tellCalendars(row);
}

/**
 * Removes an account's calendars („Kalender › Konten“ › „Entfernen“): off, its calendars here
 * dropped, never read again; at the provider all stays. A mailbox stays as it is; a calendar
 * alone goes.
 */
export async function removeMailCalendars(deps: AppDeps, userId: string, accountId: string) {
  const row = await ownAccount(deps, userId, accountId, { calendar: true });
  if (row.calendarOnly) return dropAccount(deps, row);
  await deps.db
    .update(mailAccounts)
    .set({ withCalendars: false, updatedAt: deps.clock.now() })
    .where(eq(mailAccounts.id, row.id));
  await deps.db.delete(calendars).where(eq(calendars.mailAccountId, row.id));
  dropAccountCalendars(row.id);
  tell(row, null);
  tellCalendars(row);
}

/**
 * A mailbox's calendars on again: read with its password (CalDAV). `signIn` is always `false`
 * now – no provider is asked any more.
 */
export async function addMailCalendars(
  deps: AppDeps,
  userId: string,
  accountId: string,
): Promise<{ signIn: boolean }> {
  const row = await ownAccount(deps, userId, accountId);
  if (row.withCalendars) return { signIn: false };
  if (row.auth === 'cell')
    throw badRequest(
      `Das Postfach der Firma bringt keinen Kalender mit, den ${PRODUCT_NAME} liest.`,
    );
  if (row.auth !== 'password') throw badRequest(OAUTH_MAILBOX_GONE);
  await deps.db
    .update(mailAccounts)
    .set({ withCalendars: true, updatedAt: deps.clock.now() })
    .where(eq(mailAccounts.id, row.id));
  later(deps, async () => {
    await syncMailCalendars(deps, row.workspaceId, row.userId);
    tellCalendars(row);
  });
  tell(row, null);
  return { signIn: false };
}

/**
 * A calendar alone becomes a mailbox again – one with a password: tried on its servers, then
 * read.
 */
export async function addMailboxToCalendars(deps: AppDeps, userId: string, accountId: string) {
  const row = await ownAccount(deps, userId, accountId, { calendar: true });
  if (!row.calendarOnly) return accountDto(row);
  if (row.auth !== 'password' || !row.imapHost) throw badRequest(OAUTH_MAILBOX_GONE);
  await checked(deps, loginOf(row));
  const [saved] = await deps.db
    .update(mailAccounts)
    .set({ calendarOnly: false, state: 'ok', error: null, updatedAt: deps.clock.now() })
    .where(eq(mailAccounts.id, row.id))
    .returning();
  if (!saved) throw notFound('Dieses Postfach gibt es nicht.');
  later(deps, () => syncMailAccount(deps, saved.id));
  tell(saved, null);
  tellCalendars(saved);
  return accountDto(saved);
}

/**
 * One's accounts at mail providers in every workspace one is in – what each is linked for
 * („Konto“ › „Verknüpfte Konten“).
 */
export async function linkedMailAccounts(
  deps: AppDeps,
  userId: string,
): Promise<LinkedMailAccount[]> {
  const rows = await deps.db
    .select({ account: mailAccounts, workspaceName: workspaces.name })
    .from(mailAccounts)
    .innerJoin(workspaces, eq(workspaces.id, mailAccounts.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, mailAccounts.workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .where(eq(mailAccounts.userId, userId))
    .orderBy(mailAccounts.createdAt);
  return rows.map(({ account, workspaceName }) => ({
    accountId: account.id,
    workspaceId: account.workspaceId,
    workspaceName,
    address: account.address,
    label: account.label || null,
    signIn: account.auth,
    mail: !account.calendarOnly,
    calendars: account.withCalendars,
    signedOut: account.state === 'signin',
  }));
}

// ── Reading ────────────────────────────────────────────────────────────────

const working = new Set<string>();

/** In the background (tests wait for it); without a worker as a loose promise. */
export function later(deps: AppDeps, work: () => Promise<void>) {
  if (deps.background) deps.background.run(work);
  else void work();
}

/** Reads what came to a mailbox since the last time; a failure is kept on it, not thrown. */
export async function syncMailAccount(deps: AppDeps, accountId: string): Promise<void> {
  if (working.has(accountId)) return;
  working.add(accountId);
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    if (!row || row.calendarOnly) return;
    // A server that cannot be (`.invalid`, RFC 2606): a test mailbox, its mails put in by hand –
    // not read, and nothing wrong with it (the user, 2026-12-20).
    if (row.imapHost && /\.invalid$/i.test(row.imapHost)) {
      if (row.state !== 'ok' || row.error) {
        await deps.db
          .update(mailAccounts)
          .set({ state: 'ok', error: null })
          .where(eq(mailAccounts.id, accountId));
        tell(row, null);
      }
      return;
    }
    let fetched: Awaited<ReturnType<MailServers['fetch']>>;
    // Once, since mails keep their HTML: the inbox read as the first time (its latest mails), the
    // ones known already get their HTML (`ingestMail`). Only right after a good round – what came
    // since is then among those latest few.
    const htmlRead =
      !row.htmlRead &&
      row.state === 'ok' &&
      !!row.lastSyncAt &&
      deps.clock.now().getTime() - row.lastSyncAt.getTime() < HTML_READ_WITHIN_MS;
    const { inbox: _inbox, ...withoutInbox } = row.sync;
    try {
      fetched = await mailServersOf(deps).fetch(
        await loginFor(deps, row),
        htmlRead ? withoutInbox : row.sync,
      );
    } catch (error) {
      // Not to be signed in to now (the cell's mailbox without its person, or one of Microsoft or
      // Google): nothing tried until then.
      if (error instanceof MailSignInNeeded) {
        if (row.state !== 'signin') tell(row, null);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      await deps.db
        .update(mailAccounts)
        .set({ state: 'error', error: message, lastSyncAt: deps.clock.now() })
        .where(eq(mailAccounts.id, accountId));
      if (row.state !== 'error' || row.error !== message) tell(row, null);
      return;
    }
    // A folder numbered anew on the server (UIDVALIDITY): its old UIDs name other mails now.
    const renumbered = [...ARRIVES, 'later', 'archive'].filter(
      (key) =>
        row.sync[key] &&
        fetched.state[key] &&
        row.sync[key].validity !== fetched.state[key].validity,
    );
    if (renumbered.length > 0)
      await deps.db
        .update(mailMessages)
        .set({ uid: null, seenPending: false })
        .where(
          and(
            eq(mailMessages.accountId, accountId),
            or(
              and(inArray(mailMessages.folder, renumbered), not(placePending)),
              and(placePending, or(...renumbered.map(liesIn))),
            ),
          ),
        );
    const touched = new Set<string>();
    const goneIds = goneMessageIds(row.sync);
    const wrote = wroteToOnce(deps, accountId);
    const missed = new Map<string, number[]>();
    for (const mail of fetched.mails) {
      const retry = retryOf(row.sync, fetched.state, mail.folder);
      // Fetched again only for the ones that failed beside it.
      if (retry && mail.uid < retry.upTo && !retry.uids.includes(mail.uid)) continue;
      try {
        const thread = await ingestMail(deps, row, mail, false, goneIds, wrote);
        if (thread) touched.add(thread);
      } catch (error) {
        deps.log.warn('Mail: a mail could not be read', { accountId, error });
        missed.set(mail.folder, [...(missed.get(mail.folder) ?? []), mail.uid]);
      }
    }
    await deps.db
      .update(mailAccounts)
      .set({
        sync: readAgain(row.sync, keepOldest(row.sync, fetched.state), missed),
        ...(fetched.folders ? { folders: fetched.folders } : {}),
        // A mailbox without an inbox read yet reads it whole the first time anyway.
        ...(htmlRead || !row.sync.inbox ? { htmlRead: true } : {}),
        state: 'ok',
        error: null,
        lastSyncAt: deps.clock.now(),
      })
      .where(eq(mailAccounts.id, accountId));
    // Its folders changed, a known mail found in one more of them: the lists are fetched anew.
    const foldersChanged =
      !!fetched.folders && JSON.stringify(fetched.folders) !== JSON.stringify(row.folders);
    // Read or unread on the server meanwhile – so here too; and what was read here goes there.
    const flagged = await mirrorSeen(deps, accountId, fetched.flags ?? []);
    await pushSeen(deps, accountId);
    await pushMoves(deps, accountId);
    if (row.state !== 'ok' || foldersChanged || fetched.mails.length > 0 || flagged.size > 0)
      tell(row, null);
    for (const threadId of touched) tell(row, threadId);
    for (const threadId of flagged) if (!touched.has(threadId)) tell(row, threadId);
    later(deps, () => recheckAuth(deps, accountId));
  } finally {
    working.delete(accountId);
  }
}

/** Mailboxes whose mails kept before were looked at again since this server started. */
const rechecked = new Set<string>();
/** Of a mailbox, at most its latest this many mails not vouched for (`recheckAuth`). */
const RECHECK_AT_MOST = 2000;

/**
 * Mails kept before the provider's word counted as it does now (`PROVIDER_RESULTS`): once per
 * mailbox each time the server starts, their `Authentication-Results` and `Message-ID` asked
 * again from the server – only those two fields – and a mail its provider vouches for
 * (`providerVouches`) is `pass` now, its firm's logo shown. Never the other way: what passed
 * stays. A mail at that UID with another `Message-ID` (the folder numbered anew) is left alone.
 */
async function recheckAuth(deps: AppDeps, accountId: string): Promise<void> {
  const servers = mailServersOf(deps);
  if (!servers.headers || rechecked.has(accountId)) return;
  rechecked.add(accountId);
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    if (!row || row.state !== 'ok' || row.calendarOnly || !providerOf(row.imapHost)) return;
    const kept = await deps.db
      .select({
        id: mailMessages.id,
        threadId: mailMessages.threadId,
        folder: mailMessages.folder,
        uid: mailMessages.uid,
        messageId: mailMessages.messageId,
        from: mailMessages.from,
      })
      .from(mailMessages)
      .where(
        and(
          eq(mailMessages.accountId, accountId),
          ne(mailMessages.auth, 'pass'),
          eq(mailMessages.outgoing, false),
          isNotNull(mailMessages.uid),
        ),
      )
      .orderBy(desc(mailMessages.sentAt))
      .limit(RECHECK_AT_MOST);
    const pathOf = new Map(row.folders.map((one) => [one.key, one.path]));
    if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
    const wanted = kept.flatMap((one) => {
      const path = pathOf.get(one.folder);
      return path && one.uid !== null ? [{ ...one, path, uid: one.uid }] : [];
    });
    // Nothing kept yet (just added): looked at again once there is.
    if (wanted.length === 0) return void rechecked.delete(accountId);
    const found = await servers.headers(
      await loginFor(deps, row),
      wanted.map(({ path, uid }) => ({ path, uid })),
      ['message-id', 'authentication-results'],
    );
    const headerOf = new Map(found.map((one) => [`${one.path}\n${one.uid}`, one.header]));
    const vouched = wanted.filter((one) => {
      const header = headerOf.get(`${one.path}\n${one.uid}`);
      return (
        !!header &&
        topField(header, 'message-id') === one.messageId &&
        providerVouches(topField(header, 'authentication-results'), row.imapHost, one.from.address)
      );
    });
    if (vouched.length === 0) return;
    await deps.db
      .update(mailMessages)
      .set({ auth: 'pass' })
      .where(
        inArray(
          mailMessages.id,
          vouched.map((one) => one.id),
        ),
      );
    tell(row, null);
    for (const threadId of new Set(vouched.map((one) => one.threadId)))
      if (threadId) tell(row, threadId);
  } catch (error) {
    // The server away, the sign-in ended: tried again after the next round.
    rechecked.delete(accountId);
    if (!(error instanceof MailSignInNeeded))
      deps.log.warn('Mail: older mails could not be checked again', { accountId, error });
  }
}

/**
 * The server's read state of mails read before: read or unread there (a mail program, the phone)
 * – so here, unless changed here and not set there yet (`seen_pending`). Returns the
 * conversations that changed.
 */
async function mirrorSeen(
  deps: AppDeps,
  accountId: string,
  flags: readonly SeenFlag[],
): Promise<Set<string>> {
  const changed = new Set<string>();
  for (const seen of [true, false])
    for (const folder of new Set(flags.map((one) => one.folder))) {
      const uids = flags
        .filter((one) => one.folder === folder && one.seen === seen)
        .map((one) => one.uid);
      for (let at = 0; at < uids.length; at += 500) {
        const rows = await deps.db
          .update(mailMessages)
          .set({ seen })
          .where(
            and(
              eq(mailMessages.accountId, accountId),
              eq(mailMessages.folder, folder),
              inArray(mailMessages.uid, uids.slice(at, at + 500)),
              eq(mailMessages.seen, !seen),
              eq(mailMessages.seenPending, false),
              not(placePending),
            ),
          )
          .returning({ threadId: mailMessages.threadId });
        for (const one of rows) if (one.threadId) changed.add(one.threadId);
      }
    }
  return changed;
}

const marking = new Set<string>();

/**
 * Read here → read on the server too (`\Seen`, in the mail's folder by its UID), in the
 * background: the page never waits. What does not get there (the server away, the sign-in ended)
 * stays `seen_pending` and goes with the next round.
 */
async function pushSeen(deps: AppDeps, accountId: string): Promise<void> {
  const servers = mailServersOf(deps);
  if (!servers.mark || marking.has(accountId)) return;
  marking.add(accountId);
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    if (!row || row.state === 'signin' || row.calendarOnly) return;
    const pending = await deps.db
      .select({
        id: mailMessages.id,
        folder: mailMessages.folder,
        uid: mailMessages.uid,
        seen: mailMessages.seen,
      })
      .from(mailMessages)
      .where(
        and(
          eq(mailMessages.accountId, accountId),
          eq(mailMessages.seenPending, true),
          // Put off, archived or back, not yet so on the server (`mail-snooze`): its UID is the
          // other folder's – set once it got there.
          not(placePending),
        ),
      )
      .limit(500);
    if (pending.length === 0) return;
    const pathOf = new Map(row.folders.map((one) => [one.key, one.path]));
    if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
    const keyOf = (one: SeenMark) => `${one.path}\n${one.uid}\n${one.seen}`;
    const marks = pending.flatMap((one) => {
      const path = pathOf.get(one.folder);
      return path && one.uid !== null ? [{ id: one.id, path, uid: one.uid, seen: one.seen }] : [];
    });
    const done = new Set(
      marks.length > 0
        ? (
            await servers.mark(
              await loginFor(deps, row),
              marks.map(({ path, uid, seen }) => ({ path, uid, seen })),
            )
          ).map(keyOf)
        : [],
    );
    // Set there – or its folder is gone from the server (its folders known): nothing to set.
    const settled = pending.filter((one) => {
      const mark = marks.find((each) => each.id === one.id);
      return mark ? done.has(keyOf(mark)) : row.folders.length > 0;
    });
    for (const seen of [true, false]) {
      const ids = settled.filter((one) => one.seen === seen).map((one) => one.id);
      if (ids.length > 0)
        await deps.db
          .update(mailMessages)
          .set({ seenPending: false })
          // Changed again meanwhile: that goes next.
          .where(and(inArray(mailMessages.id, ids), eq(mailMessages.seen, seen)));
    }
  } catch (error) {
    if (!(error instanceof MailSignInNeeded))
      deps.log.warn('Mail: the read state did not get to the server', { accountId, error });
  } finally {
    marking.delete(accountId);
  }
}

const moving = new Set<string>();
/** Mails moved on the server per mailbox and round at most (a rule on years of mail: in parts). */
const MOVES_PER_ROUND = 200;

/**
 * Spam or not as its person said (by hand, by a rule for the sender) → so on the server too, as a
 * mail program does it: the mails that came in moved between the inbox and the provider's spam
 * folder. What the filter or the AI placed stays here only – the provider's spam folder deletes
 * by itself after some days, and other mail programs show no mark to check. The wanted place is
 * the conversation's, so what does not get there (the server away) goes with the next round.
 */
export async function pushMoves(deps: AppDeps, accountId: string): Promise<void> {
  const servers = mailServersOf(deps);
  if (!servers.move || moving.has(accountId)) return;
  moving.add(accountId);
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    if (!row || row.state === 'signin' || row.calendarOnly) return;
    const pathOf = new Map(row.folders.map((one) => [one.key, one.path]));
    if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
    // A mailbox without a spam folder: nothing to move to.
    if (!pathOf.has('spam')) return;
    const misplaced = await deps.db
      .select({
        id: mailMessages.id,
        folder: mailMessages.folder,
        folders: mailMessages.folders,
        uid: mailMessages.uid,
        spam: mailThreads.spam,
      })
      .from(mailMessages)
      .innerJoin(mailThreads, eq(mailThreads.id, mailMessages.threadId))
      .where(
        and(
          eq(mailMessages.accountId, accountId),
          eq(mailMessages.outgoing, false),
          isNotNull(mailMessages.uid),
          // Just woken or back from the archive: its UID is that folder's – the next round's.
          not(placePending),
          inArray(mailThreads.spamBy, ['person', 'rule']),
          or(
            and(eq(mailThreads.spam, true), eq(mailMessages.folder, 'inbox')),
            and(eq(mailThreads.spam, false), eq(mailMessages.folder, 'spam')),
          ),
        ),
      )
      .limit(MOVES_PER_ROUND);
    if (misplaced.length === 0) return;
    const moves = misplaced.map((one) => {
      const to = one.spam ? 'spam' : 'inbox';
      return { ...one, to, path: pathOf.get(one.folder)!, toPath: pathOf.get(to)!, uid: one.uid! };
    });
    const moved = await servers.move(
      await loginFor(deps, row),
      moves.map(({ path, uid, toPath }) => ({ path, uid, to: toPath })),
    );
    const newUid = new Map(moved.map((one) => [`${one.path}\n${one.uid}`, one.newUid]));
    for (const one of moves) {
      const key = `${one.path}\n${one.uid}`;
      if (!newUid.has(key)) continue;
      // Its new UID where the server told it; else none until the next read finds it there.
      await deps.db
        .update(mailMessages)
        .set({
          folder: one.to,
          folders: [...new Set(one.folders.map((each) => (each === one.folder ? one.to : each)))],
          uid: newUid.get(key) ?? null,
        })
        .where(and(eq(mailMessages.id, one.id), eq(mailMessages.folder, one.folder)));
    }
  } catch (error) {
    if (!(error instanceof MailSignInNeeded))
      deps.log.warn('Mail: a move did not get to the server', { accountId, error });
  } finally {
    moving.delete(accountId);
  }
}

/**
 * The older mails fetched so far stay counted: a folder read as the first time again (the inbox's
 * `htmlRead`) starts its `oldest` at its latest few – the lower one kept was read already.
 */
function keepOldest(before: MailSyncState, after: MailSyncState): MailSyncState {
  const kept: MailSyncState = { ...after };
  for (const [folder, now] of Object.entries(after)) {
    // The deleted mails' Message-IDs hold however the folder is numbered.
    const goneIds = (before[folder] as FolderKept | undefined)?.goneIds;
    if (goneIds && !(kept[folder] as FolderKept).goneIds) {
      const carried: FolderKept = { ...kept[folder]!, goneIds };
      kept[folder] = carried;
    }
    if (before[folder]?.validity !== now.validity) continue;
    const was = before[folder]?.oldest;
    if (was !== undefined && was < (now.oldest ?? Infinity))
      kept[folder] = { ...kept[folder]!, oldest: was };
    // The deleted mails' UIDs too (`FolderKept.gone`) – numbered anew, they mean nothing.
    const gone = (before[folder] as FolderKept).gone;
    if (gone && !(kept[folder] as FolderKept).gone) {
      const carried: FolderKept = { ...kept[folder]!, gone };
      kept[folder] = carried;
    }
  }
  return kept;
}

/**
 * A folder's state as kept, with the UIDs of mails deleted here (`gone`): no tombstone row, so
 * fetching older mails again (`fetchOlder`: „Ältere laden“, a search on the server) skips them –
 * else a deleted one came back. The newest `GONE_KEPT` per folder.
 */
type FolderKept = MailSyncState[string] & {
  gone?: number[];
  goneIds?: string[];
  retry?: MailRetry;
};

/** Mails that could not be kept (the file store away, …): the folder is read from them again. */
interface MailRetry {
  uids: number[];
  /** Every other mail below was taken in already. */
  upTo: number;
  tries: number;
}
/** So many rounds a mail is tried again; one that never goes in must not hold up the rest. */
const RETRY_ROUNDS = 30;

/** What is tried again in a folder – not once it was numbered anew. */
function retryOf(before: MailSyncState, now: MailSyncState, folder: string): MailRetry | undefined {
  const kept = before[folder] as FolderKept | undefined;
  return kept && kept.validity === now[folder]?.validity ? kept.retry : undefined;
}

/** The state after a round, set back to the first mail of a folder that could not be kept. */
function readAgain(
  before: MailSyncState,
  after: MailSyncState,
  missed: ReadonlyMap<string, number[]>,
): MailSyncState {
  const state: MailSyncState = { ...after };
  for (const [folder, uids] of missed) {
    const now = after[folder];
    const last = retryOf(before, after, folder);
    const tries = (last?.tries ?? 0) + 1;
    if (!now || tries > RETRY_ROUNDS) continue;
    // Without its change counter: read marks set meanwhile are looked through whole.
    const { modseq: _modseq, ...place } = now;
    const again: FolderKept = {
      ...place,
      next: Math.min(...uids),
      retry: { uids, upTo: Math.max(now.next, last?.upTo ?? 0), tries },
    };
    state[folder] = again;
  }
  return state;
}

/**
 * The deleted mails' Message-IDs (`FolderKept.goneIds`, kept on each folder they lay in): a copy
 * in another folder (a label) or one filed later (a sent copy) has a UID `gone` never saw.
 */
/** Whom a mailbox has written to (its latest sent mails) – read once a round, when first asked. */
function wroteToOnce(deps: AppDeps, accountId: string): () => Promise<ReadonlySet<string>> {
  let asked: Promise<ReadonlySet<string>> | undefined;
  return () =>
    (asked ??= deps.db
      .select({ to: mailMessages.to, cc: mailMessages.cc, bcc: mailMessages.bcc })
      .from(mailMessages)
      .where(and(eq(mailMessages.accountId, accountId), eq(mailMessages.outgoing, true)))
      .orderBy(desc(mailMessages.sentAt))
      .limit(WROTE_READ)
      .then(
        (rows) =>
          new Set(
            rows.flatMap((one) =>
              [...one.to, ...one.cc, ...one.bcc].map((person) => person.address.toLowerCase()),
            ),
          ),
      ));
}

/** Sent mails `wroteToOnce` reads. */
const WROTE_READ = 1000;

const goneMessageIds = (sync: MailSyncState) =>
  new Set(Object.values(sync).flatMap((one) => (one as FolderKept).goneIds ?? []));
const GONE_KEPT = 2000;

/** Older mails fetched per ask and mailbox at the list's end (`readOlderMail`). */
const OLDER_PER_ASK = 50;
/** A search on the server: the newest hits fetched per folder at most. */
const FOUND_PER_FOLDER = 20;
/** How long a search on the server goes on, all folders together; later folders wait. */
const SEARCH_ON_SERVER_MS = 30_000;
/** How long an ask waits while a round reads the mailbox. */
const TURN_WAIT_MS = 20_000;

/** The mailbox's turn – a round reading it (or another ask) awaited, at most `TURN_WAIT_MS`. */
async function turnFor(accountId: string): Promise<boolean> {
  const until = Date.now() + TURN_WAIT_MS;
  while (working.has(accountId)) {
    if (Date.now() > until) return false;
    await new Promise((done) => setTimeout(done, 200));
  }
  working.add(accountId);
  return true;
}

/** Below which UID a folder holds nothing read yet; null: never read (its first round does it). */
async function oldestRead(deps: AppDeps, row: MailAccountRow, folder: string) {
  const known = row.sync[folder];
  if (!known) return null;
  if (known.oldest !== undefined) return known.oldest;
  // Kept before `oldest` was: its lowest mail here.
  const [low] = await deps.db
    .select({ uid: sql<number | null>`min(${mailMessages.uid})` })
    .from(mailMessages)
    .where(and(eq(mailMessages.accountId, row.id), eq(mailMessages.folder, folder)));
  return low?.uid ?? known.next;
}

/** One's mailboxes in a workspace, or the one asked for – those whose mails are read. */
async function readMailboxes(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  accountId: string | undefined,
) {
  await cloudContext(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        accountId ? eq(mailAccounts.id, accountId) : undefined,
      ),
    );
  return rows.filter((row) => !row.calendarOnly && row.state !== 'signin');
}

/**
 * Older mails than all read (`readOlder`) into the mailbox's folder – fetched in its turn, kept as
 * any (Message-ID: one known stays one), but no new mail: nothing told, the AI not asked. Returns
 * whether more are older still.
 */
async function fetchOlder(
  deps: AppDeps,
  accountId: string,
  folder: string,
  search?: Pick<OlderWanted, 'words' | 'inText' | 'terms'>,
): Promise<boolean> {
  const servers = mailServersOf(deps);
  if (!servers.older) return false;
  // Busy all along: more may come – asked again.
  if (!(await turnFor(accountId))) return true;
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    const known = row?.sync[folder];
    const path =
      row?.folders.find((one) => one.key === folder)?.path ?? (folder === 'inbox' ? 'INBOX' : null);
    if (!row || !known || !path) return false;
    const below = (await oldestRead(deps, row, folder)) ?? 1;
    if (below <= 1) return false;
    const read = await servers.older(await loginFor(deps, row), {
      path,
      folder,
      validity: known.validity,
      below,
      count: search ? FOUND_PER_FOLDER : OLDER_PER_ASK,
      ...(search ?? {}),
    });
    // Numbered anew meanwhile: the next round reads it as the first time.
    if (read.validity !== known.validity) return false;
    const gone = new Set((known as FolderKept).gone ?? []);
    const goneIds = goneMessageIds(row.sync);
    const wrote = wroteToOnce(deps, accountId);
    for (const mail of read.mails.filter((one) => !gone.has(one.uid)))
      try {
        await ingestMail(deps, row, mail, true, goneIds, wrote);
      } catch (error) {
        deps.log.warn('Mail: an older mail could not be read', { accountId, error });
      }
    if (!search)
      await deps.db
        .update(mailAccounts)
        .set({ sync: { ...row.sync, [folder]: { ...known, oldest: read.more ? read.oldest : 1 } } })
        .where(eq(mailAccounts.id, accountId));
    if (read.mails.length > 0) tell(row, null);
    return read.more;
  } finally {
    working.delete(accountId);
  }
}

/**
 * The list's end: older mails of the folder (the side bar's list: the inbox) from the server, of
 * one mailbox or all – `more` while any has older ones still.
 */
export async function readOlderMail(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  ask: { accountId?: string | undefined; folder?: string | undefined },
): Promise<{ more: boolean; failed: boolean }> {
  const rows = await readMailboxes(deps, userId, workspaceId, ask.accountId);
  let more = false;
  let failed = false;
  for (const row of rows)
    try {
      if (await fetchOlder(deps, row.id, ask.folder ?? 'inbox')) more = true;
    } catch (error) {
      // The server away or refusing: asked again later, not „none older“.
      if (!(error instanceof MailSignInNeeded)) failed = true;
      deps.log.warn('Mail: older mails did not come', { accountId: row.id, error });
    }
  return { more, failed };
}

/**
 * A search on the server too: what it finds older than all read (in every folder but the trash) is
 * fetched, so the search here finds it – words as the search here takes them.
 */
export async function searchMailOnServer(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  ask: {
    query: string;
    accountId?: string | undefined;
    inText: boolean;
    /** Post's column heads: only in the folder shown, each column in its fields. */
    folder?: string | undefined;
    columns?: MailColumnSearch | undefined;
  },
): Promise<void> {
  if (searchesColumns(ask.columns)) {
    const columns = ask.columns!;
    const serverWords = (text: string | undefined) =>
      (text ?? '')
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word.length > 1)
        .slice(0, 8);
    const terms = [
      { fields: ['from', 'to', 'cc'] as ImapSearchField[], words: serverWords(columns.person) },
      { fields: ['subject'] as ImapSearchField[], words: serverWords(columns.subject) },
      { fields: ['body'] as ImapSearchField[], words: serverWords(columns.text) },
      // A file's name stands in its part's header, which a body search reads on most servers.
      { fields: ['body'] as ImapSearchField[], words: serverWords(columns.file) },
    ].filter((term) => term.words.length > 0);
    if (terms.length === 0) return;
    const folder = ask.folder ?? 'inbox';
    for (const row of await readMailboxes(deps, userId, workspaceId, ask.accountId))
      try {
        await fetchOlder(deps, row.id, folder, { terms });
      } catch (error) {
        deps.log.warn('Mail: a search on the server failed', { accountId: row.id, error });
      }
    return;
  }
  const words = ask.query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 1)
    .slice(0, 8);
  if (words.length === 0) return;
  const until = Date.now() + SEARCH_ON_SERVER_MS;
  for (const row of await readMailboxes(deps, userId, workspaceId, ask.accountId))
    for (const folder of new Set([
      'inbox',
      ...row.folders.filter((one) => one.role !== 'trash').map((one) => one.key),
    ])) {
      if (Date.now() > until) return;
      try {
        await fetchOlder(deps, row.id, folder, { words, inText: ask.inText });
      } catch (error) {
        deps.log.warn('Mail: a search on the server failed', { accountId: row.id, error });
      }
    }
}

/** How often one's mailboxes are read (`MAIL_SYNC_MINUTES`; never set: every round). */
export async function mailSyncOf(deps: AppDeps, userId: string): Promise<MailSync> {
  const [row] = await deps.db
    .select({ minutes: users.mailSyncMinutes })
    .from(users)
    .where(eq(users.id, userId));
  const minutes = MAIL_SYNC_MINUTES.find((each) => each === row?.minutes) ?? 1;
  return { minutes };
}

export async function setMailSync(
  deps: AppDeps,
  userId: string,
  minutes: number,
): Promise<MailSync> {
  await deps.db
    .update(users)
    .set({ mailSyncMinutes: minutes === 1 ? null : minutes })
    .where(eq(users.id, userId));
  return mailSyncOf(deps, userId);
}

/** Every mailbox, one after the other – the clock's round; a failed one waits a while. */
export async function syncAllMail(deps: AppDeps): Promise<void> {
  const rows = await deps.db
    .select({
      id: mailAccounts.id,
      state: mailAccounts.state,
      lastSyncAt: mailAccounts.lastSyncAt,
      every: users.mailSyncMinutes,
    })
    .from(mailAccounts)
    .innerJoin(users, eq(users.id, mailAccounts.userId))
    // Of someone retired: read no more, so no rule passes anything on.
    .where(and(eq(mailAccounts.calendarOnly, false), isNull(users.blockedAt)));
  const now = deps.clock.now().getTime();
  for (const row of rows) {
    // Waiting for its person to sign in anew: never tried by itself.
    if (row.state === 'signin') continue;
    // Its person reads it when they ask, or less often than every round (a little early is fine:
    // the clock's rounds are a minute apart).
    if (row.every === 0) continue;
    if (row.every && row.lastSyncAt && now - row.lastSyncAt.getTime() < row.every * 60_000 - 30_000)
      continue;
    if (row.state === 'error' && row.lastSyncAt && now - row.lastSyncAt.getTime() < RETRY_FAILED_MS)
      continue;
    await syncMailAccount(deps, row.id);
  }
}

/** Whoever has the mailbox sees the change at once (their mail list is fetched anew). */
export function tell(row: Pick<MailAccountRow, 'workspaceId' | 'userId'>, threadId: string | null) {
  if (!chatLive.open(row.workspaceId)) return;
  chatLive.publish(row.workspaceId, new Set([row.userId]), { type: 'mail', threadId });
}

function people(value: AddressObject | AddressObject[] | undefined): MailPerson[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list
    .flatMap((group) => group.value)
    .flatMap((one) => (one.group ? one.group : [one]))
    .filter((one) => !!one.address)
    .map((one) => ({ address: (one.address ?? '').toLowerCase(), name: one.name || '' }));
}

/**
 * Providers whose receiving server writes the topmost `Authentication-Results` of every mail it
 * takes in: read through their own IMAP, that header is theirs, whatever a sender wrote below
 * it. Their customers' mails often carry no signature of the sender's own domain (Google signs
 * with gappssmtp.com, Microsoft with onmicrosoft.com) or Exchange rewrites them so it breaks.
 * Microsoft names its server as `mx.microsoft.com` (Outlook.com, with a version: `… 1;`) or none.
 */
const PROVIDER_RESULTS: readonly { hosts: readonly string[]; servers: RegExp }[] = [
  { hosts: ['imap.gmail.com', 'imap.googlemail.com'], servers: /^mx\.google\.com$/ },
  {
    hosts: ['outlook.office365.com', 'outlook.office.com', 'imap-mail.outlook.com'],
    servers: /^$|^mx\.microsoft\.com$|(^|\.)(outlook|office365)\.com$/,
  },
];

const providerOf = (imapHost: string) =>
  PROVIDER_RESULTS.find((one) => one.hosts.includes(imapHost.toLowerCase()));

/** Whether the mailbox's provider says in its topmost header: DMARC passed for the From domain. */
export function providerVouches(topResults: string, imapHost: string, fromAddress: string) {
  const provider = providerOf(imapHost);
  if (!provider || !fromAddress) return false;
  const text = topResults.toLowerCase();
  const head = (text.split(';')[0] ?? '').trim();
  const server = head.includes('=') ? '' : (head.split(/\s/)[0] ?? '');
  if (!provider.servers.test(server)) return false;
  const said = /\bdmarc=pass\b[^;]*?\bheader\.from=([a-z0-9.-]+)/.exec(text)?.[1];
  return !!said && said === (fromAddress.split('@')[1] ?? '').toLowerCase();
}

/**
 * How the sender's domain vouched for a mail. `pass`: a DKIM signature of the From address's
 * own domain this server verified (`dkimDomains`), or – read from Gmail's or Microsoft's IMAP –
 * their topmost header saying DMARC passed (`providerVouches`). Never a header elsewhere, which
 * anyone can write where the provider adds none. `fail`: the topmost header says DMARC failed – a
 * warning; a soft SPF result or a list's broken second signature is no reason.
 */
export function authOf(
  topResults: string,
  fromAddress: string,
  signedBy: readonly string[],
  providerSays = false,
): MailAuth {
  if (fromAddress && signedBy.some((domain) => alignedWith(fromAddress, domain))) return 'pass';
  if (providerSays) return 'pass';
  if (/\bdmarc=fail\b/.test(topResults.toLowerCase())) return 'fail';
  return 'none';
}

/** „Am … schrieb …:“ over a quoted mail, at most this long. */
const MAX_QUOTE_HEAD = 1000;
/** A subject is kept up to this long (a header line has 998 characters at most, RFC 5322). */
const MAX_SUBJECT = 2000;

/** What a mail says new: without the quoted mails below („Am … schrieb …:“, „> …“). */
export function freshPart(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  // From here on only quoted (or empty) lines.
  const quotedFrom = lines.findLastIndex((line) => !line.startsWith('>') && !!line.trim()) + 1;
  const cut = lines.findIndex(
    (line, index) =>
      // Such a line is short – over a long one the pattern takes ages.
      line.length <= MAX_QUOTE_HEAD &&
      (/^(am|on)\s.+(schrieb|wrote)[^:]*:\s*$/i.test(line.trim()) ||
        /^-{2,}\s*(original message|ursprüngliche nachricht|weitergeleitete nachricht)/i.test(
          line.trim(),
        ) ||
        (/^(von|from):\s/i.test(line.trim()) &&
          index > 0 &&
          lines[index - 1]?.trim() === '' &&
          /^(gesendet|sent|date|datum):/i.test(lines[index + 1]?.trim() ?? '')) ||
        (line.startsWith('>') && index >= quotedFrom)),
  );
  return (cut >= 0 ? lines.slice(0, cut) : lines).join('\n').trim();
}

/** The subject without „Re:“, „AW:“, „Fwd:“ in front – what a conversation is called. */
export function bareSubject(subject: string): string {
  return subject.replace(/^(\s*(re|aw|wg|fwd?|antw)\s*(\[\d+\])?\s*:\s*)+/i, '').trim();
}

/** The workspace's people with these addresses (lower case) – address → their id. */
export async function colleaguesByAddress(
  deps: AppDeps,
  workspaceId: string,
  addresses: Iterable<string>,
): Promise<Map<string, string>> {
  const wanted = [...new Set([...addresses].map((one) => one.toLowerCase()).filter(Boolean))];
  if (wanted.length === 0) return new Map();
  const rows = await deps.db
    .select({ id: users.id, email: users.email })
    .from(users)
    .innerJoin(workspaceMembers, eq(workspaceMembers.userId, users.id))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        sql`lower(${users.email}) in (${sql.join(
          wanted.map((one) => sql`${one}`),
          sql`, `,
        )})`,
      ),
    );
  return new Map(rows.map((row) => [row.email.toLowerCase(), row.id]));
}

/**
 * The colleague a mail is a chat message from: someone of the workspace (not the mailbox's own
 * person) who wrote it to the mailbox alone or with colleagues only. With anyone from outside on
 * it, it stays a mail conversation – shown as mail (`mailThreadKind`).
 */
async function colleagueOf(
  deps: AppDeps,
  account: MailAccountRow,
  from: string,
  others: readonly MailPerson[],
) {
  const own = account.address.toLowerCase();
  const rest = others.map((one) => one.address).filter((address) => address !== own);
  const known = await colleaguesByAddress(deps, account.workspaceId, [from, ...rest]);
  const id = known.get(from.toLowerCase());
  if (!id || id === account.userId) return null;
  return rest.every((address) => known.has(address)) ? id : null;
}

/**
 * Who is on each conversation (from all its mails) but one's own mailboxes – colleagues with
 * their id, known once for all.
 */
async function peopleOn(
  deps: AppDeps,
  scope: { workspaceId: string; userId: string; own: ReadonlySet<string> },
  rows: readonly Pick<MailMessageRow, 'threadId' | 'from' | 'to' | 'cc' | 'auth'>[],
): Promise<Map<string, MailPerson[]>> {
  const byThread = new Map<string, Map<string, MailPerson>>();
  // A colleague only as who signed a mail here: an address in To/Cc, or a From no domain vouched
  // for, could be anyone's – it stays someone from outside.
  const vouched = new Set<string>();
  for (const row of rows) {
    if (!row.threadId) continue;
    if (row.auth === 'pass' && row.from.address) vouched.add(`${row.threadId} ${row.from.address}`);
    const on = byThread.get(row.threadId) ?? new Map<string, MailPerson>();
    for (const one of [row.from, ...row.to, ...row.cc]) {
      if (!one.address || scope.own.has(one.address)) continue;
      const known = on.get(one.address);
      if (!known || (!known.name && one.name)) on.set(one.address, { ...one });
    }
    byThread.set(row.threadId, on);
  }
  const addresses = [...byThread.values()].flatMap((on) => [...on.keys()]);
  const known = await colleaguesByAddress(deps, scope.workspaceId, addresses);
  return new Map(
    [...byThread].map(([threadId, on]) => [
      threadId,
      [...on.values()].map((one) => {
        const signed = vouched.has(`${threadId} ${one.address}`);
        const id = signed ? (known.get(one.address) ?? null) : null;
        return {
          ...one,
          userId: id === scope.userId ? null : id,
          ...(signed && { vouched: true }),
        };
      }),
    ]),
  );
}

async function keepAttachments(deps: AppDeps, account: MailAccountRow, parsed: ParsedMail) {
  const kept: MailAttachmentRow[] = [];
  for (const attachment of parsed.attachments) {
    // Pictures inside the text (signatures, logos) are no attachments one would keep.
    if (attachment.related || (attachment.contentDisposition === 'inline' && attachment.cid))
      continue;
    if (attachment.size > MAX_ATTACHMENT_BYTES) continue;
    const id = crypto.randomUUID();
    const key = `mail/${account.id}/${id}`;
    await deps.storage.put(key, new Uint8Array(attachment.content));
    kept.push({
      id,
      name: attachment.filename || 'Anhang',
      type: attachment.contentType || 'application/octet-stream',
      size: attachment.size,
      key,
    });
  }
  return kept;
}

/** The pictures the mail's HTML shows from itself (`cid:`), kept in the blob store. */
async function keepInlineImages(
  deps: AppDeps,
  account: MailAccountRow,
  parsed: ParsedMail,
  html: string | null,
) {
  const kept: MailInlineImageRow[] = [];
  if (!html) return kept;
  for (const attachment of parsed.attachments) {
    const cid = attachment.cid?.replace(/^<|>$/g, '');
    if (
      !cid ||
      kept.length >= MAX_INLINE_IMAGES ||
      kept.some((one) => one.cid === cid) ||
      !INLINE_IMAGE_TYPES.includes(attachment.contentType) ||
      attachment.size > MAX_MAIL_IMAGE_BYTES ||
      !html.includes(`cid:${cid}`)
    )
      continue;
    const id = crypto.randomUUID();
    const key = `mail/${account.id}/${id}`;
    await deps.storage.put(key, new Uint8Array(attachment.content));
    kept.push({ id, cid, type: attachment.contentType, size: attachment.size, key });
  }
  return kept;
}

/**
 * Takes one mail in: known already – nothing; a colleague's, vouched for – into the chat with
 * them; else into its conversation (the one it answers, or a new one). Returns the conversation.
 * `older`: fetched from below all read (`fetchOlder`) – a colleague's too stays mail, quietly: no
 * chat message from them now for what they wrote long ago.
 */
export async function ingestMail(
  deps: AppDeps,
  account: MailAccountRow,
  mail: FetchedMail,
  older = false,
  /** Message-IDs deleted here (`goneMessageIds`): never kept again. */
  gone?: ReadonlySet<string>,
  /** Whom the mailbox has written to (`wroteToOnce`) – a sign of a person for its label. */
  wrote?: () => Promise<ReadonlySet<string>>,
): Promise<string | null> {
  if (mail.raw.byteLength > MAX_RAW_BYTES) return null;
  const parsed = await simpleParser(Buffer.from(mail.raw), { skipImageLinks: true });
  const messageId =
    parsed.messageId ??
    `<${createHash('sha256').update(mail.raw).digest('hex').slice(0, 32)}@slider>`;
  if (gone?.has(messageId)) return null;
  const [known] = await deps.db
    .select({
      id: mailMessages.id,
      folder: mailMessages.folder,
      folders: mailMessages.folders,
      uid: mailMessages.uid,
      seen: mailMessages.seen,
      seenPending: mailMessages.seenPending,
      noHtml: sql<boolean>`${mailMessages.html} is null`,
    })
    .from(mailMessages)
    .where(and(eq(mailMessages.accountId, account.id), eq(mailMessages.messageId, messageId)));
  if (known) {
    // Put off here, taken back to the inbox in another mail program (it lay in „Später“ there,
    // turns up anew in the inbox): back in the Posteingang here too, its time gone.
    if (
      known.folder === 'later' &&
      mail.folder === 'inbox' &&
      known.folders.includes('later') &&
      !known.folders.includes('inbox')
    ) {
      await deps.db
        .update(mailMessages)
        .set({
          folder: 'inbox',
          folders: [...known.folders.filter((each) => each !== 'later'), 'inbox'],
          uid: mail.uid,
          snoozedUntil: null,
          ...(mail.seen && !known.seen ? { seen: true } : {}),
        })
        .where(and(eq(mailMessages.id, known.id), eq(mailMessages.folder, 'later')));
      return null;
    }
    // Back from „Später“ unread, its UID there not known by the move: unread there too, not
    // read again by the server's flag (`pushSeen`).
    const unreadBack =
      known.uid === null && known.folder === mail.folder && !known.seen && mail.uid !== null;
    // Kept before mails kept their HTML (read again once, `htmlRead`): it gets it now.
    const html = known.noHtml && parsed.html ? keptMailHtml(parsed.html) : null;
    const inline = await keepInlineImages(deps, account, parsed, html);
    const inlineBytes = inline.reduce((sum, one) => sum + one.size, 0);
    // Known already (sent from here, a copy, another label): it lies in this folder too; read
    // there, it is read here (never unread by a copy); its inbox numbered anew: its new UID.
    const change = {
      ...(!known.folders.includes(mail.folder) ? { folders: [...known.folders, mail.folder] } : {}),
      ...(unreadBack
        ? { seenPending: true }
        : mail.seen && !known.seen && !known.seenPending
          ? { seen: true }
          : {}),
      ...(serverFolder(known) === mail.folder &&
      (ARRIVES.includes(mail.folder) || ['later', 'archive'].includes(mail.folder)) &&
      known.uid !== mail.uid
        ? { uid: mail.uid }
        : {}),
      ...(html
        ? {
            html,
            inlineImages: inline,
            attachmentBytes: sql`${mailMessages.attachmentBytes} + ${inlineBytes}`,
          }
        : {}),
    };
    if (Object.keys(change).length > 0)
      await deps.db.update(mailMessages).set(change).where(eq(mailMessages.id, known.id));
    return null;
  }
  const arrives = ARRIVES.includes(mail.folder);

  const from = people(parsed.from)[0] ?? { address: '', name: '' };
  const to = people(parsed.to);
  const cc = people(parsed.cc);
  const subject = (parsed.subject ?? '').trim().slice(0, MAX_SUBJECT);
  const text = (parsed.text ?? '').trim();
  const sentAt =
    parsed.date && !Number.isNaN(parsed.date.getTime()) ? parsed.date : deps.clock.now();
  // One's own only where one's own mails lie (sent, a folder of one's own): a From with one's
  // address in the inbox or spam is anyone's to write – checked as every mail that arrives, never
  // read at once, never the person's words to the AI.
  const outgoing = from.address === account.address.toLowerCase() && !arrives;
  const topResults = topField(mail.raw, 'authentication-results');
  const auth = authOf(
    topResults,
    from.address,
    outgoing ? [] : await dkimDomains(mail.raw, deps.mailDns),
    !outgoing && providerVouches(topResults, account.imapHost, from.address),
  );
  // Where it goes: one's own rule for its sender first (`mail-rules`; trust only where its domain
  // vouched), else spam as the provider's folder or the instance's filter says (`spamBy`).
  const rule = arrives && !outgoing ? await senderRule(deps, account, from.address, auth) : null;
  const filter =
    !rule && mail.folder === 'inbox' && !outgoing
      ? await filterCheck(deps, mail.raw, { from: from.address, rcpt: account.address })
      : null;
  const spamBy = rule
    ? ('rule' as const)
    : mail.folder === 'spam'
      ? ('server' as const)
      : filter?.spam
        ? ('filter' as const)
        : null;
  const spam = rule ? rule === 'block' : spamBy !== null;
  const spamSymbols = spamBy === 'filter' ? (filter?.symbols ?? null) : null;
  const references = [
    ...(Array.isArray(parsed.references)
      ? parsed.references
      : parsed.references
        ? [parsed.references]
        : []),
  ];
  const inReplyTo = parsed.inReplyTo ?? null;
  const attachments = await keepAttachments(deps, account, parsed);
  const html = parsed.html ? keptMailHtml(parsed.html) : null;
  const inlineImages = await keepInlineImages(deps, account, parsed, html);
  // Kept files whose mail does not get in (the mailbox deleted meanwhile, kept twice) go again.
  const unkeep = () =>
    deleteBlobs(deps, storageBlobs([...attachments, ...inlineImages].map((one) => one.key)));
  try {
    const row = {
      id: crypto.randomUUID(),
      accountId: account.id,
      folder: mail.folder,
      folders: [mail.folder],
      uid: mail.uid,
      messageId,
      inReplyTo,
      references,
      from,
      to,
      cc,
      subject,
      text,
      html,
      inlineImages,
      attachments,
      attachmentBytes: [...attachments, ...inlineImages].reduce((sum, one) => sum + one.size, 0),
      auth,
      outgoing,
      // How to leave the list it came from – only on what came in.
      unsubscribe:
        arrives && !outgoing
          ? unsubscribeOf(
              topField(mail.raw, 'list-unsubscribe'),
              topField(mail.raw, 'list-unsubscribe-post'),
            )
          : null,
      // What kind of mail – only what came in (`mail-label`).
      label:
        arrives && !outgoing
          ? labelOf({
              headers: headerPairs(parsed.headerLines),
              from,
              subject,
              text,
              files: parsed.attachments.map((one) => ({
                filename: one.filename,
                contentType: one.contentType,
              })),
              known: auth === 'pass' && !!wrote && (await wrote()).has(from.address.toLowerCase()),
            })
          : null,
      // As on the server; what one wrote, or found in another folder, is read.
      seen: outgoing || !arrives || mail.seen === true,
      sentAt,
      createdAt: deps.clock.now(),
    };

    const colleague =
      !older && mail.folder === 'inbox' && !spam && !outgoing && auth === 'pass' && from.address
        ? await colleagueOf(deps, account, from.address, [...to, ...cc])
        : null;
    if (colleague) {
      const said = freshPart(text) || text;
      const named =
        attachments.length > 0
          ? `\n\n${attachments.length === 1 ? 'Anhang' : 'Anhänge'}: ${attachments.map((one) => one.name).join(', ')}`
          : '';
      const message = await postFromMail(deps, {
        fromUserId: colleague,
        toUserId: account.userId,
        workspaceId: account.workspaceId,
        subject: bareSubject(subject),
        text: `${said}${named}`,
      });
      const [added] = await deps.db
        .insert(mailMessages)
        .values({ ...row, threadId: null, chatMessageId: message.id })
        .onConflictDoNothing()
        .returning({ id: mailMessages.id });
      if (!added) await unkeep();
      return null;
    }

    const answered = [inReplyTo, ...references].filter((id): id is string => !!id);
    const [earlier] =
      answered.length > 0
        ? await deps.db
            .select({ threadId: mailMessages.threadId })
            .from(mailMessages)
            .where(
              and(
                eq(mailMessages.accountId, account.id),
                inArray(mailMessages.messageId, answered),
                isNotNull(mailMessages.threadId),
              ),
            )
            .limit(1)
        : [];
    let threadId = earlier?.threadId ?? null;
    if (threadId) {
      await deps.db
        .update(mailThreads)
        .set({ lastAt: sql`greatest(${mailThreads.lastAt}, ${sentAt.toISOString()}::timestamptz)` })
        .where(eq(mailThreads.id, threadId));
      // A rule moves the conversation its sender writes into – not one its person placed by hand.
      if (rule)
        await deps.db
          .update(mailThreads)
          .set({ spam, spamBy: 'rule' })
          .where(
            and(eq(mailThreads.id, threadId), sql`${mailThreads.spamBy} is distinct from 'person'`),
          );
      // A reply the filter calls spam, in a conversation its person never answered and nobody
      // placed: out of the way too – where they wrote back, it stays.
      else if (spamBy === 'filter')
        await deps.db
          .update(mailThreads)
          .set({ spam: true, spamBy: 'filter', spamSymbols })
          .where(
            and(
              eq(mailThreads.id, threadId),
              eq(mailThreads.spam, false),
              isNull(mailThreads.spamBy),
              sql`not exists (select 1 from ${mailMessages} where ${mailMessages.threadId} = ${threadId} and ${mailMessages.outgoing})`,
            ),
          );
    } else {
      threadId = crypto.randomUUID();
      await deps.db.insert(mailThreads).values({
        id: threadId,
        accountId: account.id,
        subject: bareSubject(subject) || '(ohne Betreff)',
        spam,
        spamBy,
        spamSymbols,
        lastAt: sentAt,
        // What one sent oneself is read, and what was in another folder before.
        readAt: outgoing || !arrives ? deps.clock.now() : null,
        createdAt: deps.clock.now(),
      });
    }
    const [added] = await deps.db
      .insert(mailMessages)
      .values({ ...row, threadId })
      .onConflictDoNothing()
      .returning({ id: mailMessages.id });
    if (!added) await unkeep();
    // An answer came: one's own mails before it need no reminder („Erinnern, wenn keine Antwort
    // kommt“) – waiting or already in the Posteingang.
    else if (!outgoing)
      await deps.db
        .update(mailMessages)
        .set({ snoozedUntil: null, wokeAt: null })
        .where(
          and(
            eq(mailMessages.threadId, threadId),
            eq(mailMessages.outgoing, true),
            lte(mailMessages.sentAt, sentAt),
            sql`(${mailMessages.snoozedUntil} is not null or ${mailMessages.wokeAt} is not null)`,
          ),
        );
    // New in the inbox, not on the mailbox's first read: its rules answer it, pass it on
    // (`mail-auto`) – in the background, the round goes on.
    if (added && !older && !outgoing && !spam && mail.folder === 'inbox' && account.lastSyncAt)
      later(deps, () =>
        runMailAutoRules(deps, account, {
          headers: new Map(
            headerPairs(parsed.headerLines)
              .toReversed()
              .map(([name, value]) => [name.toLowerCase(), value]),
          ),
          messageId,
          references,
          from,
          to,
          cc,
          subject,
          text,
          html,
          attachments,
          sentAt,
        }).catch((error: unknown) =>
          deps.log.warn('Mail: its rules could not run', { accountId: account.id, error }),
        ),
      );
    return threadId;
  } catch (error) {
    await unkeep();
    throw error;
  }
}

// ── Conversations ──────────────────────────────────────────────────────────

/** Where its HTML marks its signature: the chat view folds it away from there. */
function signatureLineOf(html: string | null): { signatureLine?: string } {
  const line = html ? markedSignature(html) : null;
  return line ? { signatureLine: line } : {};
}

function messageDto(row: MailMessageRow, bySender?: Record<string, string>): MailMessage {
  const set = !row.outgoing && bySender ? senderLabelOf(bySender, row.from.address) : undefined;
  return {
    id: row.id,
    from: row.from,
    to: row.to,
    cc: row.cc,
    subject: row.subject,
    text: row.text,
    sentAt: row.sentAt.toISOString(),
    ...(row.outgoing && row.snoozedUntil ? { remindAt: row.snoozedUntil.toISOString() } : {}),
    outgoing: row.outgoing,
    auth: row.auth,
    attachments: row.attachments.map(({ id, name, type, size }) => ({ id, name, type, size })),
    ...(row.html ? { html: true } : {}),
    ...signatureLineOf(row.html),
    ...(row.outgoing && row.bcc.length > 0 ? { bcc: row.bcc } : {}),
    ...(row.sendState
      ? {
          outbox: {
            state: row.sendState,
            at: (row.sendAt ?? row.sentAt).toISOString(),
            error: row.sendError,
          },
        }
      : {}),
    // Its sender's label one set, else the rules' (a gone „newsletter“: none).
    ...(row.outgoing
      ? {}
      : {
          label: set ?? (row.label && row.label !== 'newsletter' ? row.label : null),
          labelSet: !!set,
        }),
  };
}

/** The other side of a mail: who sent it, or – sent from here – whom it went to. */
/** Who a rule from a conversation is about (`addMailRule`): its latest incoming mail's sender. */
function ruleSenderOf(
  rows: readonly Pick<MailMessageRow, 'from' | 'outgoing' | 'sentAt'>[],
  own: ReadonlySet<string>,
): MailRuleSender | null {
  let latest: (typeof rows)[number] | null = null;
  for (const row of rows)
    if (!row.outgoing && (!latest || latest.sentAt < row.sentAt)) latest = row;
  const address = latest?.from.address.trim().toLowerCase() ?? '';
  if (!address || own.has(address)) return null;
  const domain = ruleDomain(address);
  const ownDomain = [...own].some((one) => ruleDomain(one) === domain);
  return { address, domain: ownDomain ? null : domain };
}

const otherSide = (row: Pick<MailMessageRow, 'outgoing' | 'from' | 'to'>): MailPerson =>
  row.outgoing ? (row.to[0] ?? row.from) : row.from;

/** A mail that came in where new mail arrives (`ARRIVES`), or was written here. */
const arrivedHere = sql`(${mailMessages.folder} in ('inbox', 'spam') or ${mailMessages.uid} is null)`;
const inbound = alias(mailMessages, 'inbound');
/**
 * „Später“ and „Archiv“ (`mail-snooze`): `folder` is where the mail belongs, `folders` where it
 * lies on the server – put off, archived or back and not there yet, the two differ until the move
 * went through (`pushPlaces`). Till then its UID is the other folder's.
 */
const liesIn = (folder: string) =>
  sql`${mailMessages.folders} @> ${JSON.stringify([folder])}::jsonb`;
export const placePending = sql`((${mailMessages.folder} = 'later' and not ${liesIn('later')}) or (${mailMessages.folder} <> 'later' and ${liesIn('later')}) or (${mailMessages.folder} = 'archive' and not ${liesIn('archive')}) or (${mailMessages.folder} = 'inbox' and ${liesIn('archive')} and not ${liesIn('inbox')}))`;
/** The folder its UID is of: where it lies on the server (`placePending`, for one mail). */
export function serverFolder({ folder, folders }: { folder: string; folders: string[] }): string {
  const there =
    folder === 'later' || folder === 'archive'
      ? folders.includes(folder) && (folder === 'later' || !folders.includes('later'))
      : !folders.includes('later') &&
        (folder !== 'inbox' || folders.includes('inbox') || !folders.includes('archive'));
  if (there) return folder;
  return (
    ['later', 'inbox', 'archive'].find((each) => each !== folder && folders.includes(each)) ??
    folder
  );
}
/** „Archiv“ as shown: what belongs there, though the server follows a moment later. */
const inArchive = sql`(${mailMessages.sendState} is null and (${mailMessages.folder} = 'archive' or (${liesIn('archive')} and not ${placePending})))`;
/** When a mail stands in the list: when it came back from „Später“, else when it was sent. */
const listedAt = sql`coalesce(${mailMessages.wokeAt}, ${mailMessages.sentAt})`;
/**
 * The Posteingang's: what came in – and one's own, gone out, in a conversation where something
 * came in, beside what it answers (the user, 2026-12-20: as its conversation and its chat show
 * it). A mail written here that no one answered: Gesendet only.
 */
/**
 * One's own mail whose reminder came with no answer („Erinnern, wenn keine Antwort kommt“,
 * `mail-snooze`): it stands in the Posteingang until it is done.
 */
const reminded = sql`(${mailMessages.outgoing} and ${mailMessages.wokeAt} is not null)`;
const inInbox = sql`(${mailMessages.folder} in ('inbox', 'spam') or ${reminded} or (${mailMessages.outgoing} and ${mailMessages.sendState} is null and exists (select 1 from ${mailMessages} as ${sql.identifier('inbound')} where ${inbound.threadId} = ${mailMessages.threadId} and ${inbound.folder} in ('inbox', 'spam') and not ${inbound.outgoing})))`;
/** „Später“: put off – and one's own mails waiting for an answer, their reminder set. */
const inLater = sql`(${mailMessages.folder} = 'later' or (${mailMessages.outgoing} and ${mailMessages.snoozedUntil} is not null))`;

/** Which conversations a list shows: one mailbox's, one folder's (by its key). */
interface MailThreadFilter {
  accountId?: string | undefined;
  folder?: string | undefined;
  /** Words each to be in its subject or among its people's names and addresses – in any folder. */
  query?: string | undefined;
  /** The words may stand in what its mails say too (the newest mails' – Post's own search). */
  inText?: boolean | undefined;
  /** How many, the newest – more as the list is scrolled down (`LISTED` at first). */
  limit?: number | undefined;
  /** The oldest first (Post's „Datum“ clicked) – over the whole folder, then its first `limit`. */
  oldestFirst?: boolean | undefined;
  /**
   * Post's column heads typed into (the user, 2026-12-19): each column's words, all of them in
   * that column – in the folder shown, as many as the list scrolls to (`threadsByColumns`).
   */
  columns?: MailColumnSearch | undefined;
  /**
   * A row per mail, not per conversation (the user, 2026-12-20): each mail of the conversations
   * found that lies in the folder, as its own row (`messageId`), the newest first.
   */
  perMail?: boolean | undefined;
}

/** What each column head of Post's list was searched for: its people, its subject, its text. */
export interface MailColumnSearch {
  person?: string | undefined;
  subject?: string | undefined;
  text?: string | undefined;
  /** „Anhang“: words in the names of the files its mails carry. */
  file?: string | undefined;
}

const wordsOf = (text: string | undefined) =>
  searchFold(text ?? '')
    .split(/\s+/)
    .filter(Boolean);

/** As many conversations as a list shows at once – the newest; scrolled down, more (`MAX_LISTED`). */
const LISTED = 200;
const MAX_LISTED = 5000;

/** Mails whose text a search reads at most, the newest first (20 000 of 3 KB: about a second). */
const TEXT_SEARCH_MAILS = 20_000;
/** Read in parts of this many: held in memory one part at a time. */
const TEXT_SEARCH_PART = 500;
/** How long one search reads texts; older mails wait for a narrower search. */
const TEXT_SEARCH_MS = 3000;
const EXCERPT_BEFORE = 40;

/** Where the words stand in a text: a line around the first, for the list's preview. */
function excerptOf(text: string, words: string[]) {
  const flat = text.replace(/\s+/g, ' ').trim();
  // Folded letter by letter, each folded place knowing its letter's: folding may change the
  // length (`ﬁ` → `fi`, `İ` → `i̇`), and the excerpt is cut from the text as written.
  let key = '';
  const from: number[] = [];
  let place = 0;
  for (const letter of flat) {
    const folded = searchFold(letter);
    for (let i = 0; i < folded.length; i++) from.push(place);
    key += folded;
    place += letter.length;
  }
  const keyHit = words.map((word) => key.indexOf(word)).find((found) => found >= 0);
  const hit = keyHit === undefined ? 0 : (from[keyHit] ?? 0);
  const at = Math.max(0, hit - EXCERPT_BEFORE);
  return (at > 0 ? '… ' : '') + flat.slice(at, at + SNIPPET).trim();
}

/**
 * The conversations of `mine` whose subject or people hold every word, newest first – read
 * through all of them, not only the newest. `inText`: what the mails say counts too (the newest
 * `TEXT_SEARCH_MAILS`, within `TEXT_SEARCH_MS`), and a conversation found by it shows where. All
 * is sealed in the database, so it is compared here – as Cloud's search in what files say.
 */
async function threadsHolding(
  deps: AppDeps,
  mine: SQL | undefined,
  words: string[],
  inText: boolean,
) {
  const threads = await deps.db
    .select({ id: mailThreads.id, subject: mailThreads.subject })
    .from(mailThreads)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
    .where(mine)
    .orderBy(desc(mailThreads.lastAt));
  const hay = new Map(threads.map((thread) => [thread.id, [thread.subject]]));
  const people = await deps.db
    .select({
      threadId: mailMessages.threadId,
      from: mailMessages.from,
      to: mailMessages.to,
      cc: mailMessages.cc,
    })
    .from(mailMessages)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
    .where(and(mine, isNotNull(mailMessages.threadId)));
  for (const row of people)
    hay
      .get(row.threadId ?? '')
      ?.push(...[row.from, ...row.to, ...row.cc].map((each) => `${each.name} ${each.address}`));
  const keys = new Map(
    threads.map((thread) => [thread.id, searchFold(hay.get(thread.id)!.join(' '))]),
  );
  const holds = (key: string) => words.every((word) => key.includes(word));
  const excerpts = new Map<string, string>();
  if (inText) {
    // Words the subject and people do not hold, looked for in what the mails say.
    const said = new Map<string, string>();
    const until = Date.now() + TEXT_SEARCH_MS;
    for (let part = 0; part < TEXT_SEARCH_MAILS && Date.now() < until; part += TEXT_SEARCH_PART) {
      const rows = await deps.db
        .select({ threadId: mailMessages.threadId, text: mailMessages.text })
        .from(mailMessages)
        .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
        .where(and(mine, isNotNull(mailMessages.threadId)))
        .orderBy(desc(mailMessages.sentAt), mailMessages.id)
        .limit(TEXT_SEARCH_PART)
        .offset(part);
      for (const row of rows) {
        const id = row.threadId ?? '';
        const key = keys.get(id);
        if (key === undefined || holds(key)) continue;
        const text = searchFold(row.text);
        const known = `${said.get(id) ?? ''} ${text}`;
        said.set(id, known);
        if (!excerpts.has(id) && words.some((word) => !key.includes(word) && text.includes(word)))
          excerpts.set(
            id,
            excerptOf(
              row.text,
              words.filter((word) => !key.includes(word)),
            ),
          );
        if (holds(`${key} ${known}`)) keys.set(id, `${key} ${known}`);
      }
      if (rows.length < TEXT_SEARCH_PART) break;
    }
  }
  const found = threads
    .filter((thread) => holds(keys.get(thread.id) ?? ''))
    .slice(0, LISTED)
    .map((thread) => thread.id);
  return { found, excerpts };
}

/**
 * The conversations of `mine` in a folder (`where`) whose columns hold their words – „Absender“
 * among its people's names and addresses (whom it is with, sent or come: the column shows that
 * person), „Betreff“ in its subject, „Inhalt“ in what its mails say (the newest
 * `TEXT_SEARCH_MAILS`, within `TEXT_SEARCH_MS`; found there, its preview shows where). All of them,
 * newest first: the list takes as many as it is scrolled to.
 */
async function threadsByColumns(
  deps: AppDeps,
  where: SQL | undefined,
  mine: SQL | undefined,
  columns: MailColumnSearch,
) {
  const person = wordsOf(columns.person);
  const subject = wordsOf(columns.subject);
  const text = wordsOf(columns.text);
  const file = wordsOf(columns.file);
  const holds = (hay: string, words: string[]) => words.every((word) => hay.includes(word));
  const threads = await deps.db
    .select({ id: mailThreads.id, subject: mailThreads.subject })
    .from(mailThreads)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
    .where(where)
    .orderBy(desc(mailThreads.lastAt));
  let left = new Set(
    threads
      .filter((thread) => holds(searchFold(thread.subject), subject))
      .map((thread) => thread.id),
  );
  if (person.length > 0 && left.size > 0) {
    const people = new Map<string, string>();
    const rows = await deps.db
      .select({
        threadId: mailMessages.threadId,
        from: mailMessages.from,
        to: mailMessages.to,
        cc: mailMessages.cc,
      })
      .from(mailMessages)
      .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
      .where(and(mine, isNotNull(mailMessages.threadId)));
    for (const row of rows) {
      const id = row.threadId ?? '';
      if (!left.has(id)) continue;
      const names = [row.from, ...row.to, ...row.cc].map((each) => `${each.name} ${each.address}`);
      people.set(id, `${people.get(id) ?? ''} ${searchFold(names.join(' '))}`);
    }
    left = new Set([...left].filter((id) => holds(people.get(id) ?? '', person)));
  }
  if (file.length > 0 && left.size > 0) {
    const names = new Map<string, string>();
    const rows = await deps.db
      .select({ threadId: mailMessages.threadId, attachments: mailMessages.attachments })
      .from(mailMessages)
      .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
      .where(and(mine, isNotNull(mailMessages.threadId), sql`${mailMessages.attachmentBytes} > 0`));
    for (const row of rows) {
      const id = row.threadId ?? '';
      if (!left.has(id) || row.attachments.length === 0) continue;
      const these = searchFold(row.attachments.map((one) => one.name).join(' '));
      names.set(id, `${names.get(id) ?? ''} ${these}`);
    }
    left = new Set([...left].filter((id) => holds(names.get(id) ?? '', file)));
  }
  const excerpts = new Map<string, string>();
  if (text.length > 0 && left.size > 0) {
    const said = new Map<string, string>();
    const hit = new Set<string>();
    const until = Date.now() + TEXT_SEARCH_MS;
    for (let part = 0; part < TEXT_SEARCH_MAILS && Date.now() < until; part += TEXT_SEARCH_PART) {
      const rows = await deps.db
        .select({ threadId: mailMessages.threadId, text: mailMessages.text })
        .from(mailMessages)
        .innerJoin(mailAccounts, eq(mailAccounts.id, mailMessages.accountId))
        .where(and(mine, isNotNull(mailMessages.threadId)))
        .orderBy(desc(mailMessages.sentAt), mailMessages.id)
        .limit(TEXT_SEARCH_PART)
        .offset(part);
      for (const row of rows) {
        const id = row.threadId ?? '';
        if (!left.has(id) || hit.has(id)) continue;
        const folded = searchFold(row.text);
        if (!excerpts.has(id) && text.some((word) => folded.includes(word)))
          excerpts.set(id, excerptOf(row.text, text));
        const known = `${said.get(id) ?? ''} ${folded}`;
        said.set(id, known);
        if (holds(known, text)) hit.add(id);
      }
      if (rows.length < TEXT_SEARCH_PART) break;
    }
    left = hit;
  }
  return { found: threads.map((thread) => thread.id).filter((id) => left.has(id)), excerpts };
}

/** Whether any column head holds words. */
const searchesColumns = (columns: MailColumnSearch | undefined) =>
  !!columns &&
  [columns.person, columns.subject, columns.text, columns.file].some(
    (each) => wordsOf(each).length,
  );

/**
 * How many mails lie in the Posteingang (one mailbox's, or all): every one, read or not – the
 * count on its tab (the user, 2026-12-20), as its list shows them, a row per mail. And how many of
 * them are unread: the folded side bar's number (the user, 2026-12-24).
 */
export async function countMailInbox(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  accountId?: string,
  own = true,
  /** „Archiv“: how many lie there (the user, 2026-12-20) – what came in, as its list shows. */
  folder: 'inbox' | 'archive' = 'inbox',
): Promise<{ count: number; unread: number }> {
  await cloudContext(deps.db, workspaceId, userId);
  const [row] = await deps.db
    .select({
      count: count(),
      unread: sql<number>`(count(*) filter (where not ${mailMessages.outgoing} and not ${mailMessages.seen}))::int`,
    })
    .from(mailMessages)
    .innerJoin(mailThreads, eq(mailThreads.id, mailMessages.threadId))
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        accountId ? eq(mailAccounts.id, accountId) : undefined,
        // Without one's own replies (the user's „Filter“): what came in only.
        folder === 'archive'
          ? sql`(not ${mailThreads.spam} and ${mailMessages.folder} = 'archive' and not ${mailMessages.outgoing})`
          : sql`(not ${mailThreads.spam} and ${own ? inInbox : sql`(${mailMessages.folder} in ('inbox', 'spam') or ${reminded})`})`,
      ),
    );
  return row ?? { count: 0, unread: 0 };
}

/**
 * A person's mail conversations in a workspace, newest first. Without a folder: the side bar's –
 * what came in to the inbox or the spam folder, or was written here, and spam. A folder: the
 * conversations with a mail in it (not spam) – `inbox` those of the side bar but spam, `spam`
 * every one marked spam (by the server's folder, the AI or its person). A query: those that hold it,
 * wherever they lie (`threadsHolding`) – found by their text, its preview is where it says so.
 */
export async function listMailThreads(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  filter: MailThreadFilter = {},
): Promise<MailThreadSummary[]> {
  await cloudContext(deps.db, workspaceId, userId);
  const mine = and(
    eq(mailAccounts.workspaceId, workspaceId),
    eq(mailAccounts.userId, userId),
    filter.accountId ? eq(mailAccounts.id, filter.accountId) : undefined,
  );
  const words = searchFold(filter.query ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const searched =
    words.length > 0 ? await threadsHolding(deps, mine, words, filter.inText ?? false) : null;
  const found = searched?.found ?? null;
  if (found?.length === 0) return [];
  const has = (condition: ReturnType<typeof sql>) =>
    sql`exists (select 1 from ${mailMessages} where ${mailMessages.threadId} = ${mailThreads.id} and ${condition})`;
  const { folder } = filter;
  const inFolder =
    folder === undefined
      ? sql`(${mailThreads.spam} or ${has(arrivedHere)})`
      : folder === 'spam'
        ? sql`${mailThreads.spam}`
        : folder === MAIL_OUTBOX
          ? has(sql`${mailMessages.sendState} is not null`)
          : folder === 'inbox'
            ? sql`(not ${mailThreads.spam} and ${has(inInbox)})`
            : folder === 'later'
              ? sql`(not ${mailThreads.spam} and ${has(inLater)})`
              : folder === 'archive'
                ? sql`(not ${mailThreads.spam} and ${has(inArchive)})`
                : sql`(not ${mailThreads.spam} and ${has(sql`${mailMessages.folders} @> ${JSON.stringify([folder])}::jsonb and ${mailMessages.sendState} is null`)})`;
  // The column heads: within the folder shown (with words in the toolbar's field as well: those
  // of its hits that lie there).
  const byColumns = searchesColumns(filter.columns)
    ? await threadsByColumns(deps, and(mine, inFolder), mine, filter.columns!)
    : null;
  if (byColumns?.found.length === 0) return [];
  const limit = Math.min(Math.max(filter.limit ?? LISTED, 1), MAX_LISTED);
  const oldestFirst = filter.oldestFirst === true;
  // A row per mail, the folder as it is (no words): the newest `limit` mails that lie in it – not
  // the newest conversations, whose older mails would crowd out others' newer ones.
  const mailLies =
    folder === undefined
      ? sql`(case when ${mailThreads.spam} then not ${mailMessages.outgoing} else ${arrivedHere} end)`
      : folder === 'spam'
        ? sql`(${mailThreads.spam} and not ${mailMessages.outgoing})`
        : folder === MAIL_OUTBOX
          ? sql`${mailMessages.sendState} is not null`
          : folder === 'inbox'
            ? sql`(not ${mailThreads.spam} and ${inInbox})`
            : folder === 'later'
              ? sql`(not ${mailThreads.spam} and ${inLater})`
              : folder === 'archive'
                ? sql`(not ${mailThreads.spam} and ${inArchive})`
                : sql`(not ${mailThreads.spam} and ${mailMessages.folders} @> ${JSON.stringify([folder])}::jsonb and ${mailMessages.sendState} is null)`;
  const pickedMails =
    filter.perMail && !found && !byColumns
      ? await deps.db
          .select({ id: mailMessages.id, threadId: mailMessages.threadId })
          .from(mailMessages)
          .innerJoin(mailThreads, eq(mailThreads.id, mailMessages.threadId))
          .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
          .where(and(mine, mailLies))
          // Back from „Später“: on top, by when it came back (`wokeAt`).
          .orderBy(
            ...(oldestFirst
              ? [asc(listedAt), asc(mailMessages.id)]
              : [desc(listedAt), desc(mailMessages.id)]),
          )
          .limit(limit)
      : null;
  if (pickedMails?.length === 0) return [];
  const pickedThreads = pickedMails && [
    ...new Set(pickedMails.flatMap((one) => (one.threadId ? [one.threadId] : []))),
  ];
  const threads = await deps.db
    .select({ thread: mailThreads })
    .from(mailThreads)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
    .where(
      and(
        mine,
        pickedThreads
          ? inArray(mailThreads.id, pickedThreads)
          : byColumns
            ? and(inFolder, inArray(mailThreads.id, byColumns.found))
            : found
              ? inArray(mailThreads.id, found)
              : inFolder,
        byColumns && found ? inArray(mailThreads.id, found) : undefined,
      ),
    )
    // The same order however many: one as old as another stays where it was.
    .orderBy(
      ...(oldestFirst
        ? [asc(mailThreads.lastAt), asc(mailThreads.id)]
        : [desc(mailThreads.lastAt), desc(mailThreads.id)]),
    )
    .limit(pickedThreads ? pickedThreads.length : limit);
  if (threads.length === 0) return [];
  const ids = threads.map((row) => row.thread.id);
  const latest = await deps.db
    .selectDistinctOn([mailMessages.threadId], {
      threadId: mailMessages.threadId,
      outgoing: mailMessages.outgoing,
      from: mailMessages.from,
      to: mailMessages.to,
      text: mailMessages.text,
      // Only whether there is one: a mail's HTML is large, and deciphering it holds up everyone.
      html: sql<boolean>`${mailMessages.html} is not null`,
    })
    .from(mailMessages)
    .where(inArray(mailMessages.threadId, ids))
    .orderBy(mailMessages.threadId, desc(mailMessages.sentAt));
  const byThread = new Map(latest.map((row) => [row.threadId, row]));
  const counts = await deps.db
    .select({ threadId: mailMessages.threadId, count: sql<number>`count(*)::int` })
    .from(mailMessages)
    .where(
      and(
        inArray(mailMessages.threadId, ids),
        eq(mailMessages.outgoing, false),
        inArray(mailMessages.folder, ARRIVES),
        eq(mailMessages.seen, false),
      ),
    )
    .groupBy(mailMessages.threadId);
  const unread = new Map(counts.map((row) => [row.threadId, row.count]));
  // Who is on each – from all its mails.
  const everyone = await deps.db
    .select({
      threadId: mailMessages.threadId,
      from: mailMessages.from,
      to: mailMessages.to,
      cc: mailMessages.cc,
      auth: mailMessages.auth,
      outgoing: mailMessages.outgoing,
      sentAt: mailMessages.sentAt,
      attachments: mailMessages.attachments,
      label: mailMessages.label,
      unsubscribe: mailMessages.unsubscribe,
      inReplyTo: mailMessages.inReplyTo,
    })
    .from(mailMessages)
    .where(inArray(mailMessages.threadId, ids));
  const mailsOf = new Map<string, typeof everyone>();
  for (const row of everyone) {
    if (!row.threadId) continue;
    const mails = mailsOf.get(row.threadId);
    if (mails) mails.push(row);
    else mailsOf.set(row.threadId, [row]);
  }
  const own = await deps.db
    .select({ address: mailAccounts.address })
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        eq(mailAccounts.calendarOnly, false),
      ),
    );
  const peopleOf = await peopleOn(
    deps,
    { workspaceId, userId, own: new Set(own.map((row) => row.address.toLowerCase())) },
    everyone,
  );
  const ownAddresses = new Set(own.map((row) => row.address.trim().toLowerCase()));
  const bySender = await senderLabels(deps, userId);
  const summaries = threads.flatMap(({ thread }) => {
    const last = byThread.get(thread.id);
    if (!last) return [];
    return [
      {
        id: thread.id,
        accountId: thread.accountId,
        subject: thread.subject,
        person: otherSide(last),
        people: peopleOf.get(thread.id) ?? [],
        // Found by what a mail says: where it says so.
        snippet:
          searched?.excerpts.get(thread.id) ??
          byColumns?.excerpts.get(thread.id) ??
          // One's own written with marks: its words without them.
          ((words) => (freshPart(words) || words).replace(/\s+/g, ' ').slice(0, SNIPPET))(
            last.outgoing && last.html ? markupPlain(last.text) : last.text,
          ),
        unread: unread.get(thread.id) ?? 0,
        spam: thread.spam,
        spamBy: thread.spamBy,
        spamSymbols: thread.spamSymbols ?? null,
        ruleSender: ruleSenderOf(mailsOf.get(thread.id) ?? [], ownAddresses),
        // One's own label for the sender first („Label“ in the row's menu), else the rules'.
        ...((set) =>
          set
            ? { label: set, labelSet: true }
            : { label: threadLabel(mailsOf.get(thread.id) ?? [], thread.subject) })(
          senderLabelOf(
            bySender,
            ruleSenderOf(mailsOf.get(thread.id) ?? [], ownAddresses)?.address,
          ),
        ),
        attachments: (mailsOf.get(thread.id) ?? []).reduce(
          (sum, mail) => sum + mail.attachments.length,
          0,
        ),
        files: (mailsOf.get(thread.id) ?? [])
          .toSorted((a, b) => b.sentAt.getTime() - a.sentAt.getTime())
          .flatMap((mail) => mail.attachments)
          .slice(0, MAIL_LISTED_FILES)
          .map((file) => ({ id: file.id, name: file.name, type: file.type })),
        updatedAt: thread.lastAt.toISOString(),
      },
    ];
  });
  if (!filter.perMail) return summaries;
  return mailRowsOf(deps, summaries, filter, {
    bySender,
    searched: !!found,
    only: pickedMails ? new Set(pickedMails.map((one) => one.id)) : null,
  });
}

/**
 * Each conversation's mails that lie in the folder, a row each – the conversation's summary with
 * the mail's own sender, subject, words, files, date and read state (`messageId` its id).
 */
async function mailRowsOf(
  deps: AppDeps,
  summaries: MailThreadSummary[],
  filter: MailThreadFilter,
  {
    bySender,
    searched,
    only,
  }: {
    /** One's labels for senders (`senderLabels`): a row's own sender's beats the rules'. */
    bySender: Record<string, string>;
    searched: boolean;
    /** The mails picked as the newest of the folder: those alone. */
    only: Set<string> | null;
  },
): Promise<MailThreadSummary[]> {
  if (summaries.length === 0) return [];
  const mails = await deps.db
    .select({
      id: mailMessages.id,
      threadId: mailMessages.threadId,
      folder: mailMessages.folder,
      folders: mailMessages.folders,
      uid: mailMessages.uid,
      sendState: mailMessages.sendState,
      seen: mailMessages.seen,
      outgoing: mailMessages.outgoing,
      from: mailMessages.from,
      to: mailMessages.to,
      subject: mailMessages.subject,
      text: mailMessages.text,
      html: sql<boolean>`${mailMessages.html} is not null`,
      attachments: mailMessages.attachments,
      label: mailMessages.label,
      sentAt: mailMessages.sentAt,
      wokeAt: mailMessages.wokeAt,
      snoozedUntil: mailMessages.snoozedUntil,
    })
    .from(mailMessages)
    .where(
      and(
        inArray(
          mailMessages.threadId,
          summaries.map((one) => one.id),
        ),
        only ? inArray(mailMessages.id, [...only]) : undefined,
      ),
    );
  const { folder } = filter;
  const arrived = (mail: (typeof mails)[number]) =>
    ARRIVES.includes(mail.folder) || mail.uid === null;
  const lies = (mail: (typeof mails)[number], spam: boolean) =>
    folder === undefined
      ? searched || (spam ? !mail.outgoing : arrived(mail))
      : folder === 'spam'
        ? !mail.outgoing
        : folder === MAIL_OUTBOX
          ? mail.sendState !== null
          : folder === 'inbox'
            ? ARRIVES.includes(mail.folder) ||
              (mail.outgoing && mail.wokeAt !== null) ||
              (mail.outgoing &&
                mail.sendState === null &&
                mail.threadId !== null &&
                answered.has(mail.threadId))
            : folder === 'later'
              ? mail.folder === 'later' || (mail.outgoing && mail.snoozedUntil !== null)
              : (folder === 'archive' && serverFolder(mail) !== mail.folder
                  ? mail.folder === 'archive'
                  : mail.folders.includes(folder)) && mail.sendState === null;
  // Conversations where something came in: one's own mails of them lie in the Posteingang too.
  const answered = new Set(
    mails.flatMap((mail) =>
      !mail.outgoing && ARRIVES.includes(mail.folder) && mail.threadId ? [mail.threadId] : [],
    ),
  );
  const byId = new Map(summaries.map((one) => [one.id, one]));
  const rows = mails.flatMap((mail) => {
    const summary = mail.threadId ? byId.get(mail.threadId) : undefined;
    if (!summary || (only ? !only.has(mail.id) : !lies(mail, summary.spam))) return [];
    const words = mail.outgoing && mail.html ? markupPlain(mail.text) : mail.text;
    const set = mail.outgoing ? undefined : senderLabelOf(bySender, mail.from.address);
    return [
      {
        ...summary,
        messageId: mail.id,
        subject: mail.subject.trim() || summary.subject,
        person: otherSide(mail),
        snippet: (freshPart(words) || words).replace(/\s+/g, ' ').slice(0, SNIPPET),
        unread: !mail.outgoing && ARRIVES.includes(mail.folder) && !mail.seen ? 1 : 0,
        // Its sender's label one set, else its own (a gone „newsletter“: the conversation's).
        label: mail.outgoing
          ? null
          : (set ??
            (mail.label && mail.label !== 'newsletter'
              ? mail.label
              : summary.labelSet
                ? null
                : summary.label) ??
            null),
        labelSet: !!set,
        outgoing: mail.outgoing,
        ...(mail.outgoing && mail.to.length > 1 ? { moreTo: mail.to.length - 1 } : {}),
        attachments: mail.attachments.length,
        files: mail.attachments
          .slice(0, MAIL_LISTED_FILES)
          .map((file) => ({ id: file.id, name: file.name, type: file.type })),
        // Back from „Später“: on top by when it came back, its date still when it was sent.
        updatedAt: (mail.wokeAt ?? mail.sentAt).toISOString(),
        ...(mail.wokeAt ? { sentAt: mail.sentAt.toISOString() } : {}),
        // One's own, no answer by its reminder: in the Posteingang until done.
        ...(mail.outgoing && mail.wokeAt ? { reminded: true } : {}),
        ...(mail.snoozedUntil ? { snoozedUntil: mail.snoozedUntil.toISOString() } : {}),
      },
    ];
  });
  return rows.toSorted((a, b) =>
    filter.oldestFirst
      ? a.updatedAt.localeCompare(b.updatedAt)
      : b.updatedAt.localeCompare(a.updatedAt),
  );
}

/**
 * A conversation's label: its latest received mail's (`mail-label`) – one kept before 0210 from
 * what was kept of it. `null`: none received, or not sure.
 */
function threadLabel(
  mails: readonly {
    outgoing: boolean;
    sentAt: Date;
    label: string | null;
    from: MailPerson;
    unsubscribe: unknown;
    inReplyTo: string | null;
    attachments: readonly { name: string; type: string }[];
  }[],
  subject: string,
): string | null {
  const latest = mails
    .filter((mail) => !mail.outgoing)
    .reduce<(typeof mails)[number] | null>(
      (best, mail) => (!best || mail.sentAt > best.sentAt ? mail : best),
      null,
    );
  if (!latest) return null;
  // „newsletter“ is gone (split into „news“ and „promotion“, 2026-12-20): kept ones anew.
  return latest.label && latest.label !== 'newsletter'
    ? latest.label
    : keptLabelOf({ ...latest, subject });
}

/** A conversation and its mailbox, for its person alone (anyone else: 404). */
export async function ownThread(deps: AppDeps, userId: string, threadId: string) {
  const [found] = await deps.db
    .select({ thread: mailThreads, account: mailAccounts })
    .from(mailThreads)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
    .where(eq(mailThreads.id, threadId));
  if (!found || found.account.userId !== userId) throw notFound('Diese Mail gibt es nicht.');
  await requireRole(deps.db, found.account.workspaceId, userId);
  return found;
}

export async function threadMessages(deps: AppDeps, threadId: string) {
  return (
    deps.db
      .select()
      .from(mailMessages)
      .where(eq(mailMessages.threadId, threadId))
      // Sent in the same second: as they came in (an update moves a row, the order stays).
      .orderBy(mailMessages.sentAt, mailMessages.createdAt)
  );
}

function threadDto(
  thread: MailThreadRow,
  account: MailAccountRow,
  rows: MailMessageRow[],
  people: MailPerson[],
  bySender: Record<string, string>,
): MailThread {
  return {
    id: thread.id,
    account: { id: account.id, address: account.address },
    subject: thread.subject,
    people,
    spam: thread.spam,
    spamBy: thread.spamBy,
    spamSymbols: thread.spamSymbols ?? null,
    ruleSender: ruleSenderOf(rows, new Set([account.address.trim().toLowerCase()])),
    messages: rows.map((row) => messageDto(row, bySender)),
  };
}

export async function getMailThread(
  deps: AppDeps,
  userId: string,
  threadId: string,
): Promise<MailThread> {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const rows = await threadMessages(deps, threadId);
  const people = await peopleOn(
    deps,
    { workspaceId: account.workspaceId, userId, own: new Set([account.address.toLowerCase()]) },
    rows,
  );
  return threadDto(
    thread,
    account,
    rows,
    people.get(thread.id) ?? [],
    await senderLabels(deps, userId),
  );
}

/**
 * Read: nothing new in it any more – here at once, on the server in the background. With
 * `messageId` that mail alone (a row per mail); the conversation read once none is left new.
 */
export async function readMailThread(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId?: string,
) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const now = deps.clock.now();
  if (messageId) {
    const marked = await deps.db
      .update(mailMessages)
      .set({ seen: true, seenPending: sql`${mailMessages.uid} is not null` })
      .where(
        and(
          eq(mailMessages.threadId, thread.id),
          eq(mailMessages.id, messageId),
          eq(mailMessages.seen, false),
        ),
      )
      .returning({ uid: mailMessages.uid });
    if (marked.some((one) => one.uid !== null)) later(deps, () => pushSeen(deps, account.id));
    const [left] = await deps.db
      .select({ id: mailMessages.id })
      .from(mailMessages)
      .where(
        and(
          eq(mailMessages.threadId, thread.id),
          eq(mailMessages.seen, false),
          eq(mailMessages.outgoing, false),
          inArray(mailMessages.folder, ARRIVES),
        ),
      )
      .limit(1);
    if (!left)
      await deps.db.update(mailThreads).set({ readAt: now }).where(eq(mailThreads.id, thread.id));
  } else {
    await deps.db.update(mailThreads).set({ readAt: now }).where(eq(mailThreads.id, thread.id));
    await markThreadSeen(deps, account, thread.id);
  }
  tell(account, thread.id);
}

/**
 * Unread again, as a mail program does it: its latest mail that came in is new once more – the
 * count is back, and on the server too (`pushSeen`). One that never came in (only one's own) stays.
 */
export async function unreadMailThread(
  deps: AppDeps,
  userId: string,
  threadId: string,
  /** That mail new again (a row per mail), not the conversation's latest. */
  messageId?: string,
) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const [latest] = await deps.db
    .select({ id: mailMessages.id, uid: mailMessages.uid })
    .from(mailMessages)
    .where(
      and(
        eq(mailMessages.threadId, thread.id),
        messageId ? eq(mailMessages.id, messageId) : undefined,
        eq(mailMessages.outgoing, false),
        inArray(mailMessages.folder, ARRIVES),
      ),
    )
    .orderBy(desc(mailMessages.sentAt))
    .limit(1);
  if (!latest) return;
  await deps.db
    .update(mailMessages)
    .set({ seen: false, seenPending: latest.uid !== null })
    .where(eq(mailMessages.id, latest.id));
  await deps.db.update(mailThreads).set({ readAt: null }).where(eq(mailThreads.id, thread.id));
  if (latest.uid !== null) later(deps, () => pushSeen(deps, account.id));
  tell(account, thread.id);
}

/** Its mails read; those from the server set read there too (`pushSeen`, in the background). */
async function markThreadSeen(deps: AppDeps, account: MailAccountRow, threadId: string) {
  const marked = await deps.db
    .update(mailMessages)
    .set({ seen: true, seenPending: sql`${mailMessages.uid} is not null` })
    .where(and(eq(mailMessages.threadId, threadId), eq(mailMessages.seen, false)))
    .returning({ uid: mailMessages.uid });
  if (marked.some((one) => one.uid !== null)) later(deps, () => pushSeen(deps, account.id));
}

/**
 * Archived (the user, 2026-12-20: inbox zero): its mails in the inbox go to the mailbox's archive –
 * that mail alone, or all of its conversation; `archive: false` back to the inbox. Here at once, on
 * the server in the background, as a mail program moves them. An answer later lands in the inbox
 * alone; opened, the conversation shows all its mails. Its own answers leave the inbox with them.
 */
export async function archiveMail(
  deps: AppDeps,
  userId: string,
  threadId: string,
  archive: boolean,
  /** Those mails alone (one, or those „Rückgängig“ brings back); left out, the conversation's. */
  messageId?: string | readonly string[],
): Promise<string[]> {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const from = archive ? 'inbox' : 'archive';
  const to = archive ? 'archive' : 'inbox';
  const all = await threadMessages(deps, thread.id);
  const named = messageId === undefined ? null : new Set<string>([messageId].flat());
  // One's own reminded of (no answer came), named: done – out of the Posteingang; undone – back.
  const ownNamed = named ? all.filter((one) => named.has(one.id) && one.outgoing) : [];
  for (const own of ownNamed)
    await deps.db
      .update(mailMessages)
      .set({ wokeAt: archive ? null : (own.wokeAt ?? deps.clock.now()) })
      .where(eq(mailMessages.id, own.id));
  if (ownNamed.length > 0) tell(account, thread.id);
  // The whole conversation done: one's own reminded of leave the Posteingang too.
  const remindedHere =
    archive && !named ? all.filter((one) => one.outgoing && one.wokeAt !== null) : [];
  if (remindedHere.length > 0) {
    await deps.db
      .update(mailMessages)
      .set({ wokeAt: null })
      .where(
        inArray(
          mailMessages.id,
          remindedHere.map((one) => one.id),
        ),
      );
    tell(account, thread.id);
  }
  const rows = all.filter(
    (one) => one.folder === from && !one.outgoing && (!named || named.has(one.id)),
  );
  // What went (or came back): „Rückgängig“ names exactly these.
  const moved = [...ownNamed, ...remindedHere, ...rows].map((one) => one.id);
  if (rows.length === 0) return moved;
  const pathOf = new Map(account.folders.map((one) => [one.key, one.path]));
  if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
  const onServer = rows.filter((one) => one.uid !== null);
  if (onServer.length > 0 && !pathOf.has('archive')) {
    // None there: made, as a mail program does – in a shared mailbox too (the user, 2026-12-23).
    const make = mailServersOf(deps).makeFolder;
    const login = await loginFor(deps, account);
    if (!make) throw badRequest('Dieses Postfach hat keinen Archiv-Ordner.');
    const path = await make(login, ARCHIVE_FOLDER).catch((error: unknown) => {
      throw badRequest(
        `Der Archiv-Ordner ließ sich nicht anlegen: ${error instanceof Error ? error.message : error}`,
      );
    });
    pathOf.set('archive', path);
    const entry: MailFolderEntry = { key: 'archive', path, name: 'Archiv', role: 'archive' };
    account.folders = [...account.folders.filter((one) => one.key !== 'archive'), entry];
    await deps.db
      .update(mailAccounts)
      .set({ folders: account.folders })
      .where(eq(mailAccounts.id, account.id));
  }
  for (const one of rows) {
    // On the server it lies where it did until `pushPlaces` moved it – there already („Rückgängig“
    // before it went), nothing to move.
    const there = one.uid === null || serverFolder(one) === to;
    await deps.db
      .update(mailMessages)
      .set({
        folder: to,
        folders: there
          ? [...new Set([...one.folders.filter((each) => each !== from), to])]
          : one.folders.filter((each) => each !== to),
      })
      .where(and(eq(mailMessages.id, one.id), eq(mailMessages.folder, from)));
  }
  tell(account, thread.id);
  later(deps, () => pushPlaces(deps, account.id));
  return moved;
}

/**
 * Spam, or not after all – it moves out of the way (or back), on the server too (`pushMoves`); the
 * AI no longer moves it.
 */
export async function markMailSpam(
  deps: AppDeps,
  userId: string,
  threadId: string,
  spam: boolean,
  /**
   * That mail alone (a row per mail, the user, 2026-12-20): marked spam, it leaves its
   * conversation for one of its own, which is spam – the rest stays where it is.
   */
  messageId?: string,
) {
  const owned = await ownThread(deps, userId, threadId);
  const { account } = owned;
  let { thread } = owned;
  if (messageId && spam) {
    const rows = await threadMessages(deps, thread.id);
    const row = rows.find((one) => one.id === messageId);
    if (!row) throw notFound('Diese Mail gibt es nicht.');
    const rest = rows.filter((one) => one.id !== messageId);
    if (rest.length > 0) {
      const now = deps.clock.now();
      const own = {
        id: crypto.randomUUID(),
        accountId: account.id,
        subject: bareSubject(row.subject) || thread.subject,
        lastAt: row.sentAt,
        readAt: row.seen ? now : null,
        createdAt: now,
      };
      await deps.db.insert(mailThreads).values(own);
      await deps.db
        .update(mailMessages)
        .set({ threadId: own.id })
        .where(eq(mailMessages.id, row.id));
      const lastAt = rest.reduce((at, one) => (one.sentAt > at ? one.sentAt : at), rest[0]!.sentAt);
      await deps.db.update(mailThreads).set({ lastAt }).where(eq(mailThreads.id, thread.id));
      tell(account, thread.id);
      [thread] = (await deps.db.select().from(mailThreads).where(eq(mailThreads.id, own.id))) as [
        typeof thread,
      ];
    }
  }
  await deps.db
    .update(mailThreads)
    .set({ spam, spamBy: 'person', spamSymbols: null })
    .where(eq(mailThreads.id, thread.id));
  tell(account, thread.id);
  // On the server too (in the background), as a mail program moves it.
  later(deps, () => pushMoves(deps, account.id));
  // What its person decided teaches the instance's filter (in the background).
  filterLearn(deps, await threadMessages(deps, thread.id), spam);
}

/** Deletes a mail conversation here (on the server it stays) – fetched again never (`keepGone`). */
export async function deleteMailThread(deps: AppDeps, userId: string, threadId: string) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const rows = await threadMessages(deps, thread.id);
  await deps.db.delete(mailThreads).where(eq(mailThreads.id, thread.id));
  for (const row of rows)
    for (const one of [...row.attachments, ...row.inlineImages]) {
      await deps.storage.delete(one.key);
      // Its small picture in the list, if one was drawn (`mailAttachmentPreview`).
      await deps.storage.delete(`${one.key}.preview`);
    }
  tell(account, null);
  // Not awaited: a round reading the mailbox may hold its turn a while – the answer does not wait.
  void keepGone(deps, account.id, rows).catch((error: unknown) =>
    deps.log.warn('Mail: deleted mails not kept as gone', { accountId: account.id, error }),
  );
}

/**
 * Deletes one mail of a conversation here (on the server it stays, `keepGone`) – the last one,
 * the conversation with it (the user, 2026-12-20: a row per mail, deleted alone).
 */
export async function deleteMailMessage(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const rows = await threadMessages(deps, thread.id);
  const row = rows.find((one) => one.id === messageId);
  if (!row) throw notFound('Diese Mail gibt es nicht.');
  const rest = rows.filter((one) => one.id !== messageId);
  if (rest.length === 0) await deps.db.delete(mailThreads).where(eq(mailThreads.id, thread.id));
  else {
    await deps.db.delete(mailMessages).where(eq(mailMessages.id, row.id));
    const lastAt = rest.reduce((at, one) => (one.sentAt > at ? one.sentAt : at), rest[0]!.sentAt);
    await deps.db.update(mailThreads).set({ lastAt }).where(eq(mailThreads.id, thread.id));
  }
  for (const one of [...row.attachments, ...row.inlineImages]) {
    await deps.storage.delete(one.key);
    await deps.storage.delete(`${one.key}.preview`);
  }
  tell(account, rest.length === 0 ? null : thread.id);
  void keepGone(deps, account.id, [row]).catch((error: unknown) =>
    deps.log.warn('Mail: deleted mails not kept as gone', { accountId: account.id, error }),
  );
}

/** The deleted mails' UIDs kept per folder (`FolderKept.gone`) – in the mailbox's turn. */
async function keepGone(
  deps: AppDeps,
  accountId: string,
  rows: readonly { folder: string; folders: string[]; uid: number | null; messageId: string }[],
) {
  const byFolder = new Map<string, number[]>();
  const idsByFolder = new Map<string, string[]>();
  for (const row of rows) {
    const at = serverFolder(row);
    if (row.uid !== null) byFolder.set(at, [...(byFolder.get(at) ?? []), row.uid]);
    for (const folder of new Set([row.folder, ...row.folders]))
      idsByFolder.set(folder, [...(idsByFolder.get(folder) ?? []), row.messageId]);
  }
  if (idsByFolder.size === 0) return;
  // A round reading the mailbox writes its whole state: not meanwhile.
  if (!(await turnFor(accountId))) {
    deps.log.warn('Mail: deleted mails not kept as gone', { accountId });
    return;
  }
  try {
    const [row] = await deps.db.select().from(mailAccounts).where(eq(mailAccounts.id, accountId));
    if (!row) return;
    const sync: MailSyncState = { ...row.sync };
    for (const folder of idsByFolder.keys()) {
      const known = sync[folder] as FolderKept | undefined;
      if (!known) continue;
      const uids = byFolder.get(folder) ?? [];
      const kept: FolderKept = {
        ...known,
        gone: [...(known.gone ?? []), ...uids].slice(-GONE_KEPT),
        goneIds: [...(known.goneIds ?? []), ...idsByFolder.get(folder)!].slice(-GONE_KEPT),
      };
      sync[folder] = kept;
    }
    await deps.db.update(mailAccounts).set({ sync }).where(eq(mailAccounts.id, accountId));
  } finally {
    working.delete(accountId);
  }
}

const reSubject = (subject: string) =>
  /^\s*(re|aw)\s*:/i.test(subject) ? subject : `Re: ${subject}`;

/** A mail written here, as it goes into the outbox. */
interface Outgoing {
  to: MailPerson[];
  cc: MailPerson[];
  bcc: MailPerson[];
  subject: string;
  text: string;
  /** Its words written with marks: kept as typed, sent with an HTML part made of them. */
  rich?: boolean;
  /** Its words as written with fonts, colours and places: its HTML part, cleaned (`text` plain). */
  html?: string;
  inReplyTo: string | null;
  references: string[];
  /** Kept for it already (a forwarded mail's, copied): they go along. */
  attachments: MailAttachmentRow[];
  /** Put under it: the one picked while writing, else the mailbox's (`signatureFor`). */
  signature: string | null;
}

/**
 * The signature a mail goes with: not picked, its mailbox's own; `null`, none; else one of
 * one's signatures in the workspace (the user, 2026-12-20: picked per mail while writing).
 */
async function signatureFor(
  deps: AppDeps,
  userId: string,
  account: MailAccountRow,
  signatureId: string | null | undefined,
): Promise<string | null> {
  if (signatureId === undefined) return account.signature;
  return (await mailboxSignature(deps, userId, account.workspaceId, signatureId)).signature;
}

/** The signature under a mail written with fonts and colours, as its own paragraphs. */
const signatureHtml = (signature: string | null | undefined): string =>
  signature ? markupHtml(signature) : '';

/**
 * A mail's HTML part: as written (fonts, colours, places – cleaned as any mail's HTML) or made of
 * its marks, the signature under it; `null`: plain words alone.
 */
function writtenHtml(mail: Outgoing, signature: string | null | undefined): string | null {
  if (mail.html !== undefined) {
    const body = keptMailHtml(mail.html);
    return body === null ? null : body + signatureHtml(signature);
  }
  return mail.rich ? keptMailHtml(markupHtml(withSignature(mail.text, signature))) : null;
}

/**
 * A mail taken back: its words as written with fonts and colours, without the signature put
 * under them – `null` where its HTML was only made of its marks (or it had none).
 */
function writtenHtmlBack(
  row: { text: string; html: string | null },
  signature: string | null | undefined,
): string | null {
  if (!row.html || row.html === keptMailHtml(markupHtml(row.text))) return null;
  const tail = signatureHtml(signature);
  return tail && row.html.endsWith(tail) ? row.html.slice(0, -tail.length) : row.html;
}

/** A `sending` mail this long ago: the server stopped while it went – whether it did is unclear. */
const SENDING_LOST_MS = 5 * 60 * 1000;

/**
 * Into the outbox: in the conversation at once (read, its time now), out after `delay` seconds
 * (`sendDueMail`) – taken back meanwhile (`takeBackMail`), it never goes. Without a delay it goes
 * right away, and refused it is not kept: the caller says why and keeps the words.
 */
async function queueMail(
  deps: AppDeps,
  account: MailAccountRow,
  threadId: string,
  mail: Outgoing,
  delay: number,
): Promise<MailMessage> {
  const now = deps.clock.now();
  // Its own `Message-ID`, given to the server: the copy in „Gesendet“ is known as this one.
  const domain = account.address.split('@')[1] || 'slider.local';
  const text = withSignature(mail.text, mail.signature);
  const [row] = await deps.db
    .insert(mailMessages)
    .values({
      id: crypto.randomUUID(),
      accountId: account.id,
      threadId,
      folder: 'sent',
      folders: ['sent'],
      uid: null,
      messageId: `<${crypto.randomUUID()}@${domain}>`,
      inReplyTo: mail.inReplyTo,
      references: mail.references,
      from: { address: account.address.toLowerCase(), name: account.name },
      to: mail.to,
      cc: mail.cc,
      bcc: mail.bcc,
      subject: mail.subject,
      text,
      // Written with marks: shown here as it goes out, its HTML part (the plain one at sending).
      html: writtenHtml(mail, mail.signature),
      attachments: mail.attachments,
      attachmentBytes: mail.attachments.reduce((sum, one) => sum + one.size, 0),
      auth: 'pass',
      outgoing: true,
      seen: true,
      sendState: 'queued',
      sendAt: new Date(now.getTime() + delay * 1000),
      sentAt: now,
      createdAt: now,
    })
    .returning();
  if (!row) throw new Error('Mail insert returned nothing');
  await deps.db
    .update(mailThreads)
    .set({ lastAt: now, readAt: now })
    .where(eq(mailThreads.id, threadId));
  // Answered: what it answers is read.
  await markThreadSeen(deps, account, threadId);
  if (delay === 0) {
    const error = await sendQueued(deps, row.id);
    if (error !== null) {
      // Refused at once: gone again – its files wait on the mail being written, to send again.
      await deps.db.delete(mailMessages).where(eq(mailMessages.id, row.id));
      await backToUploads(deps, account, row.attachments);
      tell(account, threadId);
      throw badRequest(error);
    }
  }
  tell(account, threadId);
  const [kept] = await deps.db.select().from(mailMessages).where(eq(mailMessages.id, row.id));
  return messageDto(kept ?? row);
}

/**
 * Sends one queued mail – taken first (`sending`), so it never goes twice. Returns why it did not
 * go (kept `failed` with that), `null` once it went or was no longer queued.
 */
async function sendQueued(deps: AppDeps, id: string): Promise<string | null> {
  const [row] = await deps.db
    .update(mailMessages)
    .set({ sendState: 'sending' })
    .where(and(eq(mailMessages.id, id), eq(mailMessages.sendState, 'queued')))
    .returning();
  if (!row) return null;
  const [account] = await deps.db
    .select()
    .from(mailAccounts)
    .where(eq(mailAccounts.id, row.accountId));
  // No mailbox any more (its calendars stayed): nothing goes out through it.
  if (!account || account.calendarOnly) return null;
  try {
    const attachments = [];
    for (const one of row.attachments) {
      const bytes = await deps.storage.get(one.key);
      // Never without a file its text speaks of.
      if (!bytes) throw new Error(`Die Datei „${one.name}“ fehlt – häng sie neu an.`);
      attachments.push({ name: one.name, type: one.type, content: bytes });
    }
    const sent = await mailServersOf(deps).send(await loginFor(deps, account), {
      messageId: row.messageId,
      to: row.to.map((one) => one.address),
      cc: row.cc.map((one) => one.address),
      bcc: row.bcc.map((one) => one.address),
      subject: row.subject,
      // One's own written with marks (its HTML kept): the plain part without them.
      ...(row.html ? { text: markupMailText(row.text), html: row.html } : { text: row.text }),
      inReplyTo: row.inReplyTo,
      references: row.references,
      attachments,
    });
    await deps.db
      .update(mailMessages)
      .set({
        sendState: null,
        sendAt: null,
        sendError: null,
        sentAt: deps.clock.now(),
        ...(sent.messageId && sent.messageId !== row.messageId
          ? { messageId: sent.messageId }
          : {}),
      })
      .where(eq(mailMessages.id, row.id))
      // It went: not „failed“, or it is sent twice. Left `sending`, it is unclear later on.
      .catch((error: unknown) =>
        deps.log.warn('Mail: sent, but not kept as sent', { accountId: account.id, error }),
      );
    tell(account, row.threadId);
    return null;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await deps.db
      .update(mailMessages)
      .set({ sendState: 'failed', sendError: reason.slice(0, 500) })
      .where(eq(mailMessages.id, row.id));
    tell(account, row.threadId);
    return reason;
  }
}

/**
 * The outbox's round (`server.ts`, every few seconds): what is due goes out, one after the other;
 * one left `sending` by a stopped server is `failed` – whether it went is unclear.
 */
export async function sendDueMail(deps: AppDeps): Promise<void> {
  const now = deps.clock.now();
  await deps.db
    .update(mailMessages)
    .set({
      sendState: 'failed',
      sendError: 'Unklar, ob sie rausging – sieh in „Gesendet“ nach, bevor du sie erneut sendest.',
    })
    .where(
      and(
        eq(mailMessages.sendState, 'sending'),
        lte(mailMessages.sendAt, new Date(now.getTime() - SENDING_LOST_MS)),
      ),
    );
  const due = await deps.db
    .select({ id: mailMessages.id })
    .from(mailMessages)
    .where(and(eq(mailMessages.sendState, 'queued'), lte(mailMessages.sendAt, now)))
    .orderBy(mailMessages.sendAt)
    .limit(25);
  for (const { id } of due) await sendQueued(deps, id);
}

/** A mail in one of one's own conversations. */
async function ownMessage(deps: AppDeps, userId: string, threadId: string, messageId: string) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const [row] = await deps.db
    .select()
    .from(mailMessages)
    .where(and(eq(mailMessages.id, messageId), eq(mailMessages.threadId, thread.id)));
  if (!row) throw notFound('Diese Mail gibt es nicht.');
  return { thread, account, row };
}

/**
 * Takes a mail back out of the outbox before it goes (or after it failed): gone from the
 * conversation – and a conversation it started with it. Returns what it said, for the field.
 */
export async function takeBackMail(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
) {
  const { thread, account, row } = await ownMessage(deps, userId, threadId, messageId);
  if (row.sendState !== 'queued' && row.sendState !== 'failed')
    throw badRequest('Diese Mail ist schon unterwegs.');
  const [taken] = await deps.db
    .delete(mailMessages)
    .where(
      and(
        eq(mailMessages.id, row.id),
        inArray(mailMessages.sendState, ['queued', 'failed'] as const),
      ),
    )
    .returning();
  if (!taken) throw badRequest('Diese Mail ist schon unterwegs.');
  // Which signature went under it (picked per mail): the mailbox's first, then one's others.
  const kept = await signaturesOf(deps, userId, account.workspaceId);
  const under = [
    ...(account.signature ? [{ id: account.signatureId, text: account.signature }] : []),
    ...kept,
  ].find((one) => one.text && taken.text.endsWith(`\n\n${one.text}`));
  const signature = under?.text ?? null;
  // Its files back on the mail being written, as they were put on it.
  const uploads = await backToUploads(deps, account, taken.attachments);
  const left = await threadMessages(deps, thread.id);
  const gone = left.length === 0;
  if (gone) await deps.db.delete(mailThreads).where(eq(mailThreads.id, thread.id));
  tell(account, gone ? null : thread.id);
  return {
    text: withoutSignature(taken.text, signature),
    // As written (fonts, colours) again, without the signature put under it; `null`: plain.
    html: writtenHtmlBack(taken, signature),
    // Picked again in the field, as it went.
    signatureId: under?.id ?? null,
    subject: taken.subject,
    to: taken.to.map((one) => one.address),
    cc: taken.cc.map((one) => one.address),
    bcc: taken.bcc.map((one) => one.address),
    uploads,
    threadGone: gone,
  };
}

/** A mail that did not go: into the outbox again, out right away. */
export async function sendMailAgain(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
) {
  const { row } = await ownMessage(deps, userId, threadId, messageId);
  if (row.sendState !== 'failed') throw badRequest('Diese Mail ist nicht hängen geblieben.');
  await deps.db
    .update(mailMessages)
    .set({ sendState: 'queued', sendAt: deps.clock.now(), sendError: null })
    .where(and(eq(mailMessages.id, row.id), eq(mailMessages.sendState, 'failed')));
  const error = await sendQueued(deps, row.id);
  if (error !== null) throw badRequest(error);
}

/** Addresses as one typed them: with the name the conversation knows them by. */
function peopleFor(addresses: string[], known: MailPerson[]): MailPerson[] {
  const seen = new Set<string>();
  return addresses.flatMap((typed) => {
    const address = typed.toLowerCase();
    if (seen.has(address)) return [];
    seen.add(address);
    return [{ address, name: known.find((one) => one.address === address)?.name ?? '' }];
  });
}

/** The mail an answer goes to: the one named, else the latest that came in. */
export const answeredIn = (rows: readonly MailMessageRow[], id?: string | null) =>
  rows.find((row) => row.id === id && !row.sendState) ??
  rows.findLast((row) => !row.outgoing && !row.sendState) ??
  rows.at(-1);

/** Whom an answer to it reaches, nobody else named. */
export const answersTo = (row: MailMessageRow) => (row.outgoing ? row.to : [row.from]);

/** Answers a mail conversation – its last mail's sender, or everyone on it, or whom one set. */
export async function replyMail(
  deps: AppDeps,
  userId: string,
  threadId: string,
  input: {
    text: string;
    all: boolean;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    uploads?: string[];
    delay: number;
    rich?: boolean;
    html?: string;
    /** As typed; none, the conversation's with „Re:“. */
    subject?: string;
    /** The mail it answers (gone meanwhile, or none: the latest that came in). */
    answers?: string;
    /** Under it: not given, the mailbox's; `null`, none. */
    signatureId?: string | null;
  },
): Promise<MailMessage> {
  const { thread, account } = await ownThread(deps, userId, threadId);
  const signature = await signatureFor(deps, userId, account, input.signatureId);
  const rows = await threadMessages(deps, thread.id);
  const last = answeredIn(rows, input.answers);
  if (!last) throw badRequest('Diese Unterhaltung hat keine Mail.');
  const self = account.address.toLowerCase();
  const known = rows.flatMap((row) => [row.from, ...row.to, ...row.cc]);
  let to: MailPerson[];
  let cc: MailPerson[];
  if (input.to) {
    to = peopleFor(input.to, known);
    cc = peopleFor(input.cc ?? [], known).filter(
      (one) => !to.some((t) => t.address === one.address),
    );
  } else {
    to = answersTo(last);
    const seen = new Set([self, ...to.map((one) => one.address)]);
    cc = input.all
      ? [...last.to, ...last.cc].filter(
          (one) => !seen.has(one.address) && (seen.add(one.address), true),
        )
      : [];
  }
  if (to.length === 0) throw badRequest('Gib an, an wen sie geht.');
  const attachments = await takeUploads(deps, account, input.uploads ?? []);
  try {
    return await queueMail(
      deps,
      account,
      thread.id,
      {
        to,
        cc,
        bcc: peopleFor(input.bcc ?? [], known),
        subject: input.subject || reSubject(last.subject || thread.subject),
        text: input.text,
        rich: input.rich,
        html: input.html,
        inReplyTo: last.messageId,
        references: [...last.references, last.messageId].slice(-20),
        attachments,
        signature,
      },
      input.delay,
    );
  } catch (error) {
    // Not queued (refused is handled there): the files wait on the mail being written again.
    if (!(error instanceof ApiError)) await backToUploads(deps, account, attachments);
    throw error;
  }
}

/** Copies of a mail's attachments for one passing it on – each mail owns its own. */
async function copiedAttachments(
  deps: AppDeps,
  userId: string,
  account: MailAccountRow,
  from: { threadId: string; messageId: string },
): Promise<MailAttachmentRow[]> {
  const { row } = await ownMessage(deps, userId, from.threadId, from.messageId);
  const copies: MailAttachmentRow[] = [];
  for (const one of row.attachments) {
    const bytes = await deps.storage.get(one.key);
    if (!bytes) continue;
    const id = crypto.randomUUID();
    const key = `mail/${account.id}/${id}`;
    await deps.storage.put(key, bytes);
    copies.push({ id, name: one.name, type: one.type, size: one.size, key });
  }
  return copies;
}

// ── Files put on a mail being written ───────────────────────────────────────────────────────

/** A file's name as it may stand in a mail: no path, no control characters, not too long. */
function uploadName(name: string) {
  const bare = name.split(/[\\/]/).pop() ?? '';
  return (
    bare
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 200) || 'Datei'
  );
}

/** Puts a file on a mail being written from this mailbox – it waits there until the mail goes. */
export async function uploadMailFile(
  deps: AppDeps,
  userId: string,
  accountId: string,
  file: { name: string; type: string; bytes: Uint8Array },
): Promise<MailUpload> {
  const account = await ownAccount(deps, userId, accountId);
  if (file.bytes.byteLength === 0) throw badRequest('Diese Datei ist leer.');
  if (file.bytes.byteLength > MAX_MAIL_UPLOAD_BYTES) {
    throw badRequest('Diese Datei ist zu groß – höchstens 20 MB je Datei.');
  }
  const id = crypto.randomUUID();
  const key = `mail/${account.id}/${id}`;
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream';
  const name = uploadName(file.name);
  await assertClean(deps, userId, name, file.bytes);
  await deps.storage.put(key, file.bytes);
  await deps.db.insert(mailUploads).values({
    id,
    accountId: account.id,
    name,
    type,
    size: file.bytes.byteLength,
    key,
    createdAt: deps.clock.now(),
  });
  return { id, name, type, size: file.bytes.byteLength };
}

/** Takes a file off the mail being written: gone, bytes and all. */
export async function dropMailUpload(deps: AppDeps, userId: string, uploadId: string) {
  const [found] = await deps.db
    .select({ upload: mailUploads, account: mailAccounts })
    .from(mailUploads)
    .innerJoin(mailAccounts, eq(mailAccounts.id, mailUploads.accountId))
    .where(eq(mailUploads.id, uploadId));
  if (!found || found.account.userId !== userId) return;
  await deps.db.delete(mailUploads).where(eq(mailUploads.id, uploadId));
  await deps.storage.delete(found.upload.key);
}

/**
 * The files put on a mail, taken for it as it is queued – each once (a second send of the same
 * finds them gone). One missing, or all together too big: none taken.
 */
async function takeUploads(
  deps: AppDeps,
  account: MailAccountRow,
  ids: readonly string[],
): Promise<MailAttachmentRow[]> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return [];
  // Put on while another of one's mailboxes was picked: they go along all the same.
  const own = deps.db
    .select({ id: mailAccounts.id })
    .from(mailAccounts)
    .where(eq(mailAccounts.userId, account.userId));
  const taken = await deps.db
    .delete(mailUploads)
    .where(and(inArray(mailUploads.id, wanted), inArray(mailUploads.accountId, own)))
    .returning();
  const size = taken.reduce((sum, one) => sum + one.size, 0);
  if (taken.length !== wanted.length || size > MAX_MAIL_ATTACHED_BYTES) {
    if (taken.length > 0) await deps.db.insert(mailUploads).values(taken);
    throw badRequest(
      taken.length !== wanted.length
        ? 'Ein Anhang ist nicht mehr da – häng ihn bitte noch einmal an.'
        : 'Die Anhänge sind zusammen zu groß – höchstens 25 MB.',
    );
  }
  // Their bytes under the mailbox they go from (gone with it); in the order they were put on.
  const rows: MailAttachmentRow[] = [];
  for (const id of wanted) {
    const one = taken.find((each) => each.id === id);
    if (!one) continue;
    let key = one.key;
    if (one.accountId !== account.id) {
      const bytes = await deps.storage.get(one.key);
      key = `mail/${account.id}/${one.id}`;
      if (bytes) await deps.storage.put(key, bytes);
      await deps.storage.delete(one.key);
    }
    rows.push({ id: one.id, name: one.name, type: one.type, size: one.size, key });
  }
  return rows;
}

/** A mail's attachments back on the mail being written (taken back, or refused). */
async function backToUploads(
  deps: AppDeps,
  account: MailAccountRow,
  attachments: readonly MailAttachmentRow[],
): Promise<MailUpload[]> {
  if (attachments.length === 0) return [];
  const now = deps.clock.now();
  await deps.db
    .insert(mailUploads)
    .values(attachments.map((one) => ({ ...one, accountId: account.id, createdAt: now })))
    .onConflictDoNothing();
  return attachments.map(({ id, name, type, size }) => ({ id, name, type, size }));
}

/** Files put on a mail that never went: gone after seven days (the hourly retention job). */
export async function sweepMailUploads(deps: AppDeps): Promise<void> {
  const before = new Date(deps.clock.now().getTime() - 7 * 86_400_000);
  const old = await deps.db
    .delete(mailUploads)
    .where(lt(mailUploads.createdAt, before))
    .returning({ key: mailUploads.key });
  for (const one of old) await deps.storage.delete(one.key);
}

/** A new mail from one of one's mailboxes – a conversation of its own (passed on: with its attachments). */
export async function sendNewMail(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: {
    accountId: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    text: string;
    forward?: { threadId: string; messageId: string };
    uploads?: string[];
    delay: number;
    rich?: boolean;
    html?: string;
    /** Under it: not given, the mailbox's; `null`, none. */
    signatureId?: string | null;
  },
): Promise<{ threadId: string; message: MailMessage }> {
  // A member of the workspace in the address, writing from one of their mailboxes there.
  await cloudContext(deps.db, workspaceId, userId);
  const account = await ownAccount(deps, userId, input.accountId);
  if (account.workspaceId !== workspaceId) throw notFound('Dieses Postfach gibt es nicht.');
  const signature = await signatureFor(deps, userId, account, input.signatureId);
  const uploaded = await takeUploads(deps, account, input.uploads ?? []);
  const forwarded = input.forward
    ? await copiedAttachments(deps, userId, account, input.forward).catch(
        async (error: unknown) => {
          await backToUploads(deps, account, uploaded);
          throw error;
        },
      )
    : [];
  const attachments = [...forwarded, ...uploaded];
  if (attachments.reduce((sum, one) => sum + one.size, 0) > MAX_MAIL_ATTACHED_BYTES) {
    await backToUploads(deps, account, uploaded);
    for (const one of forwarded) await deps.storage.delete(one.key);
    throw badRequest('Die Anhänge sind zusammen zu groß – höchstens 25 MB.');
  }
  const now = deps.clock.now();
  const threadId = crypto.randomUUID();
  await deps.db.insert(mailThreads).values({
    id: threadId,
    accountId: account.id,
    subject: input.subject || '(ohne Betreff)',
    lastAt: now,
    readAt: now,
    createdAt: now,
  });
  const to = peopleFor(input.to, []);
  try {
    const message = await queueMail(
      deps,
      account,
      threadId,
      {
        to,
        cc: peopleFor(input.cc, []).filter((one) => !to.some((t) => t.address === one.address)),
        bcc: peopleFor(input.bcc, []),
        subject: input.subject,
        text: input.text,
        rich: input.rich,
        html: input.html,
        inReplyTo: null,
        references: [],
        attachments,
        signature,
      },
      input.delay,
    );
    return { threadId, message };
  } catch (error) {
    await deps.db.delete(mailThreads).where(eq(mailThreads.id, threadId));
    // Not queued (refused is handled there): the files wait on the mail being written again.
    if (!(error instanceof ApiError)) {
      await backToUploads(deps, account, uploaded);
      for (const one of forwarded) await deps.storage.delete(one.key);
    }
    throw error;
  }
}

/** An attachment's bytes, for its owner. */
export async function mailAttachment(
  deps: AppDeps,
  userId: string,
  threadId: string,
  attachmentId: string,
) {
  await ownThread(deps, userId, threadId);
  // Also a picture the mail's HTML shows from itself (`cid:`).
  const found = (await threadMessages(deps, threadId))
    .flatMap((row) => [
      ...row.attachments,
      ...row.inlineImages.map((one) => ({ ...one, name: one.cid })),
    ])
    .find((one) => one.id === attachmentId);
  if (!found) throw notFound('Diesen Anhang gibt es nicht.');
  const bytes = await deps.storage.get(found.key);
  if (!bytes) throw notFound('Diesen Anhang gibt es nicht mehr.');
  return { ...found, bytes };
}

/** How wide a file's preview in Post's list is drawn (24px avatars, sharp on any screen). */
const PREVIEW_WIDTH = 96;

/**
 * A picture's or a PDF's attachment drawn small, for its avatar in Post's list (`MailFiles`) –
 * drawn once, then kept beside it; `null`: none to draw.
 */
export async function mailAttachmentPreview(
  deps: AppDeps,
  userId: string,
  threadId: string,
  attachmentId: string,
): Promise<Uint8Array | null> {
  const found = await mailAttachment(deps, userId, threadId, attachmentId);
  const type = cloudFileType(found.name, found.type);
  if (type !== 'image' && type !== 'pdf') return null;
  const key = `${found.key}.preview`;
  const kept = await deps.storage.get(key);
  if (kept) return kept;
  try {
    const drawn = await filePreview(found.bytes, type, PREVIEW_WIDTH);
    if (drawn) await deps.storage.put(key, drawn);
    return drawn;
  } catch (error) {
    deps.log.warn('Mail: an attachment could not be drawn small', { attachmentId, error });
    return null;
  }
}

// ── A mail as it looks (its HTML, `services/mail-html.ts`) ────────────────────

/** The outside pictures a mail's HTML shows, per mail – what the proxy fetches for it alone. */
const remoteOf = new Map<string, string[]>();
const REMEMBERED = 200;

async function htmlOf(deps: AppDeps, userId: string, threadId: string, messageId: string) {
  await ownThread(deps, userId, threadId);
  const [row] = await deps.db
    .select({ html: mailMessages.html, inlineImages: mailMessages.inlineImages })
    .from(mailMessages)
    .where(and(eq(mailMessages.id, messageId), eq(mailMessages.threadId, threadId)));
  if (!row?.html) throw notFound('Diese Mail gibt es nicht.');
  return { html: row.html, inlineImages: row.inlineImages };
}

/**
 * The proxy's key for one picture of one mail: only the page asked for with its pictures names it.
 * Without it, CSS that slipped past the cleaning (`image-set("image?src=…")`, an escaped `url`) –
 * allowed by the frame's `img-src 'self'` – would have the server fetch a tracker unasked.
 */
const pictureKey = (deps: AppDeps, userId: string, messageId: string, src: string) =>
  createHmac('sha256', deps.config.secret)
    .update(`slider:mail-image:v1\n${userId}\n${messageId}\n${src}`)
    .digest('base64url')
    .slice(0, 22);

function viewOf(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
  kept: { html: string; inlineImages: MailInlineImageRow[] },
  images: boolean,
) {
  const thread = `${API_PREFIX}/mail/threads/${encodeURIComponent(threadId)}`;
  const view = mailHtmlView(
    kept.html,
    (cid) => {
      const one = kept.inlineImages.find((each) => each.cid === cid);
      return one ? `${thread}/attachments/${one.id}` : null;
    },
    images
      ? (url) =>
          `${thread}/messages/${encodeURIComponent(messageId)}/image?src=${encodeURIComponent(url)}&k=${pictureKey(deps, userId, messageId, url)}`
      : null,
  );
  if (remoteOf.size >= REMEMBERED) remoteOf.delete(remoteOf.keys().next().value!);
  remoteOf.set(`${threadId}/${messageId}`, view.remote);
  return view;
}

/**
 * A mail's HTML as the frame's page, for its owner: pictures from outside only with `images`, and
 * then through {@link mailImage}; how many it leaves out is in the page.
 */
export async function mailHtmlPage(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
  images: boolean,
): Promise<string> {
  const kept = await htmlOf(deps, userId, threadId, messageId);
  const view = viewOf(deps, userId, threadId, messageId, kept, images);
  return mailHtmlDocument(view.body, view.remote.length);
}

/**
 * A picture from outside a mail shows, fetched by the server for its owner – only one that mail
 * names (no open proxy), and only with the key its page gave it when asked for with its pictures
 * (`key`). `null`: it did not come or is no picture.
 */
export async function mailImage(
  deps: AppDeps,
  userId: string,
  threadId: string,
  messageId: string,
  src: string,
  key: string,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  await ownThread(deps, userId, threadId);
  const expected = Buffer.from(pictureKey(deps, userId, messageId, src));
  const given = Buffer.from(key);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    throw notFound('Dieses Bild gibt es in der Mail nicht.');
  const remote =
    remoteOf.get(`${threadId}/${messageId}`) ??
    viewOf(deps, userId, threadId, messageId, await htmlOf(deps, userId, threadId, messageId), true)
      .remote;
  if (!remote.includes(src)) throw notFound('Dieses Bild gibt es in der Mail nicht.');
  return fetchMailImage(deps, src);
}
