import { and, eq, gt, isNotNull, lte, sql } from 'drizzle-orm';
import {
  mailAccounts,
  mailMessages,
  type MailAccountRow,
  type MailFolderEntry,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { LATER_FOLDER } from '../mail/servers';
import { MailSignInNeeded } from '../mail/sign-in-needed';
import {
  laterPending,
  later,
  loginFor,
  mailServersOf,
  ownThread,
  tell,
  threadMessages,
} from './mail';

/*
 * „Später“ (inbox zero, the user, 2026-12-20): a mail put off leaves the Posteingang for the
 * folder „Später“ and comes back at its time – in the Posteingang again, unread, on top
 * (`wokeAt`). Here at once: `folder` is where it belongs. On the server it follows: `folders` says
 * where it lies there, and `pushSnoozed` moves what differs (the folder „Später“ made there as the
 * first mail goes in) – round after round until it got there, as `pushSeen` does with read marks.
 */

/** Mails woken, moved on the server per round at most. */
const PER_ROUND = 200;
/** A move that did not go through is tried again this often. */
const RETRY_MS = 60_000;
let lastRetry = 0;

/** Where it lies on the server, once it got there (or has no place there: no UID). */
const placed = (folders: readonly string[], from: string, to: string) => [
  ...new Set([...folders.filter((each) => each !== from), to]),
];

/**
 * Puts mails off until `until` – that mail (`messageId`) or the conversation's in the Posteingang
 * (already in „Später“: a new time); `until: null` takes them out of „Später“ back where they were
 * in the Posteingang (no new place on top: that is the wake's).
 */
export async function snoozeMail(
  deps: AppDeps,
  userId: string,
  threadId: string,
  until: Date | null,
  /** Those mails alone (one's own: its reminder; or those „Rückgängig“ brings back); left out,
   * the conversation's (the user, 2026-12-20: „ganzes Gespräch“). */
  messageId?: string | readonly string[],
  /** „Rückgängig“ (`until: null`): one's own named stand in the Posteingang again, reminded. */
  again = false,
): Promise<string[]> {
  const { thread, account } = await ownThread(deps, userId, threadId);
  if (until && until.getTime() <= deps.clock.now().getTime())
    throw badRequest('Die Zeit ist schon vorbei.');
  const all = await threadMessages(deps, thread.id);
  // One's own mail named: its reminder („Erinnern, wenn keine Antwort kommt“) – at `until` in the
  // Posteingang unless an answer came; `null` takes the reminder away.
  const named = messageId === undefined ? null : new Set<string>([messageId].flat());
  // The whole conversation put off: one's own reminded of (in the Posteingang) go along – back
  // then, unless an answer came (the user, 2026-12-21: „mitnehmen“).
  const own = named
    ? all.filter((one) => named.has(one.id) && one.outgoing)
    : until
      ? all.filter((one) => one.outgoing && one.wokeAt !== null)
      : [];
  for (const one of own)
    await deps.db
      .update(mailMessages)
      .set({ snoozedUntil: until, wokeAt: !until && again ? deps.clock.now() : null })
      .where(eq(mailMessages.id, one.id));
  if (own.length > 0) tell(account, thread.id);
  const rows = all.filter(
    (one) =>
      (until ? one.folder === 'inbox' || one.folder === 'later' : one.folder === 'later') &&
      !one.outgoing &&
      (!named || named.has(one.id)),
  );
  // What went (or came back): „Rückgängig“ names exactly these.
  const moved = [...own, ...rows].map((one) => one.id);
  if (rows.length === 0) return moved;
  const to = until ? 'later' : 'inbox';
  for (const one of rows)
    await deps.db
      .update(mailMessages)
      .set({
        folder: to,
        snoozedUntil: until,
        // Not on the server: nothing to follow there.
        ...(one.uid === null ? { folders: placed(one.folders, one.folder, to) } : {}),
      })
      .where(eq(mailMessages.id, one.id));
  tell(account, thread.id);
  later(deps, () => pushSnoozed(deps, account.id));
  return moved;
}

/**
 * The mails whose time has come: back in the Posteingang, unread, on top – here at once, on the
 * server by `pushSnoozed`. Run every few seconds (`server.ts`), with the server's moves after.
 */
export async function wakeSnoozedMail(deps: AppDeps): Promise<void> {
  const now = deps.clock.now();
  const due = await deps.db
    .select({
      id: mailMessages.id,
      accountId: mailMessages.accountId,
      threadId: mailMessages.threadId,
      folders: mailMessages.folders,
      uid: mailMessages.uid,
      outgoing: mailMessages.outgoing,
      sentAt: mailMessages.sentAt,
    })
    .from(mailMessages)
    .where(and(isNotNull(mailMessages.snoozedUntil), lte(mailMessages.snoozedUntil, now)))
    .limit(PER_ROUND);
  for (const one of due) {
    if (one.outgoing) {
      // A reminder: an answer came meanwhile – nothing to remind of; else in the Posteingang.
      const [answer] = one.threadId
        ? await deps.db
            .select({ id: mailMessages.id })
            .from(mailMessages)
            .where(
              and(
                eq(mailMessages.threadId, one.threadId),
                eq(mailMessages.outgoing, false),
                gt(mailMessages.sentAt, one.sentAt),
              ),
            )
            .limit(1)
        : [];
      await deps.db
        .update(mailMessages)
        .set({ snoozedUntil: null, ...(answer ? {} : { wokeAt: now }) })
        .where(eq(mailMessages.id, one.id));
      continue;
    }
    await deps.db
      .update(mailMessages)
      .set({
        folder: 'inbox',
        snoozedUntil: null,
        wokeAt: now,
        seen: false,
        seenPending: false,
        ...(one.uid === null ? { folders: placed(one.folders, 'later', 'inbox') } : {}),
      })
      .where(eq(mailMessages.id, one.id));
  }
  const woken = new Set(due.map((one) => one.accountId));
  // What still differs on the server – woken now, or (once a minute, as the mailboxes are read) a
  // move that did not go through before.
  const retry = now.getTime() - lastRetry >= RETRY_MS;
  if (retry) lastRetry = now.getTime();
  const differing = retry
    ? await deps.db
        .selectDistinct({ accountId: mailMessages.accountId })
        .from(mailMessages)
        .where(and(laterPending, isNotNull(mailMessages.uid)))
        .limit(PER_ROUND)
    : [];
  for (const accountId of new Set([...woken, ...differing.map((one) => one.accountId)])) {
    if (woken.has(accountId)) {
      const [account] = await deps.db
        .select()
        .from(mailAccounts)
        .where(eq(mailAccounts.id, accountId));
      if (account) {
        tell(account, null);
        for (const one of due)
          if (one.accountId === accountId && one.threadId) tell(account, one.threadId);
      }
    }
    await pushSnoozed(deps, accountId);
  }
}

const pushing = new Set<string>();

/**
 * „Später“ on the server as it is here: what was put off from the Posteingang into the folder
 * „Später“ (made there now where the mailbox has none), what came back out of it – unread there
 * too. A shared mailbox gets no folder of its own: there it stays here only.
 */
export async function pushSnoozed(deps: AppDeps, accountId: string): Promise<void> {
  const servers = mailServersOf(deps);
  if (!servers.move || pushing.has(accountId)) return;
  pushing.add(accountId);
  try {
    const [account] = await deps.db
      .select()
      .from(mailAccounts)
      .where(eq(mailAccounts.id, accountId));
    if (!account || account.state === 'signin' || account.calendarOnly) return;
    const rows = await deps.db
      .select({
        id: mailMessages.id,
        folder: mailMessages.folder,
        folders: mailMessages.folders,
        uid: mailMessages.uid,
        seen: mailMessages.seen,
      })
      .from(mailMessages)
      .where(
        and(
          eq(mailMessages.accountId, accountId),
          eq(mailMessages.outgoing, false),
          isNotNull(mailMessages.uid),
          laterPending,
        ),
      )
      .limit(PER_ROUND);
    if (rows.length === 0) return;
    const login = await loginFor(deps, account);
    const pathOf = new Map(account.folders.map((one) => [one.key, one.path]));
    if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
    if (!pathOf.has('later')) {
      if (login.shared || !servers.makeFolder) {
        for (const one of rows)
          await deps.db
            .update(mailMessages)
            .set({
              folders: placed(one.folders, one.folder === 'later' ? 'inbox' : 'later', one.folder),
            })
            .where(eq(mailMessages.id, one.id));
        return;
      }
      const path = await servers.makeFolder(login, LATER_FOLDER);
      pathOf.set('later', path);
      const entry: MailFolderEntry = { key: 'later', path, name: 'Später', role: 'later' };
      await deps.db
        .update(mailAccounts)
        .set({ folders: [...account.folders.filter((one) => one.key !== 'later'), entry] })
        .where(eq(mailAccounts.id, accountId));
    }
    // Where it lies there: put off – the Posteingang; back – „Später“.
    const moves = rows.flatMap((one) => {
      const from = one.folder === 'later' ? 'inbox' : 'later';
      const path = pathOf.get(from);
      const to = pathOf.get(one.folder);
      return path && to ? [{ ...one, from, path, to, uid: one.uid! }] : [];
    });
    const moved = await servers.move(
      login,
      moves.map(({ path, uid, to }) => ({ path, uid, to })),
    );
    const newUid = new Map(moved.map((one) => [`${one.path}\n${one.uid}`, one.newUid]));
    for (const one of moves) {
      const key = `${one.path}\n${one.uid}`;
      if (!newUid.has(key)) continue;
      const uid = newUid.get(key) ?? null;
      await deps.db
        .update(mailMessages)
        .set({
          folders: placed(one.folders, one.from, one.folder),
          uid,
          // Back and unread: unread there too (`pushSeen`), once its UID there is known.
          ...(one.folder !== 'later' && !one.seen && uid !== null ? { seenPending: true } : {}),
        })
        // Changed again meanwhile: that goes next.
        .where(and(eq(mailMessages.id, one.id), eq(mailMessages.folder, one.folder)));
    }
  } catch (error) {
    if (!(error instanceof MailSignInNeeded))
      deps.log.warn('Mail: „Später“ did not get to the server', { accountId, error });
  } finally {
    pushing.delete(accountId);
  }
}

/** For tests: whether anything still differs on the server. */
export async function snoozedPending(deps: AppDeps, accountId: string): Promise<number> {
  const [row] = await deps.db
    .select({ count: sql<number>`count(*)::int` })
    .from(mailMessages)
    .where(and(eq(mailMessages.accountId, accountId), laterPending));
  return row?.count ?? 0;
}
