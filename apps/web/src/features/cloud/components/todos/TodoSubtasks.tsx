import { useEffect, useRef, useState } from 'react';
import { isOpenTodo, MAX_TODO_LEVELS, type Todo } from '@slider/shared';
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { itemControlProps } from '@/components/ui/grid-list';
import { foldedAfter, MOVING_AT_MOST, useMotionTiming } from '@/components/motion';
import { useTodos } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useCloud } from '../../hooks/useCloud';
import { t } from '@/lib/i18n';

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

/** Whether it may have sub-tasks: not on the lowest level. */
export function takesSubtasks(todos: readonly Todo[], todo: Todo) {
  let level = 1;
  for (let over = todo.parentId; over && level < MAX_TODO_LEVELS; level++)
    over = todos.find((each) => each.id === over)?.parentId ?? null;
  return level < MAX_TODO_LEVELS;
}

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
  /** `rows`: how many it has – many come at once (`useCameIn`) and go so. */
  const toggle = (id: string, rows: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      // Pressed again while they shrink away: they grow back from where they are.
      window.clearTimeout(timer);
      timers.current.delete(id);
      return setClosing(turn(id, false));
    }
    if (!open.has(id) || still || rows > MOVING_AT_MOST) return setOpen(turn(id, !open.has(id)));
    setClosing(turn(id, true));
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        setOpen(turn(id, false));
        setClosing(turn(id, false));
      }, foldedAfter(ms)),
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
        aria-label={t('Unteraufgaben von „{{title}}“', { title: todo.title })}
        aria-expanded={open}
        title={open ? t('Zuklappen') : t('Aufklappen')}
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
      title={t('{{done}} von {{total}} Unteraufgaben erledigt', {
        done: progress.done,
        total: progress.total,
      })}
    >
      {progress.done}/{progress.total}
    </span>
  );
}
