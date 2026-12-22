import { useLocation, useNavigate, useParams } from 'react-router';
import { useStandingAgent } from '@/lib/api';
import { CLOUD_ORDER_PARAM, routes } from '@/lib/routes';
import type { KeptAgent } from '../lib/agents';
import { useCloud } from './useCloud';

/** The page's tab in its address: „Workflows“, what agents do by themselves. */
export const AGENTS_TAB_PARAM = 'tab';
export const RULES_TAB = 'workflows';

/**
 * The agent open here (`…/agenten/:agentId`) and its chat – its first, or an order's (`?auftrag=`)
 * – and where one opens from here: „Agenten“ keeps its tab.
 */
export function useOpenedAgent() {
  const ui = useCloud();
  const { pathname, search } = useLocation();
  const { agentId = null } = useParams();
  const params = new URLSearchParams(search);
  const all = routes.cloudAgents(ui.workspace.id);
  const inAgents = pathname === all || pathname.startsWith(`${all}/`);
  const tab = inAgents ? params.get(AGENTS_TAB_PARAM) : null;
  const withTab = (to: string) =>
    tab ? `${to}${to.includes('?') ? '&' : '?'}${AGENTS_TAB_PARAM}=${tab}` : to;
  return {
    agentId,
    /** The order asked for; `null`: its first chat. */
    orderId: params.get(CLOUD_ORDER_PARAM),
    chatId: params.get(CLOUD_ORDER_PARAM) ?? agentId,
    hrefOf: (id: string, orderId?: string) =>
      withTab(routes.cloudAgent(ui.workspace.id, id, orderId)),
    /** The list as it is, without it. */
    closeHref: withTab(all),
  };
}

/** Opens an agent that stays – one's own the first time: made, then open. */
export function useOpenKept() {
  const ui = useCloud();
  const navigate = useNavigate();
  const { hrefOf } = useOpenedAgent();
  const make = useStandingAgent(ui.workspace.id);
  return ({ agent }: Pick<KeptAgent, 'agent'>) => {
    if (agent) return void navigate(hrefOf(agent.id));
    make.mutate('own', {
      onSuccess: (made) => void navigate(hrefOf(made.id)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
}
