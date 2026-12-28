import { useState } from 'react';
import type { CloudArea } from '@slider/shared';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { InHead } from '@/lib/head-row';
import { AgentGroups, type useAgentGroups } from './AgentGroups';
import { AgentOrder, NewOrderButton, useAgentOrdering } from './AgentOrder';
import type { CloudItems } from './FileBrowser';
import { t } from '@/lib/i18n';

/**
 * „Agenten“ in an area – the view beside its files (`AreaAgentsPage`): the same agents as on their
 * own page. They belong to no area and are in each one their person reaches (the user,
 * 2026-12-22).
 */
export function AreaAgents({
  area,
  shown,
  selection,
}: {
  area: CloudArea;
  shown: ReturnType<typeof useAgentGroups>;
  selection: CloudItems;
}) {
  const ordering = useAgentOrdering(area);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <>
      {/* In the page's head, on its picture (`CloudPage` › `headRow`). */}
      <InHead>
        <div className="flex min-w-0 shrink-0 items-center gap-2 empty:hidden">
          <PageTools>
            <ViewSearch
              label={t('Agenten durchsuchen')}
              value={shown.query}
              onChange={shown.setQuery}
              fill
            />
            {ordering.can && <NewOrderButton ordering={ordering} />}
          </PageTools>
        </div>
      </InHead>
      <div className="flex flex-col gap-1">
        {ordering.can && <AgentOrder ordering={ordering} onOrdered={({ to }) => setOpened(to)} />}
        <AgentGroups shown={shown} opened={opened} selection={selection} />
      </div>
    </>
  );
}
