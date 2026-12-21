import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { isOpenTodo, TODO_STATUS_LABELS, type Todo, type TodoStatus } from '@slider/shared';
import { ListChecksIcon, MagnifyingGlassIcon, PlusIcon, RobotIcon } from '@phosphor-icons/react';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { SegmentedControl } from '@/components/segmented-control';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { Spinner } from '@/components/ui/spinner';
import { Empty as UiEmpty } from '@/components/ui/empty';
import { UserAvatar } from '@/components/user-avatar';
import { useCreateTodo, useTodos } from '@/lib/api';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { dateTimeOf } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { useCloud } from '../../hooks/useCloud';
import { useAssignedOnly } from '../../lib/scopes';
import { AreaDot } from '../AreaDot';
import { LIST_AT_FOOT, LIST_FOOT_ROOM } from '../CloudPage';
import { Empty } from '../Empty';
import { useContextMenuAt } from '../../hooks/useContextMenuAt';
import { TodoActions } from './TodoActions';
import { StatusMark } from './TodoMarks';
import {
  AssignedFilter,
  MeAvatar,
  NewTodoRow,
  StatusPicker,
  todosSaying,
  useChange,
  useTodoPlace,
  type TodosArrival,
} from './TodoList';

/**
 * „Aufgaben“ laid out as Post (the user, 2026-12-21): the statuses as Post's folders in the row
 * under the title, on its right the search, „Mir zugeteilt“ and „Neue Aufgabe“; under it one flat
 * list with its column names standing still. Opening one comes later – a row opens nothing yet.
 */

/** The statuses as tabs, as Post's folders: what is to do first, the finished last. */
const TABS = ['todo', 'in_progress', 'backlog', 'done', 'canceled'] as const;
const FIRST: TodoStatus = 'todo';

/** The date and the row's menu, as Post's (`MailInbox`): „17. Dez 26 08:25“. */
const DATE_COLUMN = 'w-40 shrink-0';
const COLUMNS = {
  number: 'w-10 shrink-0',
  title: 'w-80 min-w-0 overflow-hidden',
  text: 'min-w-0 flex-1 overflow-hidden',
  place: 'w-36 min-w-0 overflow-hidden',
  who: 'w-36 min-w-0 overflow-hidden',
  due: 'w-16 shrink-0',
};

const dueFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const today = () => new Date().toLocaleDateString('sv-SE');

/** What the page's head row and its list share: the tab, the search, a new one being typed. */
export function useTodoInbox() {
  const [params, setParams] = useSearchParams();
  const said = params.get('status');
  const status = TABS.find((each) => each === said) ?? FIRST;
  const setStatus = (next: TodoStatus) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        if (next === FIRST) after.delete('status');
        else after.set('status', next);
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
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [arrival]);
  // New ones are open: from a finished tab it goes to „Zu tun“, where it will stand.
  const add = () => {
    if (!isOpenTodo(status)) setStatus(FIRST);
    setQuery('');
    setAdding(true);
  };
  return { status, setStatus, query, setQuery, adding, setAdding, add };
}
export type TodoInboxState = ReturnType<typeof useTodoInbox>;

/** The to-dos of the open tab (the title's): one's own and the areas', „Mir zugeteilt“ on. */
function usePlaced() {
  const ui = useCloud();
  const todos = useTodos(ui.workspace.id, null);
  const { scope, target, lost } = useTodoPlace(null);
  const [assignedOnly] = useAssignedOnly();
  const all = todos.data;
  const placed = !all
    ? undefined
    : !scope
      ? all
      : lost
        ? []
        : all.filter((todo) => todo.areaId === (target?.id ?? null));
  const shown = assignedOnly ? placed?.filter((todo) => todo.assignee?.id === ui.userId) : placed;
  return { todos: shown, target, lost, assignedOnly };
}

/** The row under the title, as Post's (`MailToolbar`): the statuses, then search and „Neu“. */
export function TodoToolbar({ inbox }: { inbox: TodoInboxState }) {
  const { todos, target, lost } = usePlaced();
  const canAdd = !lost && (!target || target.access === 'edit' || target.access === 'manage');
  const countOf = (status: TodoStatus) => {
    const count = todos?.filter((todo) => todo.status === status).length ?? 0;
    return count > 0 ? count : undefined;
  };
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
      <div className="flex max-w-full min-w-0">
        <SegmentedControl<TodoStatus>
          label="Status"
          value={inbox.status}
          onChange={inbox.setStatus}
          segments={TABS.map((status) => ({
            value: status,
            label: TODO_STATUS_LABELS[status],
            lead: <StatusMark status={status} />,
            count: countOf(status),
          }))}
        />
      </div>
      <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
        <ViewSearch
          label="Aufgaben durchsuchen"
          value={inbox.query}
          onChange={inbox.setQuery}
          fill
          className="max-sm:order-last"
        />
        <AssignedFilter />
        {canAdd && (
          <Button className="shrink-0" onPress={inbox.add}>
            <PlusIcon data-icon="inline-start" />
            <span className="max-sm:sr-only">Neue Aufgabe</span>
          </Button>
        )}
      </div>
    </div>
  );
}

