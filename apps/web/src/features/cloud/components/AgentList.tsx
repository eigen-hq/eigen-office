import { useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type CloudAgentSummary } from '@slider/shared';
import { dateTimeOf } from '@/features/chat';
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
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { highlightedRowClass, openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { pageRowClass, pageRowsClass, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { useOpenedAgent } from '../hooks/useOpenedAgent';
import { useStoredChoice } from '../hooks/useStoredChoice';
import { agentState, autoWords, SORT_TURNS } from '../lib/kinds';
import { AgentAvatar } from './AgentAvatar';
import { AgentActions, AgentTitleInput, hasAgentActions } from './AgentActions';
import { DeskSheet } from './DeskPicture';
import type { CloudItems } from './FileBrowser';
import { MeAvatar } from './todos/TodoList';
import { AvatarStack } from '@/components/user-avatar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowCounterClockwiseIcon, EyeIcon, PauseIcon, UsersIcon } from '@phosphor-icons/react';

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
  /** Its chat stands beside the list. */
  open: boolean;
}

/**
 * What a row and a card share – an item of the list (`AgentList`'s GridList), picked as a file is
 * where the page picks: its id for the box, its menu at a right click – on one of several picked
 * their shared one.
 */
function useAgentItem(agent: CloudAgentSummary, selection: CloudItems | undefined) {
  // A right click opens its menu at the pointer, as on a presentation – where it has one.
  const { menuProps, ...contextMenu } = useContextMenuAt();
  const [renaming, setRenaming] = useState(false);
  const selected = selection?.selected.has(agent.id) ?? false;
  const alone = selected && selection?.selected.size === 1;
  const props = {
    id: agent.id,
    textValue: agent.title,
    [SELECT_ID]: agent.id,
    ...(hasAgentActions(agent) && menuProps),
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (selection && selected && selection.selected.size > 1) {
        event.preventDefault();
        return selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
      }
      if (hasAgentActions(agent)) menuProps.onContextMenu(event);
    },
  };
  return { props, contextMenu, renaming, setRenaming, selected, alone };
}

/**
 * The columns of agents and their orders, one head over all of them. Narrow (a panel open beside
 * it), the name keeps its room: who can use it goes, then the words and the date.
 */
export const AGENT_COLUMNS = {
  name: 'flex w-72 min-w-0 items-center gap-3 @max-4xl:w-auto @max-4xl:flex-1',
  text: 'flex min-w-0 flex-1 items-center text-sm @max-4xl:hidden',
  from: 'flex w-44 min-w-0 items-center gap-1.5 text-sm text-muted-foreground @max-5xl:hidden',
  state: 'flex w-44 min-w-0 items-center gap-1.5 text-sm text-muted-foreground @max-lg:w-auto',
  date: 'w-28 shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-2xl:hidden',
};
/**
 * At a row's end: its call, its menu, its fold – each in its place, also where one is missing. On a
 * phone neither call (it is in the agent's chat) nor „…“: who can use it stands there
 * (`AgentUsersCell`; the user, 2026-12-24).
 */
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
    <span {...itemControlProps} className="flex shrink-0 items-center bar-over:order-2">
      {[call, menu, fold].map((each, at) => (
        <span
          key={at}
          className={cn(
            'flex w-8 justify-center bar-over:empty:w-0',
            at === 0 && 'bar-over:hidden',
            // `rowDotsClass`: the menu itself stays, for a held row.
            at === 1 && 'bar-over:w-0',
          )}
        >
          {each}
        </span>
      ))}
    </span>
  );
}

type Used = Pick<CloudAgentSummary, 'shared' | 'standing' | 'areaId' | 'conversation' | 'others'>;
/** Everyone in the workspace can use it. */
const forAll = (agent: Used) =>
  agent.standing === 'workspace' || (agent.shared && !agent.areaId && !agent.conversation);

/** Who else can use an agent (`null`: one's own, not made yet) – not where it stands. */
export function userWords(agent: Used | null): string {
  if (agent && forAll(agent)) return 'Alle im Workspace';
  if (!agent || agent.others.count === 0) return 'Nur du';
  const { people, count } = agent.others;
  if (count === 1 && people[0]) return people[0].name;
  const named = people.slice(0, 2).map((each) => each.name.split(' ')[0]);
  return `${named.join(', ')}${count > named.length ? ` +${count - named.length}` : ''}`;
}

/** What a search finds it by: everyone named, not only those the cell has room for. */
export const userCells = (agent: Used | null) =>
  agent && !forAll(agent) && agent.others.count > 1
    ? `${userWords(agent)} ${agent.others.people.map((each) => each.name).join(' ')}`
    : userWords(agent);

