import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { isOpenTodo, type CloudAgentSummary, type Todo } from '@slider/shared';
import { useCloudAgents, useTodos } from '@/lib/api';
import { dateTimeOf } from '@/features/chat';
import { canUseAgents } from '@/features/workspaces';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemFieldProps } from '@/components/ui/grid-list';
import { NoColumnHits } from '@/components/list-header';
import { formatDay, pluralize } from '@/lib/format';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { useContextMenuAt } from '../hooks/useContextMenuAt';
import { useOpenedAgent, useOpenKept } from '../hooks/useOpenedAgent';
import { agentSays, keptAgents, openOrders, otherAgents, type KeptAgent } from '../lib/agents';
import { AgentActions, AgentTitleInput, hasAgentActions } from './AgentActions';
import { AgentAvatar } from './AgentAvatar';
import {
  AGENT_COLUMNS,
  agentCells,
  AgentList,
  AgentListSkeleton,
  AgentTableHead,
  AgentUsersCell,
  OPEN_ROW,
  RowEnd,
  useAgentHeads,
  userCells,
  type AgentCells,
} from './AgentList';
import { Empty, LoadFailed } from './Empty';
import type { CloudItems } from './FileBrowser';
import { ORDER_STATES, orderFrom, OrderMark } from './OrderMark';
import { useShownTodo } from './todos/TodoList';
import {
  CaretDownIcon,
  CaretRightIcon,
  CircleDashedIcon,
  DotsThreeIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  SparkleIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** Finished orders shown under an agent until „ältere Aufträge“ is pressed. */
const DONE_SHOWN = 3;

/** A line under an agent: an order, or a to-do given to it. */
interface Line {
  id: string;
  cells: AgentCells;
  mark: ReactNode;
  /** Where it came from, before its words (`cells.from`). */
  from: PhosphorIcon;
  /** Its date in words, where it is none that has been (`cells.at`). */
  when?: string;
  /** Where it opens; a to-do: beside the page. */
  to?: string;
  todo?: Todo;
}

/** What is to be done, then what is done – each the latest first. */
interface Lines {
  open: Line[];
  done: Line[];
}

/** An agent's row in words, whether it is there yet or not. */
function keptCells(kept: KeptAgent): AgentCells {
  const { agent } = kept;
  return {
    name: kept.name,
    text: agentSays(kept),
    from: userCells(agent),
    state: agent ? loadWords(agent) : IDLE,
    at: agent?.updatedAt ?? null,
  };
}

const IDLE = t('Nichts zu tun');
/** What an agent has to do, over all of its orders. */
function loadWords(agent: CloudAgentSummary): string {
  const open = openOrders(agent);
  if (open > 0) return pluralize(open, t('Auftrag offen'), t('Aufträge offen'));
  if (agent.openFiles > 0)
    return t('{{openFiles}} auf dem Schreibtisch', { openFiles: agent.openFiles });
  return IDLE;
}

function linesOf(
  agent: CloudAgentSummary,
  todos: readonly Todo[],
  hrefOf: ReturnType<typeof useOpenedAgent>['hrefOf'],
): Lines {
  const open: Line[] = [];
  const done: Line[] = [];
  for (const order of agent.orders) {
    const from = orderFrom(order.from);
    (order.state === 'open' ? open : done).push({
      id: order.id,
      cells: {
        name: order.title,
        text: order.said ?? '',
        from: from.label,
        state: ORDER_STATES[order.state].label,
        at: order.updatedAt,
      },
      mark: <OrderMark state={order.state} />,
      from: from.icon,
      to: hrefOf(agent.id, order.id),
    });
  }
  const ordered = new Set(
    agent.orders.flatMap((order) => (order.from?.kind === 'todo' ? [order.from.todoId] : [])),
  );
  for (const todo of todos) {
    if (todo.assigneeAgent?.id !== agent.id || !isOpenTodo(todo.status) || ordered.has(todo.id))
      continue;
    open.push({
      id: `todo:${todo.id}`,
      cells: {
        name: todo.title,
        text: todo.description,
        from: t('Aufgabe #{{number}}', { number: todo.number }),
        state: t('Zugeteilt'),
        at: null,
      },
      mark: <CircleDashedIcon className="size-4 shrink-0" />,
      from: ListChecksIcon,
      ...(todo.dueOn && { when: t('bis {{day}}', { day: formatDay(`${todo.dueOn}T12:00:00`) }) }),
      todo,
    });
  }
  return { open, done };
}

/** What a page of agents shows, as its table's head and its search leave it. */
export function useAgentGroups() {
  const ui = useCloud();
  const { hrefOf } = useOpenedAgent();
  const agents = useCloudAgents(ui.workspace.id);
  const todos = useTodos(ui.workspace.id).data ?? [];
  const list = agents.data ?? [];
  const [query, setQuery] = useState('');
  const heads = useAgentHeads(query);
  const { searching, hits, order } = heads;
  const kept = keptAgents(list, ui.home, ui.workspace.name, canUseAgents(ui.workspace));
  const others = otherAgents(list);
  const byHead = (lines: Line[]) => [...lines].sort((a, b) => order(a.cells, b.cells));
  const groups = kept
    .map((one) => {
      const cells = keptCells(one);
      const { open, done } = one.agent ? linesOf(one.agent, todos, hrefOf) : { open: [], done: [] };
      const within = (lines: Line[]) => lines.filter((line) => hits(line.cells));
      const some = searching && (within(open).length > 0 || within(done).length > 0);
      return {
        kept: one,
        cells,
        // Found by an order: those alone; by its own words: all of them.
        open: byHead(some ? within(open) : open),
        done: some ? within(done) : done,
        found: some || hits(cells),
      };
    })
    .filter((group) => group.found)
    .sort((a, b) => order(a.cells, b.cells));
  const found = others
    .map((agent) => ({ agent, cells: agentCells(agent) }))
    .filter(({ cells }) => hits(cells))
    .sort((a, b) => order(a.cells, b.cells))
    .map(({ agent }) => agent);
  return {
    agents,
    query,
    setQuery,
    heads,
    byHead,
    groups,
    others,
    found,
    /** Nothing here at all, whatever is typed. */
    none: kept.length === 0 && others.length === 0,
  };
}
type AgentGroup = ReturnType<typeof useAgentGroups>['groups'][number];

/**
 * The agents as a table, as every page's list (the user, 2026-12-22): one head to search in and
 * sort by, under it those that stay with what they have to do, then – folded – the ones made for
 * one thing. The same on „Agenten“, in an area and in the chats' „Neu“. The one whose chat stands
 * beside is lit.
 */
export function AgentGroups({
  shown,
  opened = null,
  selection,
}: {
  shown: ReturnType<typeof useAgentGroups>;
  /** The agent an order was just given to (its `key`): it stands open. */
  opened?: string | null;
  /** Picks among the agents made for one thing (`CloudPage`'s `picks`). */
  selection?: CloudItems | undefined;
}) {
  const { agents, query, heads, byHead, groups, others, found, none } = shown;
  if (agents.isPending) return <AgentListSkeleton />;
  if (agents.isLoadingError)
    return <LoadFailed message={agents.error.message} onRetry={() => void agents.refetch()} />;
  if (none)
    return (
      <Empty
        icon={SparkleIcon}
        title={t('Noch kein Agent')}
        message={t('Hier steht, was Agenten erledigt haben.')}
      />
    );
  const nothing = groups.length === 0 && found.length === 0;
  if (nothing && !heads.inColumns)
    return (
      <Empty
        icon={MagnifyingGlassIcon}
        title={t('Keine Treffer für „{{query}}“', { query: query.trim() })}
        message={t('Gesucht wird in Agenten, ihren Aufträgen und letzten Antworten.')}
      />
    );
  return (
    <div className="@container">
      <AgentTableHead heads={heads} />
      {nothing && <NoColumnHits />}
      <div className={pageRowsClass}>
        {groups.map((group) => (
          <KeptGroup
            key={group.kept.key}
            group={group}
            byHead={byHead}
            searching={heads.searching}
            opened={opened === group.kept.key}
          />
        ))}
        {found.length > 0 && (
          <OtherAgents agents={others} searching={heads.searching}>
            <AgentList agents={found} selection={selection} />
          </OtherAgents>
        )}
      </div>
    </div>
  );
}

/** Folds a group's rows: at the end of its row, in its place. */
function FoldButton({
  open,
  label,
  onPress,
}: {
  open: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      // Said in its name: `aria-expanded` would ground every open group's button.
      aria-label={open ? t('{{label}} zuklappen', { label }) : t('{{label}} aufklappen', { label })}
      onPress={onPress}
    >
      {open ? <CaretDownIcon /> : <CaretRightIcon />}
    </Button>
  );
}

/** One agent: its row – a click opens its chat, the arrow folds – and its lines under it. */
function KeptGroup({
  group: { kept, cells, open: now, done },
  byHead,
  searching,
  opened,
}: {
  group: AgentGroup;
  byHead: (lines: Line[]) => Line[];
  searching: boolean;
  opened: boolean;
}) {
  const navigate = useNavigate();
  const shownTodo = useShownTodo();
  const openKept = useOpenKept();
  const { chatId } = useOpenedAgent();
  const { agent } = kept;
  const [turned, setTurned] = useState<boolean | null>(null);
  const [all, setAll] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const { menuProps, ...contextMenu } = useContextMenuAt();
  // Given something just now: open, also where it was folded.
  const [wasOpened, setWasOpened] = useState(opened);
  if (opened !== wasOpened) {
    setWasOpened(opened);
    if (opened) setTurned(null);
  }
  const lines = [...now, ...byHead(all || searching ? done : done.slice(0, DONE_SHOWN))];
  const more = now.length + done.length - lines.length;
  const open = lines.length > 0 && (turned ?? true);
  return (
    <section aria-label={kept.name} className={pageRowsClass}>
      <GridList aria-label={kept.name} onAction={() => openKept(kept)}>
        <GridListItem
          id={kept.key}
          textValue={kept.name}
          {...(agent && hasAgentActions(agent) && menuProps)}
          className={cn(
            pageRowClass,
            'flex gap-3',
            ROW_MENU_CLASS,
            agent && agent.id === chatId && OPEN_ROW,
          )}
        >
          <span className={AGENT_COLUMNS.name}>
            <span className={rowMarkClass}>
              <AgentAvatar id={kept.agentId} />
            </span>
            {renaming && agent ? (
              <span {...itemFieldProps} className="flex min-w-0 flex-1">
                <AgentTitleInput
                  agent={{ id: agent.id, title: kept.name }}
                  onDone={() => setRenaming(false)}
                  className="w-full text-sm font-medium text-foreground"
                />
              </span>
            ) : (
              <span className="truncate text-sm font-medium text-foreground">{cells.name}</span>
            )}
          </span>
          <span title={cells.text} className={cn(AGENT_COLUMNS.text, 'text-muted-foreground')}>
            <span className="truncate">{cells.text}</span>
          </span>
          <AgentUsersCell agent={agent} />
          <span className={AGENT_COLUMNS.state}>
            <span className="truncate">{cells.state}</span>
          </span>
          <span className={AGENT_COLUMNS.date}>{cells.at && dateTimeOf(cells.at)}</span>
          <RowEnd
            menu={
              agent && (
                <AgentActions
                  agent={agent}
                  {...contextMenu}
                  onRename={() => setRenaming(true)}
                  triggerSize="icon-sm"
                />
              )
            }
            fold={
              lines.length > 0 && (
                <FoldButton
                  open={open}
                  label={t('Aufträge von „{{name}}“', { name: kept.name })}
                  onPress={() => setTurned(!open)}
                />
              )
            }
          />
        </GridListItem>
      </GridList>
      <Fold open={open}>
        <GridList
          aria-label={t('Aufträge von „{{name}}“', { name: kept.name })}
          onAction={(key) => {
            if (key === 'more') return setAll(true);
            const line = lines.find((each) => each.id === key);
            if (line?.to) return void navigate(line.to);
            const todo = line?.todo;
            if (todo) shownTodo.close(todo.id);
          }}
          className={pageRowsClass}
        >
          {lines.map((line) => (
            <GridListItem
              key={line.id}
              id={line.id}
              textValue={line.cells.name}
              className={cn(pageRowClass, 'flex gap-3', line.id === chatId && OPEN_ROW)}
            >
              <LineRow line={line} />
            </GridListItem>
          ))}
          {more > 0 && (
            <GridListItem
              key="more"
              id="more"
              textValue={t('Ältere Aufträge zeigen')}
              className={cn(pageRowClass, 'flex gap-3')}
            >
              <span className={cn(AGENT_COLUMNS.name, 'pl-9 text-sm text-muted-foreground')}>
                <span className={rowMarkClass}>
                  <DotsThreeIcon className="size-4 shrink-0" />
                </span>
                {pluralize(more, t('älterer Auftrag'), t('ältere Aufträge'))}
              </span>
            </GridListItem>
          )}
        </GridList>
      </Fold>
    </section>
  );
}

/** Its columns are the agents'; its name under theirs, past the picture. */
function LineRow({ line }: { line: Line }) {
  const { cells, from: From } = line;
  return (
    <>
      <span className={cn(AGENT_COLUMNS.name, 'pl-9')}>
        <span className={cn(rowMarkClass, 'text-muted-foreground')}>{line.mark}</span>
        <span className="truncate text-sm text-foreground">{cells.name}</span>
      </span>
      <span title={cells.text} className={cn(AGENT_COLUMNS.text, 'text-muted-foreground')}>
        <span className="truncate">{cells.text}</span>
      </span>
      <span title={cells.from} className={AGENT_COLUMNS.from}>
        <span className="flex size-6 shrink-0 items-center justify-center">
          <From className="size-4" />
        </span>
        <span className="truncate">{cells.from}</span>
      </span>
      <span className={AGENT_COLUMNS.state}>
        <span className="truncate">{cells.state}</span>
      </span>
      <span className={AGENT_COLUMNS.date}>{line.when ?? (cells.at && dateTimeOf(cells.at))}</span>
      <RowEnd />
    </>
  );
}

/** The agents made for one thing: folded under one row. */
function OtherAgents({
  agents,
  searching,
  children,
}: {
  agents: readonly CloudAgentSummary[];
  searching: boolean;
  children: ReactNode;
}) {
  const [turned, setTurned] = useState(false);
  const open = turned || searching;
  const turn = () => setTurned(!turned);
  return (
    <section aria-label={t('Weitere Agenten')} className={pageRowsClass}>
      <GridList aria-label={t('Weitere Agenten')} onAction={turn}>
        <GridListItem
          id="others"
          textValue={t('Weitere Agenten')}
          className={cn(pageRowClass, 'flex gap-3')}
        >
          <span className="flex min-w-0 flex-1 items-center gap-3 text-sm text-foreground">
            <span className={cn(rowMarkClass, 'text-muted-foreground')}>
              <DotsThreeIcon className="size-4 shrink-0" />
            </span>
            <span className="truncate font-medium">{t('Weitere Agenten')}</span>
            <span className="font-mono text-muted-foreground tabular-nums">{agents.length}</span>
          </span>
          <span className={AGENT_COLUMNS.state} />
          <span className={AGENT_COLUMNS.date} />
          <RowEnd fold={<FoldButton open={open} label={t('Weitere Agenten')} onPress={turn} />} />
        </GridListItem>
      </GridList>
      <Fold open={open}>{children}</Fold>
    </section>
  );
}
