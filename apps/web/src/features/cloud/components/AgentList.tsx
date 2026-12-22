import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type CloudAgentSummary } from '@slider/shared';
import { dateTimeOf } from '@/features/sender';
import { formatRelativeTime } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { useContextMenuAt } from '../hooks/useContextMenuAt';
import { SegmentedControl } from '@/components/segmented-control';
import { SelectedMark } from '@/components/selection-marks';
import {
  GridList,
  GridListItem,
  itemControlProps,
  itemFieldProps,
  SELECT_ID,
} from '@/components/ui/grid-list';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemHeader,
  ItemTitle,
} from '@/components/ui/item';
import { useColumnSearch } from '@/hooks/use-column-search';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { cn } from '@/lib/utils';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { pageRowClass, pageRowsClass } from '@/lib/page-row';
import { useCloud } from '../hooks/useCloud';
import { useStoredChoice } from '../hooks/useStoredChoice';
import { CARD_GRID, CARD_HEIGHT, CARD_ITEM } from '../lib/cards';
import { agentState, autoWords, SORT_TURNS } from '../lib/kinds';
import { AgentAvatar } from './AgentAvatar';
import { AgentActions, AgentTitleInput, hasAgentActions } from './AgentActions';
import { AreaMark } from './AreaMark';
import { DeskSheet } from './DeskPicture';
import { Empty } from './Empty';
import type { CloudItems } from './FileBrowser';
import { MeAvatar } from './todos/TodoList';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ArrowCounterClockwiseIcon,
  EyeIcon,
  ListBulletsIcon,
  MagnifyingGlassIcon,
  PauseIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';

/*
 * Agents as a list – on „Agenten“ (one's own, the workspace's) and in an area (its own): the
 * same cards and rows everywhere, as the notes' (the user, 2026-12-21), shown as picked once for all.
 */

/** The agents a page's search finds: every word in its order, what it said last or whose it is. */
export function agentsSaying(agents: readonly CloudAgentSummary[], query: string) {
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return agents;
  return agents.filter((agent) => {
    const hay = searchFold(`${agent.title} ${agent.summary ?? ''} ${agent.owner.name}`);
    return words.every((word) => hay.includes(word));
  });
}

/** What a page's search says when no agent has it – as „Dateien“ says it. */
export function AgentsNoHits({ query }: { query: string }) {
  return (
    <Empty
      icon={MagnifyingGlassIcon}
      title={`Keine Treffer für „${query.trim()}“`}
      message="Gesucht wird im Auftrag, in der letzten Antwort und nach wem."
    />
  );
}

/** How sheets lie on a card: each over the end of the one before, a little lower. */
const SHEETS = ['', '-ml-4 translate-y-1', '-ml-4 translate-y-2'] as const;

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
  showArea: boolean;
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

/** Narrow (a panel open beside it), the name keeps its room: person, place, then the words go. */
const COLUMNS = {
  name: 'w-72 min-w-0 @max-4xl:w-56 @max-2xl:w-auto @max-2xl:flex-1',
  answer: 'min-w-0 flex-1 @max-2xl:hidden',
  place: 'w-32 min-w-0 @max-3xl:hidden',
  person: 'w-32 min-w-0 @max-5xl:hidden',
  state: 'w-44 min-w-0 @max-lg:w-auto',
  date: 'w-40 shrink-0 @max-lg:w-8',
};

/** Where an agent stands: its area, the workspace it is given to, else one's own place. */
function placeOf(agent: CloudAgentSummary, ui: ReturnType<typeof useCloud>) {
  const area = ui.home?.areas.find((each) =>
    agent.areaId ? each.id === agent.areaId : agent.shared && each.root,
  );
  return { area, name: area?.name ?? (agent.shared ? ui.workspace.name : ui.ownFiles.name) };
}

