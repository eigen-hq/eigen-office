import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CloudAgentSummary } from '@slider/shared';
import { useAutoCloudAgent, useCloudAgents, useRepeatCloudAgent } from '@/lib/api';
import { dateTimeOf } from '@/features/chat';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { pageRowClass, pageRowsClass, rowMarkClass, rowDotsClass } from '@/lib/page-row';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { useContextMenuAt } from '../hooks/useContextMenuAt';
import { useOpenedAgent } from '../hooks/useOpenedAgent';
import { agentName } from '../lib/agents';
import { repeatWords, watchWords } from '../lib/kinds';
import { AgentAvatar } from './AgentAvatar';
import { AgentListSkeleton, useAgentHeads, type AgentCells } from './AgentList';
import { Empty, LoadFailed } from './Empty';
import {
  ArrowCounterClockwiseIcon,
  EyeIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  PauseIcon,
  PlayIcon,
  XIcon,
} from '@phosphor-icons/react';

/** One thing an agent does by itself: at a time, or when something it watches changes. */
interface Rule {
  id: string;
  agent: CloudAgentSummary;
  /** Its watch; `null`: the order it repeats. */
  watchId: string | null;
  /** `text`: when; `from`: the agent; `at`: the next time. */
  cells: AgentCells;
}

function rulesOf(agent: CloudAgentSummary, name: string): Rule[] {
  const state = agent.paused ? 'Pausiert' : 'Aktiv';
  return [
    ...(agent.repeat
      ? [
          {
            id: `${agent.id}:repeat`,
            agent,
            watchId: null,
            cells: {
              name: agent.repeat.text,
              text: repeatWords(agent.repeat),
              from: name,
              state,
              at: agent.paused ? null : agent.repeat.nextRunAt,
            },
          },
        ]
      : []),
    ...agent.watches.map((watch) => ({
      id: `${agent.id}:${watch.id}`,
      agent,
      watchId: watch.id,
      cells: {
        name: watch.text,
        text: watchWords(watch),
        from: name,
        state,
        at: agent.paused ? null : (watch.until ?? null),
      },
    })),
  ];
}

/** All that agents do by themselves, as the table's head and its search leave it. */
export function useAgentRules() {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id);
  const [query, setQuery] = useState('');
  const heads = useAgentHeads('rules', query);
  const all = (agents.data ?? []).flatMap((agent) =>
    rulesOf(agent, agentName(agent, ui.home?.areas ?? [], ui.workspace.name)),
  );
  return {
    agents,
    query,
    setQuery,
    heads,
    none: all.length === 0,
    rules: all
      .filter((rule) => heads.hits(rule.cells))
      .sort((a, b) => heads.order(a.cells, b.cells)),
  };
}

/** Narrow (a chat beside it) the order and when it is due stay. */
const RULE_COLUMNS = {
  name: 'flex min-w-0 flex-1 items-center gap-3',
  when: 'flex w-72 min-w-0 items-center text-sm text-muted-foreground @max-4xl:w-40',
  agent: 'flex w-44 min-w-0 items-center gap-1.5 text-sm text-muted-foreground @max-2xl:hidden',
  state: 'flex w-24 shrink-0 items-center text-sm text-muted-foreground @max-4xl:hidden',
  next: 'w-28 shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-4xl:hidden',
  end: 'flex w-8 shrink-0 justify-center',
};

/**
 * „Workflows“ on „Agenten“ (the user, 2026-12-22): what agents do without being written to, over
 * all of them – one table, the next due first. A click opens the agent's chat, where it is told
 * otherwise; its owner pauses and ends it in the row's menu.
 */
