import {
  APP_TASKS_SAID,
  appTaskSaid,
  appTitle,
  DEFAULT_PROJECT_NAME,
  isOpenTodo,
  markdownToRich,
  PROGRESS_TO_TODO,
  TODO_TO_PROGRESS,
  MAX_MILESTONE_NAME,
  MAX_TODO_DESCRIPTION,
  MAX_TODO_TITLE,
  MAX_PROJECT_NAME,
  richPlainText,
  searchFold,
  TODO_PRIORITIES,
  TODO_PRIORITY_LABELS,
  TODO_STATUS_LABELS,
  TODO_STATUSES,
  type Attachment,
  type CloudAgentSummary,
  type CloudArea,
  type CloudPerson,
  type AppTasks,
  type ContractTask,
  type Todo,
  type TodoChange,
  type TodoInput,
  type TodoMilestone,
  type TodoPriority,
  type TodoProject,
  type TodoStatus,
} from '@slider/shared';
import { Fold } from '@/components/motion';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  AttachButton,
  AttachmentChips,
  SentAttachments,
  useAttachments,
} from '@/features/attachments';
import {
  useAppTasks,
  useChangeAppTask,
  useCloudAgents,
  useCloudPeople,
  useCreateMilestone,
  useCreateProject,
  useCreateTodo,
  useDeleteProject,
  useMe,
  useMilestones,
  useProjects,
  useNewTodoAgent,
  useOpenSenderDirect,
  useSendTodoAgent,
  useTodos,
  useUpdateProject,
  useUpdateTodo,
  useWriteTodo,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import { InHead } from '@/lib/head-row';
import {
  CLOUD_CALL_PARAM,
  CLOUD_PROFILE_PARAM,
  CLOUD_EVENT_PARAM,
  CLOUD_FILE_PARAM,
  CLOUD_TODO_PARAM,
  routes,
} from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { useContextMenuAt } from '../../hooks/useContextMenuAt';
import { Composer, ROW_MENU_CLASS, useRowMenu, useSenderOrNull } from '@/features/sender';
import { RichText } from '../chat/rich-text';
import { canCreateDecks, HeaderPopover, ViewSearch } from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { SelectedMark } from '@/components/selection-marks';
import { SidePanel } from '@/components/side-panel';
import { Autocomplete } from 'react-aria-components';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import {
  ListBox,
  ListBoxHeader,
  ListBoxItem,
  ListBoxSection,
  ListBoxSeparator,
} from '@/components/ui/list-box';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { pageRowClass, pageRowsClass, PLAIN_ROW_INSET } from '@/lib/page-row';
import { useCloud } from '../../hooks/useCloud';
import {
  ALL_PROJECTS,
  ALL_SCOPE,
  OWN_SCOPE,
  scopeTabs,
  NO_MILESTONE,
  standardTabOf,
  useAssignedOnly,
  useMilestoneParam,
  useProjectParam,
  useScope,
  WORKSPACE_SCOPE,
} from '../../lib/scopes';
import { AgentAvatar } from '../AgentAvatar';
import { GRID } from '../AgentList';
import { AreaMark } from '../AreaMark';
import { usePagePicks } from '../CloudPage';
import { Empty } from '../Empty';
import { DueCalendar } from './DueCalendar';
import { TodoThread } from './TodoThread';
import { SubtaskProgress, TodoSubtasks } from './TodoSubtasks';
import { TodoActions, TodoTriage, useTodoPicks } from './TodoActions';
import { PriorityMark, StatusMark } from './TodoMarks';
import { TodoTimeline } from './TodoTimeline';
import { TILE_CARD_HEIGHT, TILES_HEAD_ROOM, type CloudItems } from '../FileBrowser';
import { heldUpBy } from './timeline';
import { WebTextarea } from '@/lib/links';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { ActionContextMenu } from '@/components/action-menu';
import { areaPeople, placeIdOf } from '../../lib/areas';
import { UserAvatar } from '@/components/user-avatar';
import { Empty as UiEmpty } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent } from '@/components/ui/card';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretRightIcon,
  ChartBarHorizontalIcon,
  ClockIcon,
  DotsSixIcon,
  EnvelopeSimpleIcon,
  FlagIcon,
  LayoutIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  PaperPlaneRightIcon,
  PlusIcon,
  RobotIcon,
  SparkleIcon,
  SquaresFourIcon,
  TextAlignLeftIcon,
  TrashIcon,
  TrayIcon,
  UserIcon,
  UserMinusIcon,
  XIcon,
} from '@phosphor-icons/react';

/** How one comes to „Aufgaben“ (`location.state`): „Neu › Neue Aufgabe“. */
export interface TodosArrival {
  newTodo?: boolean;
}

/**
 * To-dos as Linear's issues at their simplest. `area` given: that area's, by status – a project's
 * plan; none: the overview of one's own and every area's one sees, by where they stand.
 */