export function AgentUsersCell({ agent }: { agent: Used | null }) {
  const words = userWords(agent);
  const people = agent && !forAll(agent) ? agent.others.people : [];
  const more = agent ? agent.others.count - people.length : 0;
  return (
    <span
      title={
        people.length > 1
          ? `${people.map((each) => each.name).join(', ')}${more > 0 ? ` und ${more} weitere` : ''}`
          : words
      }
      // On a phone at the row's end, where a computer has its call.
      className={cn(
        AGENT_COLUMNS.from,
        'bar-over:order-1 bar-over:flex bar-over:w-auto bar-over:max-w-1/3',
      )}
    >
      {agent && forAll(agent) ? (
        <UsersIcon className="size-4 shrink-0" />
      ) : people.length > 0 ? (
        <AvatarStack authors={people.slice(0, 2)} />
      ) : (
        <MeAvatar />
      )}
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

/** The row of the chat open beside the list, as Post's: its words light on that ground. */
export const OPEN_ROW = cn(openRowClass, '[&_span]:text-primary-foreground!');

/** An agent as a row: its picture and order, how its last answer begins, where, how far. */
function AgentRow({ agent, selection, open }: AgentItemProps) {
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
        ROW_MENU_CLASS,
        selected && (alone ? highlightedRowClass : selectedRowClass),
        open && OPEN_ROW,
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
          <span className="truncate text-sm font-medium text-foreground">{agent.title}</span>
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
      <AgentUsersCell agent={agent} />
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
  from: string;
  state: string;
  /** When something last happened; an agent not made yet: never. */
  at: string | null;
}

/** The columns one can search in, by their head (`useColumnSearch`): empty, none. */
const NO_COLUMNS = { name: '', text: '', from: '', state: '' };

/**
 * What the table's head and the page's search field (`query`) say: which rows are left, and in
 * what order – the last at work first unless changed, `rules` by when they are next due.
 */
export function useAgentHeads(table: 'agents' | 'rules', query: string) {
  const search = useColumnSearch(NO_COLUMNS, table);
  const [sort, setSort] = useStoredChoice(`slider.cloud.sort:${table}`, AGENT_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice(`slider.cloud.sort-turn:${table}`, SORT_TURNS, 'as-is');
  const next = table === 'rules' ? -1 : 1;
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
      const said = searchFold(`${cells.name} ${cells.text} ${cells.from} ${cells.state}`);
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
          ? way * next * b.at.localeCompare(a.at)
          : Number(!a.at) - Number(!b.at),
  };
}
export type AgentHeads = ReturnType<typeof useAgentHeads>;

/** An agent's row in words. */
export const agentCells = (agent: CloudAgentSummary): AgentCells => ({
  name: agent.title,
  text:
    agent.desk.length > 0 ? agent.desk.map((file) => file.name).join(' ') : (agent.summary ?? ''),
  from: userCells(agent),
  state: agentState(agent),
  at: agent.updatedAt,
});

/**
 * The table's head, over agents and orders alike: each column searched in, two sorted by. None on a
 * phone, where a row says it all by itself, as Post's (the user, 2026-12-24).
 */
export function AgentTableHead({ heads }: { heads: AgentHeads }) {
  return (
    <ListHeader className="flex gap-3 bar-over:hidden">
      <ColumnLabel
        label="Name"
        search={heads.column('name')}
        sort={heads.sortBy('name')}
        afterMark
        className={AGENT_COLUMNS.name}
      />
      <ColumnLabel label="Inhalt" search={heads.column('text')} className={AGENT_COLUMNS.text} />
      <ColumnLabel label="Mit" search={heads.column('from')} className={AGENT_COLUMNS.from} />
      <ColumnLabel label="Status" search={heads.column('state')} className={AGENT_COLUMNS.state} />
      <ColumnLabel label="Geändert" sort={heads.sortBy('changed')} className={AGENT_COLUMNS.date} />
      <RowEnd />
    </ListHeader>
  );
}

export function AgentListSkeleton() {
  return (
    <div aria-hidden className={pageRowsClass}>
      {Array.from({ length: 6 }, (_, row) => (
        <Skeleton key={row} className={rowHeightClass} />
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
  const navigate = useNavigate();
  const { hrefOf, chatId } = useOpenedAgent();
  const ids = agents.map((agent) => agent.id);
  // As the Finder: a click picks, a double click or Enter opens – where nothing is picked, a click.
  return (
    <GridList
      aria-label={label}
      {...(selection && gridSelectionProps(selection, ids))}
      onAction={(key) => void navigate(hrefOf(String(key)))}
      className={pageRowsClass}
    >
      {agents.map((agent) => (
        <AgentRow key={agent.id} agent={agent} selection={selection} open={agent.id === chatId} />
      ))}
    </GridList>
  );
}
