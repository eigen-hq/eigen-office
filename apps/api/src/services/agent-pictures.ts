import { and, eq, inArray, isNull, like } from 'drizzle-orm';
import { cloudAgents, headCovers, workspaceMembers } from '../db/schema';
import type { AppDeps } from '../deps';
import { fileUrl } from '../storage/file-urls';
import { blobKeys } from '../storage/blob-storage';
import { placeAgents } from './agent-place';
import { ownAgent, seesAgent } from './cloud-agents';
import { cloudContext } from './cloud/context';
import { dropCover, keepCover, keyOf, type CoverHead } from './mailbox-covers';
import { agentsMet } from './sender';
import { squarePicture } from './user-pictures';

/*
 * An agent's own picture, uploaded by its owner in place of the one drawn by its id – one for all
 * who meet it, in `head_covers` as an area's (`agent:<id>`, no `userId`). Drawn anew as a person's
 * (`user-pictures.ts`): a square JPEG, nothing of the upload stays.
 */

const AGENT_HEAD = 'agent:';
const agentHead = (agent: { id: string; workspaceId: string }): CoverHead => ({
  workspaceId: agent.workspaceId,
  userId: null,
  head: `${AGENT_HEAD}${agent.id}`,
});

/** `PUT /cloud/agents/:id/picture`: keeps `bytes` as the picture of one's agent. */
export async function setAgentPicture(
  deps: AppDeps,
  userId: string,
  agentId: string,
  bytes: Uint8Array,
): Promise<string> {
  const agent = await ownAgent(deps, userId, agentId);
  const drawn = await squarePicture(bytes);
  // In the workspace's folder: it goes with it.
  const key = `${blobKeys.workspacePrefix(agent.workspaceId)}agents/${crypto.randomUUID()}.jpg`;
  await deps.storage.put(key, drawn);
  await keepCover(deps, agentHead(agent), { key });
  return fileUrl(key);
}

/** `DELETE /cloud/agents/:id/picture`: back to the one drawn by its id. */
export async function deleteAgentPicture(deps: AppDeps, userId: string, agentId: string) {
  await dropAgentPicture(deps, await ownAgent(deps, userId, agentId));
}

/** The agent gone: its picture too – an area's next agent may get the same id. */
export const dropAgentPicture = (deps: AppDeps, agent: { id: string; workspaceId: string }) =>
  dropCover(deps, agentHead(agent));

/** One agent's own picture as a link, `null` without one. */
export async function agentPictureUrl(
  deps: Pick<AppDeps, 'db'>,
  agent: { id: string; workspaceId: string },
): Promise<string | null> {
  const at = agentHead(agent);
  const [row] = await deps.db
    .select({ cover: headCovers.cover })
    .from(headCovers)
    .where(
      and(
        eq(headCovers.workspaceId, at.workspaceId),
        isNull(headCovers.userId),
        eq(headCovers.head, at.head),
      ),
    );
  const key = keyOf(row?.cover);
  return key ? fileUrl(key) : null;
}

/**
 * The own pictures of the agents one meets – those one sees, and those in conversations one is in
 * (a colleague's private one brought along) – by agent id, as links.
 */
export async function agentPictures(
  deps: AppDeps,
  userId: string,
): Promise<Record<string, string>> {
  const rows = await deps.db
    .select({ workspaceId: headCovers.workspaceId, head: headCovers.head, cover: headCovers.cover })
    .from(headCovers)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, headCovers.workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .where(and(isNull(headCovers.userId), like(headCovers.head, `${AGENT_HEAD}%`)));
  if (rows.length === 0) return {};
  const keys = new Map(rows.map((row) => [row.head.slice(AGENT_HEAD.length), keyOf(row.cover)]));
  const agents = await placeAgents(
    deps.db,
    await deps.db
      .select()
      .from(cloudAgents)
      .where(inArray(cloudAgents.id, [...keys.keys()])),
  );
  const pictures: Record<string, string> = {};
  for (const workspaceId of new Set(agents.map((agent) => agent.workspaceId))) {
    const ctx = await cloudContext(deps.db, workspaceId, userId);
    const here = agents.filter((agent) => agent.workspaceId === workspaceId);
    const met = here.every((agent) => seesAgent(ctx, userId, agent))
      ? null
      : await agentsMet(deps, ctx, userId, workspaceId);
    for (const agent of here) {
      const key = keys.get(agent.id);
      if (key && (seesAgent(ctx, userId, agent) || met?.has(agent.id)))
        pictures[agent.id] = fileUrl(key);
    }
  }
  return pictures;
}
