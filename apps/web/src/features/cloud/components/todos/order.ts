import { isOpenTodo, type Todo } from '@slider/shared';

/** What is one's to do: open, one's own or given to one – as the side bar counts. */
export const isMine = (todo: Todo, userId: string) =>
  isOpenTodo(todo.status) && (todo.areaId === null || todo.assignee?.id === userId);

