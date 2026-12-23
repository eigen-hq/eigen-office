/**
 * A chat with an agent is a chat conversation like any other (`chat_channels`, kind `agent`;
 * its messages `chat_messages`) – one model for people and agents. Here: an agent's chats and
 * their messages as the agent's run reads and writes them (`cloud-agents.ts`).
 */
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Attachment, ChatAnswerState, CloudAgentOrderFrom } from '@slider/shared';
import type { Executor } from '../db/client';
import { chatChannels, chatMembers, chatMessages, type CloudAgentRow } from '../db/schema';
import { notFound } from '../http/errors';
import { attachmentsOf } from './purge-attachments';

/** A chat with an agent. The first has the agent's id. */
export interface AgentChatRow {
  id: string;
  agentId: string;
  /** Who opened it (gone: `null`). */
  userId: string | null;
  /** What it is about (`name_chat`); `null`: how it began – the first chat: the agent's title. */
  title: string | null;
  /** An order's: where it came from; `null`: a person wrote it (and the first chat). */
  from: CloudAgentOrderFrom | null;
  createdAt: Date;
  /** Its latest message. */
  updatedAt: Date;
}

/** A message in a chat with an agent: a person's (`user`) or the agent's (`assistant`). */
export interface AgentMessageRow {
  id: string;
  agentId: string;
  chatId: string;
  /** Who wrote it – on the agent's call entry, who called. */
  userId: string | null;
  callId: string | null;
  seq: number;
  role: 'user' | 'assistant';
  text: string;
  attachments: Attachment[];
  /** How the agent's answer ended. */
  state: ChatAnswerState | null;
  error: string | null;
  /** „Antworten“: the message of the chat it answers. */
  replyTo: string | null;
  deleted: boolean;
  createdAt: Date;
}

const isAgentChat = eq(chatChannels.kind, 'agent');

/** The chats matching `where` (on `chat_channels`), oldest first. */
export async function agentChatsWhere(db: Executor, where?: SQL): Promise<AgentChatRow[]> {
  const rows = await db
    .select({
      id: chatChannels.id,
      agentId: chatChannels.agentId,
      userId: chatChannels.createdBy,
      title: chatChannels.title,
      from: chatChannels.orderFrom,
      createdAt: chatChannels.createdAt,
      updatedAt: chatChannels.updatedAt,
    })
    .from(chatChannels)
    .where(where ? and(isAgentChat, where) : isAgentChat)
    .orderBy(asc(chatChannels.createdAt));
  return rows.flatMap((row) => (row.agentId ? [{ ...row, agentId: row.agentId }] : []));
}

/** An agent's chats, its first first. */
export const agentChatsOf = (db: Executor, agentId: string) =>
  agentChatsWhere(db, eq(chatChannels.agentId, agentId));

/** One chat of the agent (none given: its first). */
export async function agentChat(
  db: Executor,
  agent: Pick<CloudAgentRow, 'id'>,
  chatId?: string,
): Promise<AgentChatRow> {
  const [chat] = await agentChatsWhere(
    db,
    and(eq(chatChannels.agentId, agent.id), eq(chatChannels.id, chatId ?? agent.id)),
  );
  if (!chat) throw notFound('Diesen Chat gibt es nicht.');
  return chat;
}

/** Opens a chat with the agent: the first gets its id. */
export async function openAgentChat(
  db: Executor,
  agent: Pick<CloudAgentRow, 'id' | 'workspaceId'>,
  input: {
    id?: string;
    userId: string;
    at: Date;
    /** An order's: what it is called from the start, and where it came from. */
    title?: string | null;
    from?: CloudAgentOrderFrom | null;
  },
): Promise<AgentChatRow> {
  const id = input.id ?? crypto.randomUUID();
  const title = input.title ?? null;
  const from = input.from ?? null;
  await db.insert(chatChannels).values({
    id,
    workspaceId: agent.workspaceId,
    kind: 'agent',
    agentId: agent.id,
    createdBy: input.userId,
    title,
    orderFrom: from,
    createdAt: input.at,
    updatedAt: input.at,
  });
  return {
    id,
    agentId: agent.id,
    userId: input.userId,
    title,
    from,
    createdAt: input.at,
    updatedAt: input.at,
  };
}

