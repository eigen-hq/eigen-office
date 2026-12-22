import { useState, type ReactNode } from 'react';
import { cloudAccessAtLeast, type CloudArea } from '@slider/shared';
import { useCloudAgents } from '@/lib/api';
import { canCreateDecks, ViewSearch } from '@/features/workspaces';
import { InHead } from '@/lib/head-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import {
  AgentList,
  AgentListSkeleton,
  AgentsNoHits,
  agentsSaying,
  AgentViews,
  useAgentHeads,
  useAgentView,
} from './AgentList';
import { AgentOrder, NewAgentButton, useAgentOrdering } from './AgentOrder';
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
  const [view, setView] = useAgentView();
  const { found, heads } = useAgentHeads(agentsSaying(list, query), view, area?.id ?? '');
  return { agents, list, query, setQuery, view, setView, found, heads };
}

/**
 * An area's agents – the view beside its files (`AreaAgentsPage`), laid out as „Agenten“ is: rows
 * or cards, search, „Neuer Agent“ (`AgentOrder`). Only the area's: those given to its people and one's own
 * standing in it (a lock says only one sees them). An order written here gives the new agent to
 * the area's people – by who may change things in it; „Agenten“ › „Meine“ makes one's own. The
 * workspace's own area shows the workspace's (shared, in no area), as „Agenten“'s „Workspace“.
 */
export function AreaAgents({
  area,
  shown: { agents, list, query, setQuery, view, setView, found, heads },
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
  const ordering = useAgentOrdering(area);
  const orders =
    canCreateDecks(ui.workspace.role) && (area.root || cloudAccessAtLeast(area.access, 'edit'));
  return (
    <>
      {/* In the page's head, on its picture (`CloudPage` › `headRow`). */}
      <InHead>
        {bar}
        {/* Rows or cards, the search and „Neuer Agent“: one line, as on „Agenten“ – hidden under the
          bar, not gone. */}
        <div
          className={cn(
            'flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap',
            bar && 'hidden',
          )}
        >
          <div className="flex max-w-full min-w-0">
            <AgentViews view={view} onChange={setView} />
          </div>
          <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
            <ViewSearch
              label="Agenten durchsuchen"
              value={query}
              onChange={setQuery}
              fill
              className="max-sm:order-last"
            />
            {orders && <NewAgentButton ordering={ordering} />}
          </div>
        </div>
      </InHead>
      <div className="flex flex-col gap-1">
        {orders && <AgentOrder ordering={ordering} given area={area} name={area.name} />}
        {agents.isPending ? (
          <AgentListSkeleton view={view} />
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
                    ? 'Schreib mit „Neuer Agent“, was hier erledigt werden soll.'
                    : area.root
                      ? 'Hier steht, was Agenten im Workspace erledigt haben.'
                      : 'Hier steht, was Agenten in diesem Bereich erledigt haben.'
                }
              />
            ) : found.length === 0 && !heads.searching ? (
              <AgentsNoHits query={query} />
            ) : (
              <AgentList
                label="Agenten"
                agents={found}
                view={view}
                selection={selection}
                heads={heads}
              />
            )}
          </section>
        )}
      </div>
    </>
  );
}
