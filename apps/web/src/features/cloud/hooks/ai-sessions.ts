import type { CloudAgentSummary } from '@slider/shared';
import { useCloudAgents, useOwnAiAsks } from '@/lib/api';

/** A finished one stays listed this long: what just came back, not the day's history. */
const RECENT_MS = 60 * 60 * 1000;
/** Agents listed at most (asks: the server's 5). */
const AGENTS_SHOWN = 5;

const recent = (at: string, now: number) => now - new Date(at).getTime() < RECENT_MS;

/** One's sessions as the panel lists them, and what the stars show of them; none without a workspace. */
export function useAiSessions(workspaceId: string) {
  const agentsQuery = useCloudAgents(workspaceId, { own: true });
  const asksQuery = useOwnAiAsks(workspaceId);
  const all = agentsQuery.data ?? [];
  // „Now“ is when each was asked: a finished one goes on the next look after its hour.
  const agentsAt = agentsQuery.dataUpdatedAt;
  const asksAt = asksQuery.dataUpdatedAt;
  // Running agents of others (shared ones at work for someone else) are theirs, not one's own.
  const agents = all
    .filter(
      (agent) =>
        !!agent.asking ||
        (agent.mine &&
          (agent.running ||
            ((agent.interrupted || !!agent.summary) && recent(agent.updatedAt, agentsAt)))),
    )
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, AGENTS_SHOWN);
  const asks = (asksQuery.data ?? []).filter(
    (ask) => ask.status === 'running' || recent(ask.updatedAt, asksAt),
  );
  return {
    agents,
    asks,
    working:
      all.some((agent) => agent.mine && agent.running) ||
      asks.some((ask) => ask.status === 'running'),
    waiting: all.some((agent) => !!agent.asking),
  };
}

/** Waiting for one first, then at work, then what came back. */
const rank = (agent: CloudAgentSummary) => (agent.asking ? 0 : agent.running ? 1 : 2);