export function AgentRules({ shown }: { shown: ReturnType<typeof useAgentRules> }) {
  const navigate = useNavigate();
  const { hrefOf, chatId } = useOpenedAgent();
  const { agents, query, heads, none, rules } = shown;
  if (agents.isPending) return <AgentListSkeleton />;
  if (agents.isLoadingError)
    return <LoadFailed message={agents.error.message} onRetry={() => void agents.refetch()} />;
  if (none)
    return (
      <Empty
        icon={LightningIcon}
        title="Noch kein Workflow"
        message="Gib einem Agenten einen Auftrag mit einer Zeit oder einem Anlass, etwa „jeden Montag um 8“ oder „immer wenn eine Datei dazukommt“."
      />
    );
  if (rules.length === 0 && !heads.inColumns)
    return (
      <Empty
        icon={MagnifyingGlassIcon}
        title={`Keine Treffer für „${query.trim()}“`}
        message="Gesucht wird in Aufträgen, Zeiten und Agenten."
      />
    );
  return (
    <div className="@container">
      <ListHeader className="flex gap-3">
        <ColumnLabel
          label="Auftrag"
          search={heads.column('name')}
          sort={heads.sortBy('name')}
          afterMark
          className={RULE_COLUMNS.name}
        />
        <ColumnLabel label="Wann" search={heads.column('text')} className={RULE_COLUMNS.when} />
        <ColumnLabel label="Agent" search={heads.column('from')} className={RULE_COLUMNS.agent} />
        <ColumnLabel label="Status" search={heads.column('state')} className={RULE_COLUMNS.state} />
        <ColumnLabel
          label="Nächstes Mal"
          sort={heads.sortBy('changed')}
          className={RULE_COLUMNS.next}
        />
        <span className={RULE_COLUMNS.end} />
      </ListHeader>
      {rules.length === 0 && <NoColumnHits />}
      <GridList
        aria-label="Workflows"
        onAction={(key) => {
          const rule = rules.find((each) => each.id === key);
          if (rule) void navigate(hrefOf(rule.agent.id));
        }}
        className={pageRowsClass}
      >
        {rules.map((rule) => (
          <RuleRow key={rule.id} rule={rule} open={rule.agent.id === chatId} />
        ))}
      </GridList>
    </div>
  );
}

function RuleRow({ rule: { id, agent, watchId, cells }, open }: { rule: Rule; open: boolean }) {
  const ui = useCloud();
  const auto = useAutoCloudAgent(ui.workspace.id, agent.id);
  const repeat = useRepeatCloudAgent(ui.workspace.id, agent.id);
  const { menuProps, contextAt, onContextClose } = useContextMenuAt();
  const refused = { onError: (error: Error) => ui.notify(error.message, 'danger') };
  // An agent pauses as a whole: said where it has more than this one.
  const several = agent.watches.length + (agent.repeat ? 1 : 0) > 1;
  const actions: MenuAction[] = agent.mine
    ? [
        {
          label: agent.paused
            ? several
              ? `Alles von „${cells.from}“ fortsetzen`
              : 'Fortsetzen'
            : several
              ? `Alles von „${cells.from}“ pausieren`
              : 'Pausieren',
          icon: agent.paused ? <PlayIcon /> : <PauseIcon />,
          onSelect: () => auto.mutate({ paused: !agent.paused }, refused),
        },
        watchId === null
          ? {
              label: 'Nicht mehr wiederholen',
              icon: <XIcon />,
              tone: 'danger',
              onSelect: () => repeat.mutate(null, refused),
            }
          : {
              label: 'Nicht mehr im Blick behalten',
              icon: <XIcon />,
              tone: 'danger',
              onSelect: () => auto.mutate({ removeWatch: watchId }, refused),
            },
      ]
    : [];
  const label = `Aktionen für „${cells.name}“`;
  const Mark = agent.paused ? PauseIcon : watchId === null ? ArrowCounterClockwiseIcon : EyeIcon;
  return (
    <GridListItem
      id={id}
      textValue={cells.name}
      {...(actions.length > 0 && menuProps)}
      className={cn(pageRowClass, 'flex gap-3', ROW_MENU_CLASS, open && openRowClass)}
    >
      <span className={RULE_COLUMNS.name}>
        <span className={cn(rowMarkClass, 'text-muted-foreground')}>
          <Mark className="size-4 shrink-0" />
        </span>
        <span title={cells.name} className="truncate text-sm text-foreground">
          {cells.name}
        </span>
      </span>
      <span title={cells.text} className={RULE_COLUMNS.when}>
        <span className="truncate">{cells.text}</span>
      </span>
      <span title={cells.from} className={RULE_COLUMNS.agent}>
        <AgentAvatar id={agent.id} />
        <span className="truncate">{cells.from}</span>
      </span>
      <span className={RULE_COLUMNS.state}>{cells.state}</span>
      <span className={RULE_COLUMNS.next}>{cells.at && dateTimeOf(cells.at)}</span>
      <span {...itemControlProps} className={RULE_COLUMNS.end}>
        {actions.length > 0 && (
          <ActionMenu
            label={label}
            actions={actions}
            triggerSize="icon-sm"
            className={rowDotsClass}
          />
        )}
        {contextAt && (
          <ActionContextMenu
            label={label}
            actions={actions}
            at={contextAt}
            onClose={onContextClose}
          />
        )}
      </span>
    </GridListItem>
  );
}
