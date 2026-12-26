import { withFileNames } from './attachments';
import { and, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { ChatChannel, ChatHome, ChatUnread, ChatUnreadItem } from '@slider/shared';
import { chatChannels, chatMembers, chatMessages, users } from '../db/schema';
import type { AppDeps } from '../deps';
import { listMailThreads } from './mail';
import { joinedAt, chatHome, unreadAnswers } from './chat';

/*
 * What is unread in the conversations the caller reads (the side bars' count), each with its
 * latest unread line. „Unread“ is where the caller stopped reading – each conversation's read mark
 * (`chat_members.read_seq`, `sender_agent_reads`, a mail conversation's `read_at`): nothing new
 * is stored for it. Who may read what comes from `chatHome` (areas by Cloud's roles, groups and
 * direct ones by membership, agents by `seesAgent`, tag chats left out); mails from one's own
 * mailboxes, spam aside.
 */

type Deps = AppDeps;

interface Line {
  who: string | null;
  text: string;
  at: Date;
}

const allChannels = (home: ChatHome): ChatChannel[] => [
  ...home.areas.flatMap((area) => area.channels),
  ...home.groups,
  ...home.direct,
];

/** The line a row shows: short. */
const preview = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 200);

/** The conversations with something unread, the latest first. */
async function unreadItems(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<ChatUnreadItem[]> {
  const home = await chatHome(deps, userId, workspaceId);
  const channels = allChannels(home).filter((each) => each.unread > 0);
  const agents = home.agents.filter((each) => each.unread > 0);
  const [channelLines, agentLines, mail] = await Promise.all([
    lastChannelLines(deps, userId, workspaceId, channels),
    lastAgentLines(
      deps,
      userId,
      agents.map((each) => each.id),
    ),
    unreadMail(deps, userId, workspaceId),
  ]);
  const lastOf = (line: Line | undefined, who: string | null) =>
    line ? { who, text: preview(line.text), at: line.at.toISOString() } : null;
  const found: ChatUnreadItem[] = [
    ...channels.map((channel) => {
      const latest = channelLines.get(channel.id);
      return {
        kind: 'channel' as const,
        id: channel.id,
        channelKind: channel.kind,
        areaId: channel.areaId,
        name: channel.kind === 'channel' ? `#${channel.name}` : channel.name,
        unread: channel.unread,
        mentioned: channel.mentioned,
        last: lastOf(latest, latest?.who ?? null),
      };
    }),
    ...agents.map((agent) => ({
      kind: 'agent' as const,
      id: agent.id,
      channelKind: null,
      areaId: null,
      name: agent.title,
      unread: agent.unread,
      mentioned: false,
      last: lastOf(agentLines.get(agent.id), agent.title),
    })),
    ...mail,
  ];
  const at = (each: ChatUnreadItem) => each.last?.at ?? '';
  return found.sort((a, b) => at(b).localeCompare(at(a)));
}

/** The latest unread line in each of these conversations – as `unreadOf` counts. */
async function lastChannelLines(
  deps: Deps,
  userId: string,
  workspaceId: string,
  channels: readonly ChatChannel[],
): Promise<Map<string, Line>> {
  const result = new Map<string, Line>();
  if (channels.length === 0) return result;
  const joined = await joinedAt(deps.db, workspaceId, userId);
  await Promise.all(
    channels.map(async (channel) => {
      const [row] = await deps.db
        .select({
          text: chatMessages.text,
          attachments: chatMessages.attachments,
          mail: chatMessages.mail,
          createdAt: chatMessages.createdAt,
          name: users.name,
          agentId: chatMessages.agentId,
          ai: chatMessages.ai,
        })
        .from(chatMessages)
        .leftJoin(
          chatMembers,
          and(eq(chatMembers.channelId, chatMessages.channelId), eq(chatMembers.userId, userId)),
        )
        .leftJoin(users, eq(users.id, chatMessages.userId))
        .where(
          and(
            eq(chatMessages.channelId, channel.id),
            isNull(chatMessages.deletedAt),
            or(
              isNull(chatMessages.userId),
              ne(chatMessages.userId, userId),
              // One's own, marked unread (as `unreadOf`).
              eq(chatMessages.seq, sql`${chatMembers.readSeq} + 1`),
            ),
            // A call is no news to who was in it (as `unreadOf`).
            or(
              isNull(chatMessages.callId),
              sql`not exists (select 1 from call_records r where r.id = ${chatMessages.callId} and r.person_ids @> ${JSON.stringify([userId])}::jsonb)`,
            ),
            or(
              gt(chatMessages.seq, chatMembers.readSeq),
              and(isNull(chatMembers.readSeq), gt(chatMessages.createdAt, joined)),
            ),
          ),
        )
        .orderBy(desc(chatMessages.seq))
        .limit(1);
      if (!row) return;
      result.set(channel.id, {
        who: row.ai
          ? 'KI des Workspace'
          : row.agentId
            ? `${channel.agents.find((agent) => agent.id === row.agentId)?.title ?? 'Agent'} (Agent)`
            : (row.name ?? 'Jemand, der nicht mehr da ist'),
        text: withFileNames(
          row.mail?.subject ? `${row.mail.subject}: ${row.text}` : row.text,
          row.attachments,
        ),
        at: row.createdAt,
      });
    }),
  );
  return result;
}

/** The latest unread answer of each of these agents – as `agentUnread` counts (`unreadAnswers`). */
async function lastAgentLines(
  deps: Deps,
  userId: string,
  agentIds: readonly string[],
): Promise<Map<string, Line>> {
  const result = new Map<string, Line>();
  await Promise.all(
    agentIds.map(async (agentId) => {
      const [row] = await deps.db
        .select({ text: chatMessages.text, createdAt: chatMessages.createdAt })
        .from(chatMessages)
        .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
        .leftJoin(
          chatMembers,
          and(eq(chatMembers.channelId, chatMessages.channelId), eq(chatMembers.userId, userId)),
        )
        .where(
          and(
            eq(chatChannels.agentId, agentId),
            unreadAnswers(userId),
            sql`trim(${chatMessages.text}) <> ''`,
          ),
        )
        .orderBy(desc(chatMessages.createdAt))
        .limit(1);
      if (row) result.set(agentId, { who: null, text: row.text, at: row.createdAt });
    }),
  );
  return result;
}

/** One's own unread mail conversations, spam aside. */
async function unreadMail(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<ChatUnreadItem[]> {
  return (await listMailThreads(deps, userId, workspaceId))
    .filter((thread) => thread.unread > 0 && !thread.spam)
    .map((thread) => ({
      kind: 'mail' as const,
      id: thread.id,
      channelKind: null,
      areaId: null,
      name: thread.subject || '(Ohne Betreff)',
      unread: thread.unread,
      mentioned: false,
      last: {
        who: thread.person.name || thread.person.address,
        text: thread.snippet,
        at: thread.updatedAt,
      },
    }));
}

/** What is unread where the caller reads, the latest first – no AI. */
export async function chatUnread(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<ChatUnread> {
  return { items: await unreadItems(deps, userId, workspaceId) };
}
