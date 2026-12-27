import { deleteEach } from './delete-each';
import {
  declinedTo,
  followsParent,
  saysSame,
  staysWithOthers,
  type Attachment,
  type Author,
  type CloudNode,
  type CloudPerson,
  type MilestoneChange,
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
import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '../api-client';
import { cloudKeys } from './cloud';
import { cloudAgentKeys } from './cloud-agents';

/** To-dos (`services/todos.ts`): the overview (one's own and the areas' one sees), an area's. */
const todoKeys = {
  all: (workspaceId: string) => ['todos', workspaceId] as const,
  list: (workspaceId: string, areaId: string | null) =>
    ['todos', workspaceId, areaId ?? 'all'] as const,
};

/** The overview (`areaId` null) or one area's list; kept fresh by the live stream (`todos`). */
export function useTodos(workspaceId: string, areaId: string | null = null, enabled = true) {
  return useQuery({
    queryKey: todoKeys.list(workspaceId, areaId),
    queryFn: () =>
      api.get<Todo[]>(
        `/workspaces/${workspaceId}/todos${areaId ? `?area=${encodeURIComponent(areaId)}` : ''}`,
      ),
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

/** A list with a to-do as it is now, its sub-tasks gone along. */
function withChanged(list: Todo[], now: Todo): Todo[] {
  const was = list.find((each) => each.id === now.id);
  if (!was) return list;
  return list.map((each) =>
    each.id === now.id ? now : each.parentId === now.id ? following(each, was, now) : each,
  );
}

const settle = (queryClient: QueryClient, workspaceId: string) => () => {
  // A change is told in its history.
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) });
  return queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
};

export function useCreateTodo(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TodoInput) => api.post<Todo>(`/workspaces/${workspaceId}/todos`, input),
    onSuccess: (todo) =>
      updateLists(queryClient, workspaceId, (list) =>
        list.some((each) => each.id === todo.id) ? list : [todo, ...list],
      ),
    onSettled: settle(queryClient, workspaceId),
  });
}

/** A change shows at once – status, priority, who, due date, words. */
export function useUpdateTodo(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      change,
    }: {
      id: string;
      change: TodoChange;
      /** With `change.attachments`: the files themselves, shown at once. */
      files?: Attachment[];
    }) => api.patch<Todo>(`/todos/${id}`, change),
    onMutate: ({ id, change, files }) =>
      updateLists(queryClient, workspaceId, (list) => {
        const each = list.find((one) => one.id === id);
        if (!each) return list;
        const { assigneeIds, assigneeAgentId, milestoneId, projectId, attachments, ...rest } =
          change;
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
              ? {
                  milestone: milestoneOf(queryClient, workspaceId, milestoneId) ?? each.milestone,
                }
              : {}),
        });
      }),
    onSuccess: (todo) => updateLists(queryClient, workspaceId, (list) => withChanged(list, todo)),
    onSettled: settle(queryClient, workspaceId),
  });
}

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

/**
 * Declined out of the „Eingang“ (`declinedTo`): with the others who do it, with who wrote it, or
 * dropped, at once.
 */
export function useDeclineTodo(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; userId: string; reason?: string | undefined }) =>
      api.post<Todo>(`/todos/${id}/decline`, { reason }),
    onMutate: ({ id, userId }) =>
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) => {
          if (each.id !== id) return each;
          if (staysWithOthers(each, userId))
            return { ...each, assignees: each.assignees.filter((one) => one.id !== userId) };
          const writer = declinedTo(each, userId);
          return writer
            ? { ...each, assignees: [writer] }
            : { ...each, triage: false, status: 'canceled' as const };
        }),
      ),
    onSuccess: (todo) =>
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) => (each.id === todo.id ? todo : each)),
      ),
    onSettled: settle(queryClient, workspaceId),
  });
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

/** Several to-dos deleted at once (picked together): gone at once, the lists asked again once. */
export function useDeleteTodos(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: readonly string[]) => deleteEach(ids, (id) => api.delete(`/todos/${id}`)),
    onMutate: (ids) =>
      updateLists(queryClient, workspaceId, (list) =>
        list.filter((each) => !ids.includes(each.id)),
      ),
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
export function useAddTodoComment(workspaceId: string, todoId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<TodoActivity[]>(`/todos/${todoId}/comments`, { body }),
    onSuccess: (thread) => {
      queryClient.setQueryData(activityKeys.one(workspaceId, todoId), thread);
      void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
    },
  });
}

/** One's own comment deleted: gone at once. */
export function useDeleteTodoComment(workspaceId: string, todoId: string) {
  const queryClient = useQueryClient();
  const key = activityKeys.one(workspaceId, todoId);
  return useMutation({
    mutationFn: (commentId: string) => api.delete(`/todo-comments/${commentId}`),
    onMutate: (commentId) =>
      queryClient.setQueryData<TodoActivity[]>(key, (thread) =>
        thread?.filter((one) => one.id !== commentId),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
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
function milestoneOf(queryClient: QueryClient, workspaceId: string, id: string) {
  for (const [, list] of queryClient.getQueriesData<TodoMilestone[]>({
    queryKey: milestoneKeys.all(workspaceId),
  })) {
    const found = list?.find((one) => one.id === id);
    if (found) return { id: found.id, name: found.name, dueOn: found.dueOn };
  }
  return undefined;
}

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

const settleMilestones = (queryClient: QueryClient, workspaceId: string) => () => {
  void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(workspaceId) });
  // Their to-dos carry name and date.
  void queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
};

export function useCreateMilestone(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MilestoneInput) =>
      api.post<TodoMilestone>(`/workspaces/${workspaceId}/todo-milestones`, input),
    onSuccess: (milestone) =>
      updateMilestones(queryClient, workspaceId, (list) =>
        list.some((each) => each.id === milestone.id) ? list : [...list, milestone],
      ),
    onSettled: settleMilestones(queryClient, workspaceId),
  });
}

