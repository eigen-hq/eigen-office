import { AgentAvatar } from './components/AgentAvatar';
import { DeleteAgentDialog } from './components/AgentActions';
import { AgentShare } from './components/AgentShare';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { CloudAgentDetail } from '@slider/shared';
import { useCloudAgent } from '@/lib/api';
import { CLOUD_ORDER_PARAM, routes } from '@/lib/routes';
import { ViewSearch } from '@/features/workspaces';
import { agentFiles, ChatFiles, ChatViews, ProfileButton, useChatView } from '@/features/sender';
import { AgentCallButton } from '@/features/calls';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AgentAuto } from './components/AgentAuto';
import { AgentChat } from './components/AgentChat';
import { AgentDesk } from './components/AgentDesk';
import { AgentRail } from './components/AgentRail';
import { AgentWays } from './components/AgentWays';
import { agentName } from './lib/agents';
import { agentArea, agentHome } from './lib/areas';
import { CloudPage } from './components/CloudPage';
import { LoadFailed } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { useOpenedFrom } from './hooks/useOpenedFrom';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { SparkleIcon, TrashIcon } from '@phosphor-icons/react';

/** The open chat: the agent's first – its id the agent's – or one of its orders. */
function Chats({
  agent,
  chatId,
  search,
}: {
  agent: CloudAgentDetail;
  chatId: string;
  search: { query: string; clear: () => void };
}) {
  const chat = agent.chats.find((each) => each.id === chatId) ?? null;
  return (
    // Stacked over the cards (phone), the chat keeps most of the window and the cards follow
    // when the page scrolls – squeezed beside them, its first line lay in the list's fade.
    // Beside the cards its field 8px over the window's foot (`FIELD_AT_FOOT`).
    <div
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col gap-3 max-lg:h-[calc(100svh-20rem)] max-lg:flex-none',
        'lg:-mb-4',
      )}
    >
      <AgentChat key={chatId} agent={agent} chat={chat} search={search} takesHanded />
    </div>
  );
}

/** Who else has the agent open right now. */
function Here({ agent }: { agent: CloudAgentDetail }) {
  if (agent.here.length === 0) return null;
  const shown = agent.here.slice(0, 5);
  return (
    <ul aria-label="Gerade hier" className="mr-1 flex items-center -space-x-1.5">
      {shown.map((person) => (
        <li key={person.id} className="flex">
          <TooltipTrigger>
            <UserAvatar
              author={person}
              size="default"
              nativeTitle={false}
              className="ring-2 ring-background"
            />
            <Tooltip>{person.name}</Tooltip>
          </TooltipTrigger>
        </li>
      ))}
      {agent.here.length > shown.length && (
        <li className="pl-3 text-xs text-muted-foreground">+{agent.here.length - shown.length}</li>
      )}
    </ul>
  );
}

/**
 * One agent, as a chat: the agents and its orders on the left, the open one's chat in the middle,
 * what it knows, does by itself and made on the right (the user, 2026-12-22) – both columns only
 * where there is room for them. An order is a chat of its own (`?auftrag=`). Its picture in the
 * head opens its profile (`ProfilePanel`), the way to those on the right where they are hidden. A
 * call with it goes on in the dock, as everywhere.
 */
