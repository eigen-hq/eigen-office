import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type CloudAgentSummary } from '@slider/shared';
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
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { cn } from '@/lib/utils';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { Icon } from '@/components/icon';
import { pageRowClass, pageRowsClass } from '@/lib/page-row';
import { useCloud } from '../hooks/useCloud';
import { agentState, autoWords } from '../lib/kinds';
import { AgentFace } from './AgentFace';
import { AgentActions, AgentTitleInput, hasAgentActions } from './AgentActions';
import { AreaDot } from './AreaDot';
import { DeskSheet } from './DeskPicture';
import { Empty } from './Empty';
import { TILE_CARD_HEIGHT, TILE_GRID, TILES_HEAD_ROOM, type CloudItems } from './FileBrowser';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { ColumnLabel, ListHeader } from '@/components/list-header';

/*
 * Agents as a list – on „Agenten“ (one's own, the workspace's) and in an area (its own): the
 * same tiles and rows everywhere, shown as picked once for all of them.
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
      icon="search"
      title={`Keine Treffer für „${query.trim()}“`}
      message="Gesucht wird im Auftrag, in der letzten Antwort und nach wem."
    />
  );
}

/** A card's height, the same for all – and for those not loaded yet. */
const CARD_HEIGHT = TILE_CARD_HEIGHT;

/** Tiles side by side, as many as fit – agents' and to-dos' alike, as wide as files' (`TILE_GRID`). */
export const GRID = TILE_GRID;

/** Where each sheet lies on the card, and where it goes on hover – as a folder's files do. */
const SHEETS = ['-ml-5 translate-y-1', '-ml-5 translate-y-2'] as const;

