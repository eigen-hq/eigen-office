import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  API_PREFIX,
  attachmentPath,
  type Attachment,
  type SentFile,
  type SentFilePlace,
} from '@slider/shared';
import { api, apiFile, apiRequest, uploadWithProgress } from '../api-client';
import { cloudKeys } from './cloud';

/** Puts a file up for something being written in the workspace – `onProgress` from 0 to 1. */
export const uploadAttachment = (
  workspaceId: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) =>
  uploadWithProgress<Attachment>(
    `/workspaces/${workspaceId}/attachments`,
    file,
    onProgress,
    signal,
  );

/** Takes a waiting file off again – gone on the server too (never awaited by the field). */
export const dropAttachment = (id: string) =>
  apiRequest<void>(`/attachments/${id}`, { method: 'DELETE' }).catch(() => undefined);

/** Where a file put on something is shown (`download`: saved instead). */
export const attachmentUrl = (id: string, download = false) =>
  `${API_PREFIX}${attachmentPath(id, download)}`;

/** A sent sound's whole file, held by the browser: it plays from there, never from the server. */
export const useSoundFile = ({ id, name, type }: Attachment, enabled: boolean) =>
  useQuery({
    queryKey: ['sound-file', id],
    // Typed as the sound it is – `apiFile` says no type.
    queryFn: async () => new File([await apiFile(attachmentPath(id), name)], name, { type }),
    staleTime: Infinity,
    enabled,
  });

const chatFileKeys = {
  all: ['chat-files'] as const,
  of: (channelId: string) => ['chat-files', 'channel', channelId] as const,
};

/** A conversation's „Dateien“, newest first, with where each lies in Cloud. */
export function useChatFiles(channelId: string, enabled = true) {
  return useQuery({
    queryKey: chatFileKeys.of(channelId),
    queryFn: () => api.get<SentFile[]>(`/chat/channels/${channelId}/files`),
    enabled,
    refetchInterval: 15_000,
  });
}

/** „Verschieben“ / „Ablegen“: a chat's file to `place`. */
export function usePlaceChatFile(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ attachmentId, place }: { attachmentId: string; place: SentFilePlace }) =>
      api.post<{ nodeId: string; name: string; place: string }>(
        `/chat/files/${attachmentId}/place`,
        place,
      ),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chatFileKeys.all });
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
    },
  });
}
