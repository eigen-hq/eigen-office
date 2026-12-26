/*
 * The dev mailbox „Demo“ with its mails (`seed/demo-mailbox/`, the user 2026-12-21): conversations
 * back and forth, archive, sent, spam, labels and attachments – the same on every machine. Its
 * servers end in `.invalid`: nothing is fetched or sent, the mails come in here through
 * `ingestMail` as a server's would. Again on a filled mailbox: what is there stays, nothing twice
 * (by Message-ID).
 *
 *   bun run seed:mail                    # the dev owner's first workspace
 *   bun run seed:mail -- --workspace <id|name>
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq } from 'drizzle-orm';
import MailComposer from 'nodemailer/lib/mail-composer';
import type { MailFolder } from '../mail/servers';
import { ingestMail } from '../services/mail';
import { mailAccounts, mailMessages, type MailFolderEntry } from './schema';
import { seedSetup } from './seed-setup';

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
  return new Uint8Array(await composer.compile().build());
}

const { deps, db, owner, workspace, close } = await seedSetup();
const seed = JSON.parse(readFileSync(path.join(DIR, 'mails.json'), 'utf8')) as SeedMailbox;

// The mailbox: kept where it is, else made – its servers `.invalid`, so it never syncs.
const mine = await db
  .select()
  .from(mailAccounts)
  .where(and(eq(mailAccounts.userId, owner.id), eq(mailAccounts.workspaceId, workspace.id)));
const account =
  mine.find((each) => each.address === seed.account.address) ??
  (
    await db
      .insert(mailAccounts)
      .values({
        id: crypto.randomUUID(),
        workspaceId: workspace.id,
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
await close();
process.exit(0);
