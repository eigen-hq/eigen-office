import { and, eq, isNull } from 'drizzle-orm';
import { mailboxLabels, type MailSignature } from '@slider/shared';
import { mailAccounts, mailSignatures, type MailSignatureRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { notFound } from '../http/errors';
import { cloudContext } from './cloud/context';
import { accountDto } from './mail';
import { requireRole } from './workspaces/roles';

/**
 * A person's mail signatures in a workspace (Einstellungen › Signaturen, the user, 2026-12-20):
 * as many as they like, each named; a mailbox takes one as its own (`mail_accounts.signature_id`)
 * and keeps its words in `signature`, so sending reads nothing more (`queueMail`). Changed, its
 * words go into every mailbox that has it; deleted, those mailboxes have none.
 */

const dto = (row: MailSignatureRow, mailboxes: string[]): MailSignature => ({
  id: row.id,
  name: row.name,
  text: row.text,
  mailboxes,
});

/** One's own signature in its workspace, or 404. */
async function ownSignature(deps: AppDeps, userId: string, signatureId: string) {
  const [row] = await deps.db
    .select()
    .from(mailSignatures)
    .where(eq(mailSignatures.id, signatureId));
  if (!row || row.userId !== userId) throw notFound('Diese Signatur gibt es nicht.');
  await requireRole(deps.db, row.workspaceId, userId);
  return row;
}

/**
 * The mailboxes' signatures that are words of their own, none of the list – set with the mailbox
 * (`addMailAccount`, `updateMailAccount`) or from before the list (0213): each made one of it,
 * named as its mailbox, and that mailbox's own.
 */
export async function takeOverOldSignatures(deps: AppDeps, userId: string, workspaceId: string) {
  const mailboxes = await deps.db
    .select()
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        eq(mailAccounts.calendarOnly, false),
        isNull(mailAccounts.signatureId),
      ),
    );
  const old = mailboxes.filter((one) => one.signature);
  if (old.length === 0) return;
  const labels = mailboxLabels(mailboxes.map(accountDto));
  const now = deps.clock.now();
  for (const mailbox of old) {
    const id = crypto.randomUUID();
    await deps.db.insert(mailSignatures).values({
      id,
      workspaceId,
      userId,
      name: labels.get(mailbox.id) ?? mailbox.address,
      text: mailbox.signature!,
      createdAt: now,
      updatedAt: now,
    });
    await deps.db
      .update(mailAccounts)
      .set({ signatureId: id })
      .where(eq(mailAccounts.id, mailbox.id));
  }
}

export async function listMailSignatures(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailSignature[]> {
  await cloudContext(deps.db, workspaceId, userId);
  await takeOverOldSignatures(deps, userId, workspaceId);
  const rows = await deps.db
    .select()
    .from(mailSignatures)
    .where(and(eq(mailSignatures.workspaceId, workspaceId), eq(mailSignatures.userId, userId)))
    .orderBy(mailSignatures.createdAt);
  const used = await deps.db
    .select({ id: mailAccounts.id, signatureId: mailAccounts.signatureId })
    .from(mailAccounts)
    .where(
      and(
        eq(mailAccounts.workspaceId, workspaceId),
        eq(mailAccounts.userId, userId),
        eq(mailAccounts.calendarOnly, false),
      ),
    );
  return rows.map((row) =>
    dto(
      row,
      used.filter((one) => one.signatureId === row.id).map((one) => one.id),
    ),
  );
}

export async function createMailSignature(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  { id = crypto.randomUUID(), ...input }: { id?: string; name: string; text: string },
): Promise<MailSignature> {
  await cloudContext(deps.db, workspaceId, userId);
  // Sent again by an app that never got the answer.
  const [known] = await deps.db.select().from(mailSignatures).where(eq(mailSignatures.id, id));
  if (known) return dto(await ownSignature(deps, userId, id), []);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(mailSignatures)
    .values({
      id,
      workspaceId,
      userId,
      name: input.name,
      text: input.text,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!row) throw new Error('Mail signature insert returned nothing');
  return dto(row, []);
}

/** Renamed or reworded; its words into every mailbox that has it. */
export async function updateMailSignature(
  deps: AppDeps,
  userId: string,
  signatureId: string,
  patch: { name?: string | undefined; text?: string | undefined },
): Promise<MailSignature> {
  await ownSignature(deps, userId, signatureId);
  const now = deps.clock.now();
  const [row] = await deps.db
    .update(mailSignatures)
    .set({
      ...patch,
      updatedAt: now,
    })
    .where(eq(mailSignatures.id, signatureId))
    .returning();
  if (!row) throw notFound('Diese Signatur gibt es nicht.');
  const using = await deps.db
    .update(mailAccounts)
    .set({ signature: row.text || null, updatedAt: now })
    .where(eq(mailAccounts.signatureId, signatureId))
    .returning({ id: mailAccounts.id });
  return dto(
    row,
    using.map((one) => one.id),
  );
}

/** Deleted: the mailboxes that had it have none. */
export async function deleteMailSignature(deps: AppDeps, userId: string, signatureId: string) {
  await ownSignature(deps, userId, signatureId);
  await deps.db
    .update(mailAccounts)
    .set({ signature: null, signatureId: null, updatedAt: deps.clock.now() })
    .where(eq(mailAccounts.signatureId, signatureId));
  await deps.db.delete(mailSignatures).where(eq(mailSignatures.id, signatureId));
}

/** One's signatures in a workspace, their words – to know which went under a mail. */
export async function signaturesOf(deps: AppDeps, userId: string, workspaceId: string) {
  return deps.db
    .select({ id: mailSignatures.id, text: mailSignatures.text })
    .from(mailSignatures)
    .where(and(eq(mailSignatures.workspaceId, workspaceId), eq(mailSignatures.userId, userId)));
}

/**
 * A mailbox's own signature (`signatureId` in its change): its words with it; `null`: none.
 * One of its person's in its workspace only.
 */
export async function mailboxSignature(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  signatureId: string | null,
): Promise<{ signatureId: string | null; signature: string | null }> {
  if (signatureId === null) return { signatureId: null, signature: null };
  const row = await ownSignature(deps, userId, signatureId);
  if (row.workspaceId !== workspaceId) throw notFound('Diese Signatur gibt es nicht.');
  return { signatureId: row.id, signature: row.text || null };
}
