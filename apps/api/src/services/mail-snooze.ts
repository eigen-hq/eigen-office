import { and, eq, isNotNull, lte } from 'drizzle-orm';
import { mailAccounts, mailMessages, type MailAccountRow, type MailFolderEntry } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { LATER_FOLDER } from '../mail/servers';
import { MailSignInNeeded } from '../mail/sign-in-needed';
import { later, loginFor, mailServersOf, ownThread, tell, threadMessages } from './mail';

/*
 * „Später“ (inbox zero, the user, 2026-12-20): a mail put off leaves the Posteingang for the
 * folder „Später“ – here at once, on the server in the background (the folder made there as the
 * first mail goes in) – and comes back at its time: in the Posteingang again, unread, on top
 * (`wokeAt`). As „Erledigt“ (`archiveMail`): what is here is what the person sees; the server
 * follows.
 */

/** Mails woken per round at most. */
const WAKE_PER_ROUND = 200;

/** The path of a folder by its key on the server, as the mailbox knows its folders. */
function pathsOf(account: Pick<MailAccountRow, 'folders'>) {
  const pathOf = new Map(account.folders.map((one) => [one.key, one.path]));
  if (!pathOf.has('inbox')) pathOf.set('inbox', 'INBOX');
  return pathOf;
}

/** „Später“ on the server: the mailbox's own, else made there now (and kept with its folders). */
async function laterPath(deps: AppDeps, account: MailAccountRow): Promise<string | null> {
  const known = account.folders.find((one) => one.key === 'later');
  if (known) return known.path;
  const servers = mailServersOf(deps);
  if (!servers.makeFolder) return null;
  const path = await servers.makeFolder(await loginFor(deps, account), LATER_FOLDER);
  const entry: MailFolderEntry = { key: 'later', path, name: 'Später', role: 'later' };
  const [now] = await deps.db
    .select({ folders: mailAccounts.folders })
    .from(mailAccounts)
    .where(eq(mailAccounts.id, account.id));
  const folders = now?.folders ?? account.folders;
  if (!folders.some((one) => one.key === 'later'))
    await deps.db
      .update(mailAccounts)
      .set({ folders: [...folders, entry] })
      .where(eq(mailAccounts.id, account.id));
  return path;
}

/** Moves mails on the server; their new UIDs kept where it tells them. */
async function moveOnServer(
  deps: AppDeps,
  account: MailAccountRow,
  moves: { id: string; path: string; uid: number; to: string; toKey: string }[],
  /** Once there: unread there too (woken). */
  unread: boolean,
) {
  const servers = mailServersOf(deps);
  if (moves.length === 0 || !servers.move) return;
  const moved = await servers.move(
    await loginFor(deps, account),
    moves.map(({ path, uid, to }) => ({ path, uid, to })),
  );
  const newUid = new Map(moved.map((one) => [`${one.path}\n${one.uid}`, one.newUid]));
  for (const one of moves) {
    const key = `${one.path}\n${one.uid}`;
    if (!newUid.has(key)) continue;
    const uid = newUid.get(key) ?? null;
    await deps.db
      .update(mailMessages)
      // Unread on the server by `pushSeen`, once its UID there is known.
      .set({ uid, ...(unread ? { seenPending: uid !== null } : {}) })
      .where(and(eq(mailMessages.id, one.id), eq(mailMessages.folder, one.toKey)));
  }
}

/**
 * Puts mails off until `until` – that mail (`messageId`) or the conversation's in the Posteingang;
 * `until: null` takes them out of „Später“ back into the Posteingang now.
 */
