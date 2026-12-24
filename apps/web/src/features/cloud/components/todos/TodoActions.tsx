import { useState, type ReactNode } from 'react';
import {
  TODO_PRIORITIES,
  TODO_PRIORITY_LABELS,
  TODO_STATUS_LABELS,
  TODO_STATUSES,
  waitsFor,
  type Todo,
  type TodoChange,
} from '@slider/shared';
import {
  useCloudPeople,
  useDeleteTodos,
  useProjects,
  useTodoActivity,
  useUpdateTodo,
} from '@/lib/api';
import { withCount } from '@/lib/format';
import { useCloud } from '../../hooks/useCloud';
import { NO_PROJECT } from '../../lib/scopes';
import type { CloudPicks } from '../CloudPage';
import { iso, plus, todayNoon } from '../calendar/days';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import {
  CalendarBlankIcon,
  CheckIcon,
  ClockIcon,
  LayoutIcon,
  TrashIcon,
  TicketIcon,
  UserIcon,
  XCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PriorityMark, StatusMark } from './TodoMarks';
import { peopleFor } from './TodoList';
import { useTodoTriage } from './useTodoTriage';

/**
 * „Aufgabe löschen?“ – asked the same for one (its menu) and for several picked together. Their
 * rows are gone at once: the toast says how it went.
 */
