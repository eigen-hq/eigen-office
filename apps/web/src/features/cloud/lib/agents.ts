import {
  AI_NAME,
  conversationAgentName,
  type CloudAgentStanding,
  type CloudAgentSummary,
  type CloudArea,
  type CloudHome,
} from '@slider/shared';
import { t } from '@/lib/i18n';

/*
 * Agents are few and stay: one's own from the start, and those a person names. They belong to no
 * area (the user, 2026-12-22): each works with the rights of who made it, in every area and
 * Unterbereich they reach. What is to be done is an order („Auftrag“) at one of them. Shared – with
 * a group's or a chat's people, an area's, the workspace – all of them go on in the same chats.
 */

/** An agent that stays – there, or one's own before it is first wanted (`agent: null`). */
export interface KeptAgent {
  /** `own`, else its id. */
  key: string;
  name: string;
  agent: CloudAgentSummary | null;
  /** Its id, also before there is one: its picture is drawn by it. */
  agentId: string;
  /** Whether the caller may give it something to do. */
  orders: boolean;
}

/** One's own, made the first time it is wanted (`useStandingAgent`). */
export const OWN_AGENT = 'own';

/** What an agent is called: a conversation's own nobody named (`@Agent` there) as its place. */
export function agentName(
  agent: Pick<CloudAgentSummary, 'title' | 'named' | 'standing' | 'areaId' | 'conversation'>,
  areas: readonly CloudArea[],
  workspaceName: string,
): string {
  // Made as `AI_NAME` (`ownCloudAgent`); one from when a workspace named its AI keeps that name.
  if (agent.standing === 'own') return agent.title === AI_NAME ? t('Mein Agent') : agent.title;
  if (!agent.standing || agent.named) return agent.title;
  if (agent.standing === 'workspace') return workspaceName;
  if (agent.conversation) return conversationAgentName(agent.conversation);
  return areas.find((area) => area.id === agent.areaId)?.name ?? agent.title;
}

/** Whether it stays: one's own, a conversation's, one a person named. */
const isKept = (agent: { standing: CloudAgentStanding | null; named: boolean }) =>
  agent.standing !== null || agent.named;

/** The agents that stay: one's own first, the others as they come. */
export function keptAgents(
  agents: readonly CloudAgentSummary[],
  home: CloudHome | undefined,
  workspaceName: string,
  /** The caller may give agents work at all (members and admins). */
  makes: boolean,
): KeptAgent[] {
  const own = agents.find((agent) => agent.standing === 'own') ?? null;
  return [
    ...(own || makes
      ? [
          {
            key: OWN_AGENT,
            name: own ? agentName(own, [], workspaceName) : t('Mein Agent'),
            agent: own,
            agentId: own?.id ?? home?.agentIds?.[OWN_AGENT] ?? OWN_AGENT,
            orders: makes,
          },
        ]
      : []),
    ...agents
      .filter((agent) => agent !== own && isKept(agent))
      .map((agent) => ({
        key: agent.id,
        name: agentName(agent, home?.areas ?? [], workspaceName),
        agent,
        agentId: agent.id,
        orders: agent.canWrite,
      })),
  ];
}

/** The agents made for one thing: named by their order, not by a person. */
export const otherAgents = (agents: readonly CloudAgentSummary[]) =>
  agents.filter((agent) => !isKept(agent));

/** What it said last – before that, what it can do. */
export const agentSays = ({ agent }: KeptAgent): string =>
  agent?.summary ??
  (!agent || (agent.mine && !agent.shared) ? t('Kennt alles, was du siehst') : '');

/** The orders an agent was given that nothing has answered yet. */
export const openOrders = (agent: Pick<CloudAgentSummary, 'orders'>): number =>
  agent.orders.filter((order) => order.state === 'open').length;