export async function snoozeMail(
  deps: AppDeps,
  userId: string,
  threadId: string,
  until: Date | null,
  messageId?: string,
) {
  const { thread, account } = await ownThread(deps, userId, threadId);
  if (until && until.getTime() <= deps.clock.now().getTime())
    throw badRequest('Die Zeit ist schon vorbei.');
  const from = until ? 'inbox' : 'later';
  const to = until ? 'later' : 'inbox';
  const rows = (await threadMessages(deps, thread.id)).filter(
    (one) =>
      (one.folder === from || (until && one.folder === 'later')) &&
      !one.outgoing &&
      (!messageId || one.id === messageId),
  );
  if (rows.length === 0) return;
  for (const one of rows)
    await deps.db
      .update(mailMessages)
      .set({
        folder: to,
        folders: [...new Set(one.folders.map((each) => (each === one.folder ? to : each)))],
        snoozedUntil: until,
        wokeAt: until ? null : deps.clock.now(),
      })
      .where(eq(mailMessages.id, one.id));
  tell(account, thread.id);
  // Already in „Später“ (a new time): it stays where it is on the server.
  const onServer = rows.filter((one) => one.uid !== null && one.folder !== to);
  if (onServer.length === 0) return;
  later(deps, async () => {
    try {
      const pathOf = pathsOf(account);
      const laterAt = await laterPath(deps, account);
      if (!laterAt) return;
      pathOf.set('later', laterAt);
      await moveOnServer(
        deps,
        account,
        onServer.map((one) => ({
          id: one.id,
          path: pathOf.get(one.folder)!,
          uid: one.uid!,
          to: pathOf.get(to)!,
          toKey: to,
        })),
        false,
      );
    } catch (error) {
      if (!(error instanceof MailSignInNeeded))
        deps.log.warn('Mail: a mail put off did not get to the server', {
          accountId: account.id,
          error,
        });
    }
  });
}

/**
 * The mails whose time has come: back in the Posteingang, unread, on top – here at once, on the
 * server in the background. Run every few seconds (`server.ts`).
 */
export async function wakeSnoozedMail(deps: AppDeps): Promise<void> {
  const due = await deps.db
    .select({
      id: mailMessages.id,
      accountId: mailMessages.accountId,
      threadId: mailMessages.threadId,
      folder: mailMessages.folder,
      folders: mailMessages.folders,
      uid: mailMessages.uid,
    })
    .from(mailMessages)
    .where(
      and(
        isNotNull(mailMessages.snoozedUntil),
        lte(mailMessages.snoozedUntil, deps.clock.now()),
      ),
    )
    .limit(WAKE_PER_ROUND);
  if (due.length === 0) return;
  const now = deps.clock.now();
  for (const one of due)
    await deps.db
      .update(mailMessages)
      .set({
        folder: 'inbox',
        folders: [
          ...new Set(one.folders.map((each) => (each === one.folder ? 'inbox' : each))),
        ],
        snoozedUntil: null,
        wokeAt: now,
        seen: false,
        seenPending: false,
      })
      .where(eq(mailMessages.id, one.id));
  for (const accountId of new Set(due.map((one) => one.accountId))) {
    const [account] = await deps.db
      .select()
      .from(mailAccounts)
      .where(eq(mailAccounts.id, accountId));
    if (!account) continue;
    const mine = due.filter((one) => one.accountId === accountId);
    tell(account, null);
    for (const one of mine) if (one.threadId) tell(account, one.threadId);
    const pathOf = pathsOf(account);
    const onServer = mine.filter(
      (one) => one.uid !== null && one.folder === 'later' && pathOf.has('later'),
    );
    if (onServer.length === 0 || account.state === 'signin') continue;
    later(deps, async () => {
      try {
        await moveOnServer(
          deps,
          account,
          onServer.map((one) => ({
            id: one.id,
            path: pathOf.get('later')!,
            uid: one.uid!,
            to: pathOf.get('inbox')!,
            toKey: 'inbox',
          })),
          true,
        );
      } catch (error) {
        if (!(error instanceof MailSignInNeeded))
          deps.log.warn('Mail: a mail back from „Später“ did not get to the server', {
            accountId,
            error,
          });
      }
    });
  }
}
