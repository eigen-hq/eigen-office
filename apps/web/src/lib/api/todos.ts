import { deleteEach } from './delete-each';
import {
  declinedTo,
  followsParent,
  isOpenTodo,
  saysSame,
  staysWithOthers,
  type Attachment,
  type Author,
  type CloudPerson,
  type MilestoneChange,
  type MeResponse,
  type MilestoneInput,
  type ProjectChange,
  type ProjectInput,
  type Todo,
  type TodoActivity,
  type TodoChange,
  type TodoInput,
  type TodoMilestone,
  type TodoProject,
} from '@slider/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiError, api, currentAccount } from '../api-client';
import { pagesToMake } from '../kept-pages';
import { cloudKeys } from './cloud';
import { cloudAgentKeys } from './cloud-agents';
import { queryKeys } from './keys';
import {
  goneIsDone,
  heldList,
  unsentChange,
  unsentKind,
  useUnsent,
  waitingUnsent,
  withdrawUnsent,
} from './unsent';
import type { Unsent } from '../kept-unsent';
import { sendOutcome } from '../outbox';
import { showToast } from '../toast';

/** To-dos (`services/todos.ts`): the overview (one's own and the areas' one sees), an area's. */
const todoKeys = {
  all: (workspaceId: string) => ['todos', workspaceId] as const,
  list: (workspaceId: string, areaId: string | null) =>
    ['todos', workspaceId, areaId ?? 'all'] as const,
};

/** The overview (`areaId` null) or one area's list; kept fresh by the live stream (`todos`). */
export function useTodos(workspaceId: string, areaId: string | null = null, enabled = true) {
  const queryClient = useQueryClient();
  const withWaiting = (list: Todo[]) => withUnsent(queryClient, workspaceId, areaId, list);
  return useQuery({
    queryKey: todoKeys.list(workspaceId, areaId),
    queryFn: async () =>
      withWaiting(
        await api.get<Todo[]>(
          `/workspaces/${workspaceId}/todos${areaId ? `?area=${encodeURIComponent(areaId)}` : ''}`,
        ),
      ),
    meta: { withWaiting: (list) => withWaiting(list as Todo[]) },
    enabled,
    staleTime: 30_000,
  });
}

/** Changes every list kept under `key` at once. */
const updates =
  <T>(key: (workspaceId: string) => readonly string[]) =>
  (queryClient: QueryClient, workspaceId: string, change: (list: T[]) => T[]) =>
    queryClient.setQueriesData<T[]>({ queryKey: key(workspaceId) }, (list) =>
      list ? change(list) : list,
    );
const updateLists = updates<Todo>(todoKeys.all);

/** What a sub-task shows once its to-do changed (`was` → `now`), as the server sets it (`followed`). */
function following(child: Todo, was: Todo, now: Todo): Todo {
  const said = (value: Todo[Followed]) =>
    value === null || typeof value !== 'object'
      ? value
      : 'id' in value
        ? value.id
        : value.map((each) => each.id);
  const take = (field: Followed) =>
    !saysSame(said(now[field]), said(was[field])) &&
    followsParent(said(child[field]), said(was[field]))
      ? { [field]: now[field] }
      : {};
  const moved = now.areaId !== was.areaId;
  const project = moved ? { areaId: now.areaId, project: now.project } : take('project');
  const placedAnew = 'project' in project;
  return {
    ...child,
    ...take('assignees'),
    ...take('priority'),
    ...take('startOn'),
    ...take('dueOn'),
    ...project,
    // A milestone is its project's; another place's to-dos it does not wait on.
    ...(placedAnew
      ? { milestone: now.milestone, blockedBy: [] }
      : said(child.project) === said(now.project)
        ? take('milestone')
        : {}),
  };
}
type Followed = 'assignees' | 'priority' | 'startOn' | 'dueOn' | 'project' | 'milestone';