/** Renamed or moved to another day – at once, on the timeline and on its to-dos. */
export function useUpdateMilestone(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: MilestoneChange }) =>
      api.patch<TodoMilestone>(`/todo-milestones/${id}`, change),
    onMutate: ({ id, change }) => {
      updateMilestones(queryClient, workspaceId, (list) =>
        list.map((each) => (each.id === id ? { ...each, ...change } : each)),
      );
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) =>
          each.milestone?.id === id
            ? { ...each, milestone: { ...each.milestone, ...change } }
            : each,
        ),
      );
    },
    onSettled: settleMilestones(queryClient, workspaceId),
  });
}

export function useDeleteMilestone(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/todo-milestones/${id}`),
    onMutate: (id) => {
      updateMilestones(queryClient, workspaceId, (list) => list.filter((each) => each.id !== id));
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) => (each.milestone?.id === id ? { ...each, milestone: null } : each)),
      );
    },
    onSettled: settleMilestones(queryClient, workspaceId),
  });
}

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
function projectOf(queryClient: QueryClient, workspaceId: string, id: string) {
  for (const [, list] of queryClient.getQueriesData<TodoProject[]>({
    queryKey: projectKeys.all(workspaceId),
  })) {
    const found = list?.find((one) => one.id === id);
    if (found) return { id: found.id, name: found.name };
  }
  return undefined;
}

export function useProjects(workspaceId: string, areaId: string | null = null) {
  return useQuery({
    queryKey: projectKeys.list(workspaceId, areaId),
    queryFn: () =>
      api.get<TodoProject[]>(
        `/workspaces/${workspaceId}/todo-projects${areaId ? `?area=${encodeURIComponent(areaId)}` : ''}`,
      ),
    staleTime: 30_000,
  });
}

const updateProjects = updates<TodoProject>(projectKeys.all);

const settleProjects = (queryClient: QueryClient, workspaceId: string) => () => {
  void queryClient.invalidateQueries({ queryKey: projectKeys.all(workspaceId) });
  // Their to-dos carry the name; deleted, they and its milestones are „Standard“'s.
  void queryClient.invalidateQueries({ queryKey: todoKeys.all(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(workspaceId) });
};

export function useCreateProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProjectInput) =>
      api.post<TodoProject>(`/workspaces/${workspaceId}/todo-projects`, input),
    onSuccess: (project) =>
      updateProjects(queryClient, workspaceId, (list) =>
        list.some((each) => each.id === project.id) ? list : [...list, project],
      ),
    onSettled: settleProjects(queryClient, workspaceId),
  });
}

/** Renamed – at once, in its tab and on its to-dos. */
export function useUpdateProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: ProjectChange }) =>
      api.patch<TodoProject>(`/todo-projects/${id}`, change),
    onMutate: ({ id, change }) => {
      updateProjects(queryClient, workspaceId, (list) =>
        list.map((each) => (each.id === id ? { ...each, ...change } : each)),
      );
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) =>
          each.project?.id === id ? { ...each, project: { ...each.project, ...change } } : each,
        ),
      );
    },
    onSettled: settleProjects(queryClient, workspaceId),
  });
}

/** Its „Übersicht“ made by the first words on it – the lists know its page at once. */
export function useMakeProjectPage(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (projectId: string, markdown: string) => {
      const node = await api
        .post<CloudNode>(`/todo-projects/${projectId}/page`, { markdown })
        .catch((error: unknown) => {
          // Someone made it meanwhile (409): theirs opens as the lists are read anew.
          void queryClient.invalidateQueries({ queryKey: projectKeys.all(workspaceId) });
          throw error;
        });
      updateProjects(queryClient, workspaceId, (list) =>
        list.map((each) => (each.id === projectId ? { ...each, pageId: node.id } : each)),
      );
      // The pages' lists too („Notizen“ made with one's own first page).
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
      return node;
    },
    [workspaceId, queryClient],
  );
}

/** Deleted: its to-dos and milestones stand in „Standard“ at once. */
export function useDeleteProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/todo-projects/${id}`),
    onMutate: (id) => {
      updateProjects(queryClient, workspaceId, (list) => list.filter((each) => each.id !== id));
      updateLists(queryClient, workspaceId, (list) =>
        list.map((each) => (each.project?.id === id ? { ...each, project: null } : each)),
      );
      updateMilestones(queryClient, workspaceId, (list) =>
        list.map((each) => (each.projectId === id ? { ...each, projectId: null } : each)),
      );
    },
    onSettled: settleProjects(queryClient, workspaceId),
  });
}
