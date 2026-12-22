import { useState } from 'react';
import { cloudAccessAtLeast } from '@slider/shared';
import { useCloudAgents } from '@/lib/api';
import { canCreateDecks, ViewSearch } from '@/features/workspaces';
import { useAgentPicks } from './components/AgentActions';
import {
  AgentList,
  AgentListSkeleton,
  AgentsNoHits,
  agentsSaying,
  AgentViews,
  useAgentHeads,
  useAgentView,
} from './components/AgentList';
import { AgentOrder, NewAgentButton, useAgentOrdering } from './components/AgentOrder';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { PlaceTitle } from './components/PlaceTitle';
import { useCloud } from './hooks/useCloud';
import { useScopeCover } from './hooks/useScopeCover';
import { ALL_SCOPE, OWN_SCOPE, scopeTabs, useScope, WORKSPACE_SCOPE } from './lib/scopes';
import { SparkleIcon } from '@phosphor-icons/react';

/**
 * „Agenten“: orders to the AI that it works on in the server, across as many files as it takes.
 * Laid out as „Aufgaben“, „Notizen“ and Post (the user, 2026-12-21): the place's picture over the
 * head, the place open as the title (a click lists the others), under it rows or cards, the search
 * and „Neuer Agent“. That opens the field over the agents: a new one starts with what is to be done
 * – one's own under „Alle“ and one's own place, under the workspace or an area given to its people,
 * as one written in the area itself.
 */
export function Component() {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id);
  const list = agents.data ?? [];
  const areas = ui.home?.areas ?? [];
  const { tabs, current } = scopeTabs(
    areas,
    useScope(),
    {
      own: 'Nur du siehst sie',
      workspace: 'Alle im Workspace lesen mit',
    },
    ui.workspace.name,
    ui.ownFiles.name,
  );
  // An order goes where the title stands: under „Alle“ and one's own place one's own, else that
  // place's – as in the area itself.
  const place = current === ALL_SCOPE || current === OWN_SCOPE ? null : current;
  // One's own wherever they stand; the workspace's are given to it and stand in no area.
  const shown =
    current === ALL_SCOPE
      ? list
      : current === OWN_SCOPE
        ? list.filter((agent) => !agent.shared)
        : current === WORKSPACE_SCOPE
          ? list.filter((agent) => agent.shared && !agent.areaId)
          : list.filter((agent) => agent.areaId === current);
  const name = tabs.find((each) => each.key === current)?.label ?? '';
  const [view, setView] = useAgentView();
  // The page's own field (⌘F): only those with every word in them.
  const [query, setQuery] = useState('');
  const { found, heads } = useAgentHeads(agentsSaying(shown, query), view, current);
  // Picked as files are – a box over the page, ⌘/Shift-click, ⌘A –, then deleted together.
  const { picks, dialog } = useAgentPicks(found);
  // Who looks or comments reads what agents did; giving one work is for members and admins, in an
  // area for who may change things in it (as the server says).
  const area = areas.find((each) => each.id === place);
  const orders =
    canCreateDecks(ui.workspace.role) && (!area || cloudAccessAtLeast(area.access, 'edit'));
  const ordering = useAgentOrdering(null);
  const cover = useScopeCover(current);
  return (
    <CloudPage
      docTitle="Agenten"
      title={<PlaceTitle tabs={tabs} current={current} />}
      cover={cover}
      crumbs={[{ label: 'Agenten' }]}
      nodes={[]}
      picks={picks}
      toolbar={
        // The row under the title, as „Aufgaben“'s (`TodoToolbar`).
        <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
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
      }
    >
      {(selection) => (
        <div className="flex flex-col gap-1">
          {orders && (
            <AgentOrder
              ordering={ordering}
              given={place !== null}
              area={area ?? null}
              {...(place !== null && { name })}
            />
          )}
          {agents.isPending ? (
            <AgentListSkeleton view={view} />
          ) : agents.isLoadingError ? (
            <LoadFailed message={agents.error.message} onRetry={() => void agents.refetch()} />
          ) : shown.length === 0 ? (
            <Empty
              icon={SparkleIcon}
              title="Noch kein Agent"
              message={
                orders
                  ? 'Schreib mit „Neuer Agent“, was erledigt werden soll.'
                  : 'Hier steht, was Agenten erledigt haben.'
              }
            />
          ) : found.length === 0 && !heads.searching ? (
            <AgentsNoHits query={query} />
          ) : (
            <AgentList
              label={current === ALL_SCOPE ? 'Alle Agenten' : name}
              agents={found}
              view={view}
              // Any may stand in an area: which, is said on each.
              showArea={current === ALL_SCOPE || current === OWN_SCOPE}
              selection={selection}
              heads={heads}
            />
          )}
          {dialog}
        </div>
      )}
    </CloudPage>
  );
}