/** A list with a to-do as it is now, all under it gone along. */
function withChanged(list: Todo[], now: Todo): Todo[] {
  const was = list.find((each) => each.id === now.id);
  if (!was) return list;
  const changed = new Map([[now.id, now]]);
  const goAlong = (before: Todo, after: Todo) => {
    for (const child of list) {
      if (child.parentId !== before.id || changed.has(child.id)) continue;
      const next = following(child, before, after);
      changed.set(child.id, next);
      goAlong(child, next);
    }
  };
  goAlong(was, now);
  return list.map((each) => changed.get(each.id) ?? each);
}

const settle = (queryClient: QueryClient, workspaceId: string) => () => {
  // A change is told in its history.
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) });
  return queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
};

/** „#12“; nothing yet for one the server has not numbered. */
export const todoNumber = ({ number }: Pick<Todo, 'number'>) => (number > 0 ? `#${number}` : '');

/*
 * Made, changed, deleted: shown at once and kept until the server has it, out of reach or after a
 * reload too (`lib/api/unsent.ts`) – one after the other, so a change follows the to-do it is
 * about.
 */
interface TodoArgs {
  workspaceId: string;
}
/** One line for all of it: a to-do's milestone is made before it is given that. */
const todoLine = ({ workspaceId }: TodoArgs) => `todos ${workspaceId}`;
interface TodoEdit {
  id: string;
  change: TodoChange;
  /** With `change.attachments`: the files themselves, shown at once. */
  files?: Attachment[];
}

/** One list – the overview (`areaId` null) or an area's – with what waits laid over it. */
type Lay<Input> = (
  queryClient: QueryClient,
  entry: Unsent<TodoArgs, Input>,
  list: Todo[],
  areaId: string | null,
) => Todo[];

const layCreated: Lay<TodoInput> = (queryClient, { id, at, args, input }, list, areaId) => {
  if (list.some((each) => each.id === id)) return list;
  const { workspaceId } = args;
  if (areaId !== null && areaId !== (input.areaId ?? null)) return list;
  const me = queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author;
  // A sub-task has what its to-do has, unless said otherwise.
  const parent = list.find((each) => each.id === input.parentId);
  const project =
    input.projectId === undefined
      ? (parent?.project ?? null)
      : (projectOf(queryClient, workspaceId, input.projectId) ?? null);
  const milestone =
    input.milestoneId === undefined
      ? parent && parent.project?.id === project?.id
        ? parent.milestone
        : null
      : (milestoneOf(queryClient, workspaceId, input.milestoneId) ?? null);
  const status = input.status ?? 'todo';
  const madeAt = new Date(at).toISOString();
  const made: Todo = {
    id,
    workspaceId,
    areaId: input.areaId ?? null,
    project,
    // Given by the server (`todoNumber`).
    number: 0,
    title: input.title,
    description: input.description ?? '',
    status,
    priority: input.priority ?? parent?.priority ?? 0,
    assignees: input.assigneeIds
      ? peopleOf(queryClient, workspaceId, input.assigneeIds, me ? [me] : [])
      : (parent?.assignees ?? []),
    assigneeAgent: null,
    startOn: input.startOn === undefined ? (parent?.startOn ?? null) : input.startOn,
    dueOn: input.dueOn === undefined ? (parent?.dueOn ?? null) : input.dueOn,
    milestone,
    position: Math.max(0, ...list.map((one) => one.position)) + 1,
    blockedBy: [],
    source: input.source ?? null,
    createdBy: me ?? null,
    agent: null,
    canEdit: true,
    parentId: input.parentId ?? null,
    triage: parent
      ? parent.triage
      : !!me && !!input.assigneeIds?.length && !input.assigneeIds.includes(me.id),
    completedAt: isOpenTodo(status) ? null : madeAt,
    createdAt: madeAt,
    updatedAt: madeAt,
  };
  return [made, ...list];
};