export function TodoList({ area }: { area: CloudArea | null }) {
  const ui = useCloud();
  const workspaceId = ui.workspace.id;
  const todos = useTodos(workspaceId, placeIdOf(area));
  const {
    setProject,
    tabs,
    areas,
    scope,
    target,
    own,
    projectPlace,
    placeProjects,
    project,
    projectId,
    lost,
    milestones: shownMilestones,
    filter,
  } = useTodoPlace(area);
  const shown = useShownTodo();
  const [view, setView] = useViewChoice('slider.cloud.todos-view', TODO_VIEWS, 'list');
  const [assignedOnly] = useAssignedOnly();
  // The page's own field (⌘F): only those with every word in them.
  const [query, setQuery] = useState('');
  const create = useCreateTodo(workspaceId);
  // „Neu › Neue Aufgabe“ comes here with `newTodo`: the field over the list takes the focus –
  // once (the state goes, a reload or a view switch doesn't open it again).
  const location = useLocation();
  const navigate = useNavigate();
  const arrival = location.state as TodosArrival | null;
  const openAdd = arrival?.newTodo ? location.key : null;
  // Dropped once the list stands – its groups have seen it then; a list still loading has none yet.
  const loaded = todos.data !== undefined;
  const all = todos.data ?? [];
  useEffect(() => {
    if (!openAdd || !loaded) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [openAdd, loaded]);
  // One place – an area (its project open) or a tab of the overview; „Alle“ every one.
  const placed = !(area || scope)
    ? all
    : lost
      ? []
      : all.filter(
          (todo) => todo.areaId === placeIdOf(target) && (todo.project?.id ?? null) === projectId,
        );
  // „Mir zugeteilt“ (the page's title row): only those given to oneself.
  const mineOnly = !area && assignedOnly;
  const assigned = mineOnly ? placed.filter((todo) => todo.assignee?.id === ui.userId) : placed;
  // The milestone filter beside it: one milestone's, or those without one – in every view.
  const scoped = filter.milestone
    ? assigned.filter((todo) => todo.milestone?.id === filter.milestone?.id)
    : filter.without
      ? assigned.filter((todo) => !todo.milestone)
      : assigned;
  const list = todosSaying(scoped, query);
  // The status groups folded („Erledigt“, „Abgebrochen“ at first): what they hide is not picked.
  const [shutStatuses, setShutStatuses] = useState<ReadonlySet<TodoStatus>>(
    () => new Set(BY_STATUS.filter((status) => !isOpenTodo(status))),
  );
  const shutStatus = (status: TodoStatus, shut: boolean) =>
    setShutStatuses((now) => {
      const next = new Set(now);
      if (shut) next.add(status);
      else next.delete(status);
      return next;
    });
  // New from outside (an agent made it, someone made it for another): the „Eingang“ on top.
  const waiting = list.filter((todo) => todo.triage);
  const inSight = list.filter((todo) => todo.triage || !shutStatuses.has(todo.status));
  // Picked as files are – a box over the page, ⌘/Shift-click, ⌘A –, then deleted together.
  // Not on the timeline: its bars have their own drags, nothing picked stays there unseen.
  const { picks, dialog } = useTodoPicks(view === 'timeline' ? [] : inSight);
  const selection = usePagePicks(picks) ?? undefined;
  // The overview, not filtered by milestone or by whom: the other apps' tasks under one's own.
  const withApps =
    !area && !scope && view !== 'timeline' && !mineOnly && !filter.milestone && !filter.without;
  const fromApps = useAppTasks(withApps).data;
  const appSources = useMemo(
    () => (withApps ? appTasksSaying(fromApps, query) : []),
    [withApps, fromApps, query],
  );
  const appsBring = appSources.length > 0;
  if (!todos.data)
    return (
      <UiEmpty aria-busy>
        <Spinner />
      </UiEmpty>
    );
  const canAdd = !lost && (!target || target.access === 'edit' || target.access === 'manage');
  const ofPlace = (milestone: TodoMilestone) =>
    milestone.areaId === placeIdOf(target) && milestone.projectId === projectId;
  // Where new ones go: into the milestone filtered by – of another place („Alle“, an area's on a
  // tab), to where that milestone is, else it would leave the list as it is made.
  const into = filter.milestone;
  // Made under „Mir zugeteilt“: given to oneself, it stays in sight.
  const addTodo = (title: string, fields: Omit<TodoInput, 'title'>) =>
    create.mutate(
      { title, ...(mineOnly ? { assigneeId: ui.userId } : {}), ...fields },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  const newFields = into
    ? { areaId: into.areaId, projectId: into.projectId, milestoneId: into.id }
    : { areaId: placeIdOf(target), projectId, milestoneId: null };
  // New ones are typed into the field over the list or a group's „+“ – not while searching.
  const addable = canAdd && !query.trim();
  // A timeline with milestones shows even with no to-do: its lines are typed into.
  const timelineAdds = addable && view === 'timeline' && shownMilestones.length > 0;
  const tab = tabs.find((each) => each.key === scope);
  const none =
    mineOnly && (placed.length > 0 || !scope)
      ? 'Dir ist hier keine Aufgabe zugeteilt.'
      : scope === OWN_SCOPE && !placeProjects.length
        ? 'Du hast noch keine eigene Aufgabe.'
        : `In „${project ? project.name : own ? DEFAULT_PROJECT_NAME : scope === WORKSPACE_SCOPE ? (target?.name ?? 'Workspace') : (tab?.label ?? '')}“ steht noch keine Aufgabe.`;
  const tiles = view === 'tiles';
  const listIds = inSight.map((todo) => todo.id);
  // Open beside the page, as a file's details – stepping from one to the next replaces it.
  const openTodo = (id: string) => {
    if (id !== shown.id) shown.close(id, !!shown.id);
  };
  // Each status's own GridList, one pick over all of them (`CloudPage`): as the Finder, a click
  // picks – one alone opens beside –, ⌘/⇧ pick more, a double click or Enter opens; ⌘A all.
  const rows = (each: readonly Todo[], label: string) => (className: string) => (
    <GridList
      aria-label={label}
      layout={tiles ? 'grid' : 'stack'}
      {...(selection && {
        ...gridSelectionProps(selection, listIds),
        onSelectionChange: (keys: Parameters<CloudItems['select']>[0]) => {
          selection.select(keys, listIds);
          const picked = keys === 'all' ? listIds : [...keys].map(String);
          if (picked.length === 1 && picked[0]) openTodo(picked[0]);
        },
      })}
      onAction={(key) => openTodo(String(key))}
      className={className}
    >
      {each.map((todo) =>
        tiles ? (
          <TodoCard key={todo.id} todo={todo} open={shown.id === todo.id} selection={selection} />
        ) : (
          <TodoRow
            key={todo.id}
            todo={todo}
            open={shown.id === todo.id}
            showPlace={!area && !scope}
            selection={selection}
          />
        ),
      )}
    </GridList>
  );
  return (
    // A free row of the side bar's (38px and its 2) between groups: each head stays level with a row.
    <div className="flex w-full flex-col gap-10 pb-16">
      {/* In the page's head, on its picture, where it has a place there (`CloudPage` › `headRow`). */}
      <InHead>
        {/* What is picked and what to do with it, in the row's place – as on „Agenten“. */}
        {selection?.bar}
        {/* One row over the list: the field a new one is typed into on the left; on the right what
          narrows the list – the place's projects („Standard“, those made beside it, „+“), the
          milestone filter, the search – and tiles, rows or the timeline. Under the bar it stays
          as typed (hidden, not gone). */}
        <div
          className={cn(
            'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2',
            selection?.bar && 'hidden',
          )}
        >
          {/* As wide as the row leaves beside what narrows the list – as „Agenten“'s field. */}
          {canAdd && (
            <div className="min-w-48 flex-1">
              <QuickAdd
                focusOn={openAdd}
                onAdd={({ title, description, files }, status) =>
                  create
                    .mutateAsync({
                      title,
                      ...(description ? { description } : {}),
                      ...(files.length > 0 ? { attachments: files.map((one) => one.id) } : {}),
                      ...(mineOnly ? { assigneeId: ui.userId } : {}),
                      ...newFields,
                      status,
                    })
                    .then(
                      () => true,
                      (error: Error) => {
                        ui.notify(error.message, 'danger');
                        return false;
                      },
                    )
                }
              />
            </div>
          )}
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:w-full">
            {projectPlace && (placeProjects.length > 0 || canAdd) && (
              <ProjectTabs
                own={own}
                projects={placeProjects}
                current={project}
                onPick={setProject}
                newIn={canAdd ? placeIdOf(target) : undefined}
              />
            )}
            <MilestoneFilter area={area} />
            {/* The search on the right, as Post's. */}
            {(all.length > 0 ||
              (withApps && fromApps?.sources.some((each) => each.tasks.length))) && (
              <ViewSearch
                label="Aufgaben durchsuchen"
                value={query}
                onChange={setQuery}
                className="max-sm:w-auto max-sm:flex-1"
              />
            )}
            <TodoViewToggle view={view} onChange={setView} />
          </div>
        </div>
      </InHead>
      {/* Nothing to show: as on „Dateien“ and „Agenten“ – the picture, what it means, what to do
          (the field above types the first). A timeline with milestones stays, to type into them. */}
      {(filter.milestone || filter.without) &&
      scoped.length === 0 &&
      assigned.length > 0 &&
      !timelineAdds ? (
        <Empty
          icon={FlagIcon}
          title={
            filter.milestone ? `Nichts in „${filter.milestone.name}“` : 'Nichts ohne Meilenstein'
          }
          message={
            filter.milestone
              ? 'Diesem Meilenstein ist hier noch keine Aufgabe zugeordnet.'
              : 'Hier gehört jede Aufgabe zu einem Meilenstein.'
          }
        />
      ) : (scope || mineOnly) && scoped.length === 0 && !timelineAdds ? (
        <Empty
          icon={ListChecksIcon}
          title={mineOnly ? 'Nichts zugeteilt' : 'Noch keine Aufgabe'}
          message={none}
        />
      ) : scoped.length > 0 && list.length === 0 && !appsBring ? (
        <Empty
          icon={MagnifyingGlassIcon}
          title={`Keine Treffer für „${query.trim()}“`}
          message="Gesucht wird im Titel, in der Beschreibung und nach wem sie gegeben ist."
        />
      ) : list.length === 0 && !timelineAdds && !appsBring ? (
        <Empty
          icon={ListChecksIcon}
          title="Noch keine Aufgabe"
          message={
            !area
              ? 'Deine und die aus deinen Bereichen stehen hier.'
              : `Hier stehen die Aufgaben ${project ? 'dieses Projekts' : 'dieses Bereichs'}.`
          }
        />
      ) : view === 'timeline' ? (
        // On a timeline, under their milestones – the place's, area and project (on „Alle“ every
        // place's).
        // Not a list: as tiles on „Dateien“, the first row left free (`TILES_HEAD_ROOM`).
        <div className={TILES_HEAD_ROOM}>
          <TodoTimeline
            todos={list}
            milestones={
              filter.milestone ? [filter.milestone] : filter.without ? [] : shownMilestones
            }
            openId={shown.id}
            onToggle={shown.toggle}
            newIn={canAdd ? { areaId: placeIdOf(target), projectId } : undefined}
            // Each line's „+“: into that milestone – one of the place made in, or the one filtered
            // by; „Ohne Meilenstein“ while not filtered by one.
            addTo={
              addable
                ? (milestone) =>
                    milestone
                      ? ofPlace(milestone) || milestone.id === into?.id
                        ? (title) =>
                            addTodo(title, {
                              areaId: milestone.areaId,
                              projectId: milestone.projectId,
                              milestoneId: milestone.id,
                            })
                        : undefined
                      : into
                        ? undefined
                        : (title) => addTodo(title, newFields)
                : undefined
            }
            lead={
              area || scope
                ? undefined
                : (areaId) => {
                    const place = areas.find((each) => each.id === areaId);
                    return place ? <AreaMark area={place} /> : <MeAvatar />;
                  }
            }
          />
        </div>
      ) : (
        // By status everywhere – an area, a tab of the overview, „Alle“: who has it stands on the
        // right of each row (on „Alle“ where it stands too). The open ones' „+“ types a new one in.
        // As tiles under a free row (as on „Dateien“), the groups' heads under it.
        <div className={cn('flex flex-col gap-10', tiles && TILES_HEAD_ROOM)}>
          {/* New from outside waits on top until taken in or declined, as in the overview. */}
          {waiting.length > 0 && (
            <Group
              lead={<TrayIcon className="size-3.5 shrink-0 text-muted-foreground" />}
              title="Eingang"
              count={waiting.length}
              tiles={tiles}
              list={rows(waiting, 'Eingang')}
            />
          )}
          {BY_STATUS.map((status) => {
            const here = list.filter((todo) => !todo.triage && todo.status === status);
            if (here.length === 0) return null;
            return (
              <Group
                key={status}
                lead={<StatusMark status={status} />}
                title={TODO_STATUS_LABELS[status]}
                count={here.length}
                shut={shutStatuses.has(status)}
                onShut={(shut) => shutStatus(status, shut)}
                tiles={tiles}
                add={
                  addable && isOpenTodo(status)
                    ? (title) => addTodo(title, { ...newFields, status })
                    : undefined
                }
                list={rows(here, TODO_STATUS_LABELS[status])}
              />
            );
          })}
        </div>
      )}
      {/* The other apps of the cell, each its own group under one's own (they know no milestone
          and no one assigned here). */}
      {withApps && <AppTaskGroups sources={appSources} reached={fromApps?.reached} />}
      {dialog}
    </div>
  );
}

/** The to-dos a page's search finds: every word in the title, the description or whose it is. */
export function todosSaying(todos: readonly Todo[], query: string) {
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return todos;
  return todos.filter((todo) => {
    const hay = searchFold(
      `${todo.title} ${todo.description} ${todo.assignee?.name ?? ''} ${todo.assigneeAgent?.title ?? ''}`,
    );
    return words.every((word) => hay.includes(word));
  });
}

/** The to-do open in the side panel (`?aufgabe=`); clicked again, it closes. */
export function useShownTodo() {
  const [params, setParams] = useSearchParams();
  const id = params.get(CLOUD_TODO_PARAM);
  const set = (next: string | null, replace = false) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        if (next) after.set(CLOUD_TODO_PARAM, next);
        else after.delete(CLOUD_TODO_PARAM);
        // One panel beside the page: a file's details or an event make way.
        after.delete(CLOUD_FILE_PARAM);
        after.delete(CLOUD_EVENT_PARAM);
        after.delete(CLOUD_CALL_PARAM);
        after.delete(CLOUD_PROFILE_PARAM);
        return after;
      },
      { replace },
    );
  return { id, toggle: (todoId: string) => set(id === todoId ? null : todoId), close: set };
}

/**
 * A to-do in the side panel beside the page, as a file's details (`Preview`): its words typed in
 * place, its properties under them. Esc or ✕ closes it; the list stays where it was.
 */
export function TodoPanel() {
  const ui = useCloud();
  const shown = useShownTodo();
  const todos = useTodos(ui.workspace.id, null, shown.id !== null);
  const todo = todos.data?.find((each) => each.id === shown.id) ?? null;
  const change = useChange(todo);
  const missing = shown.id !== null && todos.data !== undefined && !todo;
  useEffect(() => {
    // Deleted (here or by someone else) or never seen: nothing to show.
    if (missing) shown.close(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is gone
  }, [missing]);
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!shown.id || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    shown.close(null);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (!shown.id || !todo) return null;
  return (
    <SidePanel aria-label={`Aufgabe #${todo.number}`} data-cloud-panel>
      <TodoDetail key={todo.id} todo={todo} onChange={change} onClose={() => shown.close(null)} />
    </SidePanel>
  );
}

/** Rows (Linear's), tiles (as agents') or a timeline („Zeitplan“): remembered in this browser. */
const TODO_VIEWS = ['list', 'tiles', 'timeline'] as const;
type TodoView = (typeof TODO_VIEWS)[number];

/** As agents' toggle (`AgentViewToggle`), with the timeline beside rows and tiles. */
function TodoViewToggle({
  view,
  onChange,
}: {
  view: TodoView;
  onChange: (view: TodoView) => void;
}) {
  return (
    <SegmentedControl<TodoView>
      label="Ansicht"
      iconOnly
      value={view}
      onChange={onChange}
      segments={[
        { value: 'tiles', label: 'Kachelansicht', icon: SquaresFourIcon },
        { value: 'list', label: 'Listenansicht', icon: ListBulletsIcon },
        { value: 'timeline', label: 'Zeitplan', icon: ChartBarHorizontalIcon },
      ]}
      className="ml-auto shrink-0"
    />
  );
}
/**
 * „Mir zugeteilt“ on the right of „Aufgaben“'s title, as Post's „Ungelesen“: on, only those
 * given to oneself show – on every tab.
 */
export function AssignedFilter() {
  const narrow = useMediaQuery('(max-width: 639px)');
  const [on, set] = useAssignedOnly();
  return (
    <Button
      variant={on ? 'secondary' : 'ghost'}
      aria-pressed={on}
      title={on ? 'Nur mir zugeteilte – alle zeigen' : 'Nur mir zugeteilte zeigen'}
      onPress={() => set(!on)}
    >
      <UserIcon data-icon="inline-start" />
      <span className={cn(narrow && 'sr-only')}>Mir zugeteilt</span>
    </Button>
  );
}

/**
 * „Meilenstein“ beside „Mir zugeteilt“: only one milestone's to-dos, or those without one – in
 * rows, tiles and on the timeline. Shown while the place open has milestones; on „Alle“ every
 * place's, under its name.
 */
function MilestoneFilter({ area }: { area: CloudArea | null }) {
  const ui = useCloud();
  const narrow = useMediaQuery('(max-width: 639px)');
  const { milestones, filter, projects } = useTodoPlace(area);
  const [, set] = useMilestoneParam();
  if (milestones.length === 0) return null;
  const name = filter.milestone?.name ?? (filter.without ? 'Ohne Meilenstein' : null);
  const pick = (next: string | null, close: () => void) => {
    set(next);
    close();
  };
  // Each place's under its name („Bereich | Projekt“, as the overview's groups) – one place: none.
  const placeOf = (milestone: TodoMilestone) =>
    `${milestone.areaId ?? ''}/${milestone.projectId ?? ''}`;
  const places = [...new Set(milestones.map(placeOf))];
  const titleOf = (milestone: TodoMilestone) => {
    const where = milestone.areaId
      ? (ui.home?.areas.find((each) => each.id === milestone.areaId)?.name ?? '')
      : MINE;
    const projectName = (projects.data ?? []).find((each) => each.id === milestone.projectId)?.name;
    return projectName ? `${where} | ${projectName}` : where;
  };
  return (
    <HeaderPopover
      label={name ? `Meilenstein: ${name}` : 'Nach Meilenstein filtern'}
      align="right"
      triggerSize="default"
      triggerClassName={cn('max-w-56 min-w-0', name && 'bg-accent text-foreground')}
      trigger={() => (
        <>
          <FlagIcon className="size-4 shrink-0" />
          <span className={cn('truncate', narrow && !name && 'sr-only')}>
            {name ?? 'Meilensteine'}
          </span>
          <CaretDownIcon className="size-4 shrink-0" />
        </>
      )}
    >
      {(close) => (
        <PickList
          label="Meilensteine"
          picked={[filter.milestone?.id ?? (filter.without ? NO_MILESTONE : NONE)]}
          onPick={(id) => pick(id === NONE ? null : id, close)}
        >
          <PickItem id={NONE} label="Alle Meilensteine" icon={<FlagIcon />} />
          <ListBoxSeparator />
          {places.map((place) => {
            const here = milestones.filter((milestone) => placeOf(milestone) === place);
            return (
              <ListBoxSection key={place}>
                {places.length > 1 && here[0] && (
                  <ListBoxHeader className="truncate">{titleOf(here[0])}</ListBoxHeader>
                )}
                {here.map((milestone) => (
                  <PickItem
                    key={milestone.id}
                    id={milestone.id}
                    label={milestone.name}
                    title={milestone.name}
                    icon={<FlagIcon />}
                    trailing={
                      milestone.dueOn && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {dueLabel(milestone.dueOn)}
                        </span>
                      )
                    }
                  />
                ))}
              </ListBoxSection>
            );
          })}
          <ListBoxSeparator />
          <PickItem id={NO_MILESTONE} label="Ohne Meilenstein" icon={<FlagIcon />} />
        </PickList>
      )}
    </HeaderPopover>
  );
}