/** It works by itself – at a time, or when something it watches changes: what, at a glance. */
function Repeats({ agent }: { agent: CloudAgentSummary }) {
  const label = autoWords(agent);
  if (!label) return null;
  return (
    <TooltipTrigger decorative>
      <Icon
        name={agent.paused ? 'pause' : agent.repeat ? 'replay' : 'visibility'}
        size={14}
        label={label}
        className="relative z-(--z-raised) shrink-0"
      />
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

/** An agent as a row, as the files' list has them: its picture, its order, whose, how far. */
function AgentRow({ agent, showArea, selection }: AgentItemProps) {
  const ui = useCloud();
  const { props, contextMenu, renaming, setRenaming, selected, alone } = useAgentItem(
    agent,
    selection,
  );
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        'flex gap-3.5 data-focus-visible:ring-2 data-focus-visible:ring-focus',
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
    >
      {/* Its picture and name are the row's, as a file's: a box starts from the rest of it. */}
      <div className="flex min-w-0 flex-1">
        <div className={cn('flex max-w-full min-w-0 items-center gap-3', renaming && 'flex-1')}>
          <AgentFace
            agent={agent}
            size={24}
            showArea={showArea}
            areas={ui.home?.areas}
            workspace={ui.workspace}
            working={agent.running}
          />
          {renaming ? (
            <span {...itemFieldProps} className="relative z-(--z-raised) flex min-w-0 flex-1">
              <AgentTitleInput
                agent={agent}
                onDone={() => setRenaming(false)}
                className="text-sm"
              />
            </span>
          ) : (
            <span className="min-w-0 truncate text-sm text-fg">{agent.title}</span>
          )}
        </div>
        {/* What lies on its desk, at the end of the name's part: the columns after stay in line. */}
        {agent.desk.length > 0 && (
          <span
            role="img"
            aria-label={`Auf dem Schreibtisch: ${agent.desk.map((file) => file.name).join(', ')}`}
            className="pointer-events-none ml-auto flex shrink-0 items-center pl-3 max-sm:hidden"
          >
            {agent.desk.map((file) => (
              <DeskSheet key={file.id} file={file} className="-ml-2 h-7 w-[46px] first:ml-0" />
            ))}
          </span>
        )}
      </div>
      {showArea && (
        <span className="flex w-32 shrink-0 text-body text-fg-muted max-md:hidden">
          {agent.areaId && <AreaMark agent={agent} />}
        </span>
      )}
      <span className="flex w-36 shrink-0 items-center gap-2 text-body text-fg-muted max-lg:hidden">
        <UserAvatar author={agent.owner} size={20} nativeTitle={false} />
        <span className="truncate">{agent.mine ? 'Du' : agent.owner.name}</span>
      </span>
      <span className="w-24 shrink-0 truncate text-body text-fg-muted max-md:hidden">
        {formatRelativeTime(agent.updatedAt)}
      </span>
      <span className="flex w-36 shrink-0 items-center justify-end gap-2 text-body text-fg-muted">
        <Repeats agent={agent} />
        {agent.running && <span className="size-1.5 rounded-full bg-fg-subtle" />}
        <span className="truncate">{agentState(agent)}</span>
      </span>
      {/* As wide as its menu, also where there is none: the columns stay in line. */}
      <span
        {...itemControlProps}
        className="relative z-(--z-raised) flex h-7 w-7 shrink-0 items-center"
      >
        <AgentActions
          agent={agent}
          {...contextMenu}
          onRename={() => setRenaming(true)}
          triggerSize="icon-sm"
        />
      </span>
    </GridListItem>
  );
}

function AgentCard({ agent, showArea, selection }: AgentItemProps) {
  const ui = useCloud();
  const { props, contextMenu, renaming, setRenaming, selected, alone } = useAgentItem(
    agent,
    selection,
  );
  return (
    // Every card as high as the next: with files, with words, or with neither yet.
    <GridListItem
      {...props}
      className={cn(
        'group glass relative flex flex-col gap-3 rounded-panel p-4 data-focus-visible:ring-2 data-focus-visible:ring-focus',
        CARD_HEIGHT,
        // Picked: as a file's card – one alone lit, several marked.
        selected && (alone ? highlightedCardClass : 'scale-[0.97] ring-2 ring-(--selection)!'),
      )}
    >
      {selected && !alone && <SelectedMark />}
      <div className="flex min-h-0 flex-1 items-start gap-3">
        <AgentFace
          agent={agent}
          size={48}
          showArea={showArea}
          areas={ui.home?.areas}
          workspace={ui.workspace}
          working={agent.running}
          className="shadow-soft"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start gap-2">
            {renaming ? (
              <span {...itemFieldProps} className="relative z-(--z-raised) flex min-w-0 flex-1">
                <AgentTitleInput
                  agent={agent}
                  onDone={() => setRenaming(false)}
                  className="text-body font-medium"
                />
              </span>
            ) : (
              <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">
                {agent.title}
              </span>
            )}
            <span
              {...itemControlProps}
              className="relative z-(--z-raised) -mt-1.5 -mr-1 flex h-8 items-center"
            >
              <AgentActions agent={agent} {...contextMenu} onRename={() => setRenaming(true)} />
            </span>
          </div>
          {agent.desk.length > 0 ? (
            // What lies on its desk, made or changed by it: a peek at it, beside its face.
            <div
              role="img"
              aria-label={`Auf dem Schreibtisch: ${agent.desk.map((file) => file.name).join(', ')}`}
              className="pointer-events-none flex h-[52px] items-start pl-2.5"
            >
              {agent.desk.map((file, at) => (
                <DeskSheet
                  key={file.id}
                  file={file}
                  className={cn('h-[46px] w-[76px] shrink-0', SHEETS[at])}
                />
              ))}
              {agent.openFiles > agent.desk.length && (
                <span className="ml-3 self-center text-xs text-fg-muted">
                  +{agent.openFiles - agent.desk.length}
                </span>
              )}
            </div>
          ) : (
            // Nothing made yet: how its last answer begins.
            agent.summary && (
              <p className="line-clamp-3 text-xs leading-[17px] text-fg-muted">{agent.summary}</p>
            )
          )}
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2 text-xs text-fg-muted">
        <UserAvatar author={agent.owner} size={20} nativeTitle={false} />
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="shrink-0 truncate">
            {agent.mine ? 'Du' : agent.owner.name} | {formatRelativeTime(agent.updatedAt)}
          </span>
          {showArea && agent.areaId && <AreaMark agent={agent} bar />}
        </span>
        <Repeats agent={agent} />
        {agent.running && <span className="size-1.5 rounded-full bg-fg-subtle" />}
        <span className="shrink-0">{agentState(agent)}</span>
      </div>
    </GridListItem>
  );
}

/** The area an agent stands in – where the list is not that area's own. */
function AreaMark({ agent, bar = false }: { agent: CloudAgentSummary; bar?: boolean }) {
  const ui = useCloud();
  const area = ui.home?.areas.find((each) => each.id === agent.areaId);
  if (!area) return null;
  return (
    <span title={`Im Bereich „${area.name}“`} className="flex min-w-0 items-center gap-1.5">
      {bar && <span aria-hidden>|</span>}
      <AreaDot color={area.color} />
      <span className="truncate">{area.name}</span>
    </span>
  );
}

const AGENT_VIEWS = ['tiles', 'list'] as const;
export type AgentView = (typeof AGENT_VIEWS)[number];
/** Tiles or rows: one choice for every list of agents. */
export const useAgentView = () => useViewChoice('slider.cloud.agents-view', AGENT_VIEWS, 'tiles');

export function AgentViewToggle({
  view,
  onChange,
}: {
  view: AgentView;
  onChange: (view: AgentView) => void;
}) {
  return (
    <SegmentedControl<AgentView>
      label="Ansicht"
      iconOnly
      value={view}
      onChange={onChange}
      segments={[
        { value: 'tiles', label: 'Kachelansicht', icon: 'gridView' },
        { value: 'list', label: 'Listenansicht', icon: 'viewList' },
      ]}
      className="ml-auto shrink-0"
    />
  );
}

export function AgentListSkeleton({ headed = false }: { headed?: boolean }) {
  return (
    <div aria-hidden className={cn(GRID, headed && TILES_HEAD_ROOM)}>
      {[0, 1, 2].map((row) => (
        <div key={row} className={cn('skeleton rounded-panel', CARD_HEIGHT)} />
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
  headed = false,
}: {
  /** What the list is called („Meine Agenten“). */
  label: string;
  agents: readonly CloudAgentSummary[];
  view: AgentView;
  /** Each agent names the area it stands in – where agents of several places are listed. */
  showArea?: boolean;
  /** Where an agent opens – its page in Cloud unless said (Sender: its chat there). */
  hrefOf?: (agentId: string) => string;
  /** Picked as files are, where the page picks them (`CloudPage`'s `picks`). */
  selection?: CloudItems;
  /** Right under the page's head: rows under a header, tiles under a free row (as files). */
  headed?: boolean;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const Item = view === 'tiles' ? AgentCard : AgentRow;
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
      className={view === 'tiles' ? cn(GRID, headed && TILES_HEAD_ROOM) : pageRowsClass}
    >
      {agents.map((agent) => (
        <Item key={agent.id} agent={agent} showArea={showArea} selection={selection} />
      ))}
    </GridList>
  );
  if (view === 'tiles' || !headed) return list;
  return (
    <div>
      {/* Over the columns of `AgentRow`, as wide and hidden where they are. */}
      <ListHeader className="flex gap-3.5">
        <ColumnLabel label="Name" afterMark className="flex-1" />
        {showArea && <ColumnLabel label="Bereich" className="w-32 shrink-0 max-md:hidden" />}
        <ColumnLabel label="Person" className="w-36 shrink-0 max-lg:hidden" />
        <ColumnLabel label="Geändert" className="w-24 shrink-0 max-md:hidden" />
        <ColumnLabel label="Status" className="w-36 shrink-0 justify-end" />
        <span aria-hidden className="w-7 shrink-0" />
      </ListHeader>
      {list}
    </div>
  );
}
