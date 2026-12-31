import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  cloudAccessAtLeast,
  inInbox,
  isArchivedTodo,
  isOpenTodo,
  TODO_STATUSES,
  waitsFor,
  type CloudArea,
  type Todo,
  type TodoProject,
  type TodoStatus,
} from '@slider/shared';
import {
  ArchiveIcon,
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
  PersonSimpleTaiChiIcon,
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
import { FilterReset } from '@/components/filter-reset';
import { PageAction } from '@/components/page-action';
import { MovingGridListItem, restingRowClass, useCameIn } from '@/components/motion';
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
import { useDeleteProject, useTodos, todoNumber, useUpdateTodo } from '@/lib/api';
import { askAt } from '@/lib/asked-at';
import { useBarMenu, useInBar } from '@/lib/path-end';
import { useArchiveDays } from '@/lib/preferences/archive-days';
import { useViewChoice } from '@/lib/view-choice';
import {
  pageRowClass,
  ROW_BUTTONS,
  rowDotsClass,
  rowHeightClass,
  rowMarkClass,
  threeRowsClass,
} from '@/lib/page-row';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { UnderHead } from '@/lib/head-row';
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
  dueLabel,
  Group,
  MeAvatar,
  NewProjectField,
  AssigneeFaces,
  assigneeNames,
  ProjectNameField,
  StatusPicker,
  today,
  todosSaying,
  useChange,
  useListItem,
  useShownTodo,
  useTodoPlace,
  useTodoScope,
} from './TodoList';
import { useNewTodo, useTodosAsWritten } from './useNewTodo';
import { t } from '@/lib/i18n';
import { TODO_STATUS_LABELS } from '@/lib/labels';

/**
 * „Aufgaben“ laid out as Post (the user, 2026-12-21): in the row under the title the views as
 * tabs – „Liste“, „Board“, „Zeitleiste“, a project's „Übersicht“ before them –, on its right the search, „Mir zugeteilt“, the filter (the
 * „Eingang“ and the statuses shown) and „Neue Aufgabe“. The list under it by status, its column names standing
 * still; the board a column per status, dragged between them.
 */

/** The views as tabs (the user, 2026-12-21): what is shown, not which part of it. */
const VIEWS = ['overview', 'list', 'board', 'timeline'] as const;
type TodoView = (typeof VIEWS)[number];
const VIEW_SEGMENTS = [
  // Only with a project picked: its page (`ProjectOverview`).
  { value: 'overview', label: t('Übersicht'), icon: HouseIcon },
  { value: 'list', label: t('Liste'), icon: ListBulletsIcon },
  { value: 'board', label: t('Board'), icon: KanbanIcon },
  { value: 'timeline', label: t('Zeitleiste'), icon: ChartBarHorizontalIcon },
] as const;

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
  if (name === 'number') return todoNumber(todo);
  if (name === 'title') return todo.title;
  if (name === 'text') return todo.description;
  if (name === 'place') return placeName(todo);
  if (name === 'project') return todo.project?.name ?? '';
  return assigneeNames(todo) || (todo.assigneeAgent?.title ?? '');
}
/** Shown until the filter says otherwise: the open ones. */
const OPEN: readonly TodoStatus[] = TODO_STATUSES.filter((status) => isOpenTodo(status));
/** On the board: what is at hand and what came of it, no backlog (the user, 2026-12-28). */
const ON_BOARD: readonly TodoStatus[] = ['todo', 'in_progress', 'done'];
/** Where „Neue Aufgabe“ puts one. */
const FIRST: TodoStatus = 'todo';
const STATUS_PARAM = 'status';
/** The „Eingang“ hidden by the filter: `eingang=aus` (shown unless said). */
const TRIAGE_PARAM = 'eingang';
/** The „Archiv“ shown by the filter: `archiv=an` (hidden unless said). */
const ARCHIVE_PARAM = 'archiv';

/** What the filter shows: the statuses, the „Eingang“ and the „Archiv“ beside them. */
interface Shown {
  statuses: readonly TodoStatus[];
  triage: boolean;
  archive: boolean;
}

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