/**
 * Where „Aufgaben“ stands: the area open – in the overview the open tab's place – its project
 * open, the milestones there and the one filtered by. The list and the filter above it share it.
 */
export function useTodoPlace(area: CloudArea | null) {
  const ui = useCloud();
  const workspaceId = ui.workspace.id;
  const projects = useProjects(workspaceId, placeIdOf(area));
  const allMilestones = useMilestones(workspaceId, placeIdOf(area));
  const [projectParam, setProject] = useProjectParam();
  const [milestoneParam] = useMilestoneParam();
  // The overview's open tab (the page's title); in an area all are the area's.
  const { tabs, current } = useTodoScope();
  const areas = ui.home?.areas ?? [];
  const scope = area || current === ALL_SCOPE ? null : current;
  // The overview's „Alle“: every place at once.
  const everywhere = !area && !scope;
  // A tab's area: the workspace's own, an area – none for „Alle“ and „Meine“.
  const areaOfTab = (key: string | null) =>
    key === WORKSPACE_SCOPE
      ? (areas.find((each) => each.root) ?? null)
      : key && key !== OWN_SCOPE
        ? (areas.find((each) => each.id === key) ?? null)
        : null;
  // The tab's place: the area open – in the overview the tab's.
  const place = area ?? areaOfTab(scope);
  // On „Alle“ a place's „Standard“ picked (`?projekt=standard:<tab>`): one known, else none.
  const standardTab = everywhere ? standardTabOf(projectParam) : null;
  const standard =
    standardTab && (standardTab === OWN_SCOPE || areaOfTab(standardTab)) ? standardTab : null;
  // Projects: an area's, or one's own on „Meine“; on „Alle“ every place's (the user, 2026-12-21).
  const own = !area && scope === OWN_SCOPE;
  const projectPlace = !!place || own;
  const placeProjects = projectPlace
    ? (projects.data ?? []).filter((each) => each.areaId === placeIdOf(place))
    : everywhere
      ? (projects.data ?? [])
      : [];
  // The project open – the place's „Standard“ (on „Alle“ every project) unless one is picked;
  // in a place, „Alle Projekte“ its every one.
  const project = placeProjects.find((each) => each.id === projectParam) ?? null;
  const allProjects = projectPlace && projectParam === ALL_PROJECTS;
  const projectId = project?.id ?? null;
  // Where a new one goes: the tab's place – on „Alle“ the picked project's or „Standard“'s,
  // else one's own.
  const target =
    everywhere && project?.areaId
      ? (areas.find((each) => each.id === project.areaId) ?? null)
      : everywhere && standard
        ? areaOfTab(standard)
        : place;
  // A tab whose place is not known (yet): nothing of it – never one's own under its name.
  const lost = !!scope && scope !== OWN_SCOPE && !target;
  // The place's milestones, area and project (on „Alle“ every place's, or the picked project's).
  const milestones = lost
    ? []
    : (allMilestones.data ?? []).filter(
        (milestone) =>
          (everywhere && !project && !standard) ||
          (milestone.areaId === placeIdOf(target) &&
            (allProjects || milestone.projectId === projectId)),
      );
  // Filtered by one of them – or by none while there are some.
  const filter = {
    milestone: milestones.find((milestone) => milestone.id === milestoneParam) ?? null,
    without: milestoneParam === NO_MILESTONE && milestones.length > 0,
  };
  return {
    projects,
    setProject,
    tabs,
    areas,
    scope,
    everywhere,
    standard,
    target,
    own,
    projectPlace,
    placeProjects,
    project,
    projectId,
    allProjects,
    lost,
    milestones,
    filter,
  };
}

/** The overview's tabs (`ScopeTabs`) and the open one – as „Agenten“'s. */
export function useTodoScope() {
  const ui = useCloud();
  return scopeTabs(
    ui.home?.areas ?? [],
    useScope(),
    {
      own: 'Nur du siehst sie',
      workspace: 'Alle im Workspace sehen sie',
    },
    ui.workspace.name,
    ui.ownFiles.name,
  );
}

/** Linear's order of the groups: what is under way first, the finished last. */
const BY_STATUS = ['in_progress', 'todo', 'backlog', 'done', 'canceled'] as const;

/** The statuses one picks for another app's task (one per contract progress). */
const APP_TASK_STATUSES = ['todo', 'in_progress', 'done', 'canceled'] as const;

/** The other apps' groups the page's field leaves: an app that failed only while not searching. */
function appTasksSaying(data: AppTasks | undefined, query: string) {
  if (data?.reached !== 'yes') return [];
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  return data.sources.flatMap((source) => {
    const found =
      words.length === 0
        ? source.tasks
        : source.tasks.filter((task) => {
            const text = searchFold(
              `${task.title} ${task.description ?? ''} ${task.list?.name ?? ''}`,
            );
            return words.every((word) => text.includes(word));
          });
    if (source.error ? words.length > 0 : found.length === 0) return [];
    return [{ source, found }];
  });
}

/**
 * „Aufgaben“'s overview, under one's own: the tasks of the other apps of a cell that speak the task
 * contract, one group per app, as one sees them there. A title opens it in its app; its state is
 * changed here where the app lets it. An app that could not be read says so in its group.
 */
function AppTaskGroups({
  sources,
  reached,
}: {
  sources: ReturnType<typeof appTasksSaying>;
  reached: AppTasks['reached'] | undefined;
}) {
  const ui = useCloud();
  const change = useChangeAppTask();
  // The cell's gateway itself failed: one line for all of them (nobody signed in in a browser –
  // the desktop app – stays quiet: nothing to do about it there).
  if (reached === 'refused' || reached === 'unreachable')
    return <p className="px-2.5 text-sm text-muted-foreground">{APP_TASKS_SAID[reached]}</p>;
  return sources.map(({ source, found }) => {
    const open = found.filter((task) => isOpenTodo(PROGRESS_TO_TODO[task.progress]));
    const finished = found.filter((task) => !isOpenTodo(PROGRESS_TO_TODO[task.progress]));
    const rows = (each: readonly ContractTask[]) =>
      each.map((task) => (
        <AppTaskRow
          key={task.id}
          task={task}
          canChange={source.canChange}
          onProgress={(status) =>
            change.mutate(
              { app: source.app, id: task.id, progress: TODO_TO_PROGRESS[status] },
              { onError: (error) => ui.notify(error.message, 'danger') },
            )
          }
        />
      ));
    return (
      <Group
        key={source.app}
        lead={<DotsSixIcon className="size-3.5 shrink-0 text-muted-foreground" />}
        title={appTitle(source.app)}
        count={open.length}
      >
        {source.error ? (
          <li className="flex h-8 items-center px-2.5 text-sm text-muted-foreground">
            {appTaskSaid(source.app, source.error)}
          </li>
        ) : (
          rows(open)
        )}
        {finished.length > 0 && (
          <Group nested title="Erledigt" count={finished.length} folded>
            {rows(finished)}
          </Group>
        )}
      </Group>
    );
  });
}