const layChanged: Lay<TodoEdit> = (queryClient, { at, args: { workspaceId }, input }, list) => {
  const { id, change, files } = input;
  const each = list.find((one) => one.id === id);
  if (!each) return list;
  const { assigneeIds, assigneeAgentId, milestoneId, projectId, attachments, ...rest } = change;
  // Another area or project: its project and milestone as the server will set them.
  const moved = rest.areaId !== undefined && rest.areaId !== each.areaId;
  const project =
    projectId === undefined
      ? moved
        ? null
        : each.project
      : projectId === null
        ? null
        : (projectOf(queryClient, workspaceId, projectId) ?? each.project);
  const replaced = moved || (project?.id ?? null) !== (each.project?.id ?? null);
  return withChanged(list, {
    ...each,
    ...rest,
    ...(rest.status !== undefined && {
      completedAt: isOpenTodo(rest.status)
        ? null
        : (each.completedAt ?? new Date(at).toISOString()),
    }),
    project,
    ...(replaced && milestoneId === undefined ? { milestone: null } : {}),
    // A place's to-dos wait on each other alone: another place, its links go.
    ...(replaced && rest.blockedBy === undefined ? { blockedBy: [] } : {}),
    ...(attachments && files ? { attachments: files } : {}),
    ...(assigneeIds
      ? { assignees: peopleOf(queryClient, workspaceId, assigneeIds, each.assignees) }
      : {}),
    ...(assigneeAgentId === null ? { assigneeAgent: null } : {}),
    // Into another milestone (or place) without a place among its lines: last there.
    ...(rest.position === undefined &&
    (replaced || (milestoneId !== undefined && milestoneId !== (each.milestone?.id ?? null)))
      ? { position: Math.max(0, ...list.map((one) => one.position)) + 1 }
      : {}),
    ...(milestoneId === null
      ? { milestone: null }
      : milestoneId
        ? { milestone: milestoneOf(queryClient, workspaceId, milestoneId) ?? each.milestone }
        : {}),
  });
};

const layDeleted: Lay<readonly string[]> = (_queryClient, { input }, list) =>
  list.some((each) => input.includes(each.id))
    ? list.filter((each) => !input.includes(each.id))
    : list;

/** One made of a message, as it will stand – one's own: in the overview alone. */
type MessageTodoMade = { todo: Todo; messageId: string };
const layFromMessage: Lay<MessageTodoMade> = (_queryClient, { input: { todo } }, list, areaId) =>
  areaId !== null || list.some((each) => each.id === todo.id) ? list : [todo, ...list];

/** Declined: whom it goes back to (`writer`), dropped (`null`), or left to the others on it. */
type TodoDeclined = {
  id: string;
  userId: string;
  reason?: string | undefined;
  to: { writer: Author } | 'others' | null;
};
const layDeclined: Lay<TodoDeclined> = (_queryClient, { input: { id, userId, to } }, list) =>
  list.map((each) => {
    if (each.id !== id) return each;
    if (to === 'others')
      return { ...each, assignees: each.assignees.filter((one) => one.id !== userId) };
    return to
      ? { ...each, assignees: [to.writer] }
      : { ...each, triage: false, status: 'canceled' as const };
  });

const LAYS: Record<string, Lay<never>> = {
  'todo-create': layCreated,
  'todo-update': layChanged,
  'todo-delete': layDeleted,
  'todo-from-message': layFromMessage,
  'todo-decline': layDeclined,
};

const unsentIn = (workspaceId: string) =>
  waitingUnsent().filter(
    (entry) => entry.kind in LAYS && (entry.args as TodoArgs).workspaceId === workspaceId,
  );

/** What waits laid over a list, in the order it was done. */
const withUnsent = (
  queryClient: QueryClient,
  workspaceId: string,
  areaId: string | null,
  list: Todo[],
) =>
  unsentIn(workspaceId).reduce(
    (now, entry) => LAYS[entry.kind]!(queryClient, entry as Unsent<TodoArgs, never>, now, areaId),
    list,
  );

/** Changes every list kept, each told which it is. */
function eachList(
  queryClient: QueryClient,
  workspaceId: string,
  change: (list: Todo[], areaId: string | null) => Todo[],
) {
  for (const [key, list] of queryClient.getQueriesData<Todo[]>({
    queryKey: todoKeys.all(workspaceId),
  }))
    if (list) queryClient.setQueryData(key, change(list, key[2] === 'all' ? null : String(key[2])));
}