/** The list under it, as Post's (`MailBody`): column names standing still, the rows scrolling. */
export function TodoInbox({ inbox }: { inbox: TodoInboxState }) {
  const ui = useCloud();
  const { todos, target, assignedOnly } = usePlaced();
  const create = useCreateTodo(ui.workspace.id);
  const columnNames = (
    <ListHeader className="flex gap-3">
      <ColumnLabel label="Nr." afterMark className="w-19 shrink-0" />
      <ColumnLabel label="Titel" className={COLUMNS.title} />
      <ColumnLabel label="Beschreibung" className={COLUMNS.text} />
      <ColumnLabel label="Ort" className={COLUMNS.place} />
      <ColumnLabel label="Zuständig" className={COLUMNS.who} />
      <ColumnLabel label="Fällig" className={COLUMNS.due} />
      <span className={cn('ml-auto flex items-center justify-end gap-2', DATE_COLUMN)}>
        <ColumnLabel label="Geändert" className="justify-end" />
        <span aria-hidden className="w-8 shrink-0" />
      </span>
    </ListHeader>
  );
  if (!todos)
    return (
      <UiEmpty aria-busy>
        <Spinner />
      </UiEmpty>
    );
  const here = todos.filter((todo) => todo.status === inbox.status);
  const list = todosSaying(here, inbox.query).toSorted((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const name = TODO_STATUS_LABELS[inbox.status];
  return (
    <div className="relative flex min-h-0 flex-1 overflow-x-clip">
      <div className={cn('@container flex min-h-0 min-w-0 flex-1 flex-col', LIST_AT_FOOT)}>
        <div className="shrink-0">{columnNames}</div>
        <div
          className={cn(
            'relative flex min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto overscroll-contain rounded-t-md',
            LIST_FOOT_ROOM,
          )}
        >
          {inbox.adding && (
            // Over the list, not in it: a field among the items would lose its keys to the list.
            <div className="mb-1">
              <NewTodoRow
                placeholder={`Neue Aufgabe in „${name}“ …`}
                onClose={() => inbox.setAdding(false)}
                onAdd={(title) =>
                  create.mutate(
                    {
                      title,
                      status: inbox.status,
                      areaId: target?.id ?? null,
                      projectId: null,
                      milestoneId: null,
                      ...(assignedOnly ? { assigneeId: ui.userId } : {}),
                    },
                    { onError: (error) => ui.notify(error.message, 'danger') },
                  )
                }
              />
            </div>
          )}
          {list.length === 0 ? (
            inbox.query.trim() && here.length > 0 ? (
              <Empty
                icon={MagnifyingGlassIcon}
                title={`Keine Treffer für „${inbox.query.trim()}“`}
                message="Gesucht wird im Titel, in der Beschreibung und nach wem sie gegeben ist."
              />
            ) : (
              !inbox.adding && (
                <Empty
                  icon={ListChecksIcon}
                  title={`Nichts in „${name}“`}
                  message={
                    assignedOnly
                      ? 'Dir ist hier keine Aufgabe mit diesem Status zugeteilt.'
                      : 'Hier steht keine Aufgabe mit diesem Status.'
                  }
                />
              )
            )
          ) : (
            <GridList aria-label={name} className={cn('@container w-full', pageRowsClass)}>
              {list.map((todo) => (
                <TodoInboxRow key={todo.id} todo={todo} />
              ))}
            </GridList>
          )}
        </div>
      </div>
    </div>
  );
}

/** One to-do as Post's row: its state as the mark, then its columns – it opens nothing yet. */
function TodoInboxRow({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const change = useChange(todo);
  const { onContextMenu, ...contextMenu } = useContextMenuAt();
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const open = isOpenTodo(todo.status);
  const overdue = todo.dueOn !== null && open && todo.dueOn < today();
  const tone = open ? 'text-foreground' : 'text-muted-foreground';
  return (
    <GridListItem
      id={todo.id}
      textValue={todo.title}
      onContextMenu={(event) => {
        if (todo.canEdit) onContextMenu(event);
      }}
      className={cn(pageRowClass, 'flex gap-3')}
    >
      <TodoActions todo={todo} {...contextMenu} />
      <span {...itemControlProps} className={rowMarkClass}>
        <StatusPicker todo={todo} onChange={change} />
      </span>
      <span className={cn('text-xs text-muted-foreground tabular-nums', COLUMNS.number)}>
        #{todo.number}
      </span>
      <span
        className={cn('truncate text-sm font-semibold', COLUMNS.title, tone)}
        title={todo.title}
      >
        {todo.title}
      </span>
      <span className={cn('truncate text-sm text-muted-foreground', COLUMNS.text)}>
        {todo.description.replace(/\s+/g, ' ').trim()}
      </span>
      <span
        className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.place)}
      >
        {area ? <AreaDot color={area.color} /> : <MeAvatar />}
        <span className="truncate">
          {area ? (todo.project ? `${area.name} | ${todo.project.name}` : area.name) : 'Meine'}
        </span>
      </span>
      <span className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.who)}>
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
        className={cn(
          'text-xs tabular-nums',
          overdue ? 'text-destructive' : 'text-muted-foreground',
          COLUMNS.due,
        )}
      >
        {todo.dueOn && dueFormat.format(new Date(`${todo.dueOn}T12:00:00`))}
      </span>
      <span
        {...itemControlProps}
        className={cn('relative ml-auto flex items-center justify-end gap-2', DATE_COLUMN)}
      >
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {dateTimeOf(todo.updatedAt)}
        </span>
        <span className="flex w-8 shrink-0 justify-center">
          <TodoActions todo={todo} button />
        </span>
      </span>
    </GridListItem>
  );
}
