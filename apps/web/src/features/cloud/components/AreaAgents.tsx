import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { cloudAccessAtLeast, type CloudArea } from '@slider/shared';
import { useCloudAgents, useOrderCloudAgent } from '@/lib/api';
import { draftKeys } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { canCreateDecks, ViewSearch } from '@/features/workspaces';
import { InHead } from '@/lib/head-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { AgentComposer } from './AgentComposer';
import {
  AgentList,
  AgentListSkeleton,
  AgentsNoHits,
  agentsSaying,
  AgentViewToggle,
  useAgentView,
} from './AgentList';
import { Empty, LoadFailed } from './Empty';
import type { CloudItems } from './FileBrowser';
import { SparkleIcon } from '@phosphor-icons/react';

/**
 * The agents an area shows, and what its search leaves of them – known to the page (`CloudPage`
 * picks among them) as to the list.
 */
export function useAreaAgents(area: CloudArea | null) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id);
  const list = area
    ? (agents.data ?? []).filter((agent) =>
        area.root ? !agent.areaId && agent.shared : agent.areaId === area.id,
      )
    : [];
  // The page's own field (⌘F), as on „Agenten“.
  const [query, setQuery] = useState('');
  return { agents, list, query, setQuery, found: agentsSaying(list, query) };
}

/**
 * An area's agents – the view beside its files (`AreaAgentsPage`), laid out as „Agenten“ is: the
 * order's field, search, tiles or rows. Only the area's: those given to its people and one's own
 * standing in it (a lock says only one sees them). An order written here gives the new agent to
 * the area's people – by who may change things in it; „Agenten“ › „Meine“ makes one's own. The
 * workspace's own area shows the workspace's (shared, in no area), as „Agenten“'s „Workspace“.
 */
export function AreaAgents({
  area,
  shown: { agents, list, query, setQuery, found },
  selection,
  bar,
}: {
  area: CloudArea;
  shown: ReturnType<typeof useAreaAgents>;
  selection: CloudItems;
  /** What is picked and what to do with it, in the row's place – as on „Agenten“. */
  bar: ReactNode;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  // The workspace's own: in no area, given to the workspace.
  const order = useOrderCloudAgent(ui.workspace.id, area.root ? null : area.id, undefined, true);
  const [view, setView] = useAgentView();
  const orders =
    canCreateDecks(ui.workspace.role) && (area.root || cloudAccessAtLeast(area.access, 'edit'));
  return (
    <>
      {/* In the page's head, on its picture (`CloudPage` › `headRow`). */}
      <InHead>
        {bar}
        {/* The order's field, search and tiles or rows: one line, as on „Agenten“ – hidden under
          the bar, not gone. */}
        <div className={cn('flex items-center gap-2', bar && 'hidden')}>
          {orders && (
            <div className="min-w-48 flex-1">
              <AgentComposer
                top
                placeholder={`Was soll in „${area.name}“ erledigt werden?`}
                // Not focused on opening (no ring at once): the first key typed goes in.
                typeInto
                // The area's own draft – on „Entwürfe“ by its name, a click comes back here.
                keep={
                  area.root
                    ? {
                        key: draftKeys.newAgent(ui.workspace.id),
                        target: { kind: 'agent-new', workspaceId: ui.workspace.id },
                      }
                    : {
                        key: draftKeys.newAgent(ui.workspace.id, area.id),
                        target: {
                          kind: 'agent-new',
                          workspaceId: ui.workspace.id,
                          areaId: area.id,
                          area: area.name,
                        },
                      }
                }
                busy={order.isPending}
                workspaceId={ui.workspace.id}
                onSend={(text, attachments) =>
                  order.mutateAsync({ text, attachments }).then(
                    (agent) => {
                      void navigate(routes.cloudAgent(ui.workspace.id, agent.id));
                      return true;
                    },
                    (error: Error) => {
                      ui.notify(error.message, 'danger');
                      return false;
                    },
                  )
                }
              />
            </div>
          )}
          {/* The search on the right, in the row – as Post's. */}
          {list.length > 0 && (
            <ViewSearch label="Agenten durchsuchen" value={query} onChange={setQuery} />
          )}
          <AgentViewToggle view={view} onChange={setView} />
        </div>
      </InHead>
      {agents.isPending ? (
        <AgentListSkeleton headed />
      ) : agents.isLoadingError ? (
        <LoadFailed message={agents.error.message} onRetry={() => void agents.refetch()} />
      ) : (
        <section aria-label="Agenten" className="flex flex-col gap-3">
          {list.length === 0 ? (
            // As on „Agenten“: the picture, what it means, what to do.
            <Empty
              icon={SparkleIcon}
              title="Noch kein Agent"
              message={
                orders
                  ? 'Schreib oben, was hier erledigt werden soll.'
                  : area.root
                    ? 'Hier steht, was Agenten im Workspace erledigt haben.'
                    : 'Hier steht, was Agenten in diesem Bereich erledigt haben.'
              }
            />
          ) : found.length === 0 ? (
            <AgentsNoHits query={query} />
          ) : (
            <AgentList label="Agenten" agents={found} view={view} selection={selection} headed />
          )}
        </section>
      )}
    </>
  );
}