function AppTaskRow({
  task,
  canChange,
  onProgress,
}: {
  task: ContractTask;
  canChange: boolean;
  onProgress: (status: (typeof APP_TASK_STATUSES)[number]) => void;
}) {
  const status = PROGRESS_TO_TODO[task.progress];
  const dueOn = task.due?.slice(0, 10) ?? null;
  const overdue = dueOn !== null && isOpenTodo(status) && dueOn < today();
  return (
    <li>
      {/* Led by words („#12“), not a mark: 10px in as the head's (`PLAIN_ROW_INSET`). */}
      <div className={cn(pageRowClass, PLAIN_ROW_INSET, 'flex gap-2')}>
        {/* Where one's own carry their number: the marks stand in one line. */}
        <span className="w-9 shrink-0" />
        <Picker
          label={`Status: ${TODO_STATUS_LABELS[status]}`}
          disabled={!canChange}
          className="relative z-10"
          trigger={<StatusMark status={status} />}
        >
          {(close) => (
            <PickList
              label="Status"
              picked={[status]}
              onPick={pickOne(close, status, (each) =>
                onProgress(each as (typeof APP_TASK_STATUSES)[number]),
              )}
            >
              {APP_TASK_STATUSES.map((each) => (
                <PickItem
                  key={each}
                  id={each}
                  label={TODO_STATUS_LABELS[each]}
                  icon={<StatusMark status={each} />}
                />
              ))}
            </PickList>
          )}
        </Picker>
        <a
          href={task.url}
          target="_blank"
          rel="noreferrer"
          className={cn(
            'min-w-0 truncate text-sm after:absolute after:inset-0',
            isOpenTodo(status)
              ? 'text-foreground'
              : 'text-muted-foreground line-through decoration-muted-foreground',
          )}
        >
          {task.title}
        </a>
        <ArrowSquareOutIcon className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
        {task.list && (
          <span className="ml-auto hidden max-w-40 shrink-0 truncate text-xs text-muted-foreground md:block">
            {task.list.name}
          </span>
        )}
        {dueOn && (
          <span
            className={cn(
              'shrink-0 text-xs tabular-nums',
              !task.list && 'ml-auto',
              overdue ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {dueLabel(dueOn)}
          </span>
        )}
      </div>
    </li>
  );
}

export function Group({
  lead,
  title,
  count,
  folded = false,
  nested = false,
  tiles = false,
  add,
  list,
  shut: shutGiven,
  onShut,
  children,
}: {
  lead?: ReactNode;
  title: string;
  count: number;
  folded?: boolean;
  /** Folded, kept by the list (what it hides is not picked): with `onShut`. */
  shut?: boolean;
  onShut?: (shut: boolean) => void;
  nested?: boolean;
  /** Its to-dos as tiles side by side; a group in it spans the whole row. */
  tiles?: boolean;
  /** Its „+“: a new one typed as its first row, put in with Enter. */
  add?: ((title: string) => void) | undefined;
  /** Its to-dos as a list of their own (a GridList), drawn with the group's look. */
  list?: ((className: string) => ReactNode) | undefined;
  /** Else its rows (`li`s). */
  children?: ReactNode;
}) {
  const [ownShut, setOwnShut] = useState(folded);
  const shut = shutGiven ?? ownShut;
  const setShut = (next: boolean) => (onShut ? onShut(next) : setOwnShut(next));
  const [typing, setTyping] = useState(false);
  const startTyping = () => {
    setShut(false);
    setTyping(true);
  };
  return (
    // Its rows 4px apart, as the side bar's – each level with one of the bar's.
    <section
      className={cn('flex flex-col', tiles ? 'gap-2' : 'gap-1', tiles && nested && 'col-span-full')}
    >
      {/* One row: a click on it folds the group, its „+“ inside it at its end (shadcn's
          collapsible, not a link – no underline). */}
      <Collapsible
        isExpanded={!shut}
        onExpandedChange={(open) => setShut(!open)}
        className={cn(pageRowClass, PLAIN_ROW_INSET, 'flex gap-2 has-data-focus-visible:bg-muted')}
      >
        {/* The arrow in the middle of the whole line, its „+“ counted – a click anywhere folds it. */}
        <span className="pointer-events-none absolute left-1/2 z-10 flex -translate-x-1/2">
          <CaretRightIcon
            className={cn('size-3 shrink-0', 'text-muted-foreground', !shut && 'rotate-90')}
          />
        </span>
        <CollapsibleTrigger
          className={cn(
            'flex h-full min-w-0 flex-1 items-center gap-2 text-left text-sm outline-none',
            nested ? 'text-muted-foreground' : 'font-medium text-foreground',
          )}
        >
          {/* Its mark 10px in from the page's edge, level with its rows' first sign (`pageRowClass`). */}
          {lead && <span className="flex shrink-0">{lead}</span>}
          <span className="truncate">{title}</span>
          <span className="font-mono text-muted-foreground tabular-nums">{count}</span>
        </CollapsibleTrigger>
        {add && (
          <Button
            aria-label={`Neue Aufgabe in „${title}“`}
            // 4px from the row's edges all round, as the Bereiche rows' buttons (the user, 2026-12-21).
            size="icon-xs"
            onPress={startTyping}
            variant="ghost"
            title={`Neue Aufgabe in „${title}“`}
            className="shrink-0"
          >
            <PlusIcon />
          </Button>
        )}
      </Collapsible>
      {!shut && typing && add && (
        <NewTodoRow
          placeholder={`Neue Aufgabe in „${title}“ …`}
          onAdd={add}
          onClose={() => setTyping(false)}
        />
      )}
      {/* Folded and unfolded: Aufklappen as everywhere (`Fold`, the user, 2026-12-21). */}
      <Fold open={!shut}>
        {list ? (
          list(tiles ? GRID : pageRowsClass)
        ) : (
          <ul className={tiles ? GRID : pageRowsClass}>{children}</ul>
        )}
      </Fold>
    </section>
  );
}

/** Where the page's field puts a new one: the open statuses, „Backlog“ unless another is picked. */
const QUICK_STATUSES = ['backlog', 'todo', 'in_progress'] as const;
type QuickStatus = (typeof QUICK_STATUSES)[number];

/** What the field over the list makes: its title, the rest of the words, its files. */
interface QuickTodo {
  title: string;
  description?: string;
  files: Attachment[];
}

/**
 * The field over the list, at the page's top, as wide as the page: a new to-do typed, Enter puts
 * it in where the page stands and stays for the next one (the first line its title, the rest its
 * description); its status picked at the field's start („Backlog“ first). Files, a video or a
 * voice message go onto it, never into its title. ⌘↵ (or the spark) has the workspace's quick
 * model write it – title and description – from the words and what was said in the recordings;
 * a recording or files sent alone too.
 */
function QuickAdd({
  focusOn,
  onAdd,
}: {
  /** Changed: the field takes the focus, ready to type („Neu › Neue Aufgabe“). */
  focusOn: string | null;
  /** Made, or `false` (refused, said): the words and files go back into the field. */
  onAdd: (todo: QuickTodo, status: QuickStatus) => Promise<boolean>;
}) {
  const ui = useCloud();
  const [status, setStatus] = useState<QuickStatus>('backlog');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOn) box.current?.querySelector('textarea')?.focus();
  }, [focusOn]);
  const attach = useAttachments({
    workspaceId: ui.workspace.id,
    keep: `todos:${ui.workspace.id}`,
    onError: (text) => ui.notify(text, 'danger'),
  });
  const write = useWriteTodo(ui.workspace.id);
  // How many the AI is writing right now: shown under the field till they stand in the list.
  const [writing, setWriting] = useState(0);
  const byAi = async (text: string, files: Attachment[]) => {
    const at = status;
    setWriting((now) => now + 1);
    try {
      const written = await write.mutateAsync({ text, attachments: files.map((one) => one.id) });
      return await onAdd({ ...written, files }, at);
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Fehler', 'danger');
      return false;
    } finally {
      setWriting((now) => now - 1);
    }
  };
  const plain = (text: string, files: Attachment[]) => {
    // A recording or files with no words: the AI names it.
    if (!text) return byAi(text, files);
    const [first = '', ...rest] = text.split('\n');
    const long = first.trim().length > MAX_TODO_TITLE;
    return onAdd(
      {
        title: long ? `${first.trim().slice(0, MAX_TODO_TITLE - 1)}…` : first.trim(),
        description: (long ? text : rest.join('\n')).trim() || undefined,
        files,
      },
      status,
    );
  };
  return (
    <div ref={box} className="flex w-full min-w-0 flex-col gap-1.5">
      <Composer
        conversationId={`todos:${ui.workspace.id}`}
        keepDraft={false}
        rich={false}
        variant="top"
        label="Neue Aufgabe"
        placeholder={`Neue Aufgabe in „${TODO_STATUS_LABELS[status]}“ …`}
        people={[]}
        attach={attach}
        maxLength={MAX_TODO_DESCRIPTION}
        focusOnOpen={false}
        memoWithWords
        onSend={plain}
        onAsk={byAi}
        askLabel="Von der KI als Aufgabe schreiben lassen"
        leading={
          <Picker
            label={`Neue Aufgaben in: ${TODO_STATUS_LABELS[status]}`}
            disabled={false}
            trigger={
              <>
                <StatusMark status={status} />
                <span className="text-muted-foreground">{TODO_STATUS_LABELS[status]}</span>
                <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </>
            }
            className="px-1.5"
          >
            {(close) => (
              <PickList
                label="Status neuer Aufgaben"
                picked={[status]}
                onPick={pickOne(close, status, (each) =>
                  setStatus(each as (typeof QUICK_STATUSES)[number]),
                )}
              >
                {QUICK_STATUSES.map((each) => (
                  <PickItem
                    key={each}
                    id={each}
                    label={TODO_STATUS_LABELS[each]}
                    icon={<StatusMark status={each} />}
                  />
                ))}
              </PickList>
            )}
          </Picker>
        }
      />
      {writing > 0 && (
        <p role="status" className="flex items-center gap-2 px-2.5 text-xs text-muted-foreground">
          <Spinner />
          Die KI schreibt die Aufgabe …
        </p>
      )}
    </div>
  );
}

/**
 * A new to-do typed where it goes, as its group's first row: Enter puts it in and stays for the
 * next one; Esc, or leaving it empty, closes it.
 */
export function NewTodoRow({
  placeholder,
  onAdd,
  onClose,
  lead,
}: {
  placeholder: string;
  onAdd: (title: string) => void;
  onClose: () => void;
  /** In front of the title instead of its plus: where it goes, picked before (`NewTodoFields`). */
  lead?: ReactNode;
}) {
  const [title, setTitle] = useState('');
  // Over its group's list, not in it: a field among the items would lose its keys to the list.
  return (
    <div>
      <InputGroup>
        <InputGroupAddon>{lead ?? <PlusIcon />}</InputGroupAddon>
        <InputGroupInput
          autoFocus
          value={title}
          maxLength={300}
          placeholder={placeholder}
          aria-label="Neue Aufgabe"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            const text = title.trim();
            if (!text) return;
            setTitle('');
            onAdd(text);
          }}
          onBlur={(event) => {
            // To one of its pickers in front: still writing it.
            if (
              event.currentTarget.closest('[data-slot=input-group]')?.contains(event.relatedTarget)
            )
              return;
            if (!title.trim()) onClose();
          }}
        />
      </InputGroup>
    </div>
  );
}

const dueFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const today = () => new Date().toLocaleDateString('sv-SE');
const dueLabel = (dueOn: string) => dueFormat.format(new Date(`${dueOn}T12:00:00`));

/**
 * What a row and a card share – an item of its group's list (GridList), picked as a file is: its
 * id for the box, its menu at a right click – on one of several picked their shared one.
 */
export function useTodoItem(todo: Todo, selection: CloudItems | undefined) {
  // A right click opens its menu at the pointer, as on an agent – where it has one.
  const { onContextMenu, ...contextMenu } = useContextMenuAt();
  const selected = selection?.selected.has(todo.id) ?? false;
  const alone = selected && selection?.selected.size === 1;
  const props = {
    id: todo.id,
    textValue: todo.title,
    [SELECT_ID]: todo.id,
    onContextMenu: (event: MouseEvent) => {
      if (selection && selected && selection.selected.size > 1) {
        event.preventDefault();
        return selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
      }
      if (todo.canEdit) onContextMenu(event);
    },
  };
  return { props, contextMenu, selected, alone };
}

