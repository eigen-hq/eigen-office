import {
  cloudAccessAtLeast,
  type CloudAgentOrder,
  type CloudAgentStanding,
  type CloudAgentSummary,
  type CloudArea,
  type CloudHome,
} from '@slider/shared';
import type { StandingPlace } from '@/lib/api';
import { pluralize } from '@/lib/format';
import { listedAreas } from './areas';
import { ALL_SCOPE, OWN_SCOPE, WORKSPACE_SCOPE } from './scopes';

/*
 * Agents are few and stay: one's own, one for each area, one for the workspace – the same AI,
 * apart in what it knows. What is to be done is an order („Auftrag“) at one of them.
 */

/** A place with an agent – there, or made the first time it is wanted (`agent: null`). */
export interface AgentPlace {
  /** `own`, else its area's id. */
  key: string;
  standing: CloudAgentStanding;
  /** The area; one's own: none. */
  area: CloudArea | null;
  name: string;
  agent: CloudAgentSummary | null;
  /** Its agent's id, also before there is one: its picture is drawn by it. */
  agentId: string;
  /** How it is asked for (`useStandingAgent`). */
  at: StandingPlace;
  /** Whether the caller may give it something to do. */
  orders: boolean;
}

export const OWN_PLACE = 'own';
/** What the AI is called where nobody gave it a name (`ownCloudAgent`). */
const UNNAMED_AI = 'KI';

/** What an agent is called: a standing one nobody named as its place. */
export function agentName(
  agent: Pick<CloudAgentSummary, 'title' | 'named' | 'standing' | 'areaId'>,
  areas: readonly CloudArea[],
  workspaceName: string,
): string {
  if (agent.standing === 'own') return agent.title === UNNAMED_AI ? 'Mein Agent' : agent.title;
  if (!agent.standing || agent.named) return agent.title;
  if (agent.standing === 'workspace') return workspaceName;
  return areas.find((area) => area.id === agent.areaId)?.name ?? agent.title;
}

/** The places with an agent: one's own, the areas in the side bar's order, the workspace. */
export function agentPlaces(
  agents: readonly CloudAgentSummary[],
  home: CloudHome | undefined,
  workspaceName: string,
  /** The caller may give agents work at all (members and admins). */
  makes: boolean,
): AgentPlace[] {
  const areas = home?.areas ?? [];
  const placeOf = (
    standing: CloudAgentStanding,
    area: CloudArea | null,
    fallback: string,
  ): AgentPlace => {
    const agent =
      agents.find(
        (each) => each.standing === standing && (standing === 'own' || each.areaId === area?.id),
      ) ?? null;
    return {
      key: area?.id ?? OWN_PLACE,
      standing,
      area,
      agent,
      agentId: agent?.id ?? home?.agentIds?.[area?.id ?? OWN_PLACE] ?? area?.id ?? OWN_PLACE,
      name: agent ? agentName(agent, areas, workspaceName) : fallback,
      at: area ? { areaId: area.id } : 'own',
      orders: makes && (!area || cloudAccessAtLeast(area.access, 'edit')),
    };
  };
  const root = areas.find((area) => area.root);
  return [
    placeOf('own', null, 'Mein Agent'),
    ...listedAreas(areas)
      .filter((area) => !area.root && !area.personal)
      .map((area) => placeOf('area', area, area.name)),
    ...(root ? [placeOf('workspace', root, workspaceName)] : []),
    // Not there and not one's to make: nothing to show.
  ].filter((place) => place.agent || place.orders);
}

/** The places a page shows (`useScope`; the workspace's own area: `WORKSPACE_SCOPE`). */
export const placesIn = (places: readonly AgentPlace[], scope: string) =>
  places.filter((place) =>
    scope === ALL_SCOPE
      ? true
      : scope === OWN_SCOPE
        ? place.standing === 'own'
        : scope === WORKSPACE_SCOPE
          ? place.standing === 'workspace'
          : place.key === scope,
  );

/** The agents that stand for no place, made for one thing – those of the page's place. */
export function otherAgents(
  agents: readonly CloudAgentSummary[],
  areas: readonly CloudArea[],
  scope: string,
) {
  const rootId = areas.find((area) => area.root)?.id;
  return agents.filter((agent) => {
    if (agent.standing) return false;
    if (scope === ALL_SCOPE) return true;
    if (scope === OWN_SCOPE) return !agent.shared;
    if (scope === WORKSPACE_SCOPE)
      return agent.shared && (!agent.areaId || agent.areaId === rootId);
    return agent.areaId === scope;
  });
}

/** What it knows, and how much it noted down for itself. */
export function agentKnows(place: AgentPlace): string {
  const knows =
    place.standing === 'own'
      ? 'Kennt deine Dateien, Aufgaben und Mails'
      : place.standing === 'workspace'
        ? 'Kennt, was alle im Workspace sehen'
        : `Kennt den Bereich ${place.area?.name ?? place.name}`;
  const notes = place.agent?.memoryFiles ?? 0;
  return notes > 0 ? `${knows} | ${pluralize(notes, 'Notiz', 'Notizen')} im Gedächtnis` : knows;
}

/** How many of an agent's chats wait for the caller, and how many it works in. */
export function agentLoad(agent: CloudAgentSummary) {
  const count = (state: CloudAgentOrder['state']) =>
    agent.orders.filter((order) => order.state === state).length;
  return {
    // Its first chat is no order: what it asks there counts once too.
    waiting: count('waiting') || (agent.asking ? 1 : 0),
    working: count('working') || (agent.running ? 1 : 0),
  };
}
