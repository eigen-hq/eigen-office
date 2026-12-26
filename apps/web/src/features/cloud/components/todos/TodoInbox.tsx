import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  isOpenTodo,
  TODO_STATUS_LABELS,
  waitsFor,
  type CloudArea,
  type Todo,
  type TodoChange,
  type TodoProject,
  type TodoStatus,
} from '@slider/shared';
import {
  CaretDownIcon,
  CheckIcon,
  ChartBarHorizontalIcon,
  FunnelIcon,
  HouseIcon,
  KanbanIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListPlusIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  RobotIcon,
  TicketIcon,
  TrashIcon,
  UserIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { Button as ButtonPrimitive, useDragAndDrop, type DropItem } from 'react-aria-components';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { HeadButton } from '@/components/head-button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { SegmentedControl } from '@/components/segmented-control';
import { TITLE_TRIGGER } from '@/components/title-choice';
import { PageAction } from '@/components/page-action';
import { MovingGridListItem, useCameIn } from '@/components/motion';
import { Button } from '@/components/ui/button';
import {
  GridList,
  GridListDropBox,
  GridListItem,
  itemControlProps,
} from '@/components/ui/grid-list';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { Spinner } from '@/components/ui/spinner';
import { SwipeRow } from '@/components/ui/swipe-row';
import { Toggle } from '@/components/ui/toggle';
import { Item, ItemFooter, ItemHeader, ItemTitle } from '@/components/ui/item';
import { Empty as UiEmpty } from '@/components/ui/empty';
import { UserAvatar } from '@/components/user-avatar';
import {
  useCloudPeople,
  useCreateTodo,
  useDeleteProject,
  useProjects,
  useTodos,
  useUpdateTodo,
} from '@/lib/api';
import { askAt } from '@/lib/asked-at';
import { useBarMenu, useInBar } from '@/lib/path-end';
import { useViewChoice } from '@/lib/view-choice';
import {
  pageRowClass,
  ROW_BUTTONS,
  rowDotsClass,
  rowHeightClass,
  rowMarkClass,
} from '@/lib/page-row';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useColumnSearch } from '@/hooks/use-column-search';
import { useMediaQuery } from '@/hooks/use-media-query';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { dateTimeOf } from '@/features/chat';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { useCloud } from '../../hooks/useCloud';
import { placeIdOf } from '../../lib/areas';
import { ALL_SCOPE, OWN_SCOPE, useAssignedOnly, WORKSPACE_SCOPE } from '../../lib/scopes';
import { AreaMark } from '../AreaMark';
import { PlaceMark, PlaceTitle } from '../PlaceTitle';
import type { CloudItems } from '../FileBrowser';
import { LIST_AT_FOOT, LIST_FOOT_ROOM, usePagePicks } from '../CloudPage';
import { Empty } from '../Empty';
import { useContextMenuAt } from '../../hooks/useContextMenuAt';
import { loadOverviewPage, overviewPage } from './overview-page';
import { TodoActions, useTodoPicks } from './TodoActions';
import { useTodoTriage } from './useTodoTriage';
import { StatusMark } from './TodoMarks';
import { TodoTimeline } from './TodoTimeline';
import { SubtaskFold, SubtaskProgress, subtasksOf, useOpenSubtasks } from './TodoSubtasks';
import {
  Group,
  MeAvatar,
  NewProjectField,
  NewTodoRow,
  PickerLook,
  PlacePicker,
  ProjectNameField,
  ProjectPicker,
  StatusPicker,
  todosSaying,
  useChange,
  useShownTodo,
  useTodoItem,
  useTodoPlace,
  useTodoScope,
  WhoPicker,
  type TodosArrival,
} from './TodoList';

/**
 * „Aufgaben“ laid out as Post (the user, 2026-12-21): in the row under the title the views as
 * tabs – „Liste“, „Board“, „Zeitleiste“, a project's „Übersicht“ before them –, on its right the search, „Mir zugeteilt“, the filter (the
 * „Eingang“ and the statuses shown) and „Neue Aufgabe“. The list under it by status, its column names standing
 * still; the board a column per status, dragged between them. Opening one comes later.
 */

/** The views as tabs (the user, 2026-12-21): what is shown, not which part of it. */
const VIEWS = ['overview', 'list', 'board', 'timeline'] as const;
type TodoView = (typeof VIEWS)[number];
const VIEW_SEGMENTS = [
  // Only with a project picked: its page (`ProjectOverview`).
  { value: 'overview', label: 'Übersicht', icon: HouseIcon },
  { value: 'list', label: 'Liste', icon: ListBulletsIcon },
  { value: 'board', label: 'Board', icon: KanbanIcon },
  { value: 'timeline', label: 'Zeitleiste', icon: ChartBarHorizontalIcon },
] as const;

/** The statuses as they follow each other – the board's columns, the filter's choices. */
const FLOW = ['backlog', 'todo', 'in_progress', 'done', 'canceled'] as const;
/** The list's groups: what is under way first, the finished last. */
const LIST_ORDER = ['in_progress', 'todo', 'backlog', 'done', 'canceled'] as const;

/** The list's columns one can search in, by their head (as Post's, `ColumnLabel`): empty, none. */
const NO_TODO_COLUMNS = { number: '', title: '', text: '', place: '', project: '', who: '' };

/** What a to-do says in a column searched in. */
function todoColumnText(
  todo: Todo,
  name: keyof typeof NO_TODO_COLUMNS,
  placeName: (todo: Todo) => string,
): string {
  if (name === 'number') return `#${todo.number}`;
  if (name === 'title') return todo.title;
  if (name === 'text') return todo.description;
  if (name === 'place') return placeName(todo);
  if (name === 'project') return todo.project?.name ?? '';
  return todo.assignee?.name ?? todo.assigneeAgent?.title ?? '';
}
/** Shown until the filter says otherwise: the open ones. */
const OPEN: readonly TodoStatus[] = FLOW.filter((status) => isOpenTodo(status));
/** Where „Neue Aufgabe“ puts one. */
const FIRST: TodoStatus = 'todo';
const STATUS_PARAM = 'status';
/** The „Eingang“ hidden by the filter: `eingang=aus` (shown unless said). */
const TRIAGE_PARAM = 'eingang';

