import type { WorkspaceEmoji } from '@slider/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api-client';
import { dropReactions } from './sender';

const workspaceEmojiKeys = {
  list: (workspaceId: string) => ['workspaces', workspaceId, 'emoji'] as const,
};

/** The pictures' links run out after hours (`/files/…`): asked again well before. */
const REFRESH_MS = 60 * 60_000;

/** One came or went (here, or by someone else): the list anew. */
export const emojiChanged = (queryClient: QueryClient, workspaceId: string) =>
  queryClient.invalidateQueries({ queryKey: workspaceEmojiKeys.list(workspaceId) });

/** The workspace's own emoji, by name. */
export const useWorkspaceEmoji = (workspaceId: string) =>
  useQuery({
    queryKey: workspaceEmojiKeys.list(workspaceId),
    queryFn: () => apiRequest<WorkspaceEmoji[]>(`/workspaces/${workspaceId}/emoji`),
    staleTime: REFRESH_MS,
    refetchInterval: REFRESH_MS,
  });

const pathOf = (workspaceId: string, name: string) =>
  `/workspaces/${workspaceId}/emoji/${encodeURIComponent(name)}`;

export function useAddWorkspaceEmoji(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, picture }: { name: string; picture: File }) => {
      const body = new FormData();
      body.append('file', picture);
      return apiRequest<void>(pathOf(workspaceId, name), { method: 'PUT', body });
    },
    onSuccess: () => emojiChanged(queryClient, workspaceId),
  });
}

/** Gone from the list at once, back on a refusal. */
export function useDeleteWorkspaceEmoji(workspaceId: string) {
  const queryClient = useQueryClient();
  const queryKey = workspaceEmojiKeys.list(workspaceId);
  return useMutation({
    mutationFn: (name: string) => apiRequest<void>(pathOf(workspaceId, name), { method: 'DELETE' }),
    onMutate: async (name) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<WorkspaceEmoji[]>(queryKey, (before) =>
        before?.filter((emoji) => emoji.name !== name),
      );
    },
    // The conversations kept, too: the settings hear no live stream.
    onSuccess: (_data, name) => dropReactions(queryClient, workspaceId, `:${name}:`),
    onSettled: () => emojiChanged(queryClient, workspaceId),
  });
}
