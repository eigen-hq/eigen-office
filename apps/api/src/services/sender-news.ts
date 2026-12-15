import { withFileNames } from './attachments';
import { and, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { SenderChannel, SenderHome, SenderUnread, SenderUnreadItem } from '@slider/shared';
import { senderChannels, senderMembers, senderMessages, users } from '../db/schema';
import type { AppDeps } from '../deps';
import { listMailAccounts, listMailThreads } from './mail';
import { joinedAt, senderHome, unreadAnswers } from './sender';

/*
 * What is unread in the conversations the caller reads (the side bars' count). „Since the last visit“ is where the caller stopped reading – each
 * conversation's read mark (`sender_members.read_seq`, `sender_agent_reads`, a mail
 * conversation's `read_at`): nothing new is stored for it. Who may read what comes from
 * `senderHome` (areas by Cloud's roles, groups and direct ones by membership, agents by
 * `seesAgent`, tag chats left out); mails from one's own mailboxes, to the AI only where the
 * mailbox lets the AI read along („KI liest neue Mails mit“).
 */

/** Unread lines of one conversation the AI reads at most – the latest. */
const LINES_PER_CONVERSATION = 25;

type Deps = AppDeps;

export interface Line {
  who: string | null;
  text: string;
  at: Date;
  /**
   * A colleague's mail shown in the chat with them: it reached one's mailbox, so it goes to the
   * AI only as the mailbox's other mail would – left out here, as mailboxes may say no.
   */
  viaMail?: boolean;
}

export interface Unread {
  item: SenderUnreadItem;
  /** The unread lines, oldest first (for the AI only: never sent to the page). */
  lines: Line[];
  /** The AI may read it (a mail: only where its mailbox allows). */
  forAi: boolean;
  /** Changes whenever something new comes in or is read. */
  mark: string;
}

const allChannels = (home: SenderHome): SenderChannel[] => [
  ...home.areas.flatMap((area) => area.channels),
  ...home.groups,
  ...home.direct,
];

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
/** The line a row shows: short. */
const preview = (text: string) => oneLine(text).slice(0, 200);

/** The conversations with something unread, each with its unread lines – the latest first. */
export async function collect(
  deps: Deps,
  userId: string,
  workspaceId: string,
  withMail = true,
): Promise<Unread[]> {
  const home = await senderHome(deps, userId, workspaceId);
  const channels = allChannels(home).filter((each) => each.unread > 0);
  const agents = home.agents.filter((each) => each.unread > 0);
  const [channelLines, agentLines, mail] = await Promise.all([
    unreadChannelLines(deps, userId, workspaceId, channels),
    unreadAgentLines(
      deps,
      userId,
      agents.map((each) => each.id),
    ),
    withMail ? unreadMail(deps, userId, workspaceId) : [],
  ]);
  const found: Unread[] = [];
  for (const channel of channels) {
    const lines = channelLines.get(channel.id) ?? [];
    const latest = lines.at(-1);
    found.push({
      item: {
        kind: 'channel',
        id: channel.id,
        channelKind: channel.kind,
        areaId: channel.areaId,
        name: channel.kind === 'channel' ? `#${channel.name}` : channel.name,
        unread: channel.unread,
        mentioned: channel.mentioned,
        last: latest
          ? { who: latest.who, text: preview(latest.text), at: latest.at.toISOString() }
          : null,
      },
      lines,
      forAi: true,
      mark: `c:${channel.id}:${channel.unread}:${latest?.at.getTime() ?? 0}`,
    });
  }
  for (const agent of agents) {
    const lines = agentLines.get(agent.id) ?? [];
    const latest = lines.at(-1);
    found.push({
      item: {
        kind: 'agent',
        id: agent.id,
        channelKind: null,
        areaId: null,
        name: agent.title,
        unread: agent.unread,
        mentioned: false,
        last: latest
          ? { who: agent.title, text: preview(latest.text), at: latest.at.toISOString() }
          : null,
      },
      lines: lines.map((line) => ({ ...line, who: agent.title })),
      forAi: true,
      mark: `a:${agent.id}:${agent.unread}:${latest?.at.getTime() ?? 0}`,
    });
  }
  found.push(...mail);
  const at = (each: Unread) => each.item.last?.at ?? '';
  return found.sort((a, b) => at(b).localeCompare(at(a)));
}

/** The unread lines of others in these conversations – as `unreadOf` counts them. */
async function unreadChannelLines(
  deps: Deps,
  userId: string,
  workspaceId: string,
  channels: readonly SenderChannel[],
): Promise<Map<string, Line[]>> {
  const result = new Map<string, Line[]>();
  if (channels.length === 0) return result;
  const joined = await joinedAt(deps.db, workspaceId, userId);
  await Promise.all(
    channels.map(async (channel) => {
      const rows = await deps.db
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
        .limit(LINES_PER_CONVERSATION);
      result.set(
        channel.id,
        rows.reverse().map((row) => ({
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
          viaMail: Boolean(row.mail),
        })),
      );
    }),
  );
  return result;
}

/** Unread answers of these agents – as `agentUnread` counts them (`unreadAnswers`). */
async function unreadAgentLines(
  deps: Deps,
  userId: string,
  agentIds: readonly string[],
): Promise<Map<string, Line[]>> {
  const result = new Map<string, Line[]>();
  await Promise.all(
    agentIds.map(async (agentId) => {
      const rows = await deps.db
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
        .where(and(eq(senderChannels.agentId, agentId), unreadAnswers(userId)))
        .orderBy(desc(senderMessages.createdAt))
        .limit(LINES_PER_CONVERSATION);
      result.set(
        agentId,
        rows
          .reverse()
          .filter((row) => row.text.trim())
          .map((row) => ({ who: null, text: row.text, at: row.createdAt })),
      );
    }),
  );
  return result;
}

/** One's own unread mail conversations (spam aside); the AI reads only allowed mailboxes'. */
async function unreadMail(deps: Deps, userId: string, workspaceId: string): Promise<Unread[]> {
  const threads = (await listMailThreads(deps, userId, workspaceId)).filter(
    (thread) => thread.unread > 0 && !thread.spam,
  );
  if (threads.length === 0) return [];
  const accounts = await listMailAccounts(deps, userId, workspaceId);
  const aiReads = new Set(accounts.filter((each) => each.aiReads).map((each) => each.id));
  return threads.map((thread) => {
    const who = thread.person.name || thread.person.address;
    const text = thread.snippet;
    const forAi = aiReads.has(thread.accountId);
    return {
      item: {
        kind: 'mail' as const,
        id: thread.id,
        channelKind: null,
        areaId: null,
        name: thread.subject || '(Ohne Betreff)',
        unread: thread.unread,
        mentioned: false,
        last: { who, text, at: thread.updatedAt },
      },
      lines: [{ who, text: `${thread.subject}: ${text}`, at: new Date(thread.updatedAt) }],
      forAi,
      mark: `m:${thread.id}:${thread.unread}:${thread.updatedAt}:${forAi ? 1 : 0}`,
    };
  });
}

/** What is unread where the caller reads, the latest first – no AI. */
export async function senderUnread(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<SenderUnread> {
  return { items: (await collect(deps, userId, workspaceId)).map((each) => each.item) };
}