/** The date and the row's menu, as Post's (`MailInbox`): „17. Dez 26 08:25“. */
// Narrow, only its menu stays.
const DATE_COLUMN = 'w-40 shrink-0 @max-lg:w-8';
// Narrow (a to-do open beside it), the title keeps its room: the words, then where and who go.
const COLUMNS = {
  number: 'w-10 shrink-0',
  title: 'w-80 min-w-0 overflow-hidden @max-5xl:flex-1',
  text: 'min-w-0 flex-1 overflow-hidden @max-5xl:hidden',
  place: 'w-36 min-w-0 overflow-hidden @max-2xl:hidden',
  project: 'w-36 min-w-0 overflow-hidden @max-4xl:hidden',
  who: 'w-36 min-w-0 overflow-hidden @max-3xl:hidden',
  due: 'w-16 shrink-0 @max-lg:hidden',
};

const dueFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const today = () => new Date().toLocaleDateString('sv-SE');

/**
 * What the page's head row and its view share: the view, the statuses shown, the search, a new
 * one being typed.
 */
export function useTodoInbox(area: CloudArea | null = null) {
  const [chosen, setView] = useViewChoice<TodoView>('slider.cloud.todos-tabs', VIEWS, 'list');
  const { project, projectComes } = useTodoPlace(area);
  // „Übersicht“ is a project's: without one the list, back on it with the next project picked.
  const view = chosen === 'overview' && !project && !projectComes ? 'list' : chosen;
  // To or from „Übersicht“ the row of views is a new one: picked by the keys, it keeps the focus.
  const viewsRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const picked = useRef<TodoView | null>(null);
  const pickView = (next: TodoView) => {
    picked.current = next;
    const show = () => {
      // Another one picked while „Übersicht“ was still fetched.
      if (picked.current !== next) return;
      refocus.current = next !== view && !!viewsRef.current?.contains(document.activeElement);
      setView(next);
    };
    // Not fetched (no connection): shown all the same, the page says so.
    if (next === 'overview' && !overviewPage.current) void loadOverviewPage().then(show, show);
    else show();
  };
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    // A frame later: React Aria puts a new row's tabs in only after its first render.
    const frame = requestAnimationFrame(() => {
      const row = viewsRef.current;
      if (row?.contains(document.activeElement)) return;
      row?.querySelector<HTMLElement>('[data-selected]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [view]);
  const [params, setParams] = useSearchParams();
  const said = params.get(STATUS_PARAM);
  const statuses: readonly TodoStatus[] =
    said === null ? OPEN : FLOW.filter((status) => said.split(',').includes(status));
  // The „Eingang“ in the filter beside the statuses (the user, 2026-12-21): its column shown or not.
  const triage = params.get(TRIAGE_PARAM) === null;
  const setStatuses = (next: readonly TodoStatus[], nextTriage = triage) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        const same = next.length === OPEN.length && OPEN.every((status) => next.includes(status));
        if (same) after.delete(STATUS_PARAM);
        else after.set(STATUS_PARAM, FLOW.filter((status) => next.includes(status)).join(','));
        if (nextTriage) after.delete(TRIAGE_PARAM);
        else after.set(TRIAGE_PARAM, 'aus');
        return after;
      },
      { replace: true },
    );
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  // „Neu › Neue Aufgabe“ comes here with `newTodo`: the row to type it in opens – once.
  const location = useLocation();
  const navigate = useNavigate();
  const arrival = (location.state as TodosArrival | null)?.newTodo ? location.key : null;
  const [arrived, setArrived] = useState<string | null>(null);
  if (arrival && arrival !== arrived) {
    setArrived(arrival);
    setAdding(true);
  }
  useEffect(() => {
    if (!arrival) return;
    // Typed in over the to-dos, not over the project's page.
    if (chosen === 'overview') setView('list');
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [arrival]);
  // A new one is „Zu tun“: filtered away, „Zu tun“ is shown again, else it would leave as made.
  const add = () => {
    if (!statuses.includes(FIRST)) setStatuses([...statuses, FIRST]);
    setQuery('');
    setAdding(true);
  };
  return {
    view,
    /** Where it stands among the views' tabs (`TabSlide`). */
    viewAt: VIEWS.indexOf(view),
    pickView,
    viewsRef,
    project,
    statuses,
    triage,
    setStatuses,
    query,
    setQuery,
    adding,
    setAdding,
    add,
  };
}
export type TodoInboxState = ReturnType<typeof useTodoInbox>;

/**
 * The to-dos of the open tab (the title's): one's own and the areas', „Mir zugeteilt“ on. `area`:
 * on that area's own page, the place is fixed – its to-dos alone.
 */
function usePlaced(area: CloudArea | null) {
  const ui = useCloud();
  const todos = useTodos(ui.workspace.id, null);
  const { everywhere, target, lost, projectPlace, projectId, allProjects, milestones } =
    useTodoPlace(area);
  const [assignedOnly] = useAssignedOnly();
  const all = todos.data;
  const placed = !all
    ? undefined
    : everywhere
      ? // „Alle“: every one – or the picked project's.
        projectId
        ? all.filter((todo) => todo.project?.id === projectId)
        : all
      : lost
        ? []
        : all.filter(
            (todo) =>
              todo.areaId === placeIdOf(target) &&
              (!projectPlace || allProjects || (todo.project?.id ?? null) === projectId),
          );
  const shown = assignedOnly ? placed?.filter((todo) => todo.assignee?.id === ui.userId) : placed;
  const canAdd = !lost && (!target || target.access === 'edit' || target.access === 'manage');
  return { todos: shown, target, assignedOnly, projectId, milestones, everywhere, canAdd };
}

/**
 * The title (the user, 2026-12-21): only the place open – a click lists the others –, beside it
 * its project, a click lists the place's projects, „Neues Projekt“ on top (typed where it stands),
 * at the foot „Umbenennen“ and „Löschen“ for the one open (2026-12-22).
 * On an area's own page (`area`) the place is its name alone, only the project is picked (the
 * user, 2026-12-22).
 */
export function TodoTitle({ area = null }: { area?: CloudArea | null }) {
  const ui = useCloud();
  const { tabs, current } = useTodoScope();
  const { everywhere, projectPlace, placeProjects, project, setProject, target, own, lost } =
    useTodoPlace(area);
  // The projects to pick: the place's – on „Alle“ every place's, its avatar beside, by name
  // whatever the place (the same name: in the tabs' order; the user, 2026-12-21). No „Standard“:
  // a place starts without a project.
  const rootId = ui.home?.areas.find((each) => each.root)?.id;
  const projectRows = everywhere
    ? tabs
        .filter((each) => each.key !== ALL_SCOPE)
        .flatMap(({ key }) => {
          const placeId = key === OWN_SCOPE ? null : key === WORKSPACE_SCOPE ? rootId : key;
          return placeProjects
            .filter((each) => each.areaId === placeId)
            .map((each) => ({ id: each.id, name: each.name, place: key }));
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    : placeProjects.map((each) => ({ id: each.id, name: each.name, place: null }));
  const picked = project?.id ?? '';
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const remove = useDeleteProject(ui.workspace.id);
  const [deleting, setDeleting] = useState<TodoProject | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // A new project needs its place: not on „Alle“.
  const canMake =
    !everywhere && !lost && (own || target?.access === 'edit' || target?.access === 'manage');
  // None picked: every to-do of the place (on „Alle“ of every place), in a project or none.
  const projectName = project?.name ?? 'Alle Projekte';
  // On „Alle“ the picked one's place, its avatar before its name (the user, 2026-12-21).
  const pickedPlace = everywhere && project ? (project.areaId ?? OWN_SCOPE) : null;
  const NEW = ':neu';
  return (
    <span className="flex min-w-0 items-baseline gap-5">
      {area ? (
        <span className="truncate">{area.name}</span>
      ) : (
        <PlaceTitle tabs={tabs} current={current} />
      )}
      {(projectPlace || everywhere) &&
        (naming === 'rename' && project ? (
          <ProjectNameField
            key={project.id}
            project={project}
            onDone={() => setNaming(null)}
            className="w-56 self-center"
          />
        ) : naming === 'new' ? (
          <NewProjectField
            areaId={placeIdOf(target)}
            onMade={setProject}
            onDone={() => setNaming(null)}
            className="w-56 self-center"
          />
        ) : (
          <DropdownMenuTrigger>
            <ButtonPrimitive
              ref={trigger}
              aria-label={`Projekt: ${projectName}`}
              className={cn(TITLE_TRIGGER, 'text-muted-foreground hover:text-foreground')}
            >
              {pickedPlace && (
                <span className="mr-1 flex shrink-0 self-center">
                  <PlaceMark scope={pickedPlace} />
                </span>
              )}
              <span className="truncate">{projectName}</span>
              <CaretDownIcon className="size-4 shrink-0 self-center" />
            </ButtonPrimitive>
            <DropdownMenu className="w-max">
              {canMake && (
                <>
                  <DropdownMenuGroup aria-label="Neu">
                    <DropdownMenuItem
                      id={NEW}
                      textValue="Neues Projekt"
                      onAction={() => setNaming('new')}
                    >
                      <span>Neues Projekt</span>
                      <PlusIcon className="ml-auto" />
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuGroup
                aria-label="Projekte"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={[picked]}
                onSelectionChange={(keys) => {
                  const key = keys === 'all' ? undefined : [...keys][0];
                  if (key !== undefined) setProject(String(key) || null);
                }}
              >
                {/* Every to-do at once – in a place without a mark (the user, 2026-12-21). */}
                <DropdownMenuItem id="" textValue="Alle Projekte">
                  {everywhere && <PlaceMark scope={ALL_SCOPE} />}
                  <span>Alle Projekte</span>
                </DropdownMenuItem>
                {projectRows.map((each) => (
                  <DropdownMenuItem key={each.id} id={each.id} textValue={each.name}>
                    {each.place && <PlaceMark scope={each.place} />}
                    <span>{each.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              {project?.canEdit && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup aria-label={`Aktionen für „${project.name}“`}>
                    <DropdownMenuItem
                      id=":umbenennen"
                      textValue="Umbenennen"
                      onAction={() => setNaming('rename')}
                    >
                      <PencilSimpleIcon />
                      <span>Umbenennen</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      id=":loeschen"
                      textValue="Löschen"
                      variant="destructive"
                      onAction={() => {
                        // As `ActionMenu`: asked where the item was, the focus back on the title.
                        const item = document.activeElement?.closest('[role^="menuitem"]');
                        if (item) askAt(item);
                        trigger.current?.focus();
                        setDeleting(project);
                      }}
                    >
                      <TrashIcon />
                      <span>Löschen</span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}
            </DropdownMenu>
          </DropdownMenuTrigger>
        ))}
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`„${deleting.name}“ löschen?`}
          description={`Seine Aufgaben und Meilensteine bleiben ${deleting.areaId ? 'im Bereich' : 'bei dir'}, ohne Projekt.${deleting.pageId ? ' Seine Übersicht kommt in den Papierkorb.' : ''}`}
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onConfirm={() => {
            setDeleting(null);
            setProject(null);
            remove.mutate(deleting.id, {
              onError: (error) => ui.notify(error.message, 'danger'),
            });
          }}
        />
      )}
    </span>
  );
}

/**
 * „Filter“ as Post's (`MailLabelFilter`, the user, 2026-12-21): its icon, a menu with the „Eingang“
 * and the statuses shown (all open ones unless picked otherwise) – set, the icon alone stands on
 * its ground as „Mir zugeteilt“ beside it; what differs is said by its tooltip and its menu (the
 * user, 2026-12-22).
 */
function TodoFilter({ inbox }: { inbox: TodoInboxState }) {
  const barMenu = useBarMenu();
  // Only what differs from the open ones (the user, 2026-12-21): „+ Erledigt“, „ohne Backlog“.
  const added = inbox.statuses.filter((status) => !OPEN.includes(status));
  const dropped = [
    ...(inbox.triage ? [] : ['Eingang']),
    ...OPEN.filter((status) => !inbox.statuses.includes(status)).map(
      (status) => TODO_STATUS_LABELS[status],
    ),
  ];
  const picked = [
    ...(added.length > 0
      ? [`+ ${added.map((status) => TODO_STATUS_LABELS[status]).join(', ')}`]
      : []),
    ...(dropped.length > 0 ? [`ohne ${dropped.join(', ')}`] : []),
  ];
  const named = picked.length > 0 ? `Filter: ${picked.join(' | ')}` : null;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon />}
        label={named ?? 'Filtern'}
        word="Filter"
        on={named !== null}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        <DropdownMenuGroup
          aria-label="Status"
          selectionMode="multiple"
          selectedKeys={[...(inbox.triage ? [TRIAGE_PARAM] : []), ...inbox.statuses]}
          onSelectionChange={(keys) =>
            keys === 'all'
              ? inbox.setStatuses(FLOW, true)
              : inbox.setStatuses(
                  FLOW.filter((status) => keys.has(status)),
                  keys.has(TRIAGE_PARAM),
                )
          }
        >
          <DropdownMenuItem id={TRIAGE_PARAM} textValue="Eingang">
            <TicketIcon className="text-accent-violet" />
            <span>Eingang</span>
          </DropdownMenuItem>
          {FLOW.map((status) => (
            <DropdownMenuItem key={status} id={status} textValue={TODO_STATUS_LABELS[status]}>
              <StatusMark status={status} />
              <span>{TODO_STATUS_LABELS[status]}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** „Mir zugeteilt“ on its own between the search and the filter (the user, 2026-12-21): pressed, only one's own. */
function MineToggle() {
  const [mine, setMine] = useAssignedOnly();
  return useInBar() ? (
    <BottomNavAction
      icon={<UserIcon />}
      aria-label="Mir zugeteilt"
      aria-pressed={mine}
      isOn={mine}
      onPress={() => setMine(!mine)}
    >
      Meine
    </BottomNavAction>
  ) : (
    <Toggle aria-label="Mir zugeteilt" isSelected={mine} onChange={setMine} className="shrink-0">
      <UserIcon />
    </Toggle>
  );
}

/** The views as tabs – „Übersicht“ first where a project is picked. */
export function TodoViews({ inbox }: { inbox: TodoInboxState }) {
  const { view, pickView, viewsRef, project } = inbox;
  return (
    <div ref={viewsRef} className="flex max-w-full min-w-0">
      <SegmentedControl<TodoView>
        label="Ansicht"
        value={view}
        onChange={pickView}
        segments={VIEW_SEGMENTS.filter(
          (segment) => segment.value !== 'overview' || project || view === 'overview',
        )}
      />
    </div>
  );
}

/** The row under the title, as Post's (`MailToolbar`): the views, then search, filter and „Neu“. */
export function TodoToolbar({
  inbox,
  area = null,
}: {
  inbox: TodoInboxState;
  area?: CloudArea | null;
}) {
  const { canAdd } = usePlaced(area);
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2">
      <TodoViews inbox={inbox} />
      <PageTools className="pl-8">
        <ViewSearch
          label="Aufgaben durchsuchen"
          value={inbox.query}
          onChange={inbox.setQuery}
          fill
        />
        <MineToggle />
        <TodoFilter inbox={inbox} />
        {canAdd && <HeadButton label="Neue Aufgabe" icon={ListPlusIcon} onPress={inbox.add} />}
      </PageTools>
    </div>
  );
}

/** The view under it – list, board or timeline – of the to-dos the filter and search leave. */
interface NewTodoStart {
  status: TodoStatus;
  areaId: string | null;
  projectId: string | null;
  assigneeId: string | null;
}

/**
 * „Neue Aufgabe“: its status, place, project and who does it picked in front of its title, as on
 * a to-do's own (the same pickers) – the place and project one is in, picked already (the user,
 * 2026-12-21). Another place: its „Standard“ project.
 */
function NewTodoFields({
  start,
  placeFixed,
  onAdd,
  onClose,
}: {
  start: NewTodoStart;
  /** On an area's own page: it goes there, no place to pick. */
  placeFixed: boolean;
  onAdd: (title: string, fields: NewTodoStart) => void;
  onClose: () => void;
}) {
  const ui = useCloud();
  const [fields, setFields] = useState(start);
  const projects = useProjects(ui.workspace.id, fields.areaId).data ?? [];
  const people = useCloudPeople(ui.workspace.id).data ?? [];
  const project = projects.find((each) => each.id === fields.projectId);
  // The to-do it will be, for the pickers it shares with one that is.
  const draft: Todo = {
    id: '',
    workspaceId: ui.workspace.id,
    areaId: fields.areaId,
    project: project ? { id: project.id, name: project.name } : null,
    number: 0,
    title: '',
    description: '',
    status: fields.status,
    priority: 0,
    assignee: people.find((person) => person.id === fields.assigneeId) ?? null,
    assigneeAgent: null,
    startOn: null,
    dueOn: null,
    milestone: null,
    position: 0,
    blockedBy: [],
    source: null,
    createdBy: null,
    agent: null,
    canEdit: true,
    parentId: null,
    triage: false,
    completedAt: null,
    createdAt: '',
    updatedAt: '',
  };
  const change = (next: TodoChange) =>
    setFields((was) => ({
      status: next.status ?? was.status,
      areaId: next.areaId !== undefined ? next.areaId : was.areaId,
      // Moved to another place: no project, as a to-do moved there.
      projectId:
        next.projectId !== undefined
          ? next.projectId
          : next.areaId !== undefined && next.areaId !== was.areaId
            ? null
            : was.projectId,
      assigneeId: next.assigneeId !== undefined ? next.assigneeId : was.assigneeId,
    }));
  return (
    <NewTodoRow
      placeholder="Neue Aufgabe …"
      onClose={onClose}
      onAdd={(title) => onAdd(title, fields)}
      lead={
        <PickerLook value="chip">
          <StatusPicker todo={draft} onChange={change} labelled />
          {!placeFixed && <PlacePicker todo={draft} onChange={change} />}
          <ProjectPicker todo={draft} onChange={change} />
          <WhoPicker todo={draft} onChange={change} part="person" />
        </PickerLook>
      }
    />
  );
}

export function TodoInbox({
  inbox,
  area = null,
}: {
  inbox: TodoInboxState;
  /** On an area's own page: its to-dos alone. */
  area?: CloudArea | null;
}) {
  const ui = useCloud();
  const { todos, target, assignedOnly, projectId, milestones, everywhere, canAdd } =
    usePlaced(area);
  const create = useCreateTodo(ui.workspace.id);
  const panel = useShownTodo();
  // The „Eingang“ shown by its own choice in the filter, the others by their status.
  const shown = (todos ?? []).filter((todo) =>
    waitsFor(todo, ui.userId) ? inbox.triage : inbox.statuses.includes(todo.status),
  );
  // Its columns' heads searched in, as Post's (the user, 2026-12-21): what each holds narrows it.
  const {
    column: typeColumn,
    within,
    searching,
  } = useColumnSearch(NO_TODO_COLUMNS, `${area?.id ?? ''}:${target?.id ?? ''}:${projectId ?? ''}`);
  const placeName = (todo: Todo) =>
    ui.home?.areas.find((each) => each.id === todo.areaId)?.name ?? ui.ownFiles.name;
  const said = todosSaying(shown, inbox.query);
  // The heads stand over the list alone: on the board and the timeline nothing narrows unseen.
  const list = (
    inbox.view === 'list'
      ? within(said, (todo, name) => todoColumnText(todo, name, placeName))
      : said
  ).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Picked as files are – a box, ⌘/⇧-click, ⌘A –, then changed or deleted together, in the list's
  // order (by status, as its groups). Not on the board (its cards are dragged) nor the timeline.
  // New from outside (an agent made it, someone made it for another) waits in the „Eingang“ on
  // top until taken in or declined – Linear's triage. Only one's own: what waits for another stands
  // by its status, its mark violet (the user, 2026-12-24).
  const waits = (todo: Todo) => waitsFor(todo, ui.userId);
  // Sub-tasks stand under their to-do, folded until opened (the user, 2026-12-26), whatever their
  // own status – on their own where that one is not shown, where they alone wait in the
  // „Eingang“, and while searched: every hit a row.
  const all = useTodos(ui.workspace.id, null).data ?? [];
  const subtasks = useOpenSubtasks();
  const nests = inbox.view === 'list' && !inbox.query.trim() && !searching;
  const above = new Map(nests ? list.map((todo) => [todo.id, todo]) : []);
  const isUnder = (todo: Todo) => {
    const parent = todo.parentId ? above.get(todo.parentId) : undefined;
    return !!parent && (waits(parent) || !waits(todo));
  };
  const under = (todo: Todo) => (nests ? subtasksOf(all, todo.id).filter(isUnder) : []);
  const top = list.filter((todo) => !isUnder(todo));
  const withOpen = (here: readonly Todo[]) =>
    here.flatMap((todo) => [todo, ...(subtasks.shown(todo.id) ? under(todo) : [])]);
  const waiting = top.filter(waits);
  const byStatus = (status: TodoStatus) =>
    top.filter((todo) => !waits(todo) && todo.status === status);
  const ordered =
    inbox.view === 'list'
      ? withOpen([
          ...waiting,
          ...LIST_ORDER.filter((status) => inbox.statuses.includes(status)).flatMap(byStatus),
        ])
      : [];
  const { picks, dialog } = useTodoPicks(ordered);
  const selection = usePagePicks(picks) ?? undefined;
  const ids = ordered.map((todo) => todo.id);
  const came = useCameIn(ids);
  // Opened beside the page, as a file's details: the panel stays until ✕ or Esc.
  const openTodo = (id: string) => {
    if (id !== panel.id) panel.close(id, !!panel.id);
  };
  if (!todos)
    return (
      <UiEmpty aria-busy>
        <Spinner />
      </UiEmpty>
    );
  const addable = canAdd && !inbox.query.trim();
  // Made here: where the title points, given to oneself under „Mir zugeteilt“.
  const addTodo = (
    title: string,
    fields: {
      status?: TodoStatus;
      areaId?: string | null;
      projectId?: string | null;
      milestoneId?: string | null;
      assigneeId?: string | null;
    } = {},
  ) =>
    create.mutate(
      {
        title,
        status: FIRST,
        areaId: placeIdOf(target),
        projectId,
        milestoneId: null,
        ...(assignedOnly ? { assigneeId: ui.userId } : {}),
        ...fields,
      },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  const newRow = inbox.adding && (
    // Over the view, not in it: a field among the items would lose its keys to the list.
    <div className="mb-1 shrink-0">
      <NewTodoFields
        start={{
          status: FIRST,
          areaId: placeIdOf(target),
          projectId,
          assigneeId: assignedOnly ? ui.userId : null,
        }}
        placeFixed={!!area}
        onClose={() => inbox.setAdding(false)}
        onAdd={(title, fields) => addTodo(title, fields)}
      />
    </div>
  );
  // A timeline with milestones shows even with no to-do: its lines are typed into.
  const timelineStands = inbox.view === 'timeline' && milestones.length > 0;
  const empty =
    list.length > 0 || timelineStands ? null : inbox.query.trim() && shown.length > 0 ? (
      <Empty
        icon={MagnifyingGlassIcon}
        title={`Keine Treffer für „${inbox.query.trim()}“`}
        message="Gesucht wird im Titel, in der Beschreibung und nach wem sie gegeben ist."
      />
    ) : todos.length > 0 ? (
      <Empty
        icon={FunnelIcon}
        title="Nichts im Filter"
        message="Keine Aufgabe hier hat einen der Status, die der Filter zeigt."
      />
    ) : (
      <Empty
        icon={ListChecksIcon}
        title={assignedOnly ? 'Nichts zugeteilt' : 'Noch keine Aufgabe'}
        message={
          assignedOnly ? 'Dir ist hier keine Aufgabe zugeteilt.' : 'Hier steht noch keine Aufgabe.'
        }
      />
    );
  if (inbox.view === 'board')
    return (
      <div className={cn('flex min-h-0 flex-1 flex-col', LIST_AT_FOOT)}>
        {newRow}
        {list.length === 0 && !inbox.adding && empty && inbox.query.trim() ? (
          empty
        ) : (
          <TodoBoard
            todos={list}
            statuses={inbox.statuses}
            onOpen={openTodo}
            add={addable ? (status, title) => addTodo(title, { status }) : undefined}
          />
        )}
      </div>
    );
  if (inbox.view === 'timeline')
    return (
      <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', LIST_AT_FOOT)}>
        {newRow}
        {empty && !inbox.adding ? (
          empty
        ) : (
          <TodoTimeline
            todos={list}
            milestones={milestones}
            openId={panel.id}
            onToggle={panel.toggle}
            newIn={canAdd ? { areaId: placeIdOf(target), projectId } : undefined}
            addTo={
              addable
                ? (milestone) => (title) =>
                    addTodo(
                      title,
                      milestone
                        ? {
                            areaId: milestone.areaId,
                            projectId: milestone.projectId,
                            milestoneId: milestone.id,
                          }
                        : {},
                    )
                : undefined
            }
            lead={
              !everywhere
                ? undefined
                : (areaId) => {
                    const place = ui.home?.areas.find((each) => each.id === areaId);
                    return place ? <AreaMark area={place} /> : <MeAvatar />;
                  }
            }
          />
        )}
      </div>
    );
  // Each group's own list, one pick over all of them (`CloudPage`): a click picks – one alone
  // opens beside –, ⌘/⇧ pick more, Enter opens; ⌘A all.
  const rows = (name: string, here: readonly Todo[]) => (className: string) => (
    <GridList
      aria-label={name}
      className={cn('@container w-full', className)}
      {...(selection && {
        ...gridSelectionProps(selection, ids),
        onSelectionChange: (keys: Parameters<CloudItems['select']>[0]) => {
          selection.select(keys, ids);
          const picked = keys === 'all' ? ids : [...keys].map(String);
          if (picked.length === 1 && picked[0]) openTodo(picked[0]);
        },
      })}
      onAction={(key) => openTodo(String(key))}
    >
      {withOpen(here).map((todo) => (
        <TodoInboxRow
          key={todo.id}
          todo={todo}
          open={panel.id === todo.id}
          selection={selection}
          {...(isUnder(todo)
            ? { under: { appear: came.has(todo.id), leave: subtasks.closing(todo.parentId!) } }
            : under(todo).length > 0 && {
                fold: {
                  open: subtasks.shown(todo.id) && !subtasks.closing(todo.id),
                  onToggle: () => subtasks.toggle(todo.id),
                },
              })}
          onPress={() => {
            // The one picked alone, closed since: React Aria sees the same pick and tells
            // nothing – the press opens it (as in Post).
            if (selection?.selected.size === 1 && selection.selected.has(todo.id))
              openTodo(todo.id);
          }}
        />
      ))}
    </GridList>
  );
  const columnNames = (
    <ListHeader className="flex gap-3">
      <ColumnLabel label="Nr." search={typeColumn('number')} afterMark className="w-19 shrink-0" />
      <ColumnLabel label="Titel" search={typeColumn('title')} className={COLUMNS.title} />
      <ColumnLabel label="Beschreibung" search={typeColumn('text')} className={COLUMNS.text} />
      <ColumnLabel label="Ort" search={typeColumn('place')} className={COLUMNS.place} />
      <ColumnLabel label="Projekt" search={typeColumn('project')} className={COLUMNS.project} />
      <ColumnLabel label="Zuständig" search={typeColumn('who')} className={COLUMNS.who} />
      <ColumnLabel label="Fällig" className={COLUMNS.due} />
      <span className={cn('ml-auto flex items-center gap-2', DATE_COLUMN)}>
        <ColumnLabel label="Geändert" className="ml-auto @max-lg:hidden" />
        {/* The rows' menu. */}
        <span aria-hidden className={cn('w-8 shrink-0', rowDotsClass)} />
      </span>
    </ListHeader>
  );
  return (
    <div className="relative flex min-h-0 flex-1 overflow-x-clip">
      {dialog}
      <div className={cn('@container flex min-h-0 min-w-0 flex-1 flex-col', LIST_AT_FOOT)}>
        <div className="shrink-0">{columnNames}</div>
        {/* Its groups one empty row apart (`gap-10`: 4 + 32 + 4; a tablet's `gap-11`), every row level with a side bar
            row (the user, 2026-12-21). */}
        <div
          className={cn(
            'relative flex min-h-0 flex-1 flex-col gap-10 overflow-x-clip overflow-y-auto overscroll-contain rounded-t-md pointer-coarse:gap-11',
            LIST_FOOT_ROOM,
          )}
        >
          {newRow}
          {empty && !inbox.adding
            ? empty
            : [
                waiting.length > 0 && (
                  <Group
                    key="eingang"
                    lead={<TicketIcon className="size-3.5 shrink-0 text-accent-violet" />}
                    title="Eingang"
                    count={waiting.length}
                    list={rows('Eingang', waiting)}
                  />
                ),
                ...LIST_ORDER.filter((status) => inbox.statuses.includes(status)).map((status) => {
                  const here = byStatus(status);
                  if (here.length === 0) return null;
                  const name = TODO_STATUS_LABELS[status];
                  return (
                    // By status, as the board's columns (the user, 2026-12-21): its „+“ types one in.
                    <Group
                      key={status}
                      lead={<StatusMark status={status} />}
                      title={name}
                      count={here.length}
                      add={
                        addable && isOpenTodo(status)
                          ? (title) => addTodo(title, { status })
                          : undefined
                      }
                      list={rows(name, here)}
                    />
                  );
                }),
              ]}
        </div>
      </div>
    </div>
  );
}

/** What a dragged card carries: its id (dropped into another column, its status changes). */
const TODO_DRAG = 'application/x-eigen-todo';

/**
 * The board (the user, 2026-12-21): a column per status the filter shows, in their order; a card
 * dragged into another column takes its status (React Aria's drag and drop, by the keys too).
 */
function TodoBoard({
  todos,
  statuses,
  onOpen,
  add,
}: {
  todos: readonly Todo[];
  statuses: readonly TodoStatus[];
  /** A card's press or Enter opens it beside the page. */
  onOpen: (id: string) => void;
  add: ((status: TodoStatus, title: string) => void) | undefined;
}) {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  // Dragged out of the „Eingang“ into a column: taken in, with that status.
  const move = (id: string, status: TodoStatus) => {
    const todo = todos.find((each) => each.id === id);
    if (!todo || !todo.canEdit) return;
    const taken = waitsFor(todo, ui.userId);
    if (todo.status === status && !taken) return;
    update.mutate(
      { id, change: { status, ...(taken && { triage: false }) } },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  };
  const waiting = todos.filter((todo) => waitsFor(todo, ui.userId));
  return (
    <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto overscroll-x-contain pb-4">
      {/* New from outside first, as the list's group – taken in by a drag, or in its panel. */}
      {waiting.length > 0 && (
        <BoardColumn
          column="triage"
          todos={waiting}
          onMove={move}
          onOpen={onOpen}
          add={undefined}
        />
      )}
      {FLOW.filter((status) => statuses.includes(status)).map((status) => (
        <BoardColumn
          key={status}
          column={status}
          todos={todos.filter((todo) => !waiting.includes(todo) && todo.status === status)}
          onMove={move}
          onOpen={onOpen}
          add={add && isOpenTodo(status) ? (title) => add(status, title) : undefined}
        />
      ))}
    </div>
  );
}

function BoardColumn({
  column,
  todos,
  onMove,
  onOpen,
  add,
}: {
  /** A status, or the „Eingang“ (nothing is dropped into it). */
  column: TodoStatus | 'triage';
  todos: readonly Todo[];
  onMove: (id: string, status: TodoStatus) => void;
  onOpen: (id: string) => void;
  add: ((title: string) => void) | undefined;
}) {
  const [typing, setTyping] = useState(false);
  const name = column === 'triage' ? 'Eingang' : TODO_STATUS_LABELS[column];
  const dropped = async (items: readonly DropItem[]) => {
    if (column === 'triage') return;
    for (const item of items)
      if (item.kind === 'text' && item.types.has(TODO_DRAG))
        onMove(await item.getText(TODO_DRAG), column);
  };
  const phone = useMediaQuery(NARROW_QUERY);
  const { dragAndDropHooks } = useDragAndDrop({
    // Not on a phone: held, a card opens its menu, as a file's row – its mark sets the status.
    isDisabled: phone,
    getItems: (keys) =>
      todos
        .filter((todo) => keys.has(todo.id) && todo.canEdit)
        .map((todo) => ({ [TODO_DRAG]: todo.id, 'text/plain': todo.title })),
    acceptedDragTypes: column === 'triage' ? [] : [TODO_DRAG],
    getDropOperation: () => 'move',
    // An empty card where it would land, not a line (the user, 2026-12-21).
    renderDropIndicator: (target) => <GridListDropBox target={target} className="h-26 shrink-0" />,
    onRootDrop: (event) => void dropped(event.items),
    onInsert: (event) => void dropped(event.items),
  });
  return (
    // On the 36px row grid (the user, 2026-12-21): the head one row, its cards 4px below and apart,
    // three rows each – every line level with a side bar row; no ground behind the cards.
    <section aria-label={name} className="flex min-w-72 flex-1 flex-col gap-1">
      {/* One row high with or without its „+“: the columns' heads stand level; its mark 8px in, as
          the cards' marks. */}
      <div className={cn('flex items-center gap-2 pl-2', rowHeightClass)}>
        {column === 'triage' ? (
          <TicketIcon className="size-3.5 shrink-0 text-accent-violet" />
        ) : (
          <StatusMark status={column} />
        )}
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">{todos.length}</span>
        {add && (
          <Button
            aria-label={`Neue Aufgabe in „${name}“`}
            title={`Neue Aufgabe in „${name}“`}
            size="icon"
            variant="ghost"
            onPress={() => setTyping(true)}
            className="ml-auto shrink-0"
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      {typing && add && (
        <NewTodoRow
          placeholder={`Neue Aufgabe in „${name}“ …`}
          onAdd={add}
          onClose={() => setTyping(false)}
        />
      )}
      <GridList
        aria-label={name}
        items={todos}
        dragAndDropHooks={dragAndDropHooks}
        renderEmptyState={() => null}
        onAction={(key) => onOpen(String(key))}
        className="flex min-h-26 flex-1 flex-col gap-1 overflow-y-auto rounded-xl pb-(--app-foot) data-drop-target:ring-2 data-drop-target:ring-primary"
      >
        {(todo) => <BoardCard todo={todo} />}
      </GridList>
    </section>
  );
}

/**
 * One to-do on the board: its status and number, its title, where it stands, who has it. Open
 * beside the page it stands on the open row's black, all its words light, as in the list (the user,
 * 2026-12-26: no line of its own).
 */
function BoardCard({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const change = useChange(todo);
  const shownBeside = useShownTodo().id === todo.id;
  const quiet = !shownBeside && 'text-muted-foreground';
  const { menuProps, ...contextMenu } = useContextMenuAt();
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const open = isOpenTodo(todo.status);
  const overdue = todo.dueOn !== null && open && todo.dueOn < today();
  return (
    <GridListItem
      id={todo.id}
      textValue={todo.title}
      dragLabel={`„${todo.title}“ ziehen`}
      {...(todo.canEdit && menuProps)}
      // The card itself shadcn's muted Item as it ships (the user, 2026-12-21): its grey, round,
      // room and rows (header, title, footer); the row round it only what is dragged and focused.
      className={cn('h-26 shrink-0', ROW_MENU_CLASS)}
    >
      <TodoActions todo={todo} {...contextMenu} />
      <Item
        variant="muted"
        size="xs"
        // Its three rows level with the side bar's (the user, 2026-12-21): each a row high, 4px apart,
        // nothing above or below them – Item's own room and its clear 1px line would shift them off the grid.
        // Under the pointer whole as a row (the user, 2026-12-26): Item itself does so only as a link or button.
        className={cn(
          'relative h-full content-start gap-y-1 border-0 py-0 text-foreground hover:bg-muted',
          ROW_BUTTONS,
          shownBeside && openRowClass,
        )}
      >
        <ItemHeader className="h-8 pointer-coarse:h-9">
          <span className="flex min-w-0 items-center gap-1">
            {/* Its mark level with the title (the user, 2026-12-21): the button's own 6px room out. */}
            <span {...itemControlProps} className="-ml-1.5 flex">
              <StatusPicker todo={todo} onChange={change} />
            </span>
            <span className={cn('text-xs tabular-nums', quiet)}>#{todo.number}</span>
            <SubtaskProgress todo={todo} lit={shownBeside} />
          </span>
          {todo.dueOn && (
            <span className={cn('text-xs tabular-nums', overdue ? 'text-destructive' : quiet)}>
              {dueFormat.format(new Date(`${todo.dueOn}T12:00:00`))}
            </span>
          )}
        </ItemHeader>
        <ItemTitle
          className={cn(
            'h-8 pointer-coarse:h-9 min-w-0',
            !shownBeside && (open ? 'text-foreground' : 'text-muted-foreground'),
          )}
        >
          <span className="truncate">{todo.title}</span>
        </ItemTitle>
        <ItemFooter className={cn('h-8 pointer-coarse:h-9 text-xs', quiet)}>
          <span className="flex min-w-0 items-center gap-1.5">
            {area ? <AreaMark area={area} /> : <MeAvatar />}
            <span className="truncate">
              {area
                ? todo.project
                  ? `${area.name} | ${todo.project.name}`
                  : area.name
                : ui.ownFiles.name}
            </span>
          </span>
          {todo.assignee ? (
            <UserAvatar author={todo.assignee} size="sm" className="shrink-0" />
          ) : (
            todo.assigneeAgent && <RobotIcon className="size-4 shrink-0" />
          )}
        </ItemFooter>
      </Item>
    </GridListItem>
  );
}

/** One to-do as Post's row: its state as the mark, then its columns – it opens nothing yet. */
function TodoInboxRow({
  todo,
  open: shownBeside,
  selection,
  under,
  fold,
  onPress,
}: {
  todo: Todo;
  /** Open beside the page. */
  open: boolean;
  /** A sub-task under its to-do: growing in as that one opens, shrinking away as it closes. */
  under?: { appear: boolean; leave: boolean };
  /** It has sub-tasks to show under it. */
  fold?: { open: boolean; onToggle: () => void };
  /** Picked with the others, as a file is. */
  selection: CloudItems | undefined;
  onPress: () => void;
}) {
  const ui = useCloud();
  const change = useChange(todo);
  const { props, contextMenu, selected, alone } = useTodoItem(todo, selection);
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const open = isOpenTodo(todo.status);
  const overdue = todo.dueOn !== null && open && todo.dueOn < today();
  // Open beside the page or picked alone it stands on the row's black as an open mail, all its words
  // light (the user, 2026-12-26).
  const lit = shownBeside || alone;
  const quiet = !lit && 'text-muted-foreground';
  const tone = !lit && (open ? 'text-foreground' : 'text-muted-foreground');
  // By a finger, out of the „Eingang“ as a mail out of the Posteingang (the user, 2026-12-24):
  // to the right taken in, to the left declined.
  const touch = useMediaQuery('(pointer: coarse)');
  const triage = useTodoTriage();
  const swiped = touch && todo.canEdit && waitsFor(todo, ui.userId);
  const cells = (
    <>
      <span {...itemControlProps} className={rowMarkClass}>
        <StatusPicker todo={todo} onChange={change} />
      </span>
      <span className={cn('text-xs tabular-nums', quiet, COLUMNS.number)}>#{todo.number}</span>
      {/* A sub-task's title one mark's room in: whose it is stands over it. The whole row's height,
          its button's room for a finger with it. */}
      <span className={cn('flex items-center gap-2 self-stretch', COLUMNS.title, under && 'pl-6')}>
        <span className={cn('truncate text-sm font-medium', tone)} title={todo.title}>
          {todo.title}
        </span>
        {fold ? (
          <SubtaskFold todo={todo} lit={lit} {...fold} />
        ) : (
          <SubtaskProgress todo={todo} lit={lit} />
        )}
      </span>
      <span className={cn('truncate text-sm', quiet, COLUMNS.text)}>
        {todo.description.replace(/\s+/g, ' ').trim()}
      </span>
      <span className={cn('flex items-center gap-1.5 text-sm', quiet, COLUMNS.place)}>
        {area ? <AreaMark area={area} /> : <MeAvatar />}
        <span className="truncate">{area ? area.name : ui.ownFiles.name}</span>
      </span>
      <span className={cn('truncate text-sm', quiet, COLUMNS.project)}>{todo.project?.name}</span>
      <span className={cn('flex items-center gap-1.5 text-sm', quiet, COLUMNS.who)}>
        {todo.assignee ? (
          <>
            <UserAvatar author={todo.assignee} size="sm" />
            <span className="truncate">{todo.assignee.name}</span>
          </>
        ) : (
          todo.assigneeAgent && (
            <>
              <RobotIcon className="size-4 shrink-0" />
              <span className="truncate">{todo.assigneeAgent.title}</span>
            </>
          )
        )}
      </span>
      <span
        className={cn('text-xs tabular-nums', overdue ? 'text-destructive' : quiet, COLUMNS.due)}
      >
        {todo.dueOn && dueFormat.format(new Date(`${todo.dueOn}T12:00:00`))}
      </span>
      <span
        {...itemControlProps}
        className={cn('relative ml-auto flex items-center gap-2', DATE_COLUMN)}
      >
        <span
          className={cn('ml-auto text-xs whitespace-nowrap tabular-nums @max-lg:hidden', quiet)}
        >
          {dateTimeOf(todo.updatedAt)}
        </span>
        <span className={cn('flex w-8 shrink-0 justify-center', rowDotsClass)}>
          <TodoActions todo={todo} button />
        </span>
      </span>
    </>
  );
  return (
    <MovingGridListItem
      {...props}
      {...under}
      slide={false}
      onPress={onPress}
      className={cn(
        pageRowClass,
        'flex gap-3',
        ROW_MENU_CLASS,
        selected && !lit && selectedRowClass,
        lit && openRowClass,
      )}
    >
      <TodoActions todo={todo} {...contextMenu} />
      {triage.dialog}
      {swiped ? (
        <SwipeRow
          lead={[
            {
              label: 'Annehmen',
              icon: <CheckIcon />,
              tone: 'green',
              leaves: true,
              onSelect: () => triage.accept([todo]),
            },
          ]}
          trail={[
            {
              label: 'Ablehnen',
              icon: <XCircleIcon />,
              tone: 'red',
              // Asked for a reason first, it stays until that is said.
              leaves: !triage.asks(todo),
              onSelect: () => triage.decline([todo]),
            },
          ]}
          lines="one"
          enabled={!contextMenu.contextAt}
          className="gap-3"
        >
          {cells}
        </SwipeRow>
      ) : (
        cells
      )}
    </MovingGridListItem>
  );
}
