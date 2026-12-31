import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { notFound } from '../http/errors';
import type { ChatPin, ChatPinKind } from '@slider/shared';
import type { Executor } from '../db/client';
import { mailMessages, chatPins } from '../db/schema';
import type { AppDeps } from '../deps';
import { agentFor } from './cloud-agents';
import { ownThread } from './mail';
import { seenChannel, chatLive } from './chat';

/*
 * „Anpinnen“ / „Lösen“ in the chats: a person keeps chats (a conversation, an agent) and mails at
 * the top of their lists, the latest pinned first – for themselves alone, on every device.
 */

const FIELD = {
  channel: 'channelId',
  agent: 'agentId',
  mail: 'threadId',
  'mail-message': 'messageId',
} as const;

/** A mail's conversation, for the one whose mailbox it is in (anyone else: 404). */
async function threadOfMail(deps: AppDeps, userId: string, messageId: string) {
  const [row] = await deps.db
    .select({ threadId: mailMessages.threadId })
    .from(mailMessages)
    .where(eq(mailMessages.id, messageId));
  if (!row?.threadId) throw notFound('Diese Mail gibt es nicht.');
  return ownThread(deps, userId, row.threadId);
}

/** When the caller pinned these (by id) – only the pinned ones. */
export async function pinnedAtOf(
  db: Executor,
  userId: string,
  kind: ChatPinKind,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (ids.length === 0) return result;
  const column = chatPins[FIELD[kind]];
  const rows = await db
    .select({ id: column, at: chatPins.pinnedAt })
    .from(chatPins)
    .where(and(eq(chatPins.userId, userId), inArray(column, [...new Set(ids)])));
  for (const row of rows) if (row.id) result.set(row.id, row.at.toISOString());
  return result;
}

/** The workspace of what is pinned – only what the caller sees (anything else: 404). */
async function workspaceOf(deps: AppDeps, userId: string, { kind, id }: ChatPin) {
  if (kind === 'channel') return (await seenChannel(deps, userId, id)).workspaceId;
  if (kind === 'agent') return (await agentFor(deps, userId, id)).workspaceId;
  if (kind === 'mail-message') return (await threadOfMail(deps, userId, id)).account.workspaceId;
  return (await ownThread(deps, userId, id)).account.workspaceId;
}

/**
 * Pins it for the caller (pinned again, it keeps its place) or lets it go. The caller's other
 * tabs and devices hear of it at once.
 */
export async function pinChat(
  deps: AppDeps,
  userId: string,
  input: ChatPin,
): Promise<{ pinnedAt: string | null }> {
  const workspaceId = await workspaceOf(deps, userId, input);
  const column = chatPins[FIELD[input.kind]];
  let pinnedAt: string | null = null;
  if (input.pinned) {
    await deps.db
      .insert(chatPins)
      .values({
        id: crypto.randomUUID(),
        userId,
        [FIELD[input.kind]]: input.id,
        pinnedAt: deps.clock.now(),
      })
      .onConflictDoNothing();
    pinnedAt = (await pinnedAtOf(deps.db, userId, input.kind, [input.id])).get(input.id) ?? null;
  } else {
    await deps.db.delete(chatPins).where(and(eq(chatPins.userId, userId), eq(column, input.id)));
  }
  if (chatLive.open(workspaceId)) {
    chatLive.publish(
      workspaceId,
      new Set([userId]),
      input.kind === 'mail'
        ? { type: 'mail', threadId: input.id }
        : input.kind === 'mail-message'
          ? { type: 'mail', threadId: (await threadOfMail(deps, userId, input.id)).thread.id }
          : { type: 'channels' },
    );
  }
  return { pinnedAt };
}

/**
 * A mail came into a conversation: pinned too where the one it follows is – the pinned one waited
 * for it (the user, 2026-12-31). It does while no other mail came in after it; one's own do not
 * count. An older mail pinned stays alone.
 */
export async function pinAnswer(
  deps: AppDeps,
  userId: string,
  { threadId, messageId }: { threadId: string; messageId: string },
) {
  const before = await deps.db
    .select({ outgoing: mailMessages.outgoing, pinnedAt: chatPins.pinnedAt })
    .from(mailMessages)
    .leftJoin(chatPins, and(eq(chatPins.messageId, mailMessages.id), eq(chatPins.userId, userId)))
    .where(and(eq(mailMessages.threadId, threadId), ne(mailMessages.id, messageId)))
    .orderBy(desc(mailMessages.sentAt), desc(mailMessages.id));
  const lastIn = before.findIndex((one) => !one.outgoing);
  const waiting = lastIn < 0 ? before : before.slice(0, lastIn + 1);
  if (!waiting.some((one) => one.pinnedAt)) return;
  await deps.db
    .insert(chatPins)
    .values({ id: crypto.randomUUID(), userId, messageId, pinnedAt: deps.clock.now() })
    .onConflictDoNothing();
}