function AgentPlace({ agent }: { agent: CloudAgentSummary }) {
  const { area, name } = placeOf(agent, useCloud());
  return (
    <>
      {area ? <AreaMark area={area} /> : <MeAvatar />}
      <span className="truncate">{name}</span>
    </>
  );
}

/** What it made, as sheets – on its desk till taken over. */
function Desk({
  agent,
  className,
  sheet,
}: {
  agent: CloudAgentSummary;
  className?: string;
  sheet: (at: number) => string;
}) {
  return (
    <span
      role="img"
      aria-label={`Auf dem Schreibtisch: ${agent.desk.map((file) => file.name).join(', ')}`}
      className={cn('pointer-events-none flex min-w-0', className)}
    >
      {agent.desk.map((file, at) => (
        <DeskSheet key={file.id} file={file} className={sheet(at)} />
      ))}
    </span>
  );
}

/** An agent as a row: its picture and order, how its last answer begins, where, whose, how far. */
function AgentRow({ agent, showArea, selection }: AgentItemProps) {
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
      <span className={cn('flex items-center gap-3', COLUMNS.name)}>
        <AgentAvatar id={agent.id} size="sm" />
        {renaming ? (
          <span {...itemFieldProps} className="flex min-w-0 flex-1">
            <AgentTitleInput agent={agent} onDone={() => setRenaming(false)} />
          </span>
        ) : (
          <span className="truncate text-sm font-semibold text-foreground">{agent.title}</span>
        )}
      </span>
      {/* As on its card: what it made, else how its last answer begins. */}
      <span className={cn('flex items-center text-sm text-muted-foreground', COLUMNS.answer)}>
        {agent.desk.length > 0 ? (
          <Desk agent={agent} sheet={() => '-ml-2 h-7 w-11 first:ml-0'} />
        ) : (
          <span className="truncate">{agent.summary}</span>
        )}
      </span>
      {showArea && (
        <span
          className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.place)}
        >
          <AgentPlace agent={agent} />
        </span>
      )}
      <span
        className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.person)}
      >
        <UserAvatar author={agent.owner} size="sm" nativeTitle={false} />
        <span className="truncate">{agent.mine ? 'Du' : agent.owner.name}</span>
      </span>
      <span
        className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.state)}
      >
        <Repeats agent={agent} />
        {agent.running && <Working />}
        <span className="truncate">{agentState(agent)}</span>
      </span>
      <span
        {...itemControlProps}
        className={cn('flex items-center justify-end gap-2', COLUMNS.date)}
      >
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-lg:hidden">
          {dateTimeOf(agent.updatedAt)}
        </span>
        {/* As wide as its menu, also where there is none: the columns stay in line. */}
        <span className="flex w-8 shrink-0 justify-center">
          <AgentActions
            agent={agent}
            {...contextMenu}
            onRename={() => setRenaming(true)}
            triggerSize="icon-sm"
          />
        </span>
      </span>
    </GridListItem>
  );
}

/** At work: a dot before the word. */
function Working() {
  return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />;
}

/**
 * An agent as a card, as the notes' and the board's: its picture and order, what it made (else how
 * its last answer begins), where it stands and when it last worked – or that it works.
 */