/** A kind of change: `placed` puts the server's answer into a list. */
const todoKind = <Input extends object, Answer>(
  name: string,
  lay: Lay<Input>,
  send: (entry: Unsent<TodoArgs, Input>) => Promise<Answer>,
  placed: (list: Todo[], answer: Answer, areaId: string | null) => Todo[],
  idOf?: (input: Input) => string | undefined,
) =>
  unsentKind<TodoArgs, Input, Answer>({
    name,
    ...(idOf && { idOf }),
    scope: todoLine,
    send,
    show: (queryClient, entry) =>
      eachList(queryClient, entry.args.workspaceId, (list, areaId) =>
        lay(queryClient, entry, list, areaId),
      ),
    sent: (queryClient, { args: { workspaceId } }, answer) => {
      eachList(queryClient, workspaceId, (list, areaId) =>
        withUnsent(queryClient, workspaceId, areaId, placed(list, answer, areaId)),
      );
      // Several at once: the lists are asked again once, when the last is through.
      if (unsentIn(workspaceId).length === 0) void settle(queryClient, workspaceId)();
    },
    refused: (queryClient, { args: { workspaceId } }, error) => {
      // Said here: after a reload nobody else is there to (a toast said twice is one).
      showToast(error.message, 'danger');
      void settle(queryClient, workspaceId)();
    },
  });

/** `id`: made up before, for one that stood on the page as a draft (`draftTodo`). */
type TodoMade = TodoInput & { id?: string };

const todoCreate = todoKind<TodoMade, Todo>(
  'todo-create',
  layCreated,
  ({ id, args, input }) =>
    api.post<Todo>(`/workspaces/${args.workspaceId}/todos`, { ...input, id }),
  (list, todo, areaId) =>
    list.some((each) => each.id === todo.id)
      ? list.map((each) => (each.id === todo.id ? todo : each))
      : areaId === null || areaId === todo.areaId
        ? [todo, ...list]
        : list,
  (input) => input.id,
);

/** One not made yet, as the lists would show it: no title, an id of its own. */
export const draftTodo = (
  queryClient: QueryClient,
  workspaceId: string,
  input: Omit<TodoInput, 'title'>,
): Todo =>
  layCreated(
    queryClient,
    {
      id: crypto.randomUUID(),
      kind: 'todo-create',
      at: Date.now(),
      tab: '',
      args: { workspaceId },
      input: { ...input, title: '' },
    },
    [],
    null,
  )[0]!;

/** A to-do as a change would leave it, nothing sent. */
export const changedTodo = (
  queryClient: QueryClient,
  todo: Todo,
  change: TodoChange,
  files?: Attachment[],
): Todo =>
  layChanged(
    queryClient,
    {
      id: todo.id,
      kind: 'todo-update',
      at: Date.now(),
      tab: '',
      args: { workspaceId: todo.workspaceId },
      input: { id: todo.id, change, ...(files && { files }) },
    },
    [todo],
    null,
  )[0]!;

const todoUpdate = todoKind<TodoEdit, Todo>(
  'todo-update',
  layChanged,
  ({ input: { id, change } }) => api.patch<Todo>(`/todos/${id}`, change),
  withChanged,
);

const todoDelete = todoKind<readonly string[], void>(
  'todo-delete',
  layDeleted,
  async ({ input }) => {
    let later: unknown;
    try {
      await deleteEach(input, (id) =>
        api.delete(`/todos/${id}`).catch((error: unknown) => {
          // Gone already: deleted the first time, the answer lost.
          if (error instanceof ApiError && error.status === 404) return;
          if (sendOutcome(error) !== 'refused') later = error;
          throw error;
        }),
      );
    } catch (error) {
      // Some did not get through: all of them once more, those gone pass.
      throw later ?? error;
    }
  },
  (list) => list,
);

export const useCreateTodo = (workspaceId: string) => useUnsent(todoCreate, { workspaceId });

const todoFromMessage = todoKind<MessageTodoMade, Todo>(
  'todo-from-message',
  layFromMessage,
  ({ input: { todo, messageId } }) =>
    api.post<Todo>(`/chat/messages/${messageId}/todo`, { id: todo.id }),
  (list, todo, areaId) =>
    list.some((each) => each.id === todo.id)
      ? list.map((each) => (each.id === todo.id ? todo : each))
      : areaId === null
        ? [todo, ...list]
        : list,
  ({ todo }) => todo.id,
);

