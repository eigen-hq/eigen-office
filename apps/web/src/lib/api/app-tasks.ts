import type { AppTaskChange, AppTasks, ContractTask, TaskProgress } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api-client';

/**
 * The other apps' tasks of a cell (`services/app-tasks.ts`): the person's, read live from each app
 * that speaks the task contract – asked when „Aufgaben“ opens, not kept fresh by the stream.
 */
export const appTaskKeys = { all: ['app-tasks'] as const };

export function useAppTasks(enabled = true) {
  return useQuery({
    queryKey: appTaskKeys.all,
    queryFn: () => api.get<AppTasks>('/app-tasks'),
    enabled,
    staleTime: 60_000,
    // Each read walks every app through the gateway: asked when the page opens, not on focus.
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/**
 * Its progress changed in its app – shown at once, put back if the app refuses. One change after
 * another, each sent with the `updated` the last one brought back: a second click before the first
 * is answered is no conflict with itself.
 */
export function useChangeAppTask() {
  const queryClient = useQueryClient();
  const taskOf = (app: string, id: string) =>
    queryClient
      .getQueryData<AppTasks>(appTaskKeys.all)
      ?.sources.find((source) => source.app === app)
      ?.tasks.find((task) => task.id === id);
  const swap = (app: string, task: Pick<ContractTask, 'id'> & Partial<ContractTask>) =>
    queryClient.setQueryData<AppTasks>(appTaskKeys.all, (now) =>
      now
        ? {
            ...now,
            sources: now.sources.map((source) =>
              source.app !== app
                ? source
                : {
                    ...source,
                    tasks: source.tasks.map((each) =>
                      each.id === task.id ? { ...each, ...task } : each,
                    ),
                  },
            ),
          }
        : now,
    );
  return useMutation({
    scope: { id: 'app-task-change' },
    mutationFn: ({ app, id, progress }: { app: string; id: string; progress: TaskProgress }) => {
      const change: AppTaskChange = { progress, ifUpdated: taskOf(app, id)?.updated };
      return api.patch<ContractTask>(
        `/app-tasks/${encodeURIComponent(app)}/${encodeURIComponent(id)}`,
        change,
      );
    },
    onMutate: ({ app, id, progress }) => swap(app, { id, progress }),
    onSuccess: (task, { app }) => swap(app, task),
    onError: () => queryClient.invalidateQueries({ queryKey: appTaskKeys.all }),
  });
}
