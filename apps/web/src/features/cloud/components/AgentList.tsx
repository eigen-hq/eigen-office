import { useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type CloudAgentSummary } from '@slider/shared';
import { dateTimeOf } from '@/features/sender';
import { routes } from '@/lib/routes';
import { useContextMenuAt } from '../hooks/useContextMenuAt';
import {
  GridList,
  GridListItem,
  itemControlProps,
  itemFieldProps,
  SELECT_ID,
} from '@/components/ui/grid-list';
import { useColumnSearch } from '@/hooks/use-column-search';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { cn } from '@/lib/utils';
import { highlightedRowClass, selectedRowClass } from '@/lib/selection-classes';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { useCloud } from '../hooks/useCloud';
import { useStoredChoice } from '../hooks/useStoredChoice';
import { agentState, autoWords, SORT_TURNS } from '../lib/kinds';
import { AgentAvatar } from './AgentAvatar';
import { AgentActions, AgentTitleInput, hasAgentActions } from './AgentActions';
import { AreaMark } from './AreaMark';
import { DeskSheet } from './DeskPicture';
import type { CloudItems } from './FileBrowser';
import { MeAvatar } from './todos/TodoList';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowCounterClockwiseIcon, EyeIcon, PauseIcon } from '@phosphor-icons/react';

/*
 * The table of agents and their orders (`AgentGroups`) – its columns, its head, and the rows of the
 * agents made for one thing: as every page's list (the user, 2026-12-22).
 */

