import { useLocation, useNavigate, useParams } from 'react-router';
import { useStandingAgent } from '@/lib/api';
import { CLOUD_ORDER_PARAM, routes } from '@/lib/routes';
import type { KeptAgent } from '../lib/agents';
import { useCloud } from './useCloud';

/**
 * The agent open here (`…/agenten/:agentId`) and its chat – its first, or an order's (`?auftrag=`)
 * – and where one opens from here.
 */
export function useOpenedAgent() {
  const ui = useCloud();
  const { search } = useLocation();
  const { agentId = null } = useParams();
  const params = new URLSearchParams(search);
  return {
    agentId,
    /** The order asked for; `null`: its first chat. */
    orderId: params.get(CLOUD_ORDER_PARAM),
    chatId: params.get(CLOUD_ORDER_PARAM) ?? agentId,
    hrefOf: (id: string, orderId?: string) => routes.cloudAgent(ui.workspace.id, id, orderId),
    /** The list as it is, without it. */
    closeHref: routes.cloudAgents(ui.workspace.id),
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
    make.mutate(undefined, {
      onSuccess: (made) => void navigate(hrefOf(made.id)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
}
