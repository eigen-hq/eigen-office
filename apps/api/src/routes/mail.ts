import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  mailAccountInputSchema,
  mailAccountPatchSchema,
  mailDraftSchema,
  mailEventSchema,
  mailFileSchema,
  mailReplySchema,
  mailSendSchema,
  mailRuleSchema,
  mailSenderLabelSchema,
  mailArchiveSchema,
  mailSnoozeSchema,
  mailSpamSchema,
  mailUnsubscribeSchema,
  mailSyncSchema,
  mailSignatureInputSchema,
  mailContactInputSchema,
  mailContactPatchSchema,
  mailSignaturePatchSchema,
  mailAutoRuleInputSchema,
  mailAutoRulePatchSchema,
  MAX_MAIL_UPLOAD_BYTES,
  type AccountAuthor,
  type MailboxCover,
  type MailboxCovers,
} from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { aiLimits } from '../http/ai-limits';
import { ApiError, badRequest, fileTooLarge, notFound } from '../http/errors';
import { assertWithinLimit, fixedWindow } from '../http/rate-limit';
import { readJson } from '../http/validate';
import {
  createMailContact,
  deleteMailContact,
  listMailContacts,
  updateMailContact,
} from '../services/mail-contacts';
import {
  createMailSignature,
  deleteMailSignature,
  listMailSignatures,
  updateMailSignature,
} from '../services/mail-signatures';
import {
  createMailAutoRule,
  deleteMailAutoRule,
  listMailAutoRules,
  updateMailAutoRule,
} from '../services/mail-auto';
import {
  addMailAccount,
  addMailboxToCalendars,
  addMailCalendars,
  deleteMailAccount,
  ownAccount,
  deleteMailMessage,
  deleteMailThread,
  dropMailUpload,
  getMailThread,
  linkedMailAccounts,
  listMailAccounts,
  listMailThreads,
  countMailInbox,
  readOlderMail,
  searchMailOnServer,
  mailAttachment,
  mailAttachmentPreview,
  mailHtmlPage,
  mailImage,
  mailSyncOf,
  archiveMail,
  markMailSpam,
  ownThread,
  readMailThread,
  removeMailCalendars,
  unreadMailThread,
  replyMail,
  sendMailAgain,
  takeBackMail,
  sendNewMail,
  setMailSync,
  syncMailAccount,
  updateMailAccount,
  uploadMailFile,
} from '../services/mail';
import { snoozeMail } from '../services/mail-snooze';
import { addMailEvent, askMailContext, fileMailAttachment } from '../services/mail-context';
import { hasCellMailbox } from '../mail/cell-mailbox';
import { addMailRule, deleteMailRule, listMailRules } from '../services/mail-rules';
import { setSenderLabel } from '../services/mail-sender-labels';
import { workspaceAiConnection } from '../services/integration-keys';
import { draftMailReply } from '../services/mail-draft';
import { getMailInsights, summarizeMailThread } from '../services/mail-insights';
import { mailLogo } from '../services/mail-logos';
import { pinnedAtOf } from '../services/sender-pins';
import { MAIL_HTML_CSP } from '../services/mail-html';
import { forgetPreparedMailbox, preparedMailbox } from '../services/mail-agent';
import { cloudContext } from '../services/cloud/context';
import { mailAddressBook } from '../services/mail-addresses';
import { unsubscribeMailThread } from '../services/mail-unsubscribe';
import {
  deleteMailboxCover,
  deleteOwnCover,
  dropMailboxCover,
  listMailboxCovers,
  listPeopleCovers,
  setMailboxCover,
  setMailboxPreset,
  setOwnCover,
} from '../services/mailbox-covers';
import { MAX_PICTURE_BYTES } from '../services/user-pictures';

/**
 * Mail in Sender (`services/mail.ts`): one's mailboxes in a workspace, the mail conversations,
 * answering and writing, an attachment's bytes, putting it into Cloud, what the AI makes of a
 * conversation. Account members only, each their own mailboxes alone.
 */
/** A mailbox's picture and the form around it, as one's own picture (`user-pictures`). */
export const coverSized = bodyLimit({
  maxSize: MAX_PICTURE_BYTES + 64 * 1024,
  onError: (c) => c.json(fileTooLarge(MAX_PICTURE_BYTES).toBody(), 413),
});

