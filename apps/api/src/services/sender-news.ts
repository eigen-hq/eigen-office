import { withFileNames } from './attachments';
import { and, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { SenderChannel, SenderHome, SenderUnread, SenderUnreadItem } from '@slider/shared';
import { senderChannels, senderMembers, senderMessages, users } from '../db/schema';
import type { AppDeps } from '../deps';
import { listMailThreads } from './mail';
import { joinedAt, senderHome, unreadAnswers } from './sender';

/*
 * What is unread in the conversations the caller reads (the side bars' count), each with its
 * latest unread line. „Unread“ is where the caller stopped reading – each conversation's read mark
 * (`sender_members.read_seq`, `sender_agent_reads`, a mail conversation's `read_at`): nothing new
 * is stored for it. Who may read what comes from `senderHome` (areas by Cloud's roles, groups and
 * direct ones by membership, agents by `seesAgent`, tag chats left out); mails from one's own
 * mailboxes, spam aside.
 */

type Deps = AppDeps;

interface Line {
  who: string | null;
  text: string;
  at: Date;
}

const allChannels = (home: SenderHome): SenderChannel[] => [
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
): Promise<SenderUnreadItem[]> {
  const home = await senderHome(deps, userId, workspaceId);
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
  const found: SenderUnreadItem[] = [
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
  const at = (each: SenderUnreadItem) => each.last?.at ?? '';
  return found.sort((a, b) => at(b).localeCompare(at(a)));
}

/** The latest unread line of others in each of these conversations – as `unreadOf` counts. */
async function lastChannelLines(
  deps: Deps,
  userId: string,
  workspaceId: string,
  channels: readonly SenderChannel[],
): Promise<Map<string, Line>> {
  const result = new Map<string, Line>();
  if (channels.length === 0) return result;
  const joined = await joinedAt(deps.db, workspaceId, userId);
  await Promise.all(
    channels.map(async (channel) => {
      const [row] = await deps.db
        .select({
          text: senderMessages.text,
          attachments: senderMessages.attachments,
          mail: senderMessages.mail,
          createdAt: senderMessages.createdAt,
          name: users.name,
          agentId: senderMessages.agentId,
          ai: senderMessages.ai,
        })
        .from(senderMessages)
        .leftJoin(
          senderMembers,
          and(
            eq(senderMembers.channelId, senderMessages.channelId),
            eq(senderMembers.userId, userId),
          ),
        )
        .leftJoin(users, eq(users.id, senderMessages.userId))
        .where(
          and(
            eq(senderMessages.channelId, channel.id),
            isNull(senderMessages.deletedAt),
            or(isNull(senderMessages.userId), ne(senderMessages.userId, userId)),
            // A call is no news to who was in it (as `unreadOf`).
            or(
              isNull(senderMessages.callId),
              sql`not exists (select 1 from call_records r where r.id = ${senderMessages.callId} and r.person_ids @> ${JSON.stringify([userId])}::jsonb)`,
            ),
            or(
              gt(senderMessages.seq, senderMembers.readSeq),
              and(isNull(senderMembers.readSeq), gt(senderMessages.createdAt, joined)),
            ),
          ),
        )
        .orderBy(desc(senderMessages.seq))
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
        .select({ text: senderMessages.text, createdAt: senderMessages.createdAt })
        .from(senderMessages)
        .innerJoin(senderChannels, eq(senderChannels.id, senderMessages.channelId))
        .leftJoin(
          senderMembers,
          and(
            eq(senderMembers.channelId, senderMessages.channelId),
            eq(senderMembers.userId, userId),
          ),
        )
        .where(
          and(
            eq(senderChannels.agentId, agentId),
            unreadAnswers(userId),
            sql`trim(${senderMessages.text}) <> ''`,
          ),
        )
        .orderBy(desc(senderMessages.createdAt))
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
): Promise<SenderUnreadItem[]> {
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
export async function senderUnread(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<SenderUnread> {
  return { items: await unreadItems(deps, userId, workspaceId) };
}
