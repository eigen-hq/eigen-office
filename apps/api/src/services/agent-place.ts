import { and, eq, inArray } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { chatChannels, chatMembers, type CloudAgentRow } from '../db/schema';

/*
 * A group's or a direct conversation's own agent (`@Agent` there): shared with its people, who all
 * read its chat and write in it (the user, 2026-12-22). The conversation holds it
 * (`chat_channels.agent_id`), its row says `shared: false` – so once the conversation is gone it
 * is its owner's alone, never the workspace's. Whoever decides by an agent's row takes it placed.
 */

/** The conversation an agent is shared with, and its people now. */
export interface AgentConversation {
  id: string;
  kind: 'group' | 'direct';
  /** A group's, as its people named it; `''`: not named, and direct ones. */
  name: string;
  people: ReadonlySet<string>;
}

/** An agent with whom it is shared: `shared` holds for a conversation's too. */
export type PlacedAgent = CloudAgentRow & { conversation: AgentConversation | null };

export async function placeAgents(
  db: Executor,
  rows: readonly CloudAgentRow[],
): Promise<PlacedAgent[]> {
  if (rows.length === 0) return [];
  const held = await db
    .select({
      agentId: chatChannels.agentId,
      id: chatChannels.id,
      kind: chatChannels.kind,
      name: chatChannels.name,
      userId: chatMembers.userId,
    })
    .from(chatChannels)
    .leftJoin(chatMembers, eq(chatMembers.channelId, chatChannels.id))
    .where(
      and(
        inArray(
          chatChannels.agentId,
          rows.map((row) => row.id),
        ),
        inArray(chatChannels.kind, ['group', 'direct']),
      ),
    );
  return rows.map((row) => {
    const here = held.filter((each) => each.agentId === row.id);
    const [first] = here;
    if (!first) return { ...row, conversation: null };
    return {
      ...row,
      shared: true,
      areaId: null,
      conversation: {
        id: first.id,
        kind: first.kind as AgentConversation['kind'],
        name: first.name,
        people: new Set(here.flatMap((each) => (each.userId ? [each.userId] : []))),
      },
    };
  });
}

export async function placeAgent(db: Executor, row: CloudAgentRow): Promise<PlacedAgent> {
  const [placed] = await placeAgents(db, [row]);
  return placed!;
}