function TodoRow({
  todo,
  open,
  showPlace = false,
  selection,
}: {
  todo: Todo;
  open: boolean;
  /** Outside its list: where it stands, an area's dot and name. */
  showPlace?: boolean;
  /** Picked with the others, as a file is – where the page picks. */
  selection?: CloudItems | undefined;
}) {
  const change = useChange(todo);
  const ui = useCloud();
  const area = showPlace ? ui.home?.areas.find((each) => each.id === todo.areaId) : undefined;
  const overdue = todo.dueOn !== null && isOpenTodo(todo.status) && todo.dueOn < today();
  const { props, contextMenu, selected, alone } = useTodoItem(todo, selection);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        // Led by its number, not a mark: 10px in as the head's words (`PLAIN_ROW_INSET`).
        PLAIN_ROW_INSET,
        'flex gap-2',
        open && 'bg-accent!',
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
    >
      <TodoActions todo={todo} {...contextMenu} />
      <div className="flex min-w-0 flex-1">
        <span className="flex max-w-full min-w-0 items-center gap-2">
          <span className="w-9 shrink-0 text-xs text-muted-foreground tabular-nums">
            #{todo.number}
          </span>
          <span {...itemControlProps} className="flex">
            <StatusPicker todo={todo} onChange={change} />
          </span>
          <span
            className={cn(
              'min-w-0 truncate text-left text-sm',
              isOpenTodo(todo.status)
                ? 'text-foreground'
                : 'text-muted-foreground line-through decoration-muted-foreground',
            )}
          >
            {todo.title}
          </span>
          <SubtaskProgress todo={todo} />
        </span>
      </div>
      {area && (
        <span className="flex max-w-40 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <AreaMark area={area} />
          <span className="truncate">
            {todo.project ? `${area.name} | ${todo.project.name}` : area.name}
          </span>
        </span>
      )}
      {/* What it carries beyond its title, named on hover. */}
      {todo.description && (
        <span title="Hat eine Beschreibung" className="flex">
          <TextAlignLeftIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </span>
      )}
      {todo.source && (
        <span title="Aus einer Mail" className="flex">
          <EnvelopeSimpleIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </span>
      )}
      {todo.milestone && (
        <span
          title={`Meilenstein: ${todo.milestone.name}`}
          className="hidden max-w-36 shrink-0 items-center gap-1 text-xs text-muted-foreground md:flex"
        >
          <FlagIcon className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{todo.milestone.name}</span>
        </span>
      )}
      {todo.dueOn && (
        <span
          className={cn(
            'shrink-0 text-xs tabular-nums',
            overdue ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {dueLabel(todo.dueOn)}
        </span>
      )}
      {/* None set: only on hover, so the right edge stays quiet. */}
      <span
        {...itemControlProps}
        className={cn(
          'flex shrink-0',
          todo.priority === 0 &&
            'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 group-data-focus-visible:opacity-100 has-[[aria-expanded=true]]:opacity-100',
        )}
      >
        <PriorityPicker todo={todo} onChange={change} />
      </span>
      <span {...itemControlProps} className="flex shrink-0">
        <SendAgentButton todo={todo} />
      </span>
      {/* The agent and the person, each its own mark; no agent given: only on hover. */}
      <span
        {...itemControlProps}
        className={cn(
          'flex shrink-0',
          !todo.assigneeAgent &&
            'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 group-data-focus-visible:opacity-100 has-[[aria-expanded=true]]:opacity-100',
        )}
      >
        <WhoPicker todo={todo} onChange={change} part="agent" />
      </span>
      <span {...itemControlProps} className="flex shrink-0">
        <WhoPicker todo={todo} onChange={change} part="person" />
      </span>
    </GridListItem>
  );
}

/**
 * A to-do as a tile, as an agent's (`AgentCard`): its state, number and when it is due on top,
 * its title and the start of its words under them. Picked alone, it opens beside the page.
 */
function TodoCard({
  todo,
  open,
  selection,
}: {
  todo: Todo;
  open: boolean;
  /** Picked with the others, as a file is – where the page picks. */
  selection?: CloudItems | undefined;
}) {
  const change = useChange(todo);
  const overdue = todo.dueOn !== null && isOpenTodo(todo.status) && todo.dueOn < today();
  const { props, contextMenu, selected, alone } = useTodoItem(todo, selection);
  return (
    <GridListItem
      {...props}
      className={cn(
        'group relative flex flex-col gap-2 rounded-xl bg-card p-4 text-card-foreground ring-1 ring-foreground/10',
        TILE_CARD_HEIGHT,
        // A picker open on it stands over the tiles after it.
        'has-[[aria-expanded=true]]:z-10',
        open && 'bg-accent!',
        // Picked: as an agent's card – one alone lit, several marked.
        selected && (alone ? highlightedCardClass : 'ring-2 ring-(--selection)'),
      )}
    >
      {selected && !alone && <SelectedMark />}
      <div className="relative z-10 flex items-center gap-1">
        <span {...itemControlProps} className="flex">
          <StatusPicker todo={todo} onChange={change} />
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">#{todo.number}</span>
        <span className="flex-1" />
        {todo.source && <EnvelopeSimpleIcon className="size-3.5 shrink-0 text-muted-foreground" />}
        {todo.dueOn && (
          <span
            className={cn(
              'shrink-0 px-1 text-xs tabular-nums',
              overdue ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {dueLabel(todo.dueOn)}
          </span>
        )}
        <span {...itemControlProps} className="flex items-center gap-1">
          <PriorityPicker todo={todo} onChange={change} />
          <SendAgentButton todo={todo} />
          <WhoPicker todo={todo} onChange={change} part="agent" />
          <WhoPicker todo={todo} onChange={change} part="person" />
        </span>
      </div>
      <span
        className={cn(
          'line-clamp-2 text-left text-sm font-medium',
          isOpenTodo(todo.status)
            ? 'text-foreground'
            : 'text-muted-foreground line-through decoration-muted-foreground',
        )}
      >
        {todo.title}
      </span>
      {todo.description && (
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {richPlainText(markdownToRich(todo.description))}
        </p>
      )}
      <TodoActions todo={todo} {...contextMenu} />
    </GridListItem>
  );
}

/** A change, at once (`useUpdateTodo`); refused, a toast says why and the list is back. */
export function useChange(todo: Todo | null) {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  return (change: TodoChange, files?: Attachment[]) =>
    todo &&
    update.mutate(
      { id: todo.id, change, files },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
}

/**
 * How pickers look in a to-do's panel: `chip` – a hairline round them (its state under the title);
 * `row` – a line across, its mark in front (its details); `card` – the agent docked at its foot,
 * its panel opening upwards. Elsewhere (`plain`) they sit small in a row of the list.
 */
type PickerLookKind = 'plain' | 'chip' | 'row' | 'card';
export const PickerLook = createContext<PickerLookKind>('plain');

/**
 * A property's choice in a small panel beside it (the kit's popover), closed on pick – Linear's
 * pickers. The choices are a `PickList`; a day to pick (`calendar`) the kit's calendar.
 */
export function Picker({
  label,
  trigger,
  disabled,
  wide = false,
  calendar = false,
  fluid = false,
  icon = false,
  className,
  children,
}: {
  label: string;
  /** Its trigger a mark alone (a row's status): shadcn's icon button, square in its column. */
  icon?: boolean;
  trigger: ReactNode;
  disabled: boolean;
  wide?: boolean;
  /** Narrows with its line, its words cut short („…“) – a long agent's name. */
  fluid?: boolean;
  /** A month to pick a day from: a dialog, wide enough for a week. */
  calendar?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const { open, close, wrapperRef, triggerProps, popoverProps } = usePopover({
    hasPopup: calendar ? 'dialog' : 'listbox',
  });
  const look = useContext(PickerLook);
  const across = look === 'row' || look === 'card';
  return (
    <div
      ref={wrapperRef}
      className={cn('relative flex', across ? 'w-full' : fluid ? 'min-w-0' : 'shrink-0')}
    >
      {look === 'card' ? (
        // The agent docked at the panel's foot: its face and two lines – shadcn's item as a button.
        <Item
          {...triggerProps}
          isDisabled={disabled}
          aria-label={label}
          title={label}
          className={className}
        >
          {trigger}
        </Item>
      ) : (
        <Button
          {...triggerProps}
          variant={look === 'chip' ? 'outline' : 'ghost'}
          size={look === 'row' ? 'lg' : icon ? 'icon-sm' : 'sm'}
          isDisabled={disabled}
          aria-label={label}
          title={label}
          className={cn(
            across && 'w-full min-w-0 shrink justify-start',
            // Narrows with its line, its words cut short.
            fluid && 'min-w-0 shrink',
            // What the value says: none yet, past its day.
            className,
          )}
        >
          {trigger}
        </Button>
      )}
      {open && (
        <Popover
          {...popoverProps}
          placement={look === 'card' ? 'top start' : 'bottom start'}
          offset={8}
          // A dialog (React Aria's popover), named as its button.
          aria-label={label}
          className={cn('overflow-y-auto', calendar ? 'w-72' : wide ? 'w-64' : 'w-52')}
        >
          {children(close)}
        </Popover>
      )}
    </div>
  );
}

/**
 * A picker's choices: the kit's ListBox (React Aria) – ↑ ↓ move, ↵ picks, typed letters jump,
 * the current one ticked and focused as it opens. A press closes the picker, on the current one
 * too (it stays) – `onPick` hears which and whether it was picked. `actions` are no choice but
 * something done („Neuer Agent“): never ticked, pressed they run.
 * With `filter`, a field over them (React Aria's Autocomplete): typed into, ↑ ↓ still move, ↵
 * takes the one moved to – none yet, `filter.onEnter` (the first).
 */
export function PickList({
  label,
  picked,
  multiple = false,
  actions,
  onPick,
  filter,
  empty,
  className,
  children,
}: {
  label: string;
  picked: readonly string[];
  /** Several may be picked („Wartet auf“): a press adds one or takes it away. */
  multiple?: boolean;
  /** By the id of their `PickItem`. */
  actions?: Readonly<Record<string, () => void>>;
  onPick: (id: string, wasPicked: boolean) => void;
  filter?: {
    value: string;
    onChange: (value: string) => void;
    label: string;
    placeholder: string;
    onEnter: () => void;
    onEscape: () => void;
  };
  /** Said where nothing is to pick (no hits). */
  empty?: string;
  className?: string;
  children: ReactNode;
}) {
  const list = (
    <ListBox
      aria-label={label}
      selectionMode={multiple ? 'multiple' : 'single'}
      selectedKeys={picked}
      // Esc closes the picker; it never empties the choice.
      escapeKeyBehavior="none"
      autoFocus={!filter}
      onSelectionChange={(keys) => {
        if (keys === 'all') return;
        const was = new Set(picked);
        const added = [...keys].map(String).find((key) => !was.has(key));
        const gone = picked.find((key) => !keys.has(key));
        const action = added === undefined ? undefined : actions?.[added];
        if (action) return action();
        const id = added ?? gone;
        if (id !== undefined) onPick(id, added === undefined);
      }}
      renderEmptyState={
        empty
          ? () => <p className="px-2 py-1.5 text-sm text-muted-foreground">{empty}</p>
          : undefined
      }
      className={cn('max-h-80', className)}
    >
      {children}
    </ListBox>
  );
  if (!filter) return list;
  return (
    <Autocomplete inputValue={filter.value} onInputChange={filter.onChange}>
      <TextField value={filter.value} aria-label={filter.label} onChange={filter.onChange}>
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            placeholder={filter.placeholder}
            onKeyDownCapture={(event) => {
              if (event.key === 'Escape') filter.onEscape();
            }}
            onKeyDown={(event) => {
              // Moved to one (↑ ↓): the Autocomplete took it already.
              if (event.key !== 'Enter' || event.defaultPrevented) return;
              event.preventDefault();
              filter.onEnter();
            }}
          />
        </InputGroup>
      </TextField>
      {list}
    </Autocomplete>
  );
}

/** One choice of a `PickList`: its mark, its name cut short („…“), what stands after it. */
export function PickItem({
  id,
  label,
  icon,
  trailing,
  title,
  children,
}: {
  id: string;
  /** What it is called – typed letters find it by this; shown unless `children` are. */
  label: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <ListBoxItem id={id} textValue={label}>
      {icon !== undefined && icon !== null && (
        <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      )}
      <span title={title} className="min-w-0 flex-1 truncate">
        {children ?? label}
      </span>
      {trailing}
    </ListBoxItem>
  );
}

/** The choice of none in a `PickList` („Kein Meilenstein“, „Standard“) – no id of a thing. */
const NONE = ':keiner';

/** A choice of one: the panel closes, the property changes only to another. */
const pickOne =
  (close: () => void, current: string, change: (id: string) => void) => (id: string) => {
    close();
    if (id !== current) change(id);
  };

export function StatusPicker({
  todo,
  onChange,
  labelled = false,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  labelled?: boolean;
}) {
  return (
    <Picker
      label={`Status: ${TODO_STATUS_LABELS[todo.status]}`}
      disabled={!todo.canEdit}
      icon={!labelled}
      trigger={
        <>
          <StatusMark status={todo.status} muted={todo.triage} />
          {labelled && <span>{TODO_STATUS_LABELS[todo.status]}</span>}
        </>
      }
    >
      {(close) => (
        <PickList
          label="Status"
          picked={[todo.status]}
          onPick={pickOne(close, todo.status, (status) =>
            onChange({ status: status as TodoStatus }),
          )}
        >
          {TODO_STATUSES.map((status) => (
            <PickItem
              key={status}
              id={status}
              label={TODO_STATUS_LABELS[status]}
              icon={<StatusMark status={status} />}
            />
          ))}
        </PickList>
      )}
    </Picker>
  );
}

function PriorityPicker({
  todo,
  onChange,
  labelled = false,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  labelled?: boolean;
}) {
  // None first, then urgent down to low.
  return (
    <Picker
      label={`Priorität: ${TODO_PRIORITY_LABELS[todo.priority]}`}
      disabled={!todo.canEdit}
      trigger={
        <>
          <PriorityMark priority={todo.priority} />
          {labelled && <span>{TODO_PRIORITY_LABELS[todo.priority]}</span>}
        </>
      }
    >
      {(close) => (
        <PickList
          label="Priorität"
          picked={[String(todo.priority)]}
          onPick={pickOne(close, String(todo.priority), (priority) =>
            onChange({ priority: Number(priority) as TodoPriority }),
          )}
        >
          {TODO_PRIORITIES.map((priority) => (
            <PickItem
              key={priority}
              id={String(priority)}
              label={TODO_PRIORITY_LABELS[priority]}
              icon={<PriorityMark priority={priority} />}
            />
          ))}
        </PickList>
      )}
    </Picker>
  );
}

/** Who may do it: oneself on one's own; on an area's, whoever sees the area. */
export function peopleFor(
  todo: Todo,
  people: readonly CloudPerson[],
  area: CloudArea | undefined,
  areas: readonly CloudArea[],
  me: string,
) {
  if (!todo.areaId) return people.filter((person) => person.id === me);
  const sees = area && areaPeople(areas, area);
  return sees ? people.filter(sees) : people;
}

/**
 * Which agent may be sent: on one's own, one's own private agent (others would read along in a
 * shared one's chat); on an area's, also one shared in that very area.
 */
const agentsFor = (todo: Todo, agents: readonly CloudAgentSummary[]) =>
  agents.filter((agent) =>
    agent.shared ? todo.areaId !== null && agent.areaId === todo.areaId : agent.mine,
  );

/**
 * Sends the agent given it on it (`useSendTodoAgent`) – given and sent are two steps, so who
 * does what can be planned first; refused (no AI, busy), a toast says why.
 */
function useSendAgent(todo: Todo) {
  const ui = useCloud();
  const send = useSendTodoAgent(ui.workspace.id);
  return () =>
    send.mutate(todo.id, {
      onSuccess: () =>
        ui.notify(`${todo.assigneeAgent?.title ?? 'Agent'} arbeitet an #${todo.number}`),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
}

/**
 * The agent given it, as the agents' list knows it: whether it works now, and whether one may
 * send it (`agentsFor`) and it is free to start.
 */
function useTodoAgent(todo: Todo) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const agent = todo.assigneeAgent
    ? agentsFor(todo, agents).find((each) => each.id === todo.assigneeAgent?.id)
    : undefined;
  const working = todo.assigneeAgent
    ? (agents.find((each) => each.id === todo.assigneeAgent?.id)?.running ?? false)
    : false;
  return { working, sendable: todo.canEdit && !!agent && !working };
}

/** „Losschicken“ beside the agent in a row or tile – only while the agent given it waits. */
function SendAgentButton({ todo }: { todo: Todo }) {
  const { sendable } = useTodoAgent(todo);
  const send = useSendAgent(todo);
  if (!sendable) return null;
  return (
    <Button
      aria-label={`${todo.assigneeAgent?.title ?? 'Agent'} losschicken`}
      size="icon-sm"
      onPress={send}
      variant="ghost"
      title={`${todo.assigneeAgent?.title ?? 'Agent'} losschicken`}
    >
      <PaperPlaneRightIcon />
    </Button>
  );
}

/** „Niemand“ among the people; the agent picker's actions – no agent's id. */
const NOBODY = ':niemand';
const NEW_AGENT = ':neuer-agent';
const NO_AGENT = ':kein-agent';
const SEND_AGENT = ':losschicken';

/**
 * The one doing it – a person, an agent given it, or both; the agent's face pulses while it
 * works. Picking an agent only gives it the to-do; „Losschicken“ starts it. `part`: only the
 * person or only the agent – a mark of its own in a row or tile, named in the to-do's panel
 * (a line for each).
 */
export function WhoPicker({
  todo,
  onChange,
  part,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  part: 'person' | 'agent';
}) {
  const showPerson = part !== 'agent';
  const showAgent = part !== 'person';
  const ui = useCloud();
  const people = useCloudPeople(ui.workspace.id).data ?? [];
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const { working, sendable: canSend } = useTodoAgent(todo);
  const send = useSendAgent(todo);
  const newAgent = useNewTodoAgent(ui.workspace.id);
  const makes = canCreateDecks(ui.workspace.role);
  const look = useContext(PickerLook);
  const label = [
    showPerson && todo.assignee ? todo.assignee.name : null,
    showAgent && todo.assigneeAgent
      ? `${todo.assigneeAgent.title}${working ? ' arbeitet daran' : ''}`
      : null,
  ]
    .filter(Boolean)
    .join(' | ');
  const candidates = peopleFor(todo, people, area, ui.home?.areas ?? [], ui.userId);
  const sendable = agentsFor(todo, agents);
  const agentLine = showAgent && (makes || sendable.length > 0);
  if (part === 'agent' && !agentLine && !todo.assigneeAgent) return null;
  const nobody = part === 'agent' ? 'Kein Agent' : 'Zuständig';
  // In a row or tile only its mark; in the panel its name beside it.
  const named = look !== 'plain';
  // Docked as a card: the agent's face larger, how it stands under its name.
  const card = look === 'card' && part === 'agent';
  const state = working
    ? 'Arbeitet daran'
    : todo.assigneeAgent
      ? canSend
        ? 'Wartet aufs Losschicken'
        : 'Zugeteilt'
      : 'Einen Agenten zuteilen';
  return (
    <Picker
      wide
      fluid={named}
      label={`${part === 'agent' ? 'Agent' : 'Zuständig'}: ${label || (part === 'agent' ? 'kein Agent' : 'niemand')}`}
      disabled={!todo.canEdit}
      className={!label && !card ? 'text-muted-foreground' : undefined}
      trigger={
        card ? (
          <>
            <ItemMedia>
              {todo.assigneeAgent ? (
                <AgentAvatar id={todo.assigneeAgent.id} size="default" />
              ) : (
                <span className="flex size-8 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
                  <SparkleIcon className="size-4 shrink-0" />
                </span>
              )}
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className={cn(!todo.assigneeAgent && 'text-muted-foreground')}>
                {todo.assigneeAgent?.title ?? nobody}
              </ItemTitle>
              <ItemDescription>{state}</ItemDescription>
            </ItemContent>
            {todo.canEdit && (
              <ItemActions>
                <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </ItemActions>
            )}
          </>
        ) : (
          <>
            <span className="flex shrink-0 items-center -space-x-1">
              {showAgent && todo.assigneeAgent && <AgentAvatar id={todo.assigneeAgent.id} />}
              {showPerson && todo.assignee && (
                <UserAvatar author={todo.assignee} size="sm" nativeTitle={false} />
              )}
              {!label && (
                <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
                  {part === 'agent' ? (
                    <RobotIcon className="size-3 shrink-0" />
                  ) : (
                    <UserIcon className="size-3 shrink-0" />
                  )}
                </span>
              )}
            </span>
            {named && <span className="truncate">{label || nobody}</span>}
          </>
        )
      }
    >
      {(close) =>
        part === 'person' ? (
          <PickList
            label="Zuständig"
            picked={[todo.assignee?.id ?? NOBODY]}
            onPick={pickOne(close, todo.assignee?.id ?? NOBODY, (id) =>
              onChange({ assigneeId: id === NOBODY ? null : id }),
            )}
          >
            <PickItem id={NOBODY} label="Niemand" icon={<UserMinusIcon />} />
            {candidates.map((person) => (
              <PickItem
                key={person.id}
                id={person.id}
                label={person.id === ui.userId ? `${person.name} (du)` : person.name}
                icon={<UserAvatar author={person} size="sm" nativeTitle={false} />}
              />
            ))}
          </PickList>
        ) : (
          <PickList
            label="Agent"
            picked={todo.assigneeAgent ? [todo.assigneeAgent.id] : []}
            actions={{
              [NEW_AGENT]: () => {
                close();
                newAgent.mutate(todo.id, {
                  onError: (error) => ui.notify(error.message, 'danger'),
                });
              },
              [NO_AGENT]: () => {
                close();
                onChange({ assigneeAgentId: null });
              },
              [SEND_AGENT]: () => {
                close();
                send();
              },
            }}
            onPick={pickOne(close, todo.assigneeAgent?.id ?? '', (id) =>
              onChange({ assigneeAgentId: id }),
            )}
          >
            {agentLine && makes && (
              <PickItem id={NEW_AGENT} label="Neuer Agent" trailing={<RobotIcon />} />
            )}
            {todo.assigneeAgent && <PickItem id={NO_AGENT} label="Kein Agent" icon={<XIcon />} />}
            {agentLine &&
              sendable.map((agent) => (
                <PickItem
                  key={agent.id}
                  id={agent.id}
                  label={agent.title}
                  icon={<AgentAvatar id={agent.id} />}
                />
              ))}
            {agentLine && canSend && (
              <>
                <ListBoxSeparator />
                <PickItem id={SEND_AGENT} label="Losschicken" icon={<PaperPlaneRightIcon />} />
              </>
            )}
          </PickList>
        )
      }
    </Picker>
  );
}

/** A date picked with the system's own calendar; „Kein Datum“ takes it back. */
function DuePicker({ todo, onChange }: { todo: Todo; onChange: (change: TodoChange) => void }) {
  const overdue = todo.dueOn !== null && isOpenTodo(todo.status) && todo.dueOn < today();
  return (
    <Picker
      calendar
      label={todo.dueOn ? `Fällig am ${dueLabel(todo.dueOn)}` : 'Fällig am'}
      disabled={!todo.canEdit}
      className={
        overdue ? 'text-destructive' : todo.dueOn ? 'text-foreground' : 'text-muted-foreground'
      }
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <ClockIcon className="size-4 shrink-0" />
          </span>
          {todo.dueOn ? dueLabel(todo.dueOn) : 'Fällig am'}
        </>
      }
    >
      {(close) => (
        <DueCalendar
          value={todo.dueOn}
          onPick={(dueOn) => {
            close();
            if (dueOn !== todo.dueOn) onChange({ dueOn });
          }}
        />
      )}
    </Picker>
  );
}

/** When work on it begins – its bar's start on the timeline. */
function StartPicker({ todo, onChange }: { todo: Todo; onChange: (change: TodoChange) => void }) {
  return (
    <Picker
      calendar
      label={todo.startOn ? `Beginn am ${dueLabel(todo.startOn)}` : 'Beginn'}
      disabled={!todo.canEdit}
      className={todo.startOn ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <CalendarBlankIcon className="size-4 shrink-0" />
          </span>
          {todo.startOn ? `Ab ${dueLabel(todo.startOn)}` : 'Beginn'}
        </>
      }
    >
      {(close) => (
        <DueCalendar
          value={todo.startOn}
          onPick={(startOn) => {
            close();
            if (startOn !== todo.startOn) onChange({ startOn });
          }}
        />
      )}
    </Picker>
  );
}

/**
 * The milestone it leads to: one of its place's, or a new one typed where it stands at the foot
 * of the choice – made and given at once.
 */
function MilestonePicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const here = (useMilestones(ui.workspace.id).data ?? []).filter(
    (milestone) =>
      milestone.areaId === todo.areaId && milestone.projectId === (todo.project?.id ?? null),
  );
  const create = useCreateMilestone(ui.workspace.id);
  const [name, setName] = useState('');
  return (
    <Picker
      wide
      label={todo.milestone ? `Meilenstein: ${todo.milestone.name}` : 'Meilenstein'}
      disabled={!todo.canEdit}
      className={todo.milestone ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <FlagIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">{todo.milestone?.name ?? 'Meilenstein'}</span>
          {todo.milestone?.dueOn && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {dueLabel(todo.milestone.dueOn)}
            </span>
          )}
        </>
      }
    >
      {(close) => (
        <>
          {(todo.milestone || here.length > 0) && (
            <>
              <PickList
                label="Meilenstein"
                picked={[todo.milestone?.id ?? NONE]}
                onPick={pickOne(close, todo.milestone?.id ?? NONE, (id) =>
                  onChange({ milestoneId: id === NONE ? null : id }),
                )}
              >
                {todo.milestone && <PickItem id={NONE} label="Kein Meilenstein" />}
                {here.map((milestone) => (
                  <PickItem
                    key={milestone.id}
                    id={milestone.id}
                    label={milestone.name}
                    icon={<FlagIcon />}
                    trailing={
                      milestone.dueOn && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {dueLabel(milestone.dueOn)}
                        </span>
                      )
                    }
                  />
                ))}
              </PickList>
              <Separator />
            </>
          )}
          <InputGroup>
            <InputGroupAddon>
              <PlusIcon />
            </InputGroupAddon>
            <InputGroupInput
              autoFocus={!todo.milestone && here.length === 0}
              value={name}
              maxLength={MAX_MILESTONE_NAME}
              placeholder="Neuer Meilenstein …"
              aria-label="Neuer Meilenstein"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                // Typed letters stay in the field; Esc closes the picker as anywhere in it.
                if (event.key !== 'Escape') event.stopPropagation();
                if (event.key !== 'Enter' || !name.trim()) return;
                const text = name.trim();
                setName('');
                close();
                create
                  .mutateAsync({
                    name: text,
                    areaId: todo.areaId,
                    projectId: todo.project?.id ?? null,
                  })
                  .then(
                    (made) => onChange({ milestoneId: made.id }),
                    (error: Error) => ui.notify(error.message, 'danger'),
                  );
              }}
            />
          </InputGroup>
        </>
      )}
    </Picker>
  );
}