/** It works by itself – at a time, or when something it watches changes: what, at a glance. */
function Repeats({ agent }: { agent: CloudAgentSummary }) {
  const label = autoWords(agent);
  if (!label) return null;
  const Glyph = agent.paused ? PauseIcon : agent.repeat ? ArrowCounterClockwiseIcon : EyeIcon;
  return (
    <TooltipTrigger>
      <Glyph role="img" aria-label={label} className="size-3.5 shrink-0" />
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
}

interface AgentItemProps {
  agent: CloudAgentSummary;
  selection: CloudItems | undefined;
}

/**
 * What a row and a card share – an item of the list (`AgentList`'s GridList), picked as a file is
 * where the page picks: its id for the box, its menu at a right click – on one of several picked
 * their shared one.
 */
function useAgentItem(agent: CloudAgentSummary, selection: CloudItems | undefined) {
  // A right click opens its menu at the pointer, as on a presentation – where it has one.
  const { onContextMenu, ...contextMenu } = useContextMenuAt();
  const [renaming, setRenaming] = useState(false);
  const selected = selection?.selected.has(agent.id) ?? false;
  const alone = selected && selection?.selected.size === 1;
  const props = {
    id: agent.id,
    textValue: agent.title,
    [SELECT_ID]: agent.id,
    onContextMenu: (event: MouseEvent) => {
      if (selection && selected && selection.selected.size > 1) {
        event.preventDefault();
        return selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
      }
      if (hasAgentActions(agent)) onContextMenu(event);
    },
  };
  return { props, contextMenu, renaming, setRenaming, selected, alone };
}

/**
 * The columns of agents and their orders, one head over all of them. Narrow (a panel open beside
 * it), the name keeps its room: the place goes, then the words and the date.
 */
export const AGENT_COLUMNS = {
  name: 'flex w-72 min-w-0 items-center gap-3 @max-2xl:w-auto @max-2xl:flex-1',
  text: 'flex min-w-0 flex-1 items-center text-sm @max-2xl:hidden',
  place: 'flex w-36 min-w-0 items-center gap-1.5 text-sm text-muted-foreground @max-4xl:hidden',
  state: 'flex w-44 min-w-0 items-center gap-1.5 text-sm text-muted-foreground @max-lg:w-auto',
  date: 'w-28 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-2xl:hidden',
};
/** At a row's end: its call, its menu, its fold – each in its place, also where one is missing. */
export function RowEnd({
  call,
  menu,
  fold,
}: {
  call?: ReactNode;
  menu?: ReactNode;
  fold?: ReactNode;
}) {
  return (
    <span {...itemControlProps} className="flex shrink-0 items-center">
      {[call, menu, fold].map((each, at) => (
        <span key={at} className="flex w-8 justify-center">
          {each}
        </span>
      ))}
    </span>
  );
}

/** Where an agent stands: its area, the workspace it is given to, else one's own place. */
type Placed = Pick<CloudAgentSummary, 'areaId' | 'shared'>;
function placeOf(agent: Placed, ui: ReturnType<typeof useCloud>) {
  const area = ui.home?.areas.find((each) =>
    agent.areaId ? each.id === agent.areaId : agent.shared && each.root,
  );
  return { area, name: area?.name ?? (agent.shared ? ui.workspace.name : ui.ownFiles.name) };
}
/** Its words: the place, and whose it is where another made it. */
export const placeWords = (
  agent: Placed & Partial<Pick<CloudAgentSummary, 'mine' | 'owner' | 'standing'>>,
  ui: ReturnType<typeof useCloud>,
) => {
  const { name } = placeOf(agent, ui);
  return agent.owner && !agent.mine && !agent.standing ? `${name} | ${agent.owner.name}` : name;
};

export function AgentPlaceCell({ agent }: { agent: Parameters<typeof placeWords>[0] }) {
  const ui = useCloud();
  const { area } = placeOf(agent, ui);
  const words = placeWords(agent, ui);
  return (
    <span title={words} className={AGENT_COLUMNS.place}>
      {area ? <AreaMark area={area} /> : <MeAvatar />}
      <span className="truncate">{words}</span>
    </span>
  );
}

/** What it made, as sheets – on its desk till taken over. */
function Desk({ agent }: { agent: CloudAgentSummary }) {
  return (
    <span
      role="img"
      aria-label={`Auf dem Schreibtisch: ${agent.desk.map((file) => file.name).join(', ')}`}
      className="pointer-events-none flex min-w-0"
    >
      {agent.desk.map((file) => (
        <DeskSheet key={file.id} file={file} className="-ml-2 h-7 w-11 first:ml-0" />
      ))}
    </span>
  );
}

/** An agent as a row: its picture and order, how its last answer begins, where, how far. */
function AgentRow({ agent, selection }: AgentItemProps) {
  const { props, contextMenu, renaming, setRenaming, selected, alone } = useAgentItem(
    agent,
    selection,
  );
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        'flex gap-3',
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
    >
      <span className={AGENT_COLUMNS.name}>
        <span className={rowMarkClass}>
          <AgentAvatar id={agent.id} />
        </span>
        {renaming ? (
          <span {...itemFieldProps} className="flex min-w-0 flex-1">
            <AgentTitleInput agent={agent} onDone={() => setRenaming(false)} />
          </span>
        ) : (
          <span className="truncate text-sm font-semibold text-foreground">{agent.title}</span>
        )}
      </span>
      {/* What it made, else how its last answer begins. */}
      <span className={cn(AGENT_COLUMNS.text, 'text-muted-foreground')}>
        {agent.desk.length > 0 ? (
          <Desk agent={agent} />
        ) : (
          <span className="truncate">{agent.summary}</span>
        )}
      </span>
      <AgentPlaceCell agent={agent} />
      <span className={AGENT_COLUMNS.state}>
        <Repeats agent={agent} />
        {agent.running && <Working />}
        <span className="truncate">{agentState(agent)}</span>
      </span>
      <span className={AGENT_COLUMNS.date}>{dateTimeOf(agent.updatedAt)}</span>
      <RowEnd
        menu={
          <AgentActions
            agent={agent}
            {...contextMenu}
            onRename={() => setRenaming(true)}
            triggerSize="icon-sm"
          />
        }
      />
    </GridListItem>
  );
}

/** At work: a dot before the word. */
function Working() {
  return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />;
}

const AGENT_SORTS = ['changed', 'name'] as const;
type AgentSort = (typeof AGENT_SORTS)[number];

/** What a row says in each column – an agent's as an order's –, to search in and to sort by. */
export interface AgentCells {
  name: string;
  text: string;
  place: string;
  state: string;
  /** When something last happened; an agent not made yet: never. */
  at: string | null;
}

/** The columns one can search in, by their head (`useColumnSearch`): empty, none. */
const NO_COLUMNS = { name: '', text: '', place: '', state: '' };