function AgentCard({ agent, showArea, selection }: AgentItemProps) {
  const { props, contextMenu, renaming, setRenaming, selected, alone } = useAgentItem(
    agent,
    selection,
  );
  const more = agent.openFiles - agent.desk.length;
  return (
    <GridListItem {...props} className={cn('group relative shrink-0', CARD_HEIGHT)}>
      {selected && !alone && <SelectedMark />}
      <Item
        variant="muted"
        size="xs"
        className={cn(
          CARD_ITEM,
          selected && (alone ? highlightedCardClass : 'ring-2 ring-(--selection)'),
        )}
      >
        <ItemHeader className="h-8 min-w-0">
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <AgentAvatar id={agent.id} size="sm" />
            {renaming ? (
              <span {...itemFieldProps} className="flex min-w-0 flex-1">
                <AgentTitleInput agent={agent} onDone={() => setRenaming(false)} />
              </span>
            ) : (
              <ItemTitle className="min-w-0">
                <span className="truncate">{agent.title}</span>
              </ItemTitle>
            )}
          </span>
          <span
            {...itemControlProps}
            className="flex shrink-0 opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100"
          >
            <AgentActions
              agent={agent}
              {...contextMenu}
              onRename={() => setRenaming(true)}
              triggerSize="icon-sm"
            />
          </span>
        </ItemHeader>
        <ItemContent className="h-17 basis-full overflow-hidden">
          {agent.desk.length > 0 ? (
            <span className="flex items-center gap-3">
              <Desk agent={agent} className="h-17" sheet={(at) => cn('h-14 w-22', SHEETS[at])} />
              {more > 0 && <span className="text-xs text-muted-foreground">+{more}</span>}
            </span>
          ) : (
            <ItemDescription className="line-clamp-3">{agent.summary}</ItemDescription>
          )}
        </ItemContent>
        <ItemFooter className="h-8 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            {showArea ? (
              <AgentPlace agent={agent} />
            ) : (
              <>
                <UserAvatar author={agent.owner} size="sm" nativeTitle={false} />
                <span className="truncate">{agent.mine ? 'Du' : agent.owner.name}</span>
              </>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
            <Repeats agent={agent} />
            {agent.running && <Working />}
            <span title={dateTimeOf(agent.updatedAt)}>
              {agent.running || agent.interrupted
                ? agentState(agent)
                : formatRelativeTime(agent.updatedAt)}
            </span>
            {/* Someone else's, given to the place: whose. */}
            {showArea && !agent.mine && <UserAvatar author={agent.owner} size="sm" />}
          </span>
        </ItemFooter>
      </Item>
    </GridListItem>
  );
}

const AGENT_VIEWS = ['list', 'tiles'] as const;
type AgentView = (typeof AGENT_VIEWS)[number];
/** Rows or cards: one choice for every list of agents. */
export const useAgentView = () => useViewChoice('slider.cloud.agents-view', AGENT_VIEWS, 'tiles');

export function AgentViews({
  view,
  onChange,
}: {
  view: AgentView;
  onChange: (view: AgentView) => void;
}) {
  return (
    <SegmentedControl<AgentView>
      label="Ansicht"
      value={view}
      onChange={onChange}
      segments={[
        { value: 'list', label: 'Liste', icon: ListBulletsIcon },
        { value: 'tiles', label: 'Kacheln', icon: SquaresFourIcon },
      ]}
    />
  );
}

const AGENT_SORTS = ['changed', 'name'] as const;
type AgentSort = (typeof AGENT_SORTS)[number];

/** The rows' columns one can search in, by their head (`useColumnSearch`): empty, none. */
const NO_AGENT_COLUMNS = { name: '', answer: '', place: '', person: '', state: '' };

/** What an agent's row says in a column searched in. */
function agentColumnText(
  agent: CloudAgentSummary,
  name: keyof typeof NO_AGENT_COLUMNS,
  ui: ReturnType<typeof useCloud>,
): string {
  if (name === 'name') return agent.title;
  if (name === 'answer')
    return agent.desk.length > 0
      ? agent.desk.map((file) => file.name).join(' ')
      : (agent.summary ?? '');
  if (name === 'place') return placeOf(agent, ui).name;
  if (name === 'person') return agent.mine ? `Du ${agent.owner.name}` : agent.owner.name;
  return agentState(agent);
}

/**
 * The agents as the list's header says: in the order picked there, the last at work first unless
 * changed – and, as rows, those its columns searched in hold (typed anew at another `place`).
 */
