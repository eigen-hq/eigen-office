import type { AppTaskChange, AppTasks, ContractTask } from '@slider/shared';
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
    retry: false,
  });
}

/** Its progress changed in its app – shown at once, put back if the app refuses. */
export function useChangeAppTask() {
  const queryClient = useQueryClient();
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
    mutationFn: ({ app, id, change }: { app: string; id: string; change: AppTaskChange }) =>
      api.patch<ContractTask>(
        `/app-tasks/${encodeURIComponent(app)}/${encodeURIComponent(id)}`,
        change,
      ),
    onMutate: ({ app, id, change }) => swap(app, { id, progress: change.progress }),
    onSuccess: (task, { app }) => swap(app, task),
    onError: () => queryClient.invalidateQueries({ queryKey: appTaskKeys.all }),
  });
}
