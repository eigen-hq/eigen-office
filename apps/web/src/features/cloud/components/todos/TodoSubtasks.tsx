import { useEffect, useRef, useState } from 'react';
import { isOpenTodo, type Todo } from '@slider/shared';
import { ArrowUpLeftIcon, CaretDownIcon, CaretUpIcon, PlusIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { useMotionTiming } from '@/components/motion';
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

/** A to-do's sub-tasks, in the order its panel and the list show them. */
export const subtasksOf = (todos: readonly Todo[], id: string) =>
  todos.filter((each) => each.parentId === id);

/**
 * Which to-dos of a list show their sub-tasks under them: none at first (the user, 2026-12-26).
 * Closed, the rows shrink away before they go (`closing`), as the Unterbereiche of an area.
 */
export function useOpenSubtasks() {
  const { ms, still } = useMotionTiming();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [closing, setClosing] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const turn = (id: string, on: boolean) => (was: ReadonlySet<string>) => {
    const next = new Set(was);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  const toggle = (id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      // Pressed again while they shrink away: they grow back from where they are.
      window.clearTimeout(timer);
      timers.current.delete(id);
      return setClosing(turn(id, false));
    }
    if (!open.has(id) || still) return setOpen(turn(id, !open.has(id)));
    setClosing(turn(id, true));
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        setOpen(turn(id, false));
        setClosing(turn(id, false));
      }, ms),
    );
  };
  return {
    /** Its sub-tasks stand in the list – going, too. */
    shown: (id: string) => open.has(id),
    closing: (id: string) => closing.has(id),
    toggle,
  };
}

/** „2/5“ as the button that shows a to-do's sub-tasks under it in the list, and folds them again. */
export function SubtaskFold({
  todo,
  open,
  lit,
  onToggle,
}: {
  todo: Todo;
  open: boolean;
  lit: boolean;
  onToggle: () => void;
}) {
  return (
    <span {...itemControlProps} className="flex shrink-0">
      <Button
        variant="ghost"
        size="xs"
        aria-label={`Unteraufgaben von „${todo.title}“`}
        aria-expanded={open}
        title={open ? 'Zuklappen' : 'Aufklappen'}
        onPress={onToggle}
      >
        <SubtaskProgress todo={todo} lit={lit} />
        {open ? <CaretUpIcon /> : <CaretDownIcon />}
      </Button>
    </span>
  );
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
  const children = subtasksOf(todos, todo.id);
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