/**
 * What the table's head and the page's search field (`query`) say: which rows are left, and in
 * what order – the last at work first unless changed. Typed anew at another `place`.
 */
export function useAgentHeads(place: string, query: string) {
  const search = useColumnSearch(NO_COLUMNS, place);
  const [sort, setSort] = useStoredChoice('slider.cloud.sort:agents', AGENT_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice('slider.cloud.sort-turn:agents', SORT_TURNS, 'as-is');
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  const way = turn === 'reversed' ? -1 : 1;
  return {
    /** Something is typed, in the page's field or in a head. */
    searching: words.length > 0 || search.searching,
    /** In a head: they stay, even over nothing found. */
    inColumns: search.searching,
    column: search.column,
    sortBy: (by: AgentSort) => ({
      on: sort === by,
      reversed: turn === 'reversed',
      onSort: () => {
        setTurn(by === sort && turn === 'as-is' ? 'reversed' : 'as-is');
        setSort(by);
      },
    }),
    hits: (cells: AgentCells) => {
      const said = searchFold(`${cells.name} ${cells.text} ${cells.place} ${cells.state}`);
      return (
        words.every((word) => said.includes(word)) &&
        search.within([cells], (each, name) => each[name]).length > 0
      );
    },
    /** By the head sorted by; what was never touched stays last, in its own order. */
    order: (a: AgentCells, b: AgentCells) =>
      sort === 'name'
        ? way * a.name.localeCompare(b.name, 'de', { numeric: true })
        : a.at && b.at
          ? way * b.at.localeCompare(a.at)
          : Number(!a.at) - Number(!b.at),
  };
}
export type AgentHeads = ReturnType<typeof useAgentHeads>;

/** An agent's row in words. */
export const agentCells = (
  agent: CloudAgentSummary,
  ui: ReturnType<typeof useCloud>,
): AgentCells => ({
  name: agent.title,
  text:
    agent.desk.length > 0 ? agent.desk.map((file) => file.name).join(' ') : (agent.summary ?? ''),
  place: placeWords(agent, ui),
  state: agentState(agent),
  at: agent.updatedAt,
});

/** The table's head, over agents and orders alike: each column searched in, two sorted by. */
export function AgentTableHead({ heads }: { heads: AgentHeads }) {
  return (
    <ListHeader className="flex gap-3">
      <ColumnLabel
        label="Name"
        search={heads.column('name')}
        sort={heads.sortBy('name')}
        afterMark
        className={AGENT_COLUMNS.name}
      />
      <ColumnLabel label="Inhalt" search={heads.column('text')} className={AGENT_COLUMNS.text} />
      <ColumnLabel label="Ort" search={heads.column('place')} className={AGENT_COLUMNS.place} />
      <ColumnLabel label="Status" search={heads.column('state')} className={AGENT_COLUMNS.state} />
      <ColumnLabel
        label="Geändert"
        sort={heads.sortBy('changed')}
        atEnd
        className={AGENT_COLUMNS.date}
      />
      <RowEnd />
    </ListHeader>
  );
}

export function AgentListSkeleton() {
  return (
    <div aria-hidden className={pageRowsClass}>
      {Array.from({ length: 6 }, (_, row) => (
        <Skeleton key={row} className="h-8" />
      ))}
    </div>
  );
}

/** Agents as rows under the table's head (`AgentTableHead`). */
export function AgentList({
  label,
  agents,
  selection,
}: {
  /** What the list is called („Weitere Agenten“). */
  label: string;
  agents: readonly CloudAgentSummary[];
  /** Picked as files are, where the page picks them (`CloudPage`'s `picks`). */
  selection?: CloudItems | undefined;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const ids = agents.map((agent) => agent.id);
  // As the Finder: a click picks, a double click or Enter opens – where nothing is picked, a click.
  return (
    <GridList
      aria-label={label}
      {...(selection && gridSelectionProps(selection, ids))}
      onAction={(key) => void navigate(routes.cloudAgent(ui.workspace.id, String(key)))}
      className={pageRowsClass}
    >
      {agents.map((agent) => (
        <AgentRow key={agent.id} agent={agent} selection={selection} />
      ))}
    </GridList>
  );
}
