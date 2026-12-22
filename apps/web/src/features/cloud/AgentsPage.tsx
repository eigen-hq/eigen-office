import { useState } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { useAgentPicks } from './components/AgentActions';
import { AgentGroups, useAgentGroups } from './components/AgentGroups';
import { AgentOrder, NewOrderButton, useAgentOrdering } from './components/AgentOrder';
import { CloudPage } from './components/CloudPage';
import { PlaceTitle } from './components/PlaceTitle';
import { useCloud } from './hooks/useCloud';
import { useScopeCover } from './hooks/useScopeCover';
import { scopeTabs, useScope } from './lib/scopes';

/**
 * „Agenten“: few that stay – one's own, one for each area, the workspace's – and under each what
 * it has to do (the user, 2026-12-22: not a new agent for every job). The field over them gives
 * one of them an order; the place open as the title narrows both. Laid out as „Aufgaben“,
 * „Notizen“ and Post.
 */
export function Component() {
  const ui = useCloud();
  const { tabs, current } = scopeTabs(
    ui.home?.areas ?? [],
    useScope(),
    {
      own: 'Nur du siehst sie',
      workspace: 'Alle im Workspace lesen mit',
    },
    ui.workspace.name,
    ui.ownFiles.name,
  );
  const shown = useAgentGroups(current);
  // Those made for one thing are picked as files are, then deleted together.
  const { picks, dialog } = useAgentPicks(shown.found);
  const ordering = useAgentOrdering(current);
  const [opened, setOpened] = useState<string | null>(null);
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
        <div className="flex min-w-0 shrink-0 items-center justify-end gap-2">
          <ViewSearch
            label="Agenten durchsuchen"
            value={shown.query}
            onChange={shown.setQuery}
            fill
          />
          {ordering.can && <NewOrderButton ordering={ordering} />}
        </div>
      }
    >
      {(selection) => (
        <div className="flex flex-col gap-1">
          {ordering.can && (
            <AgentOrder ordering={ordering} onOrdered={({ place }) => setOpened(place)} />
          )}
          <AgentGroups shown={shown} opened={opened} selection={selection} />
          {dialog}
        </div>
      )}
    </CloudPage>
  );
}