export function useAgentHeads(
  agents: readonly CloudAgentSummary[],
  view: AgentView,
  place: string,
) {
  const ui = useCloud();
  const search = useColumnSearch(NO_AGENT_COLUMNS, place);
  const [sort, setSort] = useStoredChoice('slider.cloud.sort:agents', AGENT_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice('slider.cloud.sort-turn:agents', SORT_TURNS, 'as-is');
  const ordered = [...agents].sort((a, b) =>
    sort === 'name'
      ? a.title.localeCompare(b.title, 'de', { numeric: true })
      : b.updatedAt.localeCompare(a.updatedAt),
  );
  if (turn === 'reversed') ordered.reverse();
  const sortBy = (by: AgentSort) => ({
    on: sort === by,
    reversed: turn === 'reversed',
    onSort: () => {
      setTurn(by === sort && turn === 'as-is' ? 'reversed' : 'as-is');
      setSort(by);
    },
  });
  const found =
    view === 'list'
      ? search.within(ordered, (agent, name) => agentColumnText(agent, name, ui))
      : ordered;
  const searching = view === 'list' && search.searching;
  return { found, heads: { sortBy, column: search.column, searching } };
}

export function AgentListSkeleton({ view = 'tiles' }: { view?: AgentView }) {
  return (
    <div aria-hidden className={view === 'tiles' ? CARD_GRID : pageRowsClass}>
      {Array.from({ length: 6 }, (_, row) => (
        <Skeleton key={row} className={view === 'tiles' ? CARD_HEIGHT : 'h-8'} />
      ))}
    </div>
  );
}

export function AgentList({
  label,
  agents,
  view,
  showArea = false,
  hrefOf,
  selection,
  heads,
}: {
  /** What the list is called („Meine Agenten“). */
  label: string;
  agents: readonly CloudAgentSummary[];
  view: AgentView;
  /** Each agent names the place it stands in – where agents of several places are listed. */
  showArea?: boolean;
  /** Where an agent opens – its page in Cloud unless said (Sender: its chat there). */
  hrefOf?: (agentId: string) => string;
  /** Picked as files are, where the page picks them (`CloudPage`'s `picks`). */
  selection?: CloudItems;
  /** As rows, what its header sorts by and searches in (`useAgentHeads`). */
  heads?: ReturnType<typeof useAgentHeads>['heads'];
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const Entry = view === 'tiles' ? AgentCard : AgentRow;
  const ids = agents.map((agent) => agent.id);
  // As the Finder: a click picks, a double click or Enter opens – where nothing is picked, a click.
  const list = (
    <GridList
      aria-label={label}
      layout={view === 'tiles' ? 'grid' : 'stack'}
      {...(selection && gridSelectionProps(selection, ids))}
      onAction={(key) =>
        void navigate(hrefOf?.(String(key)) ?? routes.cloudAgent(ui.workspace.id, String(key)))
      }
      className={view === 'tiles' ? CARD_GRID : pageRowsClass}
    >
      {agents.map((agent) => (
        <Entry key={agent.id} agent={agent} showArea={showArea} selection={selection} />
      ))}
    </GridList>
  );
  if (view === 'tiles') return list;
  return (
    <div className="@container">
      <ListHeader className="flex gap-3">
        <ColumnLabel
          label="Name"
          search={heads?.column('name')}
          sort={heads?.sortBy('name')}
          afterMark
          className={COLUMNS.name}
        />
        <ColumnLabel label="Ergebnis" search={heads?.column('answer')} className={COLUMNS.answer} />
        {showArea && (
          <ColumnLabel label="Ort" search={heads?.column('place')} className={COLUMNS.place} />
        )}
        <ColumnLabel label="Person" search={heads?.column('person')} className={COLUMNS.person} />
        <ColumnLabel label="Status" search={heads?.column('state')} className={COLUMNS.state} />
        <span className={cn('flex items-center justify-end gap-2', COLUMNS.date)}>
          <ColumnLabel
            label="Geändert"
            sort={heads?.sortBy('changed')}
            atEnd
            className="@max-lg:hidden"
          />
          <span aria-hidden className="w-8 shrink-0" />
        </span>
      </ListHeader>
      {agents.length === 0 ? <NoColumnHits /> : list}
    </div>
  );
}