/**
 * „Als Aufgabe festlegen“: a message made a to-do of one's own – `todo`: as it will stand, under an
 * id of our own; there at once, its title the server's once it has one.
 */
export const useMessageToTodo = (workspaceId: string) =>
  useUnsent(todoFromMessage, { workspaceId });

/** A change shows at once – status, priority, who, due date, words. */
export const useUpdateTodo = (workspaceId: string) => useUnsent(todoUpdate, { workspaceId });

/** Several to-dos deleted at once (picked together): gone at once. */
export const useDeleteTodos = (workspaceId: string) => useUnsent(todoDelete, { workspaceId });

/** Who does it now, as the lists show it: those on it already, the others from the workspace's people. */
function peopleOf(
  queryClient: QueryClient,
  workspaceId: string,
  ids: readonly string[],
  before: readonly Author[],
): Author[] {
  const people = queryClient.getQueryData<CloudPerson[]>(cloudKeys.people(workspaceId)) ?? [];
  return ids.flatMap((id) => [...before, ...people].find((one) => one.id === id) ?? []);
}

const todoDecline = todoKind<TodoDeclined, Todo>(
  'todo-decline',
  layDeclined,
  ({ id, input }) => api.post<Todo>(`/todos/${input.id}/decline`, { id, reason: input.reason }),
  (list, todo) => list.map((each) => (each.id === todo.id ? todo : each)),
);

/**
 * Declined out of the „Eingang“ (`declinedTo`): with the others who do it, with who wrote it, or
 * dropped, at once.
 */
export function useDeclineTodo(workspaceId: string) {
  const { mutate } = useUnsent(todoDecline, { workspaceId });
  return (todo: Todo, userId: string, reason?: string) => {
    const writer = declinedTo(todo, userId);
    mutate({
      id: todo.id,
      userId,
      reason,
      to: staysWithOthers(todo, userId) ? 'others' : writer && { writer },
    });
  };
}

/** „Neuer Agent“: one of one's own named as the to-do, given it. */
export function useNewTodoAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Todo>(`/todos/${id}/agent`),
    onSuccess: (todo) => {
      updateLists(queryClient, workspaceId, (list) => withChanged(list, todo));
      void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
    },
    onSettled: settle(queryClient, workspaceId),
  });
}

/** The live stream said to-dos changed: every list fetched anew, their milestones and projects too. */
export function todosChanged(queryClient: QueryClient, workspaceId: string) {
  void queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: projectKeys.all(workspaceId) });
}

/**
 * A to-do's thread (`listTodoActivity`): its comments and history, oldest first – apart from the
 * lists (`updateLists` changes those as to-dos), fetched anew with them.
 */
const activityKeys = {
  all: (workspaceId: string) => ['todo-activity', workspaceId] as const,
  one: (workspaceId: string, todoId: string) => ['todo-activity', workspaceId, todoId] as const,
};

export function useTodoActivity(workspaceId: string, todoId: string | null) {
  return useQuery({
    queryKey: activityKeys.one(workspaceId, todoId ?? ''),
    queryFn: () => api.get<TodoActivity[]>(`/todos/${todoId}/activity`),
    enabled: todoId !== null,
  });
}

/**
 * Says something on a to-do: the thread as it stands then comes back; an agent called in it is at
 * work once the agents' list says so.
 */
interface CommentArgs extends TodoArgs {
  todoId: string;
}
const settleComments = (queryClient: QueryClient, { workspaceId }: CommentArgs) =>
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) });

