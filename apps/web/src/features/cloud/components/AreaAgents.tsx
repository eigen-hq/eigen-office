import { useState, type ReactNode } from 'react';
import type { CloudArea } from '@slider/shared';
import { ViewSearch } from '@/features/workspaces';
import { InHead } from '@/lib/head-row';
import { cn } from '@/lib/utils';
import { WORKSPACE_SCOPE } from '../lib/scopes';
import { AgentGroups, useAgentGroups } from './AgentGroups';
import { AgentOrder, NewOrderButton, useAgentOrdering } from './AgentOrder';
import type { CloudItems } from './FileBrowser';

const scopeOf = (area: CloudArea | null) => (area?.root ? WORKSPACE_SCOPE : (area?.id ?? ''));

/**
 * The agents an area shows, and what its search leaves of them – known to the page (`CloudPage`
 * picks among them) as to the list.
 */
export const useAreaAgents = (area: CloudArea | null) => useAgentGroups(scopeOf(area));

/**
 * An area's agents – the view beside its files (`AreaAgentsPage`), laid out as „Agenten“ is: the
 * area's own with what it has to do, then those made for one thing here. An order written here
 * goes to the area's, by who may change things in it; its people read along. The workspace's own
 * area shows the workspace's, as „Agenten“'s „Workspace“.
 */
export function AreaAgents({
  area,
  shown,
  selection,
  bar,
}: {
  area: CloudArea;
  shown: ReturnType<typeof useAreaAgents>;
  selection: CloudItems;
  /** What is picked and what to do with it, in the row's place – as on „Agenten“. */
  bar: ReactNode;
}) {
  const ordering = useAgentOrdering(scopeOf(area));
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <>
      {/* In the page's head, on its picture (`CloudPage` › `headRow`). */}
      <InHead>
        {bar}
        {/* Hidden under the bar, not gone. */}
        <div
          className={cn('flex min-w-0 shrink-0 items-center justify-end gap-2', bar && 'hidden')}
        >
          <ViewSearch
            label="Agenten durchsuchen"
            value={shown.query}
            onChange={shown.setQuery}
            fill
          />
          {ordering.can && <NewOrderButton ordering={ordering} />}
        </div>
      </InHead>
      <div className="flex flex-col gap-1">
        {ordering.can && (
          <AgentOrder ordering={ordering} onOrdered={({ place }) => setOpened(place)} />
        )}
        <AgentGroups shown={shown} opened={opened} selection={selection} />
      </div>
    </>
  );
}