function DeleteTodosDialog({ todos, onClose }: { todos: readonly Todo[]; onClose: () => void }) {
  const ui = useCloud();
  const remove = useDeleteTodos(ui.workspace.id);
  const [first] = todos;
  const single = todos.length === 1 && first;
  return (
    <ConfirmDialog
      onClose={onClose}
      title={single ? `„${first.title}“ löschen?` : `${todos.length} Aufgaben löschen?`}
      description={
        single ? (
          'Die Aufgabe ist dann für alle weg.'
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-0.5 text-foreground">
              {todos.map((todo) => (
                <li key={todo.id} className="truncate">
                  „{todo.title}“
                </li>
              ))}
            </ul>
            <span>Sie sind dann für alle weg.</span>
          </div>
        )
      }
      confirmLabel="Löschen"
      confirmIcon={TrashIcon}
      onConfirm={() => {
        onClose();
        remove.mutateAsync(todos.map((todo) => todo.id)).then(
          () =>
            ui.notify(single ? `„${first.title}“ gelöscht` : `${todos.length} Aufgaben gelöscht`),
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }}
    />
  );
}

/**
 * A to-do's actions, as an agent's (`AgentActions`): „Löschen“ for who may change it, before it,
 * waiting in one's „Eingang“, „Annehmen“ and „Ablehnen“. As the ⋯ of
 * its open panel (`button`) and at `contextAt` for a right click on its tile or row. Nothing for
 * who may not – the browser's own menu then.
 */
export function TodoActions({
  todo,
  button = false,
  contextAt = null,
  onContextClose,
}: {
  todo: Todo;
  button?: boolean;
  contextAt?: { x: number; y: number } | null;
  onContextClose?: () => void;
}) {
  const ui = useCloud();
  const triage = useTodoTriage();
  const [deleting, setDeleting] = useState(false);
  if (!todo.canEdit) return null;
  const waiting = waitsFor(todo, ui.userId);
  const actions: MenuAction[] = [
    ...(waiting
      ? [
          { label: 'Annehmen', icon: <CheckIcon />, onSelect: () => triage.accept([todo]) },
          { label: 'Ablehnen', icon: <XCircleIcon />, onSelect: () => triage.decline([todo]) },
        ]
      : []),
    {
      label: 'Löschen',
      icon: <TrashIcon />,
      tone: 'danger',
      divider: waiting,
      onSelect: () => setDeleting(true),
    },
  ];
  return (
    <>
      {button && <ActionMenu label="Mehr zur Aufgabe" actions={actions} />}
      {contextAt && onContextClose && (
        <ActionContextMenu
          label={`Aktionen für „${todo.title}“`}
          actions={actions}
          at={contextAt}
          onClose={onContextClose}
        />
      )}
      {triage.dialog}
      {deleting && <DeleteTodosDialog todos={[todo]} onClose={() => setDeleting(false)} />}
    </>
  );
}

/**
 * To-dos picked together on a list of them, as agents are (`useAgentPicks`): what the page picks
 * (`usePagePicks`) and what can be done with them – as Linear changes several at once: status,
 * priority, who has it, when it is due, its project (all in one place), „Löschen“ – each for
 * those one may change. `todos`: those shown, in their order. Show `dialog` on the page.
 */
export function useTodoPicks(todos: readonly Todo[]): { picks: CloudPicks; dialog: ReactNode } {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  const inbox = useTodoTriage();
  const people = useCloudPeople(ui.workspace.id).data ?? [];
  const projects = useProjects(ui.workspace.id).data ?? [];
  const [deleting, setDeleting] = useState<readonly Todo[] | null>(null);
  const pickedOf = (ids: readonly string[]) => todos.filter((todo) => ids.includes(todo.id));
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  return {
    picks: {
      ids: todos.map((todo) => todo.id),
      label: 'Ausgewählte Aufgaben',
      // One picked is open beside the page: what can be done with it stands there.
      beside: true,
      actions: (ids) => {
        const picked = pickedOf(ids);
        const editable = picked.filter((todo) => todo.canEdit);
        const label = (name: string) => withCount(name, editable.length, picked.length);
        const none = editable.length === 0;
        // Each one changed that is not so already – one request each, at once on the page; each
        // one refused says so (`mutate`'s own callbacks come for the last alone).
        const set = (change: TodoChange, already: (todo: Todo) => boolean) => () => {
          for (const todo of editable)
            if (!already(todo)) void update.mutateAsync({ id: todo.id, change }).catch(fail);
        };
        const areas = ui.home?.areas ?? [];
        // Who may do every one of them (on one's own only oneself).
        const candidates = people.filter((person) =>
          editable.every((todo) =>
            peopleFor(
              todo,
              [person],
              areas.find((area) => area.id === todo.areaId),
              areas,
              ui.userId,
            ).includes(person),
          ),
        );
        // A project only where all stand in one place: another place has other projects.
        const places = new Set(editable.map((todo) => todo.areaId));
        const [place] = places;
        const placeProjects =
          places.size === 1 ? projects.filter((each) => each.areaId === (place ?? null)) : null;
        const today = todayNoon();
        const days: [string, string | null][] = [
          ['Heute', iso(today)],
          ['Morgen', iso(plus(today, 1))],
          ['Nächsten Montag', iso(plus(today, (8 - today.getDay()) % 7 || 7))],
          ['In einer Woche', iso(plus(today, 7))],
          ['Kein Datum', null],
        ];
        // In the „Eingang“: taken in or declined together.
        const waiting = editable.filter((todo) => waitsFor(todo, ui.userId));
        const triage: MenuAction[] =
          waiting.length > 0
            ? [
                {
                  label: withCount('Annehmen', waiting.length, picked.length),
                  icon: <CheckIcon />,
                  onSelect: () => inbox.accept(waiting),
                },
                {
                  label: withCount('Ablehnen', waiting.length, picked.length),
                  icon: <XCircleIcon />,
                  onSelect: () => inbox.decline(waiting),
                },
              ]
            : [];
        return [
          ...triage,
          {
            label: label('Status'),
            icon: <StatusMark status="in_progress" />,
            disabled: none,
            onSelect: () => undefined,
            submenu: TODO_STATUSES.map((status) => ({
              label: TODO_STATUS_LABELS[status],
              icon: <StatusMark status={status} />,
              onSelect: set({ status }, (todo) => todo.status === status),
            })),
          },
          {
            label: label('Priorität'),
            icon: <PriorityMark priority={3} />,
            disabled: none,
            onSelect: () => undefined,
            submenu: TODO_PRIORITIES.map((priority) => ({
              label: TODO_PRIORITY_LABELS[priority],
              icon: <PriorityMark priority={priority} />,
              onSelect: set({ priority }, (todo) => todo.priority === priority),
            })),
          },
          {
            label: label('Zuständig'),
            icon: <UserIcon />,
            disabled: none,
            onSelect: () => undefined,
            submenu: [
              {
                label: 'Niemand',
                icon: <UserIcon />,
                onSelect: set({ assigneeId: null }, (todo) => todo.assignee === null),
              },
              ...candidates.map((person, at) => ({
                label: person.id === ui.userId ? `${person.name} (ich)` : person.name,
                key: person.id,
                icon: <UserAvatar author={person} size="sm" nativeTitle={false} />,
                divider: at === 0,
                onSelect: set({ assigneeId: person.id }, (todo) => todo.assignee?.id === person.id),
              })),
            ],
          },
          {
            label: label('Fällig'),
            icon: <ClockIcon />,
            disabled: none,
            onSelect: () => undefined,
            submenu: days.map(([name, dueOn]) => ({
              label: name,
              icon: dueOn ? <CalendarBlankIcon /> : <XIcon />,
              divider: dueOn === null,
              onSelect: set({ dueOn }, (todo) => todo.dueOn === dueOn),
            })),
          },
          ...(placeProjects
            ? [
                {
                  label: label('Projekt'),
                  icon: <LayoutIcon />,
                  disabled: none,
                  onSelect: () => undefined,
                  submenu: [
                    {
                      label: NO_PROJECT,
                      icon: <LayoutIcon />,
                      onSelect: set({ projectId: null }, (todo) => todo.project === null),
                    },
                    ...placeProjects.map((project) => ({
                      label: project.name,
                      key: project.id,
                      icon: <LayoutIcon />,
                      onSelect: set(
                        { projectId: project.id },
                        (todo) => todo.project?.id === project.id,
                      ),
                    })),
                  ],
                },
              ]
            : []),
          {
            label: label('Löschen'),
            icon: <TrashIcon />,
            tone: 'danger',
            divider: true,
            disabled: none,
            onSelect: () => setDeleting(editable),
          },
        ];
      },
      // As for files: ⌫ only when all of them are one's to delete.
      remove: (ids) => {
        const picked = pickedOf(ids);
        return picked.length > 0 && picked.every((todo) => todo.canEdit)
          ? () => setDeleting(picked)
          : undefined;
      },
    },
    dialog: (
      <>
        {inbox.dialog}
        {deleting && <DeleteTodosDialog todos={deleting} onClose={() => setDeleting(null)} />}
      </>
    ),
  };
}

/**
 * At the head of a to-do's panel while it waits in the „Eingang“: who made it – or who declined it
 * and why –, and to take it in or decline it, as Linear's triage. In another's: only that it does.
 */
export function TodoTriage({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const triage = useTodoTriage();
  if (!todo.triage) return null;
  const waiting = waitsFor(todo, ui.userId);
  const maker = todo.agent?.title ?? todo.createdBy?.name;
  return (
    <Card size="sm" role="region" aria-label="Eingang">
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <p className="flex items-center gap-2 text-sm">
          <TicketIcon className="size-4 shrink-0 text-accent-violet" />
          {waiting ? (
            <Declined todo={todo}>Neu im Eingang{maker ? `, angelegt von ${maker}` : ''}.</Declined>
          ) : (
            <span>Wartet im Eingang von {todo.assignee?.name}.</span>
          )}
        </p>
        {waiting && todo.canEdit && (
          <div className="flex gap-2">
            <Button onPress={() => triage.accept([todo])}>
              <CheckIcon data-icon="inline-start" />
              Annehmen
            </Button>
            <Button variant="outline" onPress={() => triage.decline([todo])}>
              <XCircleIcon data-icon="inline-start" />
              Ablehnen
            </Button>
          </div>
        )}
      </CardContent>
      {triage.dialog}
    </Card>
  );
}

/** Given back to one: by whom and why, from its thread; else `children`. */
function Declined({ todo, children }: { todo: Todo; children: ReactNode }) {
  const ui = useCloud();
  const thread = useTodoActivity(ui.workspace.id, todo.id).data ?? [];
  const at = thread.findLastIndex((each) => each.kind === 'event' && each.field === 'triage');
  const event = thread[at];
  if (event?.kind !== 'event' || event.to !== 'returned' || todo.createdBy?.id !== ui.userId)
    return <span>{children}</span>;
  const said = thread[at + 1];
  return (
    <span className="min-w-0 wrap-break-word whitespace-pre-line">
      Abgelehnt von {event.agent?.title ?? event.actor?.name ?? 'jemandem'}
      {said?.kind === 'comment' && said.author?.id === event.actor?.id ? `: „${said.body}“` : '.'}
    </span>
  );
}
