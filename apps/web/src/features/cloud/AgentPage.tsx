import { AgentAvatar } from './components/AgentAvatar';
import { DeleteAgentDialog } from './components/AgentActions';
import { AgentShare } from './components/AgentShare';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { CloudAgentDetail } from '@slider/shared';
import { useCloudAgent } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ViewSearch } from '@/features/workspaces';
import { agentFiles, ChatFiles, ChatViews, ProfileButton, useChatView } from '@/features/sender';
import { AgentCallButton } from '@/features/calls';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { AgentChat } from './components/AgentChat';
import { agentArea, agentHome } from './lib/areas';
import { CloudPage } from './components/CloudPage';
import { LoadFailed } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { useOpenedFrom } from './hooks/useOpenedFrom';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { SparklesIcon, TrashIcon } from 'lucide-react';

/** The agent's one chat – its id the agent's (the chats of calls in conversations stay there). */
function Chats({
  agent,
  search,
}: {
  agent: CloudAgentDetail;
  search: { query: string; clear: () => void };
}) {
  const chat = agent.chats.find((each) => each.id === agent.id) ?? null;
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
      <AgentChat key={agent.id} agent={agent} chat={chat} search={search} takesHanded />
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
 * One agent: its chat as wide as the page. Its picture in the head opens its profile beside the
 * page (`ProfilePanel`) – how it works, its desk; no column of cards beside the chat any more (the
 * user, 2026-12-16). A call with it goes on in the dock, as everywhere.
 */
export function Component() {
  const { agentId = '' } = useParams();
  const ui = useCloud();
  const navigate = useNavigate();
  const found = useCloudAgent(ui.workspace.id, agentId);
  const [deleting, setDeleting] = useState(false);
  // Below the wide layout the page scrolls as one.
  const stacked = useMediaQuery('(max-width: 1023px)');
  // The chat's search; another agent starts without one.
  const [searched, setSearched] = useState({ agentId, query: '' });
  const query = searched.agentId === agentId ? searched.query : '';
  const search = { query, clear: () => setSearched({ agentId, query: '' }) };
  const agent = found.data;
  // Its chat or its „Dateien“, beside its name – as every chat's.
  const { view, href: viewHref } = useChatView();
  // An area's agent stands in its area: the path leads through it, its row is lit.
  const area = agentArea(ui.home?.areas ?? [], agent);
  // From „Agenten“ the path stays there; from its area (or a link) it goes through the area.
  const from = useOpenedFrom([routes.cloudAgents(ui.workspace.id)], (path) =>
    path.startsWith(routes.cloudAgent(ui.workspace.id, agentId)),
  );
  const where = agentHome(ui.workspace.id, ui.home?.areas ?? [], area, from);
  return (
    <CloudPage
      docTitle={agent?.title ?? 'Agent'}
      title={
        found.isPending ? (
          ' '
        ) : agent ? (
          <ChatViews name={agent.title} view={view} href={viewHref} />
        ) : (
          'Agent'
        )
      }
      lead={
        agent ? (
          // At work: shadcn's avatar badge on its picture, as a person's who is there. A click:
          // its profile.
          <ProfileButton kind="agent" id={agent.id} name={agent.title} className="rounded-full">
            <AgentAvatar id={agent.id} size="default" working={agent.running} />
          </ProfileButton>
        ) : (
          <SparklesIcon className="shrink-0 text-muted-foreground" />
        )
      }
      crumbs={[...where.crumbs, { label: agent?.title ?? 'Agent' }]}
      barRow={where.barRow}
      toolbar={
        agent ? (
          <div className="flex items-center gap-2 max-sm:flex-wrap">
            <ViewSearch
              label={view === 'files' ? 'Dateien durchsuchen' : 'Chat durchsuchen'}
              value={query}
              onChange={(next) => setSearched({ agentId, query: next })}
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
              // As small and quiet as „Anrufen“ beside it.
              <Button
                aria-label="Agent löschen"
                variant="ghost"
                size="icon"
                onPress={() => setDeleting(true)}
                title="Agent löschen"
              >
                <TrashIcon />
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
          <div className="flex min-h-0 flex-1 flex-col">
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
              <Chats agent={agent} search={search} />
            )}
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