const todoComment = unsentChange<CommentArgs, { id: string; body: string }, TodoActivity[]>({
  name: 'todo-comment',
  over: ['todo-activity'],
  scope: todoLine,
  idOf: ({ id }) => id,
  send: ({ args: { todoId }, input }) =>
    api.post<TodoActivity[]>(`/todos/${todoId}/comments`, input),
  show: (queryClient, { at, args: { workspaceId, todoId }, input: { id, body } }) => {
    const key = activityKeys.one(workspaceId, todoId);
    const thread = heldList<TodoActivity>(queryClient, key);
    if (!thread || thread.some((one) => one.id === id)) return;
    queryClient.setQueryData<TodoActivity[]>(key, [
      ...thread,
      {
        kind: 'comment',
        id,
        author: queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author ?? null,
        agent: null,
        body,
        mine: true,
        createdAt: new Date(at).toISOString(),
      },
    ]);
  },
  placed: (queryClient, { args: { workspaceId, todoId } }, thread) => {
    queryClient.setQueryData(activityKeys.one(workspaceId, todoId), thread);
    void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
  },
  settle: settleComments,
});

export const useAddTodoComment = (workspaceId: string, todoId: string) =>
  useUnsent(todoComment, { workspaceId, todoId });

const todoCommentDelete = unsentChange<CommentArgs, { id: string }>({
  name: 'todo-comment-delete',
  over: ['todo-activity'],
  scope: todoLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/todo-comments/${id}`)),
  show: (queryClient, { args: { workspaceId, todoId }, input: { id } }) =>
    queryClient.setQueryData<TodoActivity[]>(activityKeys.one(workspaceId, todoId), (thread) =>
      thread?.filter((one) => one.id !== id),
    ),
  settle: settleComments,
});

/**
 * One's own comment deleted: gone at once. One still waiting here does not go any more – asked of
 * the server all the same: it may have it, only its answer lost.
 */
export function useDeleteTodoComment(workspaceId: string, todoId: string) {
  const { mutate } = useUnsent(todoCommentDelete, { workspaceId, todoId });
  return (id: string) => {
    withdrawUnsent(id);
    mutate({ id });
  };
}

/**
 * Milestones (`services/todos.ts`): one's own and the areas' one sees, or one area's – apart from
 * the to-dos' lists, which `updateLists` changes as to-dos.
 */
const milestoneKeys = {
  all: (workspaceId: string) => ['todo-milestones', workspaceId] as const,
  list: (workspaceId: string, areaId: string | null) =>
    ['todo-milestones', workspaceId, areaId ?? 'all'] as const,
};

/** A milestone already in a list – a to-do given it shows its name at once. */
function milestoneOf(queryClient: QueryClient, workspaceId: string, id: string | null) {
  for (const [, list] of queryClient.getQueriesData<TodoMilestone[]>({
    queryKey: milestoneKeys.all(workspaceId),
  })) {
    const found = list?.find((one) => one.id === id);
    if (found) return { id: found.id, name: found.name, dueOn: found.dueOn };
  }
  // Just made, before the lists are there.
  const made = madeHere<MilestoneInput>(milestoneCreate.name, id);
  return made && { id: id!, name: made.name, dueOn: made.dueOn ?? null };
}
/** What was made here under that id and still waits. */
const madeHere = <Input>(kind: string, id: string | null) =>
  waitingUnsent().find((entry) => entry.kind === kind && entry.id === id)?.input as
    Input | undefined;

export function useMilestones(workspaceId: string, areaId: string | null = null) {
  return useQuery({
    queryKey: milestoneKeys.list(workspaceId, areaId),
    queryFn: () =>
      api.get<TodoMilestone[]>(
        `/workspaces/${workspaceId}/todo-milestones${areaId ? `?area=${encodeURIComponent(areaId)}` : ''}`,
      ),
    staleTime: 30_000,
  });
}

const updateMilestones = updates<TodoMilestone>(milestoneKeys.all);

const settleMilestones = (queryClient: QueryClient, { workspaceId }: TodoArgs) => {
  void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(workspaceId) });
  // Their to-dos carry name and date.
  void queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
};

/** Puts one just made into the overview and its area's list. */
function addTo<T extends { id: string; areaId: string | null }>(
  queryClient: QueryClient,
  key: readonly string[],
  made: T,
) {
  for (const [each, list] of queryClient.getQueriesData<T[]>({ queryKey: key }))
    if (
      list &&
      (each[2] === 'all' || each[2] === made.areaId) &&
      !list.some(({ id }) => id === made.id)
    )
      queryClient.setQueryData(each, [...list, made]);
}

/** Under an id of our own: a to-do can be given it at once. */
type Made<Input> = Input & { id: string };

const milestoneCreate = unsentChange<TodoArgs, Made<MilestoneInput>, TodoMilestone>({
  name: 'milestone-create',
  over: ['todo-milestones'],
  scope: todoLine,
  idOf: ({ id }) => id,
  send: ({ args: { workspaceId }, input }) =>
    api.post<TodoMilestone>(`/workspaces/${workspaceId}/todo-milestones`, input),
  show: (queryClient, { at, args: { workspaceId }, input }) =>
    addTo<TodoMilestone>(queryClient, milestoneKeys.all(workspaceId), {
      id: input.id,
      workspaceId,
      areaId: input.areaId ?? null,
      projectId: input.projectId ?? null,
      name: input.name,
      dueOn: input.dueOn ?? null,
      canEdit: true,
      createdAt: new Date(at).toISOString(),
    }),
  placed: (queryClient, { args: { workspaceId } }, milestone) =>
    updateMilestones(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === milestone.id ? milestone : each)),
    ),
  settle: settleMilestones,
});

export const useCreateMilestone = (workspaceId: string) =>
  useUnsent(milestoneCreate, { workspaceId });

const milestoneUpdate = unsentChange<
  TodoArgs,
  { id: string; change: MilestoneChange },
  TodoMilestone
>({
  name: 'milestone-update',
  over: ['todo-milestones', 'todos'],
  scope: todoLine,
  send: ({ input: { id, change } }) => api.patch<TodoMilestone>(`/todo-milestones/${id}`, change),
  show: (queryClient, { args: { workspaceId }, input: { id, change } }) => {
    updateMilestones(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === id ? { ...each, ...change } : each)),
    );
    updateLists(queryClient, workspaceId, (list) =>
      list.map((each) =>
        each.milestone?.id === id ? { ...each, milestone: { ...each.milestone, ...change } } : each,
      ),
    );
  },
  settle: settleMilestones,
});

/** Renamed or moved to another day – at once, on the timeline and on its to-dos. */
export const useUpdateMilestone = (workspaceId: string) =>
  useUnsent(milestoneUpdate, { workspaceId });

const milestoneDelete = unsentChange<TodoArgs, { id: string }>({
  name: 'milestone-delete',
  over: ['todo-milestones', 'todos'],
  scope: todoLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/todo-milestones/${id}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) => {
    updateMilestones(queryClient, workspaceId, (list) => list.filter((each) => each.id !== id));
    updateLists(queryClient, workspaceId, (list) =>
      list.map((each) => (each.milestone?.id === id ? { ...each, milestone: null } : each)),
    );
  },
  settle: settleMilestones,
});

export const useDeleteMilestone = (workspaceId: string) =>
  useUnsent(milestoneDelete, { workspaceId });

/**
 * Projects (`services/todos.ts`): an area's plans beside its „Standard“ – one area's, or every
 * area's one sees (the overview).
 */
const projectKeys = {
  all: (workspaceId: string) => ['todo-projects', workspaceId] as const,
  list: (workspaceId: string, areaId: string | null) =>
    ['todo-projects', workspaceId, areaId ?? 'all'] as const,
};

/** A project already in a list – a to-do moved into it shows its name at once. */
function projectOf(queryClient: QueryClient, workspaceId: string, id: string | null) {
  for (const [, list] of queryClient.getQueriesData<TodoProject[]>({
    queryKey: projectKeys.all(workspaceId),
  })) {
    const found = list?.find((one) => one.id === id);
    if (found) return { id: found.id, name: found.name };
  }
  const made = madeHere<ProjectInput>(projectCreate.name, id);
  return made && { id: id!, name: made.name };
}

/** With the pages made here that the server has no file of yet (`lib/kept-pages.ts`). */
function withWaitingPages(projects: TodoProject[]): TodoProject[] {
  const account = currentAccount();
  const pages = account ? pagesToMake(account) : [];
  if (!pages.some(({ make }) => make.projectId)) return projects;
  return projects.map((project) => {
    const page = pages.find(({ make, trash }) => !trash && make.projectId === project.id);
    return page && !project.pageId ? { ...project, pageId: page.id } : project;
  });
}

export function useProjects(workspaceId: string, areaId: string | null = null) {
  return useQuery({
    queryKey: projectKeys.list(workspaceId, areaId),
    queryFn: async () =>
      withWaitingPages(
        await api.get<TodoProject[]>(
          `/workspaces/${workspaceId}/todo-projects${areaId ? `?area=${encodeURIComponent(areaId)}` : ''}`,
        ),
      ),
    meta: { withWaiting: (data: unknown) => withWaitingPages(data as TodoProject[]) },
    staleTime: 30_000,
  });
}

const updateProjects = updates<TodoProject>(projectKeys.all);

const settleProjects = (queryClient: QueryClient, { workspaceId }: TodoArgs) => {
  void queryClient.invalidateQueries({ queryKey: projectKeys.all(workspaceId) });
  // Their to-dos carry the name; deleted, they and its milestones are „Standard“'s.
  void queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(workspaceId) });
};

const projectCreate = unsentChange<TodoArgs, Made<ProjectInput>, TodoProject>({
  name: 'project-create',
  over: ['todo-projects'],
  scope: todoLine,
  idOf: ({ id }) => id,
  send: ({ args: { workspaceId }, input }) =>
    api.post<TodoProject>(`/workspaces/${workspaceId}/todo-projects`, input),
  show: (queryClient, { at, args: { workspaceId }, input }) =>
    addTo<TodoProject>(queryClient, projectKeys.all(workspaceId), {
      id: input.id,
      workspaceId,
      areaId: input.areaId ?? null,
      name: input.name,
      pageId: null,
      canEdit: true,
      createdAt: new Date(at).toISOString(),
    }),
  placed: (queryClient, { args: { workspaceId } }, project) =>
    updateProjects(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === project.id ? project : each)),
    ),
  settle: settleProjects,
});

export const useCreateProject = (workspaceId: string) => useUnsent(projectCreate, { workspaceId });

const projectUpdate = unsentChange<TodoArgs, { id: string; change: ProjectChange }, TodoProject>({
  name: 'project-update',
  over: ['todo-projects', 'todos'],
  scope: todoLine,
  send: ({ input: { id, change } }) => api.patch<TodoProject>(`/todo-projects/${id}`, change),
  show: (queryClient, { args: { workspaceId }, input: { id, change } }) => {
    updateProjects(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === id ? { ...each, ...change } : each)),
    );
    updateLists(queryClient, workspaceId, (list) =>
      list.map((each) =>
        each.project?.id === id ? { ...each, project: { ...each.project, ...change } } : each,
      ),
    );
  },
  settle: settleProjects,
});

/** Renamed – at once, in its tab and on its to-dos. */
export const useUpdateProject = (workspaceId: string) => useUnsent(projectUpdate, { workspaceId });

/** A project's „Übersicht“ was just made, or taken for it: its page opens. */
export const setProjectPage = (
  queryClient: QueryClient,
  workspaceId: string,
  projectId: string,
  pageId: string,
) =>
  updateProjects(queryClient, workspaceId, (list) =>
    list.map((each) => (each.id === projectId ? { ...each, pageId } : each)),
  );

const projectDelete = unsentChange<TodoArgs, { id: string }>({
  name: 'project-delete',
  over: ['todo-projects', 'todos', 'todo-milestones'],
  scope: todoLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/todo-projects/${id}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) => {
    updateProjects(queryClient, workspaceId, (list) => list.filter((each) => each.id !== id));
    updateLists(queryClient, workspaceId, (list) =>
      list.map((each) => (each.project?.id === id ? { ...each, project: null } : each)),
    );
    updateMilestones(queryClient, workspaceId, (list) =>
      list.map((each) => (each.projectId === id ? { ...each, projectId: null } : each)),
    );
  },
  settle: settleProjects,
});

/** Deleted: its to-dos and milestones stand in „Standard“ at once. */
export const useDeleteProject = (workspaceId: string) => useUnsent(projectDelete, { workspaceId });
