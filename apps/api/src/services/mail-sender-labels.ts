import { DEFAULT_LABELS } from '@eigen/mail-labels';
import {
  KEPT_MAIL_SENDER_LABELS,
  MAX_KEPT_MAIL_SENDER_LABELS,
  keptMailSenderLabelsSchema,
} from '@slider/shared';
import { and, desc, eq } from 'drizzle-orm';
import { emailHash } from '../crypto/content-crypto';
import { mailMessages, type MailAccountRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { keep, readKept } from './kept';
import { ownThread } from './mail';

/*
 * The label one gave a sender („Label“ in a row's menu, the user, 2026-12-20): kept by the
 * sender's keyed hash, it beats the rules (`mail-labels`) for every mail of that sender – those
 * there are and those to come, in every mailbox of one's own.
 */

/** One's labels by sender hash (`emailHash`). */
export async function senderLabels(deps: AppDeps, userId: string): Promise<Record<string, string>> {
  const kept = keptMailSenderLabelsSchema.safeParse(
    await readKept(deps.db, userId, KEPT_MAIL_SENDER_LABELS),
  );
  return kept.success ? kept.data : {};
}

/** What one gave the sender of this address, if anything. */
export const senderLabelOf = (
  labels: Record<string, string>,
  address: string | null | undefined,
) => (address && Object.keys(labels).length > 0 ? labels[emailHash(address)] : undefined);

/**
 * The address (lower case) of who wrote a conversation's latest mail that came in, or the mail
 * `messageId` – refused where there is none, or it is the mailbox's own.
 */
export async function latestSender(
  deps: AppDeps,
  threadId: string,
  account: Pick<MailAccountRow, 'address'>,
  messageId?: string,
): Promise<string> {
  const [latest] = await deps.db
    .select({ from: mailMessages.from })
    .from(mailMessages)
    .where(
      and(
        eq(mailMessages.threadId, threadId),
        eq(mailMessages.outgoing, false),
        messageId ? eq(mailMessages.id, messageId) : undefined,
      ),
    )
    .orderBy(desc(mailMessages.sentAt))
    .limit(1);
  const address = latest?.from.address.trim().toLowerCase() ?? '';
  if (!address) throw badRequest('In dieser Unterhaltung hat dir niemand geschrieben.');
  if (address === account.address.trim().toLowerCase())
    throw badRequest('Das ist deine eigene Adresse.');
  return address;
}

/**
 * Gives the sender of a conversation's latest mail that came in a label – `null` hands it back to
 * the rules. The oldest go past `MAX_KEPT_MAIL_SENDER_LABELS`.
 */
export async function setSenderLabel(
  deps: AppDeps,
  userId: string,
  threadId: string,
  label: string | null,
  /** A row per mail: that mail's sender, not the conversation's latest. */
  messageId?: string,
): Promise<{ label: string | null }> {
  if (label !== null && !(DEFAULT_LABELS as readonly string[]).includes(label))
    throw badRequest('Dieses Label gibt es nicht.');
  const { thread, account } = await ownThread(deps, userId, threadId);
  const address = await latestSender(deps, thread.id, account, messageId);
  const hash = emailHash(address);
  const labels = await senderLabels(deps, userId);
  // The latest last: set anew, it moves to the end.
  delete labels[hash];
  if (label) labels[hash] = label;
  const kept = Object.entries(labels).slice(-MAX_KEPT_MAIL_SENDER_LABELS);
  await keep(deps.db, userId, KEPT_MAIL_SENDER_LABELS, Object.fromEntries(kept));
  return { label };
}
