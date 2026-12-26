import { useState } from 'react';
import { isOpenTodo, type Todo } from '@slider/shared';
import { ArrowUpLeftIcon, PlusIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { useCreateTodo, useTodos } from '@/lib/api';
import { pageRowClass, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../../hooks/useCloud';
import { NewTodoRow, StatusPicker, useChange, useShownTodo } from './TodoList';

/** Each to-do with sub-tasks: how many there are, how many are done – counted once per list. */
const counted = new WeakMap<readonly Todo[], Map<string, { done: number; total: number }>>();
function progressIn(todos: readonly Todo[]) {
  let found = counted.get(todos);
  if (!found) {
    found = new Map();
    for (const todo of todos) {
      if (!todo.parentId) continue;
      const one = found.get(todo.parentId) ?? { done: 0, total: 0 };
      one.total += 1;
      if (!isOpenTodo(todo.status)) one.done += 1;
      found.set(todo.parentId, one);
    }
    counted.set(todos, found);
  }
  return found;
}

/**
 * „2/5“ beside a to-do's title: of its sub-tasks, how many are done. Nothing without any.
 * `lit`: on the open row's black, in its light words' colour.
 */
export function SubtaskProgress({ todo, lit = false }: { todo: Todo; lit?: boolean }) {
  const ui = useCloud();
  const todos = useTodos(ui.workspace.id, null).data;
  const progress = todos && progressIn(todos).get(todo.id);
  if (!progress) return null;
  return (
    <span
      className={cn('shrink-0 text-xs tabular-nums', !lit && 'text-muted-foreground')}
      title={`${progress.done} von ${progress.total} Unteraufgaben erledigt`}
    >
      {progress.done}/{progress.total}
    </span>
  );
}

function SubtaskRow({ todo }: { todo: Todo }) {
  const change = useChange(todo);
  return (
    <GridListItem id={todo.id} textValue={todo.title} className={cn(pageRowClass, 'flex gap-2')}>
      <span {...itemControlProps} className={rowMarkClass}>
        <StatusPicker todo={todo} onChange={change} />
      </span>
      <span className="w-9 shrink-0 text-xs text-muted-foreground tabular-nums">
        #{todo.number}
      </span>
      <span
        className={cn(
          'min-w-0 truncate text-sm',
          isOpenTodo(todo.status)
            ? 'text-foreground'
            : 'text-muted-foreground line-through decoration-muted-foreground',
        )}
      >
        {todo.title}
      </span>
    </GridListItem>
  );
}

/**
 * A to-do's sub-tasks in its panel, as Linear's sub-issues: how far they are, each opened by a
 * click, a new one typed in under them. A sub-task names the one it belongs to instead (one
 * level deep: it has none of its own).
 */
export function TodoSubtasks({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const todos = useTodos(ui.workspace.id, null).data ?? [];
  const create = useCreateTodo(ui.workspace.id);
  const shown = useShownTodo();
  const [adding, setAdding] = useState(false);
  if (todo.parentId) {
    const parent = todos.find((each) => each.id === todo.parentId);
    if (!parent) return null;
    return (
      <div className="flex">
        <Button variant="ghost" size="sm" onPress={() => shown.close(parent.id, true)}>
          <ArrowUpLeftIcon data-icon="inline-start" />
          <span className="truncate">
            Unteraufgabe von #{parent.number} {parent.title}
          </span>
        </Button>
      </div>
    );
  }
  const children = todos.filter((each) => each.parentId === todo.id);
  if (children.length === 0 && !todo.canEdit) return null;
  const done = children.filter((each) => !isOpenTodo(each.status)).length;
  return (
    <section aria-label="Unteraufgaben" className="flex flex-col gap-1">
      <div className={cn('flex items-center gap-2', rowHeightClass)}>
        <span className="text-sm font-medium">Unteraufgaben</span>
        {children.length > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {done}/{children.length}
          </span>
        )}
        {todo.canEdit && !adding && (
          <Button
            className="ml-auto"
            variant="ghost"
            size="icon-sm"
            aria-label="Unteraufgabe hinzufügen"
            title="Unteraufgabe hinzufügen"
            onPress={() => setAdding(true)}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      {children.length > 0 && (
        <GridList
          aria-label="Unteraufgaben"
          className="flex flex-col gap-1"
          onAction={(key) => shown.close(String(key), true)}
        >
          {children.map((child) => (
            <SubtaskRow key={child.id} todo={child} />
          ))}
        </GridList>
      )}
      {adding && (
        <NewTodoRow
          placeholder="Unteraufgabe hinzufügen …"
          onClose={() => setAdding(false)}
          onAdd={(title) =>
            create.mutate(
              {
                title,
                areaId: todo.areaId,
                projectId: todo.project?.id ?? null,
                parentId: todo.id,
              },
              { onError: (error) => ui.notify(error.message, 'danger') },
            )
          }
        />
      )}
    </section>
  );
}