export function Component() {
  const { agentId = '' } = useParams();
  const ui = useCloud();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get(CLOUD_ORDER_PARAM);
  const found = useCloudAgent(ui.workspace.id, agentId, asked);
  const [deleting, setDeleting] = useState(false);
  // Below the wide layout the page scrolls as one.
  const stacked = useMediaQuery('(max-width: 1023px)');
  // The chat's search; another chat starts without one.
  const at = asked ?? agentId;
  const [searched, setSearched] = useState({ at, query: '' });
  const query = searched.at === at ? searched.query : '';
  const search = { query, clear: () => setSearched({ at, query: '' }) };
  const areas = ui.home?.areas ?? [];
  const agent = found.data && {
    ...found.data,
    title: agentName(found.data, areas, ui.workspace.name),
  };
  const order = agent?.chats.find((each) => each.id === asked && each.id !== agent.id) ?? null;
  // Its chat or its „Dateien“, beside its name – as every chat's.
  const { view, href: viewHref } = useChatView();
  // An area's agent stands in its area: the path leads through it, its row is lit.
  const area = agentArea(areas, agent);
  // From „Agenten“ the path stays there; from its area (or a link) it goes through the area.
  const from = useOpenedFrom([routes.cloudAgents(ui.workspace.id)], (path) =>
    path.startsWith(routes.cloudAgent(ui.workspace.id, agentId)),
  );
  const where = agentHome(ui.workspace.id, areas, area, from);
  return (
    <CloudPage
      docTitle={order?.title ?? agent?.title ?? 'Agent'}
      title={
        found.isPending ? (
          ' '
        ) : agent ? (
          <ChatViews name={order?.title ?? agent.title} view={view} href={viewHref} />
        ) : (
          'Agent'
        )
      }
      lead={
        agent ? (
          // At work: shadcn's avatar badge on its picture, as a person's who is there. A click:
          // its profile.
          <ProfileButton kind="agent" id={agent.id} name={agent.title} className="rounded-full">
            <AgentAvatar id={agent.id} size="default" />
          </ProfileButton>
        ) : (
          <SparkleIcon className="shrink-0 text-muted-foreground" />
        )
      }
      crumbs={[
        ...where.crumbs,
        ...(agent && order
          ? [
              { label: agent.title, to: routes.cloudAgent(ui.workspace.id, agentId) },
              { label: order.title },
            ]
          : [{ label: agent?.title ?? 'Agent' }]),
      ]}
      barRow={where.barRow}
      toolbar={
        agent ? (
          <div className="flex items-center gap-2 max-sm:flex-wrap">
            <ViewSearch
              label={view === 'files' ? 'Dateien durchsuchen' : 'Chat durchsuchen'}
              value={query}
              onChange={(next) => setSearched({ at, query: next })}
              className="ml-auto"
            />
          </div>
        ) : null
      }
      nodes={[]}
      fill={!stacked}
      actions={
        agent && (
          <>
            <Here agent={agent} />
            <AgentCallButton agent={agent} />
            <AgentShare agent={agent} />
            {agent.canDelete && (
              // As quiet as „Anrufen“ beside it.
              <Button variant="ghost" onPress={() => setDeleting(true)} title="Agent löschen">
                <TrashIcon data-icon="inline-start" />
                Löschen
              </Button>
            )}
          </>
        )
      }
    >
      {() =>
        found.isPending ? (
          <Skeleton aria-hidden className="min-h-0 flex-1" />
        ) : !agent ? (
          <LoadFailed
            message={found.error?.message ?? 'Diesen Agenten gibt es nicht.'}
            onRetry={() => void found.refetch()}
          />
        ) : (
          <div className="@container flex min-h-0 flex-1 gap-6">
            <AgentRail
              agent={agent}
              chatId={order?.id ?? agent.id}
              className="w-64 shrink-0 overflow-y-auto @max-3xl:hidden"
            />
            {view === 'files' ? (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:h-[calc(100svh-20rem)] max-lg:flex-none">
                <ChatFiles
                  files={agentFiles(agent)}
                  workspaceId={ui.workspace.id}
                  search={query}
                  notify={ui.notify}
                />
              </div>
            ) : (
              <Chats agent={agent} chatId={order?.id ?? agent.id} search={search} />
            )}
            <aside
              aria-label="Über den Agenten"
              className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto @max-5xl:hidden"
            >
              <AgentWays agent={agent} />
              <AgentAuto agent={agent} />
              {agent.files.length > 0 && (
                <AgentDesk agent={agent} workspaceId={ui.workspace.id} notify={ui.notify} />
              )}
            </aside>
            {deleting && (
              <DeleteAgentDialog
                agent={agent}
                workspaceId={ui.workspace.id}
                notify={ui.notify}
                onClose={() => setDeleting(false)}
                onDeleted={() => void navigate(where.agents)}
              />
            )}
          </div>
        )
      }
    </CloudPage>
  );
}