/** The messages matching `where` (on `chat_messages` / `chat_channels`), in their order. */
export async function agentMessagesWhere(
  db: Executor,
  where: SQL | undefined,
): Promise<AgentMessageRow[]> {
  const rows = await db
    .select({
      id: chatMessages.id,
      agentId: chatChannels.agentId,
      chatId: chatMessages.channelId,
      userId: chatMessages.userId,
      by: chatMessages.agentId,
      callId: chatMessages.callId,
      seq: chatMessages.seq,
      text: chatMessages.text,
      attachments: chatMessages.attachments,
      state: chatMessages.state,
      error: chatMessages.error,
      replyTo: chatMessages.replyTo,
      deletedAt: chatMessages.deletedAt,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
    .where(and(isAgentChat, where))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.seq));
  return rows.flatMap(({ by, deletedAt, agentId, ...row }) =>
    agentId
      ? [{ ...row, agentId, role: by ? 'assistant' : 'user', deleted: !!deletedAt } as const]
      : [],
  );
}

/** Keeps a message in an agent's chat, numbered after its last; what one writes oneself is read. */
export async function keepAgentMessage(
  db: Executor,
  chat: Pick<AgentChatRow, 'id' | 'agentId'>,
  at: Date,
  message: {
    id?: string;
    /** The person who wrote it – on the agent's call entry, who called. */
    userId?: string | null;
    /** The agent's (an answer, a call entry); else the person's. */
    byAgent?: boolean;
    /** Under the person's name, not their own words (an app's order): as `chat_messages.plain_links`. */
    plainLinks?: boolean;
    text: string;
    attachments?: Attachment[];
    state?: ChatAnswerState | null;
    error?: string | null;
    callId?: string | null;
    /** „Antworten“: a message of this chat. */
    replyTo?: string | null;
  },
): Promise<string> {
  const id = message.id ?? crypto.randomUUID();
  await db.transaction(async (tx) => {
    const [bumped] = await tx
      .update(chatChannels)
      .set({ lastSeq: sql`${chatChannels.lastSeq} + 1`, updatedAt: at })
      .where(eq(chatChannels.id, chat.id))
      .returning({ seq: chatChannels.lastSeq });
    if (!bumped) throw notFound('Diesen Chat gibt es nicht.');
    await tx.insert(chatMessages).values({
      id,
      channelId: chat.id,
      seq: bumped.seq,
      userId: message.userId ?? null,
      agentId: message.byAgent ? chat.agentId : null,
      text: message.text,
      plainLinks: Boolean(message.byAgent || message.plainLinks),
      attachments: message.attachments ?? [],
      state: message.state ?? null,
      error: message.error ?? null,
      callId: message.callId ?? null,
      replyTo: message.replyTo ?? null,
      createdAt: at,
    });
    if (message.userId && !message.byAgent) {
      await tx
        .insert(chatMembers)
        .values({ channelId: chat.id, userId: message.userId, readSeq: bumped.seq, createdAt: at })
        .onConflictDoUpdate({
          target: [chatMembers.channelId, chatMembers.userId],
          set: { readSeq: bumped.seq },
        });
    }
  });
  return id;
}

/**
 * Takes the chats of the agents `of` picks (on `chat_channels.agent_id`) out – before the agents
 * go: their rows only let go of a chat (`set null`). The files on them: the caller's to delete.
 */
export async function dropAgentChats(db: Executor, of: SQL): Promise<Attachment[]> {
  const chats = (
    await db.select({ id: chatChannels.id }).from(chatChannels).where(and(isAgentChat, of))
  ).map((chat) => chat.id);
  if (chats.length === 0) return [];
  const files = await attachmentsOf(db, { channelIds: chats });
  await db.delete(chatChannels).where(inArray(chatChannels.id, chats));
  return files;
}