/**
 * „Wartet auf“: the to-dos of its place it is to start after – picked one by one (a pick adds or
 * takes one away and closes, as every picker); those waiting on it already are not offered (a
 * loop never ends). Under it, which wait on it. The timeline marks red one that starts too early.
 */
function BlockedByPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const all = useTodos(ui.workspace.id).data ?? [];
  const [query, setQuery] = useState('');
  const here = all.filter(
    (each) =>
      each.areaId === todo.areaId && (each.project?.id ?? null) === (todo.project?.id ?? null),
  );
  const byId = new Map(here.map((each) => [each.id, each]));
  const blockers = todo.blockedBy
    .flatMap((id) => byId.get(id) ?? [])
    .sort((a, b) => a.number - b.number);
  const waiting = heldUpBy(here, todo.id);
  const waitingOn = here.filter((each) => each.blockedBy.includes(todo.id));
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  const offered = here
    .filter(
      (each) =>
        each.id !== todo.id &&
        !waiting.has(each.id) &&
        (todo.blockedBy.includes(each.id) || isOpenTodo(each.status)),
    )
    .filter((each) => {
      const hay = searchFold(`#${each.number} ${each.title}`);
      return words.every((word) => hay.includes(word));
    })
    .sort(
      (a, b) =>
        Number(todo.blockedBy.includes(b.id)) - Number(todo.blockedBy.includes(a.id)) ||
        a.number - b.number,
    );
  const names = blockers.map((each) => `#${each.number}`).join(', ');
  /** One more to wait on, or one less – the picker closes, as every picker. */
  const pick = (each: Todo, close: () => void) => {
    close();
    setQuery('');
    const picked = todo.blockedBy.includes(each.id);
    onChange({
      blockedBy: picked
        ? todo.blockedBy.filter((id) => id !== each.id)
        : [...todo.blockedBy, each.id],
    });
  };
  return (
    <>
      <Picker
        wide
        label={blockers.length ? `Wartet auf ${names}` : 'Wartet auf'}
        disabled={!todo.canEdit}
        className={blockers.length ? 'text-foreground' : 'text-muted-foreground'}
        trigger={
          <>
            <span className="flex size-5 shrink-0 items-center justify-center">
              <LinkSimpleIcon className="size-4 shrink-0" />
            </span>
            <span className="truncate">
              {blockers.length === 1
                ? `Wartet auf #${blockers[0]!.number} ${blockers[0]!.title}`
                : blockers.length
                  ? `Wartet auf ${names}`
                  : 'Wartet auf'}
            </span>
          </>
        }
      >
        {(close) => (
          <PickList
            label="Aufgaben"
            multiple
            picked={todo.blockedBy}
            onPick={(id) => {
              const each = here.find((one) => one.id === id);
              if (each) pick(each, close);
            }}
            empty={words.length ? 'Keine Treffer' : 'Keine andere offene Aufgabe hier'}
            filter={
              here.length > 9
                ? {
                    value: query,
                    onChange: setQuery,
                    label: 'Aufgabe suchen',
                    placeholder: 'Aufgabe suchen …',
                    onEnter: () => {
                      if (offered[0]) pick(offered[0], close);
                    },
                    onEscape: () => {
                      close();
                      setQuery('');
                    },
                  }
                : undefined
            }
          >
            {offered.map((each) => (
              <PickItem
                key={each.id}
                id={each.id}
                label={each.title}
                trailing={
                  <span className="text-xs text-muted-foreground tabular-nums">#{each.number}</span>
                }
              />
            ))}
          </PickList>
        )}
      </Picker>
      {waitingOn.length > 0 && (
        <p className="flex h-9 min-w-0 items-center gap-1.5 px-2.5 text-sm text-muted-foreground">
          <span className="flex size-5 shrink-0 items-center justify-center">
            <ArrowRightIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">
            {waitingOn.map((each) => `#${each.number}`).join(', ')}{' '}
            {waitingOn.length === 1 ? 'wartet' : 'warten'} darauf
          </span>
        </p>
      )}
    </>
  );
}

