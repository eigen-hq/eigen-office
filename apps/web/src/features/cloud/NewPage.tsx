import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { canUseAgents, PageTools, ViewSearch } from '@/features/workspaces';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { SegmentedControl } from '@/components/segmented-control';
import { Input } from '@/components/ui/input';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { UnderHead } from '@/lib/head-row';
import { PAGE_COVERS } from '@/lib/page-covers';
import { PAGE_ROW_INSET, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import {
  CheckIcon,
  PencilSimpleIcon,
  RobotIcon,
  UserCheckIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { AgentGroups, useAgentGroups } from './components/AgentGroups';
import { OrderField, useAgentOrdering } from './components/AgentOrder';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { GroupPeople, nameProps, PickedPeople, useNewGroup } from './components/GroupDraft';
import { useCloud } from './hooks/useCloud';
import { useNewAgent } from './hooks/useNewAgent';
import { COMMUNITY_QUERY } from './lib/areas';

const KINDS = [
  { value: 'agent', label: 'Agent', icon: RobotIcon },
  { value: 'gruppe', label: 'Gruppe', icon: UsersIcon },
  { value: 'ausgewaehlt', label: 'Ausgewählt', icon: UserCheckIcon },
] as const;
type Kind = (typeof KINDS)[number]['value'];

/** Scrolls in itself under a phone's head, its rows as high as ever. */
const LIST = cn('head-list head-room overflow-y-auto *:shrink-0', LIST_AT_FOOT, LIST_FOOT_ROOM);

/**
 * What „Neue Gruppe“ opens in a window too narrow for „Team“'s column (there it is drafted in the
 * column, `GroupDraft`): a page as every other (the user, 2026-12-26) – its title, under it the tabs, an agent, a
 * group or those picked for it; on a phone the search a row floating over the bar, in that back at the left and „Erstellen“
 * at the right.
 */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const typing = useScreenKeyboard();
  const team = routes.cloudTeam(ui.workspace.id);
  const leave = (to: string | null) => void navigate(to ?? team, { replace: true });
  const [picked, setPicked] = useState<Kind>('gruppe');
  const { draft } = useNewGroup(leave);
  const agents = useAgentGroups();
  const ordering = useAgentOrdering();
  const fresh = useNewAgent((id) => routes.cloudAgent(ui.workspace.id, id));
  if (wide) return <Navigate to={team} replace />;
  const isAgent = picked === 'agent';
  const segments = KINDS.filter((each) => each.value !== 'agent' || canUseAgents(ui.workspace)).map(
    (each) => (each.value === 'ausgewaehlt' ? { ...each, count: draft.picked.length } : each),
  );
  const title = isAgent ? 'Neuer Agent' : 'Neue Gruppe';
  const make = (
    <HeadButton
      label="Erstellen"
      icon={CheckIcon}
      first
      isDisabled={isAgent ? fresh.busy : !draft.ready}
      onPress={isAgent ? fresh.make : draft.save}
    />
  );
  return (
    <CloudPage
      docTitle={title}
      title={title}
      cover={PAGE_COVERS.team}
      crumbs={[{ label: 'Team', to: team }, { label: title }]}
      barRow={team}
      nodes={[]}
      fill
      searchRow="over"
      tab={{ of: 'neu', at: [KINDS.findIndex((each) => each.value === picked)] }}
      // The keyboard hides the bar: up here meanwhile, as a new mail's „Senden“.
      actions={phone && typing && make}
      toolbar={
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl
            label="Was neu"
            segments={segments}
            value={picked}
            onChange={setPicked}
            className="min-w-0"
          />
          <PageTools className="ml-auto min-w-0">
            {isAgent ? (
              <ViewSearch
                label="Agenten durchsuchen"
                value={agents.query}
                onChange={agents.setQuery}
                fill
              />
            ) : (
              <ViewSearch
                label="Personen suchen"
                value={draft.query}
                onChange={draft.setQuery}
                fill
              />
            )}
            <BarMake>{make}</BarMake>
          </PageTools>
        </div>
      }
    >
      {() =>
        isAgent ? (
          <div className={cn('flex flex-col gap-1', LIST)}>
            {ordering.can && (
              <OrderField
                ordering={ordering}
                autoFocus={false}
                onEscape={() => leave(null)}
                onOrdered={({ agentId, chatId }) =>
                  leave(routes.cloudAgent(ui.workspace.id, agentId, chatId))
                }
              />
            )}
            <AgentGroups shown={agents} />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-1">
            {/* A row as a new mail's subject. */}
            <UnderHead>
              <div
                className={cn('flex items-center gap-3 text-sm', rowHeightClass, PAGE_ROW_INSET)}
              >
                <span className={rowMarkClass}>
                  <PencilSimpleIcon className="size-4 text-muted-foreground" />
                </span>
                <Input
                  {...nameProps(draft)}
                  className="flex-1 border-0 px-0 text-sm dark:bg-transparent"
                />
              </div>
            </UnderHead>
            {picked === 'gruppe' ? (
              <GroupPeople draft={draft} className={LIST} />
            ) : (
              <PickedPeople
                draft={draft}
                where="Wähle unter „Gruppe“, wer dabei sein soll."
                searched
                className={LIST}
              />
            )}
          </div>
        )
      }
    </CloudPage>
  );
}
