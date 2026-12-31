import { createHash } from 'node:crypto';

/*
 * The ids of the agents that stand for a place, known before there is one: its picture is drawn by
 * its id (`agentAvatar`), so a place shows its agent's face from the start and keeps it.
 */

/** Shaped as a UUID, the same for the same words. */
function idOf(words: string): string {
  const hex = createHash('sha256').update(words).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** One's own agent's id in a workspace. */
export const ownAgentId = (workspaceId: string, userId: string) =>
  idOf(`own-agent:${workspaceId}:${userId}`);

/** The id a direct conversation of two people gets (`key`: both, sorted). */
export const directChatId = (workspaceId: string, key: string) =>
  idOf(`direct:${workspaceId}:${key}`);

/** The id an area's agent gets, unless one that was moved away still has it (`makeAreaAgent`). */
export const areaAgentId = (areaId: string) => idOf(`area-agent:${areaId}`);