/** The filter in the address: what the view shows anyway (`usual`) says nothing. */
function sayShown(
  after: URLSearchParams,
  { statuses, triage, archive }: Shown,
  usual: readonly TodoStatus[],
) {
  const same =
    statuses.length === usual.length && usual.every((status) => statuses.includes(status));
  if (same) after.delete(STATUS_PARAM);
  else
    after.set(STATUS_PARAM, TODO_STATUSES.filter((status) => statuses.includes(status)).join(','));
  if (triage) after.delete(TRIAGE_PARAM);
  else after.set(TRIAGE_PARAM, 'aus');
  if (archive) after.set(ARCHIVE_PARAM, 'an');
  else after.delete(ARCHIVE_PARAM);
}

/** What the page's head row and its view share: the view, the statuses shown, the search. */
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
  /** What the view shows until the filter says otherwise. */
  const usual = view === 'board' ? ON_BOARD : OPEN;
  const statuses: readonly TodoStatus[] =
    said === null ? usual : TODO_STATUSES.filter((status) => said.split(',').includes(status));
  // The „Eingang“ in the filter beside the statuses (the user, 2026-12-21): its column shown or not.
  const triage = params.get(TRIAGE_PARAM) === null;
  const archive = params.get(ARCHIVE_PARAM) !== null;
  const setShown = (next: Shown) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        sayShown(after, next, usual);
        return after;
      },
      { replace: true },
    );
  const [query, setQuery] = useState('');
  return {
    view,
    /** Where it stands among the views' tabs (`TabSlide`). */
    viewAt: VIEWS.indexOf(view),
    pickView,
    viewsRef,
    project,
    statuses,
    usual,
    triage,
    archive,
    setShown,
    query,
    setQuery,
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
  const all = useTodosAsWritten(todos.data);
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
  const shown = assignedOnly
    ? placed?.filter((todo) => todo.assignees.some((each) => each.id === ui.userId))
    : placed;
  const canAdd = !lost && (!target || cloudAccessAtLeast(target.access, 'edit'));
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
    !everywhere && !lost && (own || cloudAccessAtLeast(target?.access ?? null, 'edit'));
  // None picked: every to-do of the place (on „Alle“ of every place), in a project or none.
  const projectName = project?.name ?? t('Alle Projekte');
  // On „Alle“ the picked one's place, its avatar before its name (the user, 2026-12-21).
  const pickedPlace = everywhere && project ? (project.areaId ?? OWN_SCOPE) : null;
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
              aria-label={t('Projekt: {{projectName}}', { projectName })}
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
                  <DropdownMenuGroup aria-label={t('Neu')}>
                    <DropdownMenuItem
                      id=":neu"
                      textValue={t('Neues Projekt')}
                      onAction={() => setNaming('new')}
                    >
                      <span>{t('Neues Projekt')}</span>
                      <PlusIcon className="ml-auto" />
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuGroup
                aria-label={t('Projekte')}
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={[picked]}
                onSelectionChange={(keys) => {
                  const key = keys === 'all' ? undefined : [...keys][0];
                  if (key !== undefined) setProject(String(key) || null);
                }}
              >
                {/* Every to-do at once – in a place without a mark (the user, 2026-12-21). */}
                <DropdownMenuItem id="" textValue={t('Alle Projekte')}>
                  {everywhere && <PlaceMark scope={ALL_SCOPE} />}
                  <span>{t('Alle Projekte')}</span>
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
                  <DropdownMenuGroup
                    aria-label={t('Aktionen für „{{name}}“', { name: project.name })}
                  >
                    <DropdownMenuItem
                      id=":umbenennen"
                      textValue={t('Umbenennen')}
                      onAction={() => setNaming('rename')}
                    >
                      <PencilSimpleIcon />
                      <span>{t('Umbenennen')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      id=":loeschen"
                      textValue={t('Löschen')}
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
                      <span>{t('Löschen')}</span>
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
          title={t('„{{name}}“ löschen?', { name: deleting.name })}
          description={t(
            'Seine Aufgaben und Meilensteine bleiben {{value}}, ohne Projekt.{{value2}}',
            {
              value: deleting.areaId ? t('im Bereich') : t('bei dir'),
              value2: deleting.pageId ? t(' Seine Übersicht kommt in den Papierkorb.') : '',
            },
          )}
          confirmLabel={t('Löschen')}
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
 * and the statuses shown (the view's usual ones unless picked otherwise) – set, the icon is filled, no
 * ground (the user, 2026-12-28); what differs is said by its tooltip and its menu (the user,
 * 2026-12-22).
 */
function TodoFilter({ inbox }: { inbox: TodoInboxState }) {
  const barMenu = useBarMenu();
  // Only what differs from the view's usual ones (the user, 2026-12-21): „+ Erledigt“, „ohne Backlog“.
  const added = [
    ...inbox.statuses
      .filter((status) => !inbox.usual.includes(status))
      .map((status) => TODO_STATUS_LABELS[status]),
    ...(inbox.archive ? [t('Archiv')] : []),
  ];
  const dropped = [
    ...(inbox.triage ? [] : [t('Eingang')]),
    ...inbox.usual
      .filter((status) => !inbox.statuses.includes(status))
      .map((status) => TODO_STATUS_LABELS[status]),
  ];
  const picked = [
    ...(added.length > 0 ? [`+ ${added.join(', ')}`] : []),
    ...(dropped.length > 0 ? [t('ohne {{dropped}}', { dropped: dropped.join(', ') })] : []),
  ];
  const named = picked.length > 0 ? t('Filter: {{picked}}', { picked: picked.join(' | ') }) : null;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon weight={named ? 'fill' : 'regular'} />}
        label={named ?? t('Filtern')}
        word={t('Filter')}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        <DropdownMenuGroup
          aria-label={t('Status')}
          selectionMode="multiple"
          selectedKeys={[
            ...(inbox.triage ? [TRIAGE_PARAM] : []),
            ...inbox.statuses,
            ...(inbox.archive ? [ARCHIVE_PARAM] : []),
          ]}
          onSelectionChange={(keys) =>
            inbox.setShown({
              statuses: TODO_STATUSES.filter((status) => keys === 'all' || keys.has(status)),
              triage: keys === 'all' || keys.has(TRIAGE_PARAM),
              archive: keys === 'all' || keys.has(ARCHIVE_PARAM),
            })
          }
        >
          <DropdownMenuItem id={TRIAGE_PARAM} textValue={t('Eingang')}>
            <TicketIcon className="text-accent-violet" />
            <span>{t('Eingang')}</span>
          </DropdownMenuItem>
          {TODO_STATUSES.map((status) => (
            <DropdownMenuItem key={status} id={status} textValue={TODO_STATUS_LABELS[status]}>
              <StatusMark status={status} />
              <span>{TODO_STATUS_LABELS[status]}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem id={ARCHIVE_PARAM} textValue={t('Archiv')}>
            <ArchiveIcon />
            <span>{t('Archiv')}</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {named && (
          <FilterReset
            onReset={() => inbox.setShown({ statuses: inbox.usual, triage: true, archive: false })}
          />
        )}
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
      aria-label={t('Mir zugeteilt')}
      aria-pressed={mine}
      isOn={mine}
      onPress={() => setMine(!mine)}
    >
      {t('Meine')}
    </BottomNavAction>
  ) : (
    <Toggle
      aria-label={t('Mir zugeteilt')}
      isSelected={mine}
      onChange={setMine}
      className="shrink-0"
    >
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
        label={t('Ansicht')}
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
  const add = useAddTodo(inbox, area);
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2">
      <TodoViews inbox={inbox} />
      <PageTools className="pl-8">
        <ViewSearch
          label={t('Aufgaben durchsuchen')}
          value={inbox.query}
          onChange={inbox.setQuery}
          fill
        />
        <MineToggle />
        <TodoFilter inbox={inbox} />
        {canAdd && (
          <HeadButton label={t('Neue Aufgabe')} icon={ListPlusIcon} onPress={() => add()} />
        )}
      </PageTools>
    </div>
  );
}

/**
 * „Neue Aufgabe“: in the panel beside the page, its row in the view at once and changing with it (the
 * user, 2026-12-28) – where the title points, given to oneself under „Mir zugeteilt“.
 */
function useAddTodo(inbox: TodoInboxState, area: CloudArea | null) {
  const ui = useCloud();
  const { target, assignedOnly, projectId } = usePlaced(area);
  const { start } = useNewTodo();
  const panel = useShownTodo();
  return (
    fields: {
      status?: TodoStatus;
      areaId?: string | null;
      projectId?: string | null;
      milestoneId?: string | null;
    } = {},
  ) => {
    const status = fields.status ?? FIRST;
    const id = start({
      areaId: placeIdOf(target),
      projectId,
      milestoneId: null,
      assigneeIds: assignedOnly ? [ui.userId] : [],
      ...fields,
      status,
    });
    inbox.setQuery('');
    // Filtered away, its status is shown again: its row would be nowhere.
    panel.close(id, !!panel.id, (after) => {
      if (!inbox.statuses.includes(status))
        sayShown(after, { ...inbox, statuses: [...inbox.statuses, status] }, inbox.usual);
    });
  };
}

/** The view under it – list, board or timeline – of the to-dos the filter and search leave. */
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
  const add = useAddTodo(inbox, area);
  const panel = useShownTodo();
  // Its columns' heads searched in, as Post's (the user, 2026-12-21): what each holds narrows it.
  const {
    column: typeColumn,
    within,
    searching,
  } = useColumnSearch(NO_TODO_COLUMNS, `${area?.id ?? ''}:${target?.id ?? ''}:${projectId ?? ''}`);
  // The „Archiv“ (the user, 2026-12-28): finished as long ago as the settings say, its own group
  // and column; what waits in the „Eingang“ stays there.
  const [archiveDays] = useArchiveDays();
  const archived = (todo: Todo) => !inInbox(todo, ui.userId) && isArchivedTodo(todo, archiveDays);
  // „Eingang“ and „Archiv“ shown by their own choice in the filter, the others by their status. A
  // search goes through what is shown, no further (the user, 2026-12-28).
  const shown = (todos ?? []).filter((todo) =>
    inInbox(todo, ui.userId)
      ? inbox.triage
      : archived(todo)
        ? inbox.archive
        : inbox.statuses.includes(todo.status),
  );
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
  // top until taken in or declined – Linear's triage. One's own first, then what waits for another
  // (the user, 2026-12-28): every violet mark stands there.
  const waits = (todo: Todo) => inInbox(todo, ui.userId);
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
  // Theirs under them in turn; one folded takes all under it along.
  const withOpen = (here: readonly Todo[], level = 0, leave = false): ListRow[] =>
    here.flatMap((todo) => [
      { todo, level, leave },
      ...(subtasks.shown(todo.id)
        ? withOpen(under(todo), level + 1, leave || subtasks.closing(todo.id))
        : []),
    ]);
  const waiting = ownFirst(top.filter(waits), ui.userId);
  const byStatus = (status: TodoStatus) =>
    top.filter((todo) => !waits(todo) && !archived(todo) && todo.status === status);
  const old = top.filter(archived);
  const ordered =
    inbox.view === 'list'
      ? withOpen([
          ...waiting,
          ...LIST_ORDER.filter((status) => inbox.statuses.includes(status)).flatMap(byStatus),
          ...old,
        ]).map((row) => row.todo)
      : [];
  const { picks, dialog } = useTodoPicks(ordered);
  const selection = usePagePicks(picks) ?? undefined;
  const ids = ordered.map((todo) => todo.id);
  const came = useCameIn(ids);
  // Asked once for all rows.
  const phone = useMediaQuery(NARROW_QUERY);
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
  // A timeline with milestones shows even with no to-do: its lines are typed into.
  const timelineStands = inbox.view === 'timeline' && milestones.length > 0;
  const empty =
    list.length > 0 || timelineStands ? null : inbox.query.trim() && shown.length > 0 ? (
      <Empty
        icon={MagnifyingGlassIcon}
        title={t('Keine Treffer für „{{query}}“', { query: inbox.query.trim() })}
        message={t('Gesucht wird im Titel, in der Beschreibung und nach wem sie gegeben ist.')}
      />
    ) : todos.length > 0 ? (
      <Empty
        icon={FunnelIcon}
        title={t('Nichts im Filter')}
        message={t('Keine Aufgabe hier passt zum Filter.')}
      />
    ) : (
      <Empty
        icon={ListChecksIcon}
        title={assignedOnly ? t('Nichts zugeteilt') : t('Noch keine Aufgabe')}
        message={
          assignedOnly
            ? t('Dir ist hier keine Aufgabe zugeteilt.')
            : t('Hier steht noch keine Aufgabe.')
        }
      />
    );
  if (inbox.view === 'board')
    return (
      <div className={cn('flex min-h-0 flex-1 flex-col', LIST_AT_FOOT)}>
        {empty && inbox.query.trim() ? (
          empty
        ) : (
          <TodoBoard
            todos={list}
            statuses={inbox.statuses}
            archived={archived}
            archive={inbox.archive}
            onOpen={openTodo}
            add={addable ? (status) => add({ status }) : undefined}
          />
        )}
      </div>
    );
  if (inbox.view === 'timeline')
    return (
      <div
        className={cn(
          'head-room head-wide flex min-h-0 flex-1 flex-col overflow-y-auto',
          LIST_AT_FOOT,
        )}
      >
        {empty ? (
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
                ? (milestone) => () =>
                    add(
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
      {withOpen(here).map(({ todo, level, leave }) => (
        <TodoInboxRow
          key={todo.id}
          todo={todo}
          phone={phone}
          open={panel.id === todo.id}
          selection={selection}
          level={level}
          {...(level > 0 && { under: { appear: came.has(todo.id), leave } })}
          {...(under(todo).length > 0 && {
            fold: {
              open: subtasks.shown(todo.id) && !subtasks.closing(todo.id),
              onToggle: () => subtasks.toggle(todo.id, withOpen(under(todo)).length),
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
      <ColumnLabel
        label={t('Nr.')}
        search={typeColumn('number')}
        afterMark
        className="w-19 shrink-0"
      />
      <ColumnLabel label={t('Titel')} search={typeColumn('title')} className={COLUMNS.title} />
      <ColumnLabel label={t('Beschreibung')} search={typeColumn('text')} className={COLUMNS.text} />
      <ColumnLabel label={t('Ort')} search={typeColumn('place')} className={COLUMNS.place} />
      <ColumnLabel
        label={t('Projekt')}
        search={typeColumn('project')}
        className={COLUMNS.project}
      />
      <ColumnLabel label={t('Zuständig')} search={typeColumn('who')} className={COLUMNS.who} />
      <ColumnLabel label={t('Fällig')} className={COLUMNS.due} />
      <span className={cn('ml-auto flex items-center gap-2', DATE_COLUMN)}>
        <ColumnLabel label={t('Geändert')} className="ml-auto @max-lg:hidden" />
        {/* The rows' menu. */}
        <span aria-hidden className={cn('w-8 shrink-0', rowDotsClass)} />
      </span>
    </ListHeader>
  );
  return (
    <div className="head-wide relative flex min-h-0 flex-1 overflow-x-clip">
      {dialog}
      <div className={cn('@container flex min-h-0 min-w-0 flex-1 flex-col', LIST_AT_FOOT)}>
        <UnderHead>{columnNames}</UnderHead>
        {/* Its groups one empty row apart (`gap-10`: 4 + 32 + 4; a tablet's `gap-11`), every row level with a side bar
            row (the user, 2026-12-21). */}
        <div
          className={cn(
            'head-list head-room relative flex min-h-0 flex-1 flex-col gap-10 overflow-x-clip overflow-y-auto overscroll-contain rounded-t-md pointer-coarse:gap-11',
            LIST_FOOT_ROOM,
          )}
        >
          {empty
            ? empty
            : [
                waiting.length > 0 && (
                  <Group
                    key="eingang"
                    lead={<TicketIcon className="size-3.5 shrink-0 text-accent-violet" />}
                    title={t('Eingang')}
                    count={waiting.length}
                    list={rows(t('Eingang'), waiting)}
                  />
                ),
                ...LIST_ORDER.filter((status) => inbox.statuses.includes(status)).map((status) => {
                  const here = byStatus(status);
                  if (here.length === 0) return null;
                  const name = TODO_STATUS_LABELS[status];
                  return (
                    // By status, as the board's columns (the user, 2026-12-21): its „+“ begins one in it.
                    <Group
                      key={status}
                      lead={<StatusMark status={status} />}
                      title={name}
                      count={here.length}
                      add={addable && isOpenTodo(status) ? () => add({ status }) : undefined}
                      list={rows(name, here)}
                    />
                  );
                }),
                old.length > 0 && (
                  <Group
                    key="archiv"
                    lead={<ArchiveIcon className="size-3.5 shrink-0 text-muted-foreground" />}
                    title={t('Archiv')}
                    count={old.length}
                    list={rows(t('Archiv'), old)}
                  />
                ),
              ]}
        </div>
      </div>
    </div>
  );
}

/** The „Eingang“ as list and board show it: one's own on top, below it what waits for others. */
const ownFirst = (todos: readonly Todo[], userId: string) => [
  ...todos.filter((todo) => waitsFor(todo, userId)),
  ...todos.filter((todo) => !waitsFor(todo, userId)),
];

/** What a dragged card carries: its id (dropped into another column, its status changes). */
const TODO_DRAG = 'application/x-eigen-todo';

/**
 * The board (the user, 2026-12-21): a column per status the filter shows, in their order; a card
 * dragged into another column takes its status (React Aria's drag and drop, by the keys too).
 */
function TodoBoard({
  todos,
  statuses,
  archived,
  archive,
  onOpen,
  add,
}: {
  todos: readonly Todo[];
  statuses: readonly TodoStatus[];
  /** Whether it stands in the „Archiv“. */
  archived: (todo: Todo) => boolean;
  /** Its column stands: the filter asks for it. */
  archive: boolean;
  /** A card's press or Enter opens it beside the page. */
  onOpen: (id: string) => void;
  add: ((status: TodoStatus) => void) | undefined;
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
  const waiting = ownFirst(
    todos.filter((todo) => inInbox(todo, ui.userId)),
    ui.userId,
  );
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
      {TODO_STATUSES.filter((status) => statuses.includes(status)).map((status) => (
        <BoardColumn
          key={status}
          column={status}
          todos={todos.filter(
            (todo) => !waiting.includes(todo) && !archived(todo) && todo.status === status,
          )}
          onMove={move}
          onOpen={onOpen}
          add={add && isOpenTodo(status) ? () => add(status) : undefined}
        />
      ))}
      {archive && (
        <BoardColumn
          column="archive"
          todos={todos.filter(archived)}
          onMove={move}
          onOpen={onOpen}
          add={undefined}
        />
      )}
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
  /** A status, or the „Eingang“ or „Archiv“ (nothing is dropped into them). */
  column: TodoStatus | 'triage' | 'archive';
  todos: readonly Todo[];
  onMove: (id: string, status: TodoStatus) => void;
  onOpen: (id: string) => void;
  add: (() => void) | undefined;
}) {
  const ui = useCloud();
  const status = column === 'triage' || column === 'archive' ? null : column;
  const name = status
    ? TODO_STATUS_LABELS[status]
    : column === 'triage'
      ? t('Eingang')
      : t('Archiv');
  const dropped = async (items: readonly DropItem[]) => {
    if (!status) return;
    for (const item of items)
      if (item.kind === 'text' && item.types.has(TODO_DRAG))
        onMove(await item.getText(TODO_DRAG), status);
  };
  const phone = useMediaQuery(NARROW_QUERY);
  const { dragAndDropHooks } = useDragAndDrop({
    // Not on a phone: held, a card opens its menu, as a file's row – its mark sets the status.
    isDisabled: phone,
    getItems: (keys) =>
      todos
        .filter(
          (todo) =>
            keys.has(todo.id) &&
            todo.canEdit &&
            // Out of the „Eingang“ only one's own: another's is theirs to take in.
            (column !== 'triage' || waitsFor(todo, ui.userId)),
        )
        .map((todo) => ({ [TODO_DRAG]: todo.id, 'text/plain': todo.title })),
    acceptedDragTypes: status ? [TODO_DRAG] : [],
    getDropOperation: () => 'move',
    // An empty card where it would land, not a line (the user, 2026-12-21).
    renderDropIndicator: (target) => (
      <GridListDropBox target={target} className={cn('shrink-0', threeRowsClass)} />
    ),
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
        {status ? (
          <StatusMark status={status} />
        ) : column === 'triage' ? (
          <TicketIcon className="size-3.5 shrink-0 text-accent-violet" />
        ) : (
          <ArchiveIcon className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">{todos.length}</span>
        {add && (
          <Button
            aria-label={t('Neue Aufgabe in „{{name}}“', { name })}
            title={t('Neue Aufgabe in „{{name}}“', { name })}
            size="icon"
            variant="ghost"
            onPress={add}
            className="ml-auto shrink-0"
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      <GridList
        aria-label={name}
        items={todos}
        dragAndDropHooks={dragAndDropHooks}
        renderEmptyState={() => null}
        onAction={(key) => onOpen(String(key))}
        className="flex min-h-26 pointer-coarse:min-h-29 flex-1 flex-col gap-1 overflow-y-auto rounded-xl pb-(--app-foot) data-drop-target:ring-2 data-drop-target:ring-primary"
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
      dragLabel={t('„{{title}}“ ziehen', { title: todo.title })}
      {...(todo.canEdit && menuProps)}
      // The card itself shadcn's muted Item as it ships (the user, 2026-12-21): its grey, round,
      // room and rows (header, title, footer); the row round it only what is dragged and focused.
      className={cn('shrink-0', threeRowsClass, restingRowClass, ROW_MENU_CLASS)}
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
            <span className={cn('text-xs tabular-nums', quiet)}>{todoNumber(todo)}</span>
            <SubtaskProgress todo={todo} lit={shownBeside} />
          </span>
          {todo.dueOn && (
            <span className={cn('text-xs tabular-nums', overdue ? 'text-destructive' : quiet)}>
              {dueLabel(todo.dueOn)}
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
          {todo.assignees.length > 0 ? (
            <AssigneeFaces todo={todo} />
          ) : (
            todo.assigneeAgent && <PersonSimpleTaiChiIcon className="size-4 shrink-0" />
          )}
        </ItemFooter>
      </Item>
    </GridListItem>
  );
}

/** A row of the list: how many stand over it, and whether it folds away. */
interface ListRow {
  todo: Todo;
  level: number;
  leave: boolean;
}
/** A mark's room (24px) more on each level (`MAX_TODO_LEVELS`). */
const LEVEL_INSET = ['', 'pl-6', 'pl-12', 'pl-18'];

/** One to-do as Post's row: its state as the mark, then its columns. */
function TodoInboxRow({
  todo,
  phone,
  open: shownBeside,
  selection,
  level,
  under,
  fold,
  onPress,
}: {
  todo: Todo;
  /** No „…“ at its end (`rowDotsClass`): not made there at all, a long list opens sooner. */
  phone: boolean;
  /** Open beside the page. */
  open: boolean;
  /** How many stand over it, one under the other. */
  level: number;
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
  const { props, contextMenu, selected, alone } = useListItem(todo, todo.canEdit, selection);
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
      <span className={cn('text-xs tabular-nums', quiet, COLUMNS.number)}>{todoNumber(todo)}</span>
      {/* A sub-task's title one mark's room in, on each level: whose it is stands over it. The whole row's height,
          its button's room for a finger with it. */}
      <span
        className={cn('flex items-center gap-2 self-stretch', COLUMNS.title, LEVEL_INSET[level])}
      >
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
        {todo.assignees.length > 0 ? (
          <>
            <AssigneeFaces todo={todo} />
            <span className="truncate">{assigneeNames(todo)}</span>
          </>
        ) : (
          todo.assigneeAgent && (
            <>
              <PersonSimpleTaiChiIcon className="size-4 shrink-0" />
              <span className="truncate">{todo.assigneeAgent.title}</span>
            </>
          )
        )}
      </span>
      <span
        className={cn('text-xs tabular-nums', overdue ? 'text-destructive' : quiet, COLUMNS.due)}
      >
        {todo.dueOn && dueLabel(todo.dueOn)}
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
        {!phone && (
          <span className="flex w-8 shrink-0 justify-center">
            <TodoActions todo={todo} button />
          </span>
        )}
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
        !under && restingRowClass,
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
              label: t('Annehmen'),
              icon: <CheckIcon />,
              tone: 'green',
              leaves: 'first',
              onSelect: () => triage.accept([todo]),
            },
          ]}
          trail={[
            {
              label: t('Ablehnen'),
              icon: <XCircleIcon />,
              tone: 'red',
              // Asked for a reason first, it stays until that is said.
              leaves: !triage.asks(todo) && 'first',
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