/**
 * A place's projects as tabs over its list: „Standard“ (its to-dos without a project) and those
 * made beside it, one open – „+“ at the pill's end makes a new one. A project's menu (a right
 * click, Shift+F10 or the menu key, a long press – as a row's) renames it (typed where it stands)
 * or deletes it.
 */
function ProjectTabs({
  own,
  projects,
  current,
  onPick,
  newIn,
}: {
  /** One's own (on „Meine“) – not an area's. */
  own: boolean;
  projects: readonly TodoProject[];
  current: TodoProject | null;
  onPick: (projectId: string | null) => void;
  /** Where a new one goes (an area's id, one's own `null`); none: none may be made here. */
  newIn?: string | null;
}) {
  const ui = useCloud();
  const rename = useUpdateProject(ui.workspace.id);
  const remove = useDeleteProject(ui.workspace.id);
  const menu = useRowMenu();
  // The project the menu is for: the segment it was opened on („Standard“ has none).
  const [menuFor, setMenuFor] = useState<TodoProject | null>(null);
  const [renaming, setRenaming] = useState<TodoProject | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<TodoProject | null>(null);
  // Esc drops what was typed – the blur that follows saves nothing.
  const dropped = useRef(false);
  const start = (project: TodoProject) => {
    dropped.current = false;
    setName(project.name);
    setRenaming(project);
  };
  // Kept on Enter and on leaving the field, as a milestone's name.
  const save = () => {
    const text = name.trim();
    const project = renaming;
    setRenaming(null);
    if (dropped.current || !text || !project || text === project.name) return;
    rename.mutate(
      { id: project.id, change: { name: text } },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  };
  /** The project of the segment an event came from – one that may be changed. */
  const projectAt = (target: EventTarget) => {
    const id =
      target instanceof Element
        ? target.closest<HTMLElement>('[data-segment]')?.dataset.segment
        : undefined;
    return projects.find((each) => each.id === id && each.canEdit) ?? null;
  };
  /** A row menu's handler, on the segment's project only – elsewhere the browser's own. */
  const onProject =
    <E extends SyntheticEvent>(handler: (event: E) => void) =>
    (event: E) => {
      const project = projectAt(event.target);
      setMenuFor(project);
      if (project) handler(event);
      else menu.close();
    };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {!renaming && (
        // The segments (shadcn's tabs) and „+“ beside them.
        <div
          className="flex max-w-full min-w-0 items-center gap-2"
          onContextMenu={onProject(menu.props.onContextMenu)}
          onKeyDown={(event) => {
            // Shift+F10 or the menu key: under the focused segment, as a right click there.
            if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
            event.preventDefault();
            const segment =
              event.target instanceof Element ? event.target.closest('[data-segment]') : null;
            const box = segment?.getBoundingClientRect();
            if (!segment || !box) return;
            segment.dispatchEvent(
              new MouseEvent('contextmenu', {
                bubbles: true,
                clientX: box.left + 12,
                clientY: box.bottom,
              }),
            );
          }}
          onPointerDown={onProject(menu.props.onPointerDown)}
          onPointerMove={menu.props.onPointerMove}
          onPointerUp={menu.props.onPointerUp}
          onPointerCancel={menu.props.onPointerCancel}
          onClickCapture={menu.props.onClickCapture}
        >
          <SegmentedControl
            label="Projekte"
            segments={[
              { value: '', label: DEFAULT_PROJECT_NAME },
              ...projects.map((each) => ({ value: each.id, label: each.name })),
            ]}
            value={current?.id ?? ''}
            onChange={(value) => onPick(value || null)}
            className={ROW_MENU_CLASS}
          />
          {newIn !== undefined && <NewProject areaId={newIn} onMade={onPick} />}
        </div>
      )}
      {menu.at && menuFor && (
        <ActionContextMenu
          label={`Aktionen für „${menuFor.name}“`}
          at={menu.at}
          onClose={menu.close}
          actions={[
            {
              label: 'Umbenennen',
              icon: <NotePencilIcon />,
              onSelect: () => start(menuFor),
            },
            {
              label: 'Löschen',
              icon: <TrashIcon />,
              tone: 'danger' as const,
              onSelect: () => setDeleting(menuFor),
            },
          ]}
        />
      )}
      {renaming && (
        <Input
          autoFocus
          value={name}
          maxLength={MAX_PROJECT_NAME}
          aria-label="Name des Projekts"
          onChange={(event) => setName(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              save();
              // Put in: the blur as the field goes keeps nothing more.
              dropped.current = true;
            }
            if (event.key === 'Escape') {
              event.stopPropagation();
              dropped.current = true;
              setRenaming(null);
            }
          }}
          className="w-56"
        />
      )}
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`„${deleting.name}“ löschen?`}
          description={`Seine Aufgaben und Meilensteine bleiben ${own ? 'bei dir' : 'im Bereich'}, unter „${DEFAULT_PROJECT_NAME}“.`}
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onConfirm={() => {
            const gone = deleting;
            setDeleting(null);
            if (gone.id === current?.id) onPick(null);
            remove.mutateAsync(gone.id).then(
              () => ui.notify(`„${gone.name}“ gelöscht`),
              (error: Error) => ui.notify(error.message, 'danger'),
            );
          }}
        />
      )}
    </div>
  );
}

/**
 * „Neues Projekt“: „+“ at the end of the projects' pill – typed where it stands, made on Enter
 * (Esc or leaving the field drops it, as a new milestone) and opened.
 */
function NewProject({
  areaId,
  onMade,
}: {
  areaId: string | null;
  onMade: (projectId: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  if (!typing)
    return (
      <Button
        aria-label="Neues Projekt"
        size="icon-sm"
        onPress={() => setTyping(true)}
        variant="ghost"
        title="Neues Projekt"
        className="shrink-0"
      >
        <PlusIcon />
      </Button>
    );
  return (
    <NewProjectField
      areaId={areaId}
      onMade={onMade}
      onDone={() => setTyping(false)}
      className="w-44 shrink-0"
    />
  );
}

/** „Neues Projekt“ typed where it stands: made on Enter and opened, Esc or leaving drops it. */
export function NewProjectField({
  areaId,
  onMade,
  onDone,
  className,
}: {
  areaId: string | null;
  onMade: (projectId: string) => void;
  onDone: () => void;
  className?: string;
}) {
  const ui = useCloud();
  const create = useCreateProject(ui.workspace.id);
  const [name, setName] = useState('');
  const stop = () => {
    onDone();
    setName('');
  };
  return (
    <Input
      autoFocus
      value={name}
      maxLength={MAX_PROJECT_NAME}
      placeholder="Neues Projekt …"
      aria-label="Neues Projekt"
      onChange={(event) => setName(event.target.value)}
      onBlur={stop}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          stop();
        }
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        const text = name.trim();
        stop();
        if (!text) return;
        create.mutateAsync({ name: text, areaId }).then(
          (made) => onMade(made.id),
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }}
      className={className}
    />
  );
}

/**
 * Its project in its place: „Standard“ or one of the area's – or a new one typed where it stands
 * at the foot of the choice, made and given at once (as a milestone).
 */
export function ProjectPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const projects = (useProjects(ui.workspace.id, todo.areaId).data ?? []).filter(
    (each) => each.areaId === todo.areaId,
  );
  const create = useCreateProject(ui.workspace.id);
  const [name, setName] = useState('');
  const label = todo.project?.name ?? DEFAULT_PROJECT_NAME;
  return (
    <Picker
      wide
      label={`Projekt: ${label}`}
      disabled={!todo.canEdit}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <LayoutIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">{label}</span>
        </>
      }
    >
      {(close) => (
        <>
          <PickList
            label="Projekt"
            picked={[todo.project?.id ?? NONE]}
            onPick={pickOne(close, todo.project?.id ?? NONE, (id) =>
              onChange({ projectId: id === NONE ? null : id }),
            )}
          >
            <PickItem id={NONE} label={DEFAULT_PROJECT_NAME} icon={<LayoutIcon />} />
            {projects.map((each) => (
              <PickItem key={each.id} id={each.id} label={each.name} icon={<LayoutIcon />} />
            ))}
          </PickList>
          <Separator />
          <InputGroup>
            <InputGroupAddon>
              <PlusIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={name}
              maxLength={MAX_PROJECT_NAME}
              placeholder="Neues Projekt …"
              aria-label="Neues Projekt"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                // Typed letters stay in the field; Esc closes the picker as anywhere in it.
                if (event.key !== 'Escape') event.stopPropagation();
                if (event.key !== 'Enter' || !name.trim()) return;
                const text = name.trim();
                setName('');
                close();
                create.mutateAsync({ name: text, areaId: todo.areaId }).then(
                  (made) => onChange({ projectId: made.id }),
                  (error: Error) => ui.notify(error.message, 'danger'),
                );
              }}
            />
          </InputGroup>
        </>
      )}
    </Picker>
  );
}