export function mailRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  const me = (c: { var: ViewerEnv['Variables'] }) => {
    requireOwner(c.var.viewer);
    return (c.var.viewer.author as AccountAuthor).id;
  };
  // Each try reaches out to a server someone typed in: not without end.
  const tries = fixedWindow({ limit: 20, windowMs: 60 * 60 * 1000, clock: deps.clock });
  const tried = (c: Context, userId: string) =>
    assertWithinLimit(
      c,
      tries.hit(userId),
      'Zu viele Versuche mit Postfächern – versuch es in einer Stunde wieder.',
    );
  // Each mail goes out in the person's name from their mailbox: plenty for writing, not for a loop.
  const mails = fixedWindow({ limit: 60, windowMs: 60 * 60 * 1000, clock: deps.clock });
  const sending = (c: Context, userId: string) =>
    assertWithinLimit(c, mails.hit(userId), 'Zu viele Mails auf einmal. Bitte warte ein wenig.');
  // Files put on mails being written: plenty for a day's mail, not a store.
  const uploads = fixedWindow({ limit: 300, windowMs: 60 * 60 * 1000, clock: deps.clock });
  // Each firm's logo not kept yet is a lookup in DNS and on its site: a full list's worth an hour.
  const logoLookups = fixedWindow({ limit: 400, windowMs: 60 * 60 * 1000, clock: deps.clock });
  // Each picture from outside a mail is fetched by the server: dozens of newsletters an hour.
  const pictures = fixedWindow({ limit: 1500, windowMs: 60 * 60 * 1000, clock: deps.clock });
  // Leaving lists: each a request to a sender's server or a mail – a few rounds an hour.
  const leaving = fixedWindow({ limit: 30, windowMs: 60 * 60 * 1000, clock: deps.clock });
  // A new rule reads all one's conversations to place them.
  const rules = fixedWindow({ limit: 120, windowMs: 60 * 60 * 1000, clock: deps.clock });
  return (
    new Hono<ViewerEnv>()
      .get('/workspaces/:workspaceId/mail/accounts', viewer, async (c) =>
        c.json(await listMailAccounts(deps, me(c), c.req.param('workspaceId'))),
      )
      .post('/workspaces/:workspaceId/mail/accounts', viewer, async (c) => {
        const input = await readJson(c, mailAccountInputSchema);
        const userId = me(c);
        tried(c, userId);
        const workspaceId = c.req.param('workspaceId');
        const added = await addMailAccount(deps, userId, workspaceId, input);
        forgetPreparedMailbox(userId, workspaceId, added.address);
        return c.json(added, 201);
      })
      // One's signatures (Einstellungen › Signaturen): as many as one likes, a mailbox has one.
      .get('/workspaces/:workspaceId/mail/signatures', viewer, async (c) =>
        c.json(await listMailSignatures(deps, me(c), c.req.param('workspaceId'))),
      )
      .post('/workspaces/:workspaceId/mail/signatures', viewer, async (c) => {
        const input = await readJson(c, mailSignatureInputSchema);
        return c.json(
          await createMailSignature(deps, me(c), c.req.param('workspaceId'), input),
          201,
        );
      })
      .patch('/mail/signatures/:signatureId', viewer, async (c) => {
        const patch = await readJson(c, mailSignaturePatchSchema);
        return c.json(await updateMailSignature(deps, me(c), c.req.param('signatureId'), patch));
      })
      .delete('/mail/signatures/:signatureId', viewer, async (c) => {
        await deleteMailSignature(deps, me(c), c.req.param('signatureId'));
        return c.body(null, 204);
      })
      // One's mailboxes' rules (Einstellungen › Automatisch): answer a mail, pass it on.
      .get('/workspaces/:workspaceId/mail/auto-rules', viewer, async (c) =>
        c.json(await listMailAutoRules(deps, me(c), c.req.param('workspaceId'))),
      )
      .post('/workspaces/:workspaceId/mail/auto-rules', viewer, async (c) => {
        const input = await readJson(c, mailAutoRuleInputSchema);
        // The one there instead where it would double (`createMailAutoRule`).
        const { rule, made } = await createMailAutoRule(
          deps,
          me(c),
          c.req.param('workspaceId'),
          input,
        );
        return c.json(rule, made ? 201 : 200);
      })
      .patch('/mail/auto-rules/:ruleId', viewer, async (c) => {
        const patch = await readJson(c, mailAutoRulePatchSchema);
        return c.json(await updateMailAutoRule(deps, me(c), c.req.param('ruleId'), patch));
      })
      .delete('/mail/auto-rules/:ruleId', viewer, async (c) => {
        await deleteMailAutoRule(deps, me(c), c.req.param('ruleId'));
        return c.body(null, 204);
      })
      // One's own contacts: people outside, kept by their address („Als Kontakt speichern“).
      .get('/workspaces/:workspaceId/mail/contacts', viewer, async (c) =>
        c.json(await listMailContacts(deps, me(c), c.req.param('workspaceId'))),
      )
      .post('/workspaces/:workspaceId/mail/contacts', viewer, async (c) => {
        const input = await readJson(c, mailContactInputSchema);
        return c.json(await createMailContact(deps, me(c), c.req.param('workspaceId'), input), 201);
      })
      .patch('/mail/contacts/:contactId', viewer, async (c) => {
        const patch = await readJson(c, mailContactPatchSchema);
        return c.json(await updateMailContact(deps, me(c), c.req.param('contactId'), patch));
      })
      .delete('/mail/contacts/:contactId', viewer, async (c) => {
        await deleteMailContact(deps, me(c), c.req.param('contactId'));
        return c.body(null, 204);
      })
      .get('/workspaces/:workspaceId/mail/prepared', viewer, async (c) => {
        // What an agent got ready for the form on „Neues Postfach“ – never a password.
        const userId = me(c);
        const workspaceId = c.req.param('workspaceId');
        await cloudContext(deps.db, workspaceId, userId);
        return c.json(preparedMailbox(deps, userId, workspaceId));
      })
      .patch('/mail/accounts/:accountId', viewer, async (c) => {
        const input = await readJson(c, mailAccountPatchSchema);
        const userId = me(c);
        // Only what reaches a server counts as a try – not its names or the AI's reading.
        if (Object.keys(input).some((key) => !['label', 'name', 'aiReads'].includes(key)))
          tried(c, userId);
        return c.json(await updateMailAccount(deps, userId, c.req.param('accountId'), input));
      })
      // One's mailboxes' pictures over their page's head, and one's picking or dropping them.
      .get('/workspaces/:workspaceId/mail/covers', viewer, async (c) =>
        c.json<MailboxCovers>(await listMailboxCovers(deps, me(c), c.req.param('workspaceId'))),
      )
      .put('/mail/accounts/:accountId/cover', viewer, coverSized, async (c) => {
        const userId = me(c);
        assertWithinLimit(
          c,
          aiLimits(deps).pictureUploads.hit(userId),
          'Zu viele Bilder auf einmal. Bitte warte einen Moment.',
        );
        const body = await c.req.parseBody().catch(() => {
          throw badRequest('Das Bild konnte nicht gelesen werden.');
        });
        // One of the app's own banners by its name, or a picture of one's own.
        if (typeof body['preset'] === 'string')
          return c.json<MailboxCover>(
            await setMailboxPreset(deps, userId, c.req.param('accountId'), body['preset']),
          );
        const file = body['file'];
        if (!(file instanceof File)) throw badRequest('Bitte ein Bild im Feld „file“ mitsenden.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        return c.json<MailboxCover>(
          await setMailboxCover(deps, userId, c.req.param('accountId'), bytes),
        );
      })
      .delete('/mail/accounts/:accountId/cover', viewer, async (c) => {
        await deleteMailboxCover(deps, me(c), c.req.param('accountId'));
        return c.body(null, 204);
      })
      // Each person's own picture over the chats with them (the user, 2026-12-21), set by them.
      .get('/workspaces/:workspaceId/member-covers', viewer, async (c) =>
        c.json<MailboxCovers>(await listPeopleCovers(deps, me(c), c.req.param('workspaceId'))),
      )
      .put('/workspaces/:workspaceId/me/cover', viewer, coverSized, async (c) => {
        const userId = me(c);
        assertWithinLimit(
          c,
          aiLimits(deps).pictureUploads.hit(userId),
          'Zu viele Bilder auf einmal. Bitte warte einen Moment.',
        );
        const body = await c.req.parseBody().catch(() => {
          throw badRequest('Das Bild konnte nicht gelesen werden.');
        });
        const workspaceId = c.req.param('workspaceId');
        if (typeof body['preset'] === 'string')
          return c.json<MailboxCover>(
            await setOwnCover(deps, userId, workspaceId, { preset: body['preset'] }),
          );
        const file = body['file'];
        if (!(file instanceof File)) throw badRequest('Bitte ein Bild im Feld „file“ mitsenden.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        return c.json<MailboxCover>(await setOwnCover(deps, userId, workspaceId, { bytes }));
      })
      .delete('/workspaces/:workspaceId/me/cover', viewer, async (c) => {
        await deleteOwnCover(deps, me(c), c.req.param('workspaceId'));
        return c.body(null, 204);
      })
      // Its mailbox removed (its calendars, if on, stay – `deleteMailAccount`).
      .delete('/mail/accounts/:accountId', viewer, async (c) => {
        const userId = me(c);
        const accountId = c.req.param('accountId');
        const row = await ownAccount(deps, userId, accountId, { calendar: true });
        await deleteMailAccount(deps, userId, accountId);
        // Its picture with it.
        await dropMailboxCover(deps, userId, row.workspaceId, accountId);
        return c.body(null, 204);
      })
      // Its calendars removed or on again (`signIn`: the provider must be asked first).
      .delete('/mail/accounts/:accountId/calendars', viewer, async (c) => {
        await removeMailCalendars(deps, me(c), c.req.param('accountId'));
        return c.body(null, 204);
      })
      .post('/mail/accounts/:accountId/calendars', viewer, async (c) =>
        c.json(await addMailCalendars(deps, me(c), c.req.param('accountId'))),
      )
      // Calendars alone with a password become a mailbox again – tried on its servers.
      .post('/mail/accounts/:accountId/mailbox', viewer, async (c) => {
        const userId = me(c);
        tried(c, userId);
        return c.json(await addMailboxToCalendars(deps, userId, c.req.param('accountId')));
      })
      // One's accounts at mail providers in every workspace, what each is linked for (Konto).
      .get('/me/mail-accounts', viewer, async (c) => c.json(await linkedMailAccounts(deps, me(c))))
      // Whether the cell keeps people's mailboxes and one has none there: Sender says an admin
      // makes it (`missing`); nothing when it cannot tell.
      .get('/mail/cell-mailbox', viewer, async (c) =>
        c.json({ missing: (await hasCellMailbox(deps, me(c))) === false }),
      )
      // How often one's mailboxes are read from their servers (Einstellungen › Mail).
      .get('/mail/sync', viewer, async (c) => c.json(await mailSyncOf(deps, me(c))))
      .put('/mail/sync', viewer, async (c) => {
        const { minutes } = await readJson(c, mailSyncSchema);
        return c.json(await setMailSync(deps, me(c), minutes));
      })
      .post('/mail/accounts/:accountId/sync', viewer, async (c) => {
        const userId = me(c);
        const accounts = await listMailAccounts(deps, userId, c.req.query('workspaceId') ?? '');
        const accountId = c.req.param('accountId');
        if (accounts.some((one) => one.id === accountId)) await syncMailAccount(deps, accountId);
        return c.body(null, 204);
      })
      // Whom one wrote with – offered as an address is typed (`mail-addresses.ts`).
      .get('/workspaces/:workspaceId/mail/addresses', viewer, async (c) =>
        c.json(await mailAddressBook(deps, me(c), c.req.param('workspaceId'))),
      )
      // The Posteingang's mails, read or not (`?account=<id>`; without: every mailbox's).
      .get('/workspaces/:workspaceId/mail/inbox-count', viewer, async (c) =>
        c.json({
          count: await countMailInbox(
            deps,
            me(c),
            c.req.param('workspaceId'),
            c.req.query('account') || undefined,
            c.req.query('own') !== '0',
            c.req.query('folder') === 'archive' ? 'archive' : 'inbox',
          ),
        }),
      )
      .get('/workspaces/:workspaceId/mail/threads', viewer, async (c) => {
        const userId = me(c);
        // `?q=`: those that hold the words, in any folder – Post's search and the side bar's.
        const query = (c.req.query('q') ?? '').trim().slice(0, 200);
        // `&from=&subject=&text=&file=`: Post's column heads typed into – in the folder shown.
        const columns = {
          person: (c.req.query('from') ?? '').trim().slice(0, 200),
          subject: (c.req.query('subject') ?? '').trim().slice(0, 200),
          text: (c.req.query('text') ?? '').trim().slice(0, 200),
          file: (c.req.query('file') ?? '').trim().slice(0, 200),
        };
        if (query || columns.person || columns.subject || columns.text || columns.file) {
          const searched = aiLimits(deps).mailSearches.hit(userId);
          if (!searched.allowed) {
            c.header('Retry-After', String(searched.retryAfterS));
            throw new ApiError(
              429,
              'rate_limited',
              'Zu viele Suchen auf einmal – gleich noch einmal.',
            );
          }
        }
        const threads = await listMailThreads(deps, userId, c.req.param('workspaceId'), {
          // One mailbox's, one folder's (`?account=<id>&folder=<key>`); else the side bar's.
          accountId: c.req.query('account') || undefined,
          folder: c.req.query('folder') || undefined,
          query,
          // `&in=all`: what the mails say too, as Cloud's search in what files say.
          inText: c.req.query('in') === 'all',
          // `&limit=`: more of the newest, as the list is scrolled down.
          limit: Number(c.req.query('limit')) || undefined,
          // `&turn=reversed`: the oldest first (Post's „Datum“ clicked).
          oldestFirst: c.req.query('turn') === 'reversed',
          columns,
          // `&rows=mail`: a row per mail, not per conversation.
          perMail: c.req.query('rows') === 'mail',
        });
        // Pinned ones (`sender-pins.ts`) stand atop the list – the client puts them there.
        const pins = await pinnedAtOf(
          deps.db,
          userId,
          'mail',
          threads.map((thread) => thread.id),
        );
        // A row per mail: pinned itself, or its conversation as a whole.
        const mailPins = await pinnedAtOf(
          deps.db,
          userId,
          'mail-message',
          threads.flatMap((thread) => (thread.messageId ? [thread.messageId] : [])),
        );
        return c.json(
          threads.map((thread) =>
            thread.messageId
              ? {
                  ...thread,
                  pinnedAt: mailPins.get(thread.messageId) ?? pins.get(thread.id) ?? null,
                  threadPinnedAt: pins.get(thread.id) ?? null,
                }
              : { ...thread, pinnedAt: pins.get(thread.id) ?? null },
          ),
        );
      })
      // The list's end: older mails from the server (`?account=&folder=` as the list's).
      .post('/workspaces/:workspaceId/mail/older', viewer, async (c) =>
        c.json(
          await readOlderMail(deps, me(c), c.req.param('workspaceId'), {
            accountId: c.req.query('account') || undefined,
            folder: c.req.query('folder') || undefined,
          }),
        ),
      )
      // A search on the server too (`?q=&account=&in=all` as the list's): what it finds older
      // than all read comes in, the search here then finds it.
      .post('/workspaces/:workspaceId/mail/search', viewer, async (c) => {
        const userId = me(c);
        const query = (c.req.query('q') ?? '').trim().slice(0, 200);
        const searched = aiLimits(deps).mailSearches.hit(userId);
        if (!searched.allowed) {
          c.header('Retry-After', String(searched.retryAfterS));
          throw new ApiError(
            429,
            'rate_limited',
            'Zu viele Suchen auf einmal – gleich noch einmal.',
          );
        }
        await searchMailOnServer(deps, userId, c.req.param('workspaceId'), {
          query,
          accountId: c.req.query('account') || undefined,
          inText: c.req.query('in') === 'all',
          // `&folder=&from=&subject=&text=`: the column heads, in the folder shown.
          folder: c.req.query('folder') || undefined,
          columns: {
            person: (c.req.query('from') ?? '').trim().slice(0, 200),
            subject: (c.req.query('subject') ?? '').trim().slice(0, 200),
            text: (c.req.query('text') ?? '').trim().slice(0, 200),
            file: (c.req.query('file') ?? '').trim().slice(0, 200),
          },
        });
        return c.body(null, 204);
      })
      .get('/workspaces/:workspaceId/mail/logos/:domain', viewer, async (c) => {
        // A firm's picture by its domain alone (`services/mail-logos`): a PNG drawn here, or nothing.
        const userId = me(c);
        const logo = await mailLogo(
          deps,
          userId,
          c.req.param('workspaceId'),
          c.req.param('domain'),
          () => logoLookups.hit(userId).allowed,
        );
        c.header('Cache-Control', `private, max-age=${logo ? 86_400 : 3_600}`);
        if (!logo) return c.body(null, 204);
        c.header('Content-Type', 'image/png');
        c.header('Content-Security-Policy', "sandbox; default-src 'none'");
        c.header('X-Content-Type-Options', 'nosniff');
        return c.body(new Uint8Array(logo));
      })
      .post('/workspaces/:workspaceId/mail/send', viewer, async (c) => {
        const userId = me(c);
        sending(c, userId);
        const input = await readJson(c, mailSendSchema);
        return c.json(await sendNewMail(deps, userId, c.req.param('workspaceId'), input), 201);
      })
      /** A file put on a mail being written from this mailbox (multipart, field `file`). */
      .post(
        '/mail/accounts/:accountId/uploads',
        viewer,
        (c, next) => {
          assertWithinLimit(
            c,
            uploads.hit(me(c)),
            'Zu viele Anhänge auf einmal. Bitte warte ein wenig.',
          );
          return next();
        },
        bodyLimit({
          // The file and the form around it.
          maxSize: MAX_MAIL_UPLOAD_BYTES + 64 * 1024,
          onError: (c) =>
            c.json(
              new ApiError(
                413,
                'file_too_large',
                'Diese Datei ist zu groß – höchstens 20 MB je Datei.',
              ).toBody(),
              413,
            ),
        }),
        async (c) => {
          const file = (await c.req.parseBody().catch(() => ({}) as Record<string, unknown>))[
            'file'
          ];
          if (!(file instanceof File))
            throw badRequest('Bitte die Datei im Feld „file“ mitsenden.');
          return c.json(
            await uploadMailFile(deps, me(c), c.req.param('accountId'), {
              name: file.name,
              type: file.type,
              bytes: new Uint8Array(await file.arrayBuffer()),
            }),
            201,
          );
        },
      )
      .delete('/mail/uploads/:uploadId', viewer, async (c) => {
        await dropMailUpload(deps, me(c), c.req.param('uploadId'));
        return c.body(null, 204);
      })
      .get('/mail/threads/:threadId', viewer, async (c) => {
        const userId = me(c);
        const thread = await getMailThread(deps, userId, c.req.param('threadId'));
        // Pinned or not, for its menu (as its row in the list); the AI there to write a reply.
        const [pins, { account }] = await Promise.all([
          pinnedAtOf(deps.db, userId, 'mail', [thread.id]),
          ownThread(deps, userId, thread.id),
        ]);
        const { connection } = await workspaceAiConnection(deps, account.workspaceId);
        return c.json({ ...thread, pinnedAt: pins.get(thread.id) ?? null, ai: !!connection });
      })
      .post('/mail/threads/:threadId/read', viewer, async (c) => {
        // `?mail=`: that mail alone (a row per mail).
        await readMailThread(
          deps,
          me(c),
          c.req.param('threadId'),
          c.req.query('mail') || undefined,
        );
        return c.body(null, 204);
      })
      .post('/mail/threads/:threadId/unread', viewer, async (c) => {
        await unreadMailThread(
          deps,
          me(c),
          c.req.param('threadId'),
          c.req.query('mail') || undefined,
        );
        return c.body(null, 204);
      })
      /** „Abbestellen“, many at once: each list left by one click or its mail, else its page. */
      .post('/workspaces/:workspaceId/mail/unsubscribe', viewer, async (c) => {
        const { threadIds } = await readJson(c, mailUnsubscribeSchema);
        const userId = me(c);
        assertWithinLimit(
          c,
          leaving.hit(userId),
          'Zu viele Abmeldungen auf einmal. Bitte warte ein wenig.',
        );
        const results = [];
        for (const threadId of threadIds)
          results.push(
            await unsubscribeMailThread(deps, userId, c.req.param('workspaceId'), threadId),
          );
        return c.json(results);
      })
      .post('/mail/threads/:threadId/spam', viewer, async (c) => {
        const input = await readJson(c, mailSpamSchema);
        // `?mail=`: that mail alone, out of its conversation into one of its own.
        await markMailSpam(
          deps,
          me(c),
          c.req.param('threadId'),
          input.spam,
          c.req.query('mail') || undefined,
        );
        return c.body(null, 204);
      })
      // Inbox zero: out of the inbox to the archive (or back) – `?mail=` that mail alone.
      .post('/mail/threads/:threadId/archive', viewer, async (c) => {
        const input = await readJson(c, mailArchiveSchema);
        // `?mail=a,b`: those mails – what „Rückgängig“ brings back.
        const mails = (c.req.query('mail') ?? '').split(',').filter(Boolean);
        const moved = await archiveMail(
          deps,
          me(c),
          c.req.param('threadId'),
          input.archive,
          mails.length === 0 ? undefined : mails.length === 1 ? mails[0] : mails,
        );
        return c.json({ moved });
      })
      // „Später“: put off until a time (or back now) – the conversation; `?mail=a,b` those mails.
      .post('/mail/threads/:threadId/snooze', viewer, async (c) => {
        const input = await readJson(c, mailSnoozeSchema);
        const mails = (c.req.query('mail') ?? '').split(',').filter(Boolean);
        const moved = await snoozeMail(
          deps,
          me(c),
          c.req.param('threadId'),
          input.until ? new Date(input.until) : null,
          mails.length === 0 ? undefined : mails.length === 1 ? mails[0] : mails,
          input.again ?? false,
        );
        return c.json({ moved });
      })
      .get('/workspaces/:workspaceId/mail/rules', viewer, async (c) =>
        c.json(await listMailRules(deps, me(c), c.req.param('workspaceId'))),
      )
      .post('/mail/threads/:threadId/rule', viewer, async (c) => {
        const input = await readJson(c, mailRuleSchema);
        assertWithinLimit(
          c,
          rules.hit(me(c)),
          'Zu viele Regeln auf einmal. Bitte warte ein wenig.',
        );
        return c.json(await addMailRule(deps, me(c), c.req.param('threadId'), input), 201);
      })
      // „Label“ in a row's menu: the sender's label, for all its mails (`null`: the rules').
      .put('/mail/threads/:threadId/label', viewer, async (c) => {
        const input = await readJson(c, mailSenderLabelSchema);
        return c.json(
          await setSenderLabel(deps, me(c), c.req.param('threadId'), input.label, input.messageId),
        );
      })
      .delete('/mail/rules/:ruleId', viewer, async (c) => {
        await deleteMailRule(deps, me(c), c.req.param('ruleId'));
        return c.body(null, 204);
      })
      .delete('/mail/threads/:threadId/messages/:messageId', viewer, async (c) => {
        await deleteMailMessage(deps, me(c), c.req.param('threadId'), c.req.param('messageId'));
        return c.body(null, 204);
      })
      .delete('/mail/threads/:threadId', viewer, async (c) => {
        await deleteMailThread(deps, me(c), c.req.param('threadId'));
        return c.body(null, 204);
      })
      .post('/mail/threads/:threadId/reply', viewer, async (c) => {
        const userId = me(c);
        sending(c, userId);
        const input = await readJson(c, mailReplySchema);
        return c.json(await replyMail(deps, userId, c.req.param('threadId'), input), 201);
      })
      // The outbox: a mail taken back before it goes (its words come back), or sent again.
      .delete('/mail/threads/:threadId/messages/:messageId/outbox', viewer, async (c) =>
        c.json(await takeBackMail(deps, me(c), c.req.param('threadId'), c.req.param('messageId'))),
      )
      .post('/mail/threads/:threadId/messages/:messageId/outbox/retry', viewer, async (c) => {
        const userId = me(c);
        sending(c, userId);
        await sendMailAgain(deps, userId, c.req.param('threadId'), c.req.param('messageId'));
        return c.body(null, 204);
      })
      .post('/mail/threads/:threadId/draft', viewer, async (c) => {
        const userId = me(c);
        const { notes } = await readJson(c, mailDraftSchema);
        return c.json(
          await draftMailReply(deps, userId, c.req.param('threadId'), notes, () =>
            assertWithinLimit(
              c,
              aiLimits(deps).aiRequests.hit(userId),
              'Zu viele KI-Aufträge auf einmal. Bitte warte einen Moment.',
            ),
          ),
        );
      })
      .post('/mail/threads/:threadId/context', viewer, async (c) => {
        const userId = me(c);
        // A run on the workspace's AI key: within the person's budget for AI requests.
        assertWithinLimit(
          c,
          aiLimits(deps).aiRequests.hit(userId),
          'Zu viele KI-Aufträge auf einmal. Bitte warte einen Moment.',
        );
        await getMailThread(deps, userId, c.req.param('threadId'));
        askMailContext(deps, c.req.param('threadId'));
        return c.body(null, 202);
      })
      .get('/mail/threads/:threadId/insights', viewer, async (c) => {
        const userId = me(c);
        // Cloud's search for files that fit, a few words at a time: within the person's search budget.
        assertWithinLimit(
          c,
          aiLimits(deps).fileSearches.hit(userId),
          'Zu viele Suchen auf einmal. Bitte warte einen Moment.',
        );
        return c.json(await getMailInsights(deps, userId, c.req.param('threadId')));
      })
      .post('/mail/threads/:threadId/insights/summary', viewer, async (c) => {
        const userId = me(c);
        // The model is asked only for a mail not summed up yet (or `?neu=1`: again): then within
        // the AI budget.
        return c.json(
          await summarizeMailThread(
            deps,
            userId,
            c.req.param('threadId'),
            () =>
              assertWithinLimit(
                c,
                aiLimits(deps).aiRequests.hit(userId),
                'Zu viele KI-Aufträge auf einmal. Bitte warte einen Moment.',
              ),
            c.req.query('neu') === '1',
          ),
        );
      })
      .post('/mail/threads/:threadId/file', viewer, async (c) => {
        const input = await readJson(c, mailFileSchema);
        return c.json(await fileMailAttachment(deps, me(c), c.req.param('threadId'), input), 201);
      })
      .post('/mail/threads/:threadId/event', viewer, async (c) => {
        const input = await readJson(c, mailEventSchema);
        return c.json(
          await addMailEvent(deps, me(c), c.req.param('threadId'), input.calendarId),
          201,
        );
      })
      .get('/mail/threads/:threadId/messages/:messageId/html', viewer, async (c) => {
        // A mail as it looks: the page of a sandboxed frame (`services/mail-html`), pictures from
        // outside only with `?bilder=1`.
        const page = await mailHtmlPage(
          deps,
          me(c),
          c.req.param('threadId'),
          c.req.param('messageId'),
          c.req.query('bilder') === '1',
        );
        c.header('Content-Type', 'text/html; charset=utf-8');
        c.header('Content-Security-Policy', MAIL_HTML_CSP);
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('Referrer-Policy', 'no-referrer');
        c.header('Cache-Control', 'private, max-age=300');
        return c.body(page);
      })
      .get('/mail/threads/:threadId/messages/:messageId/image', viewer, async (c) => {
        // A picture from outside the mail names, fetched by the server: the sender never sees who;
        // only with the key of the page asked for with its pictures (`?bilder=1`).
        const userId = me(c);
        assertWithinLimit(
          c,
          pictures.hit(userId),
          'Zu viele Bilder auf einmal. Bitte warte einen Moment.',
        );
        const picture = await mailImage(
          deps,
          userId,
          c.req.param('threadId'),
          c.req.param('messageId'),
          c.req.query('src') ?? '',
          c.req.query('k') ?? '',
        );
        if (!picture) return c.body(null, 404);
        c.header('Content-Type', picture.type);
        c.header('Content-Security-Policy', "sandbox; default-src 'none'");
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('Cache-Control', 'private, max-age=86400');
        return c.body(new Uint8Array(picture.bytes));
      })
      // A picture's or PDF's attachment drawn small (Post's list, `MailFiles`).
      .get('/mail/threads/:threadId/attachments/:attachmentId/preview', viewer, async (c) => {
        const drawn = await mailAttachmentPreview(
          deps,
          me(c),
          c.req.param('threadId'),
          c.req.param('attachmentId'),
        );
        if (!drawn) throw notFound('Davon gibt es keine Vorschau.');
        c.header('Content-Type', 'image/jpeg');
        c.header('Cache-Control', 'private, max-age=86400');
        return c.body(drawn as Uint8Array<ArrayBuffer>);
      })
      .get('/mail/threads/:threadId/attachments/:attachmentId', viewer, async (c) => {
        const found = await mailAttachment(
          deps,
          me(c),
          c.req.param('threadId'),
          c.req.param('attachmentId'),
        );
        c.header('Content-Type', found.type);
        c.header(
          'Content-Disposition',
          `${c.req.query('download') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(found.name)}`,
        );
        c.header('Content-Security-Policy', "sandbox; default-src 'none'");
        c.header('X-Content-Type-Options', 'nosniff');
        // A file under its id never changes: the list's previews (`MailFiles`) load it once.
        c.header('Cache-Control', 'private, max-age=86400');
        return c.body(found.bytes);
      })
  );
}
