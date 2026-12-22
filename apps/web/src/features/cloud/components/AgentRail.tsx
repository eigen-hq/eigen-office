import { useNavigate } from 'react-router';
import type { CloudAgentDetail, CloudAgentSummary } from '@slider/shared';
import { useCloudAgents, useStandingAgent } from '@/lib/api';
import { canCreateDecks } from '@/features/workspaces';
import { Badge } from '@/components/ui/badge';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { routes } from '@/lib/routes';
import { highlightedRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { agentLoad, agentPlaces } from '../lib/agents';
import { AgentAvatar } from './AgentAvatar';
import { OrderMark } from './OrderMark';
import { CircleHalfIcon } from '@phosphor-icons/react';

/** Orders of the open agent beside its chat – more of them on „Agenten“. */
const ORDERS_SHOWN = 12;

/** Whether it waits for the caller, else whether it works. */
function Load({ agent }: { agent: CloudAgentSummary }) {
  const { waiting, working } = agentLoad(agent);
  if (waiting > 0) return <Badge aria-label={`${waiting} warten auf dich`}>{waiting}</Badge>;
  if (working > 0)
    return (
      <CircleHalfIcon
        role="img"
        aria-label="Arbeitet"
        className="mr-1 size-4 shrink-0 text-muted-foreground"
      />
    );
  return null;
}

/** The agents beside an open one's chat, its orders under it: from one to the next in a click. */
export function AgentRail({
  agent,
  chatId,
  className,
}: {
  agent: CloudAgentDetail;
  /** The open chat: its first, or an order's. */
  chatId: string;
  className?: string;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const make = useStandingAgent(ui.workspace.id);
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const places = agentPlaces(agents, ui.home, ui.workspace.name, canCreateDecks(ui.workspace.role));
  const orders = agent.orders.filter((order, at) => at < ORDERS_SHOWN || order.id === chatId);
  const rows = [
    ...places.map((place) => ({
      key: place.agent?.id ?? place.key,
      name: place.name,
      agent: place.agent,
      mark: <AgentAvatar id={place.agentId} />,
    })),
    // One made for one thing: here while it is open.
    ...(places.some((place) => place.agent?.id === agent.id)
      ? []
      : [{ key: agent.id, name: agent.title, agent, mark: <AgentAvatar id={agent.id} /> }]),
  ];
  return (
    <GridList
      aria-label="Agenten"
      className={cn(pageRowsClass, className)}
      onAction={(id) => {
        const key = String(id);
        if (orders.some((order) => order.id === key))
          return void navigate(routes.cloudAgent(ui.workspace.id, agent.id, key));
        const place = places.find((each) => !each.agent && each.key === key);
        if (!place) return void navigate(routes.cloudAgent(ui.workspace.id, key));
        make.mutate(place.at, {
          onSuccess: (made) => void navigate(routes.cloudAgent(ui.workspace.id, made.id)),
          onError: (error) => ui.notify(error.message, 'danger'),
        });
      }}
    >
      {rows.flatMap((row) => [
        <GridListItem
          key={row.key}
          id={row.key}
          textValue={row.name}
          className={cn(
            pageRowClass,
            'flex shrink-0 gap-2',
            row.key === chatId && highlightedRowClass,
          )}
        >
          <span className={rowMarkClass}>{row.mark}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{row.name}</span>
          {row.agent && <Load agent={row.agent} />}
        </GridListItem>,
        ...(row.key === agent.id
          ? orders.map((order) => (
              <GridListItem
                key={order.id}
                id={order.id}
                textValue={order.title}
                className={cn(
                  pageRowClass,
                  'ml-8 flex shrink-0 gap-1',
                  order.id === chatId && highlightedRowClass,
                )}
              >
                <span
                  className={cn(
                    rowMarkClass,
                    order.state === 'waiting' ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <OrderMark state={order.state} />
                </span>
                <span
                  title={order.title}
                  className={cn(
                    'min-w-0 flex-1 truncate text-sm',
                    order.id === chatId || order.state === 'waiting'
                      ? 'text-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {order.title}
                </span>
              </GridListItem>
            ))
          : []),
      ])}
    </GridList>
  );
}
