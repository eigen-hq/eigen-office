import type { WorkspaceColor } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api-client';

const listKey = (workspaceId: string) => ['workspaces', workspaceId, 'colors'] as const;
const pathOf = (workspaceId: string, color: string) =>
  `/workspaces/${workspaceId}/colors/${color.slice(1)}`;

/** The workspace's brand colours, in the order they were added. */
export const useWorkspaceColors = (workspaceId: string, enabled = true) =>
  useQuery({
    queryKey: listKey(workspaceId),
    queryFn: () => apiRequest<WorkspaceColor[]>(`/workspaces/${workspaceId}/colors`),
    enabled,
  });

/** The list changed at once by `change`, back as the server has it on a refusal. */
function useColorChange<T>(
  workspaceId: string,
  send: (input: T) => Promise<void>,
  change: (colors: WorkspaceColor[], input: T) => WorkspaceColor[],
) {
  const queryClient = useQueryClient();
  const queryKey = listKey(workspaceId);
  return useMutation({
    mutationFn: send,
    onMutate: async (input: T) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<WorkspaceColor[]>(
        queryKey,
        (before) => before && change(before, input),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}

/** Adds a colour – or names one there already anew. */
export const usePutWorkspaceColor = (workspaceId: string) =>
  useColorChange(
    workspaceId,
    ({ color, name }: { color: string; name: string }) =>
      apiRequest<void>(pathOf(workspaceId, color), { method: 'PUT', body: { name } }),
    (colors, { color, name }) =>
      colors.some((each) => each.color === color)
        ? colors.map((each) => (each.color === color ? { ...each, name } : each))
        : [...colors, { color, name, canEdit: true }],
  );

export const useDeleteWorkspaceColor = (workspaceId: string) =>
  useColorChange(
    workspaceId,
    (color: string) => apiRequest<void>(pathOf(workspaceId, color), { method: 'DELETE' }),
    (colors, color) => colors.filter((each) => each.color !== color),
  );
