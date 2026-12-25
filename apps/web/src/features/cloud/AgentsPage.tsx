import { useState } from 'react';
import { Navigate, Outlet, useNavigate, useOutlet, useSearchParams } from 'react-router';
import { canUseAgents, PageTools, ViewSearch } from '@/features/workspaces';
import { ListSplit, SPLIT_QUERY } from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PAGE_COVERS } from '@/lib/page-covers';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import type { AgentOutlet } from './AgentPage';
import { useAgentPicks } from './components/AgentActions';
import { AgentGroups, useAgentGroups } from './components/AgentGroups';
import { AgentOrder, NewOrderButton, useAgentOrdering } from './components/AgentOrder';
import { AgentRules, useAgentRules } from './components/AgentRules';
import { CloudPage, FIELD_AT_FOOT, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { useNewAgent } from './hooks/useNewAgent';
import { AGENTS_TAB_PARAM, RULES_TAB, useOpenedAgent } from './hooks/useOpenedAgent';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { LightningIcon, PersonSimpleTaiChiIcon, PlusIcon } from '@phosphor-icons/react';

const TABS = [
  { value: 'agents', label: 'Agenten', icon: PersonSimpleTaiChiIcon },
  { value: 'rules', label: 'Workflows', icon: LightningIcon },
] as const;

const SPLIT: AgentOutlet = { split: true };

/**
 * „Agenten“ (the user, 2026-12-22): few that stay, under each what it has to do – and beside them
 * „Workflows“, all they do by themselves. Wide, an opened one's chat stands in the right half, as
 * Post's mails; narrow it takes the page.
 */
export function Component() {
  const { workspace } = useCloud();
  const { agentId } = useOpenedAgent();
  const wide = useMediaQuery(SPLIT_QUERY);
  // Agents off: an old link to one leads to the start.
  if (!workspace.ai.includes('agents')) return <Navigate to={routes.cloud(workspace.id)} replace />;
  return agentId && !wide ? <Outlet /> : <Agents />;
}

function Agents() {
  const ui = useCloud();
  const navigate = useNavigate();
  const { agentId, hrefOf } = useOpenedAgent();
  const outlet = useOutlet(SPLIT);
  const [params, setParams] = useSearchParams();
  const tab = params.get(AGENTS_TAB_PARAM) === RULES_TAB ? 'rules' : 'agents';
  const shown = useAgentGroups();
  const rules = useAgentRules();
  // Those made for one thing are picked as files are, then deleted together.
  const { picks, dialog } = useAgentPicks(tab === 'agents' ? shown.found : []);
  const ordering = useAgentOrdering();
  const fresh = useNewAgent(hrefOf);
  const [opened, setOpened] = useState<string | null>(null);
  const list = tab === 'rules' ? rules : shown;
  return (
    <CloudPage
      docTitle={tab === 'rules' ? 'Agenten | Workflows' : 'Agenten'}
      title="Agenten"
      cover={PAGE_COVERS.agents}
      searchRow
      crumbs={[{ label: 'Agenten' }]}
      nodes={[]}
      picks={picks}
      fill
      toolbar={
        // The row under the title, as Post's: its tabs, the search and what is made here.
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl
            label="Agenten oder Workflows"
            segments={TABS}
            value={tab}
            onChange={(next) =>
              setParams(
                (now) => {
                  const after = new URLSearchParams(now);
                  if (next === 'rules') after.set(AGENTS_TAB_PARAM, RULES_TAB);
                  else after.delete(AGENTS_TAB_PARAM);
                  return after;
                },
                { replace: true },
              )
            }
          />
          <PageTools className="min-w-0 pl-8">
            <ViewSearch
              label={tab === 'rules' ? 'Workflows durchsuchen' : 'Agenten durchsuchen'}
              value={list.query}
              onChange={list.setQuery}
              yields={!!agentId}
              fill
            />
            <BarMake>
              {/* Side by side there both would be „Neu“: each by what it makes. */}
              {tab === 'agents' && canUseAgents(ui.workspace) && (
                <HeadButton
                  label="Neuer Agent"
                  word="Agent"
                  icon={PlusIcon}
                  variant="outline"
                  isDisabled={fresh.busy}
                  onPress={fresh.make}
                />
              )}
              {ordering.can && <NewOrderButton ordering={ordering} word="Auftrag" />}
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
            listClassName={cn('gap-1', LIST_FOOT_ROOM)}
            detailClassName={FIELD_AT_FOOT}
            list={
              <>
                {ordering.can && (
                  <AgentOrder
                    ordering={ordering}
                    {...(tab === 'rules' && {
                      placeholder: 'Etwa: Jeden Montag um 8 die neuen Dateien zusammenfassen',
                    })}
                    onOrdered={({ to, agentId: at, chatId }) => {
                      setOpened(to);
                      // It sets up by itself what it is to do by itself: seen in its chat.
                      if (tab === 'rules') void navigate(hrefOf(at, chatId));
                    }}
                  />
                )}
                <TabSlide tab={{ of: 'agenten', at: [tab === 'rules' ? 1 : 0] }}>
                  {tab === 'rules' ? (
                    <AgentRules shown={rules} />
                  ) : (
                    <AgentGroups shown={shown} opened={opened} selection={selection} />
                  )}
                </TabSlide>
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