/** One's own to-dos stand under one's own picture, as „Mein Bereich“ are one's own. */
const MINE = 'Meine Aufgaben';
export function MeAvatar() {
  const me = useMe().data?.viewer.author;
  return me ? (
    <UserAvatar author={me} size="sm" nativeTitle={false} />
  ) : (
    <UserIcon className="size-3.5 shrink-0" />
  );
}

/**
 * Who wrote it – in the app, by MCP (the one whose access it came through) or by their agent: a
 * line of its fields like the others, not to be changed.
 */
function AuthorRow({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const author = todo.createdBy;
  const name = author ? (author.id === ui.userId ? 'Du' : author.name) : 'Unbekannt';
  return (
    <div
      title={`Autor: ${name}`}
      className="flex h-9 w-full min-w-0 items-center gap-1.5 px-2.5 text-sm text-muted-foreground"
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {author ? (
          <UserAvatar author={author} size="sm" nativeTitle={false} />
        ) : (
          <UserIcon className="size-4 shrink-0" />
        )}
      </span>
      <span className="shrink-0">Autor</span>
      <span className={cn('truncate', author && 'text-foreground')}>{name}</span>
    </div>
  );
}

/** Where it stands: one's own, or an area one may write in. */
export function PlacePicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const areas = (ui.home?.areas ?? []).filter(
    (area) => area.access === 'edit' || area.access === 'manage',
  );
  const here = ui.home?.areas.find((area) => area.id === todo.areaId);
  // Only the one who wrote one's own can move it; an area's, whoever may change it.
  return (
    <Picker
      wide
      label={`Ort: ${here ? here.name : MINE}`}
      disabled={!todo.canEdit}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            {here ? <AreaMark area={here} /> : <MeAvatar />}
          </span>
          <span className="truncate">{here ? here.name : MINE}</span>
        </>
      }
    >
      {(close) => (
        <PickList
          label="Ort"
          picked={[todo.areaId ?? NONE]}
          onPick={pickOne(close, todo.areaId ?? NONE, (id) =>
            onChange({ areaId: id === NONE ? null : id }),
          )}
        >
          <PickItem id={NONE} label={MINE} icon={<MeAvatar />} />
          {areas.map((area) => (
            <PickItem
              key={area.id}
              id={area.id}
              label={area.name}
              icon={<AreaMark area={area} />}
            />
          ))}
        </PickList>
      )}
    </Picker>
  );
}

/**
 * In the panel's head beside ⋯: on to the to-dos' page and to the chat with whoever works on it
 * – the agent given it, the person (not oneself). The panel stays open where one lands
 * (`?aufgabe=` goes along); a way to where one already is is not offered.
 */
/** A face as an icon button: 32px square, the picture its icon. */
function TodoJumps({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sender = useSenderOrNull();
  const openDirect = useOpenSenderDirect(ui.workspace.id);
  const go = (path: string) =>
    void navigate({
      pathname: path,
      search: `?${CLOUD_TODO_PARAM}=${encodeURIComponent(todo.id)}`,
    });
  const todosPaths = [
    routes.cloudTodos(ui.workspace.id),
    todo.areaId ? routes.cloudAreaTodos(ui.workspace.id, todo.areaId) : null,
  ];
  const agent = todo.assigneeAgent;
  const agentPath = agent ? routes.cloudAgent(ui.workspace.id, agent.id) : null;
  const person = sender && todo.assignee && todo.assignee.id !== ui.userId ? todo.assignee : null;
  const direct = person && sender?.home?.direct.find((each) => each.person?.id === person.id);
  const directPath = direct && sender ? sender.pathOf(direct) : null;
  const chatWithPerson = () => {
    if (!person || !sender || openDirect.isPending) return;
    if (directPath) return go(directPath);
    openDirect.mutate(person.id, {
      onSuccess: (channel) => go(sender.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
  return (
    <>
      {!todosPaths.includes(pathname) && (
        <Button
          aria-label="Zu den Aufgaben"
          size="icon"
          onPress={() => go(routes.cloudTodos(ui.workspace.id))}
          variant="ghost"
          title="Zu den Aufgaben"
        >
          <ListChecksIcon />
        </Button>
      )}
      {agent && agentPath && !pathname.startsWith(agentPath) && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Chat mit ${agent.title}`}
          title={`Chat mit ${agent.title}`}
          onPress={() => go(agentPath)}
        >
          <AgentAvatar id={agent.id} />
        </Button>
      )}
      {person && pathname !== directPath && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Chat mit ${person.name}`}
          title={`Chat mit ${person.name}`}
          onPress={chatWithPerson}
        >
          <UserAvatar author={person} size="sm" nativeTitle={false} />
        </Button>
      )}
    </>
  );
}

/**
 * In the side panel: its title with how it stands (status, priority) and its words; who does it,
 * when and where as lines under them; the agent docked at its foot with „Losschicken“, who made
 * it last.
 */
function TodoDetail({
  todo,
  onChange,
  onClose,
}: {
  todo: Todo;
  onChange: (change: TodoChange, files?: Attachment[]) => void;
  onClose: () => void;
}) {
  const ui = useCloud();
  const { sendable: canSend } = useTodoAgent(todo);
  const send = useSendAgent(todo);
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  // A line for the agent where one may give it one, or one is given it.
  const agentShown =
    !!todo.assigneeAgent ||
    (todo.canEdit && (canCreateDecks(ui.workspace.role) || agentsFor(todo, agents).length > 0));
  const [title, setTitle] = useState(todo.title);
  const [words, setWords] = useState(todo.description);
  // Changed elsewhere (live, an agent): the fields follow.
  const [seen, setSeen] = useState(todo);
  if (seen !== todo) {
    setSeen(todo);
    if (seen.title !== todo.title) setTitle(todo.title);
    if (seen.description !== todo.description) setWords(todo.description);
  }
  const saveTitle = () => {
    const text = title.trim();
    if (!text) setTitle(todo.title);
    else if (text !== todo.title) onChange({ title: text });
  };
  const saveWords = () => {
    if (words !== todo.description) onChange({ description: words });
  };
  // Files pasted into its words or picked with the clip: up, they are on it at once.
  const [deletingFile, setDeletingFile] = useState<Attachment | null>(null);
  const attach = useAttachments({
    workspaceId: todo.canEdit ? ui.workspace.id : null,
    onError: (message) => ui.notify(message, 'danger'),
  });
  const setFiles = (files: Attachment[]) =>
    onChange({ attachments: files.map((one) => one.id) }, files);
  const upCount = attach.busy ? 0 : attach.ready.length;
  useEffect(() => {
    if (upCount === 0) return;
    const files = [...(todo.attachments ?? []), ...attach.ready];
    attach.clear();
    setFiles(files);
    // Only once all are up; `todo` is the one shown now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upCount]);
  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b border-border py-2.5 pr-2.5 pl-5">
        <span className="flex-1 text-sm text-muted-foreground tabular-nums">#{todo.number}</span>
        <TodoJumps todo={todo} />
        <TodoActions todo={todo} button />
        <Button
          aria-label="Aufgabe schließen (Esc)"
          size="icon"
          onPress={onClose}
          variant="ghost"
          title="Aufgabe schließen (Esc)"
        >
          <XIcon />
        </Button>
      </header>
      {/* Scrolls as a whole: nothing in it shrinks (a field would, to nothing, once it is long). */}
      <div
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 *:shrink-0"
        onKeyDown={(event) => {
          // Esc in a field keeps what was typed (its blur saves) and closes the panel.
          if (event.key === 'Escape' && isTextTarget(event.target)) {
            event.stopPropagation();
            (event.target as HTMLElement).blur();
            onClose();
          }
        }}
      >
        {/* A long title wraps, as Linear's; it stays one line of words – Enter puts it in. */}
        <Textarea
          rows={1}
          value={title}
          readOnly={!todo.canEdit}
          onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
          onBlur={saveTitle}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          maxLength={300}
          aria-label="Titel"
        />
        {/* New from outside: taken in or declined first. */}
        <TodoTriage todo={todo} onChange={onChange} />
        {/* How it stands, right with its title. */}
        <PickerLook value="chip">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPicker todo={todo} onChange={onChange} labelled />
            <PriorityPicker todo={todo} onChange={onChange} labelled />
          </div>
        </PickerLook>
        <WebTextarea
          value={words}
          readOnly={!todo.canEdit}
          onChange={(event) => setWords(event.target.value)}
          onBlur={saveWords}
          onPaste={attach.onPaste}
          placeholder={todo.canEdit ? 'Beschreibung hinzufügen …' : 'Keine Beschreibung'}
          aria-label="Beschreibung"
          // Markdown (agents write it so) shown formatted; a click shows it as written to type in.
          shown={(text) => (
            <RichText rich={markdownToRich(text)} className="flex flex-col gap-2 [&_li+li]:mt-1" />
          )}
        />
        {(todo.attachments?.length || attach.items.length > 0 || attach.enabled) && (
          <div className="flex flex-col gap-1.5">
            <SentAttachments
              attachments={todo.attachments}
              onDelete={todo.canEdit ? setDeletingFile : undefined}
            />
            <AttachmentChips files={attach} />
            {attach.enabled && (
              <div className="flex">
                <AttachButton files={attach} />
              </div>
            )}
          </div>
        )}
        {deletingFile && (
          <ConfirmDialog
            title={`„${deletingFile.name}“ löschen?`}
            description="Die Datei geht von der Aufgabe und wird gelöscht."
            confirmLabel="Löschen"
            onClose={() => setDeletingFile(null)}
            onConfirm={() => {
              const gone = deletingFile;
              setDeletingFile(null);
              setFiles((todo.attachments ?? []).filter((one) => one.id !== gone.id));
              ui.notify(`„${gone.name}“ gelöscht`);
            }}
          />
        )}
        {/* Its sub-tasks (or the one it is a sub-task of), as Linear's under the words. */}
        <TodoSubtasks todo={todo} />
        {/* Who else does it, when, where: lines across, each with its mark in front. */}
        <PickerLook value="row">
          <div className="border-t border-border pt-3">
            {/* Each line a ghost button (size lg, px-2.5): its mark level with the words above. */}
            <div className="-mx-2.5 flex flex-col">
              <WhoPicker todo={todo} onChange={onChange} part="person" />
              <StartPicker todo={todo} onChange={onChange} />
              <DuePicker todo={todo} onChange={onChange} />
              <MilestonePicker todo={todo} onChange={onChange} />
              <BlockedByPicker todo={todo} onChange={onChange} />
              <PlacePicker todo={todo} onChange={onChange} />
              <ProjectPicker todo={todo} onChange={onChange} />
              <AuthorRow todo={todo} />
            </div>
          </div>
        </PickerLook>
        {/* What changed and what was said, the field to say something under it. */}
        <TodoThread todo={todo} />
        {/* At its foot, whatever the words' length: the agent that works on it, who made it. */}
        <div className="mt-auto flex flex-col gap-3 pt-6">
          {agentShown && (
            <Card size="sm" role="region" aria-label="Agent">
              <CardContent className="flex flex-col gap-(--card-spacing)">
                <PickerLook value="card">
                  <WhoPicker todo={todo} onChange={onChange} part="agent" />
                </PickerLook>
                {canSend && (
                  <Button onPress={send} size="lg" className="w-full">
                    <PaperPlaneRightIcon data-icon="inline-start" />
                    Losschicken
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          <p className="flex flex-wrap items-center gap-x-3 border-t border-border pt-3 text-xs text-muted-foreground">
            <span>
              {/* Who wrote it stands in its fields („Autor“); an agent that did it for them here. */}
              {todo.agent ? `Angelegt von ${todo.agent.title}` : 'Angelegt'} am{' '}
              {new Date(todo.createdAt).toLocaleDateString('de-DE')}
            </span>
            {todo.source?.kind === 'mail' && (
              <Link
                to={`${routes.cloudMail(ui.workspace.id)}/${todo.source.threadId}`}
                className="flex items-center gap-1"
              >
                <EnvelopeSimpleIcon className="size-3 shrink-0" />
                Aus einer Mail
              </Link>
            )}
            {todo.source?.url && (
              <a
                href={todo.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-center gap-1"
              >
                <ArrowSquareOutIcon className="size-3 shrink-0" />
                {todo.source.label ?? 'Öffnen'}
              </a>
            )}
          </p>
        </div>
      </div>
    </>
  );
}
