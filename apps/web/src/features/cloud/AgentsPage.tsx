import { useState } from 'react';
import { Outlet, useOutlet } from 'react-router';
import { canUseAgents, PageTools, ViewSearch } from '@/features/workspaces';
import { ListSplit, SPLIT_QUERY } from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PAGE_COVERS } from '@/lib/page-covers';
import { cn } from '@/lib/utils';
import type { AgentOutlet } from './AgentPage';
import { useAgentPicks } from './components/AgentActions';
import { AgentGroups, useAgentGroups } from './components/AgentGroups';
import { AgentOrder, NewOrderButton, useAgentOrdering } from './components/AgentOrder';
import { CloudPage, FIELD_AT_FOOT, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { useNewAgent } from './hooks/useNewAgent';
import { useOpenedAgent } from './hooks/useOpenedAgent';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { PlusIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const SPLIT: AgentOutlet = { split: true };

/**
 * „Agenten“ (the user, 2026-12-22): few that stay, under each what it has to do. Wide, an opened one's chat stands in the right half, as
 * Post's mails; narrow it takes the page.
 */
export function Component() {
  const { agentId } = useOpenedAgent();
  const wide = useMediaQuery(SPLIT_QUERY);
  return agentId && !wide ? <Outlet /> : <Agents />;
}

function Agents() {
  const ui = useCloud();
  const { agentId, hrefOf } = useOpenedAgent();
  const outlet = useOutlet(SPLIT);
  const shown = useAgentGroups();
  // Those made for one thing are picked as files are, then deleted together.
  const { picks, dialog } = useAgentPicks(shown.found);
  const ordering = useAgentOrdering();
  const fresh = useNewAgent(hrefOf);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <CloudPage
      docTitle={t('Agenten')}
      title={t('Agenten')}
      cover={PAGE_COVERS.agents}
      searchRow
      crumbs={[{ label: t('Agenten') }]}
      nodes={[]}
      picks={picks}
      fill
      toolbar={
        // The row under the title, as Post's: the search and what is made here.
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <PageTools className="min-w-0">
            <ViewSearch
              label={t('Agenten durchsuchen')}
              value={shown.query}
              onChange={shown.setQuery}
              yields={!!agentId}
              fill
            />
            <BarMake>
              {/* Side by side there both would be „Neu“: each by what it makes. */}
              {canUseAgents(ui.workspace) && (
                <HeadButton
                  label={t('Neuer Agent')}
                  word={t('Agent')}
                  icon={PlusIcon}
                  variant="outline"
                  isDisabled={fresh.busy}
                  onPress={fresh.make}
                />
              )}
              {ordering.can && <NewOrderButton ordering={ordering} word={t('Auftrag')} />}
            </BarMake>
          </PageTools>
        </div>
      }
    >
      {(selection) => (
        <>
          <ListSplit
            widthKey="slider.agents.listWidth"
            columnClassName={LIST_AT_FOOT}
            listClassName={cn('head-list head-room gap-1', LIST_FOOT_ROOM)}
            detailClassName={FIELD_AT_FOOT}
            list={
              <>
                {ordering.can && (
                  <AgentOrder ordering={ordering} onOrdered={({ to }) => setOpened(to)} />
                )}
                <AgentGroups shown={shown} opened={opened} selection={selection} />
              </>
            }
            // Its own: the page would start a selection box where text is being selected.
            detail={
              agentId ? (
                <div
                  className="flex min-h-0 flex-1 flex-col"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  {outlet}
                </div>
              ) : null
            }
          />
          {dialog}
        </>
      )}
    </CloudPage>
  );
}
