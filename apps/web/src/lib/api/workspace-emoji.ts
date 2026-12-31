import type { MeResponse, WorkspaceEmoji } from '@slider/shared';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, apiRequest } from '../api-client';
import { heldFileUrl } from '../kept-files';
import { changeReactions, dropReactions } from './chat';
import { queryKeys } from './keys';
import { PICTURES_REFRESH_MS } from './pictures';
import {
  goneIsDone,
  heldList,
  keepUnsentFile,
  unsentChange,
  unsentFile,
  useUnsent,
} from './unsent';

const workspaceEmojiKeys = {
  list: (workspaceId: string) => ['workspaces', workspaceId, 'emoji'] as const,
};

/** One came or went (here, or by someone else): the list anew. */
export const emojiChanged = (queryClient: QueryClient, workspaceId: string) =>
  queryClient.invalidateQueries({ queryKey: workspaceEmojiKeys.list(workspaceId) });

/** The workspace's own emoji, by name. */
export const useWorkspaceEmoji = (workspaceId: string) =>
  useQuery({
    queryKey: workspaceEmojiKeys.list(workspaceId),
    queryFn: () => apiRequest<WorkspaceEmoji[]>(`/workspaces/${workspaceId}/emoji`),
    staleTime: PICTURES_REFRESH_MS,
    refetchInterval: PICTURES_REFRESH_MS,
  });

const pathOf = (workspaceId: string, name: string) =>
  `/workspaces/${workspaceId}/emoji/${encodeURIComponent(name)}`;

interface InWorkspace {
  workspaceId: string;
}
const emojiLine = ({ workspaceId }: InWorkspace) => `workspace-emoji ${workspaceId}`;
const settleEmoji = (queryClient: QueryClient, { workspaceId }: InWorkspace) =>
  void emojiChanged(queryClient, workspaceId);
const patchEmoji = (
  queryClient: QueryClient,
  { workspaceId }: InWorkspace,
  change: (emojis: WorkspaceEmoji[]) => WorkspaceEmoji[],
) => {
  const emojis = heldList<WorkspaceEmoji>(queryClient, workspaceEmojiKeys.list(workspaceId));
  if (emojis) queryClient.setQueryData(workspaceEmojiKeys.list(workspaceId), change(emojis));
};

const emojiAdd = unsentChange<InWorkspace, { name: string; fileId: string; by: string | null }>({
  name: 'workspace-emoji-add',
  over: ['workspaces'],
  scope: emojiLine,
  fileOf: ({ fileId }) => fileId,
  send: async ({ id, args, input: { name, fileId } }) => {
    const body = new FormData();
    body.append('file', await unsentFile(fileId));
    return apiRequest<void>(`${pathOf(args.workspaceId, name)}?id=${id}`, { method: 'PUT', body });
  },
  show: (queryClient, { args, input: { name, fileId, by } }) => {
    const url = heldFileUrl(fileId);
    if (!url) return;
    patchEmoji(queryClient, args, (emojis) =>
      emojis.some((each) => each.name === name || each.former?.includes(name))
        ? // From before a reload: that page's address of the picture is gone with it.
          emojis.map((each) =>
            each.name === name && each.url.startsWith('blob:') ? { ...each, url } : each,
          )
        : [...emojis, { name, url, by, canDelete: true }],
    );
  },
  settle: settleEmoji,
});

/** A new one, there at once. Throws, in words, where its picture cannot wait to be sent. */
export function useAddWorkspaceEmoji(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(emojiAdd, { workspaceId });
  return async (name: string, picture: File) => {
    const fileId = crypto.randomUUID();
    await keepUnsentFile(fileId, picture);
    const by = queryClient.getQueryData<MeResponse>(queryKeys.me)?.user?.id ?? null;
    mutate({ name, fileId, by });
  };
}

const emojiRename = unsentChange<InWorkspace, { name: string; next: string }>({
  name: 'workspace-emoji-rename',
  over: ['workspaces'],
  scope: emojiLine,
  // Not there by that name: named anew the first time, the answer lost.
  send: ({ args, input: { name, next } }) =>
    goneIsDone(api.patch<void>(pathOf(args.workspaceId, name), { name: next })),
  show: (queryClient, { args, input: { name, next } }) =>
    patchEmoji(queryClient, args, (emojis) =>
      emojis.map((emoji) =>
        emoji.name === name
          ? { ...emoji, name: next, former: [...(emoji.former ?? []), name] }
          : emoji,
      ),
    ),
  // The conversations kept, too: the settings hear no live stream.
  placed: (queryClient, { args, input: { name, next } }) =>
    changeReactions(queryClient, args.workspaceId, `:${name}:`, `:${next}:`),
  settle: settleEmoji,
});

/** Another name in the list at once; its reactions go along. */
export const useRenameWorkspaceEmoji = (workspaceId: string) =>
  useUnsent(emojiRename, { workspaceId });

const emojiDelete = unsentChange<InWorkspace, { name: string }>({
  name: 'workspace-emoji-delete',
  over: ['workspaces'],
  scope: emojiLine,
  send: ({ args, input: { name } }) => goneIsDone(api.delete(pathOf(args.workspaceId, name))),
  show: (queryClient, { args, input: { name } }) =>
    patchEmoji(queryClient, args, (emojis) => emojis.filter((emoji) => emoji.name !== name)),
  // The conversations kept, too: the settings hear no live stream.
  placed: (queryClient, { args, input: { name } }) =>
    dropReactions(queryClient, args.workspaceId, `:${name}:`),
  settle: settleEmoji,
});

/** Gone from the list at once. */
export const useDeleteWorkspaceEmoji = (workspaceId: string) =>
  useUnsent(emojiDelete, { workspaceId });
