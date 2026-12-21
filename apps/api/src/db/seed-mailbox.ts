/*
 * The dev mailbox „Demo“ with its mails (`seed/demo-mailbox/`, the user 2026-12-21): conversations
 * back and forth, archive, sent, spam, labels and attachments – the same on every machine. Its
 * servers end in `.invalid`: nothing is fetched or sent, the mails come in here through
 * `ingestMail` as a server's would. Again on a filled mailbox: what is there stays, nothing twice
 * (by Message-ID).
 *
 *   bun run seed:mail                    # the dev owner's first workspace
 *   bun run seed:mail -- --workspace <id>
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, eq } from 'drizzle-orm';
import MailComposer from 'nodemailer/lib/mail-composer';
import { BackgroundWork } from '../background-work';
import { systemClock } from '../clock';
import { dataPaths, loadBootConfig, loadConfig } from '../config';
import type { AppDeps } from '../deps';
import { adoptOldEnvNames } from '../env-names';
import { consoleLogger as log } from '../logger';
import { createMailer } from '../mail/mailer';
import type { MailFolder } from '../mail/servers';
import { encryptedStores, setUpDataKey } from '../services/content-encryption';
import { DocumentLive } from '../services/documents';
import { ingestMail } from '../services/mail';
import { openBlobStores } from '../storage/stores';
import { openDatabase } from './client';
import {
  mailAccounts,
  mailMessages,
  users,
  workspaceMembers,
  type MailFolderEntry,
} from './schema';

interface MailPerson {
  name?: string | null;
  address: string;
}

const DIR = fileURLToPath(new URL('../../seed/demo-mailbox', import.meta.url));

interface SeedMail {
  messageId: string;
  inReplyTo: string | null;
  references: string[];
  folder: string;
  folders: string[];
  seen: boolean;
  label: string | null;
  snoozedUntil: string | null;
  sentAt: string;
  from: MailPerson;
  to: MailPerson[];
  cc: MailPerson[];
  subject: string;
  text: string;
  html: string | null;
  attachments: { name: string; type: string; file: string }[];
  /** A send that failed on the `.invalid` server: not a mail a server hands in, left out. */
  sendState: string | null;
}

interface SeedMailbox {
  account: { name: string; label: string | null; address: string; folders: MailFolderEntry[] };
  mails: SeedMail[];
}

const person = (each: MailPerson) => ({ name: each.name ?? '', address: each.address });

/** The mail as its server would hand it in. */
async function rawOf(mail: SeedMail): Promise<Uint8Array> {
  const composer = new MailComposer({
    from: person(mail.from),
    to: mail.to.map(person),
    cc: mail.cc.map(person),
    subject: mail.subject,
    date: new Date(mail.sentAt),
    messageId: mail.messageId,
    inReplyTo: mail.inReplyTo ?? undefined,
    references: mail.references.length ? mail.references : undefined,
    text: mail.text,
    ...(mail.html && { html: mail.html }),
    attachments: mail.attachments.map((each) => ({
      filename: each.name,
      contentType: each.type,
      content: readFileSync(path.join(DIR, 'files', each.file)),
    })),
  });
  const built = await new Promise<Buffer>((resolve, reject) =>
    composer.compile().build((error, message) => (error ? reject(error) : resolve(message))),
  );
  return new Uint8Array(built);
}

const env = adoptOldEnvNames(process.env, () => {});
const boot = loadBootConfig(env);
const config = loadConfig(env);
const { dbDir, blobsDir } = dataPaths(boot);
const database = await openDatabase(boot.hosting?.databaseUrl ?? dbDir);
const { db } = database;
const dataKey = await setUpDataKey(env, boot.dataDir, boot.env === 'production', db, log);
const blobStores = await openBlobStores({
  blobsDir,
  mediaDir: config.media.dir,
  bucket: config.bucket,
  log,
});
const { storage, media } = encryptedStores(dataKey, blobStores);
const deps: AppDeps = {
  config,
  db,
  storage,
  media,
  clock: systemClock,
  log,
  oidc: null,
  mailer: createMailer(config.smtp, log, config.env),
  documentLive: new DocumentLive(),
  background: new BackgroundWork(),
  ownerId: null,
};

const seed = JSON.parse(readFileSync(path.join(DIR, 'mails.json'), 'utf8')) as SeedMailbox;
const [owner] = await db.select().from(users).where(eq(users.email, config.devOwner.email));
if (!owner) throw new Error(`No user ${config.devOwner.email} – start the API once first.`);
const asked = process.argv.indexOf('--workspace');
const [membership] = await db
  .select({ workspaceId: workspaceMembers.workspaceId })
  .from(workspaceMembers)
  .where(
    and(
      eq(workspaceMembers.userId, owner.id),
      ...(asked > 0 ? [eq(workspaceMembers.workspaceId, process.argv[asked + 1] ?? '')] : []),
    ),
  )
  .orderBy(asc(workspaceMembers.createdAt))
  .limit(1);
if (!membership) throw new Error(`${config.devOwner.email} is in no such workspace.`);

// The mailbox: kept where it is, else made – its servers `.invalid`, so it never syncs.
const mine = await db
  .select()
  .from(mailAccounts)
  .where(
    and(eq(mailAccounts.userId, owner.id), eq(mailAccounts.workspaceId, membership.workspaceId)),
  );
const account =
  mine.find((each) => each.address === seed.account.address) ??
  (
    await db
      .insert(mailAccounts)
      .values({
        id: crypto.randomUUID(),
        workspaceId: membership.workspaceId,
        userId: owner.id,
        address: seed.account.address,
        name: seed.account.name,
        label: seed.account.label,
        imapHost: 'imap.demo.invalid',
        imapPort: 993,
        imapSecure: true,
        smtpHost: 'smtp.demo.invalid',
        smtpPort: 465,
        smtpSecure: true,
        username: seed.account.address,
        password: 'demo',
        state: 'ok',
        folders: seed.account.folders,
        aiReads: false,
      })
      .returning()
  )[0];
if (!account) throw new Error('The mailbox was not made.');

let uid = 920_000;
let made = 0;
for (const mail of seed.mails) {
  if (mail.sendState) continue;
  const thread = await ingestMail(deps, account, {
    folder: mail.folder as MailFolder,
    uid: uid++,
    raw: await rawOf(mail),
    seen: mail.seen,
  });
  if (!thread) continue;
  made++;
  // What the mailbox itself keeps of it: its folders, its label, read or not, set aside.
  await db
    .update(mailMessages)
    .set({
      folders: mail.folders,
      label: mail.label,
      seen: mail.seen,
      snoozedUntil: mail.snoozedUntil ? new Date(mail.snoozedUntil) : null,
    })
    .where(and(eq(mailMessages.accountId, account.id), eq(mailMessages.messageId, mail.messageId)));
}
console.info(`„${seed.account.label ?? seed.account.name}“: ${made} mails kept.`);
await database.close?.();
process.exit(0);
