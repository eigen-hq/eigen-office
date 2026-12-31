import { useQuery } from '@tanstack/react-query';
import {
  API_PREFIX,
  attachmentPath,
  type Attachment,
  type SentFile,
  type SentFilePlace,
} from '@slider/shared';
import { useCallback } from 'react';
import { api, ApiError, apiFile, apiRequest, uploadWithProgress } from '../api-client';
import { t } from '../i18n';
import { heldFile, heldFileUrl } from '../kept-files';
import { canFileWait, cloudKeys, tooBigToWait } from './cloud';
import { keepUnsentFile, unsentChange, unsentFile, useUnsent, withdrawUnsent } from './unsent';

/**
 * Puts a file up for something being written in the workspace – `onProgress` from 0 to 1. `id`:
 * its own, so sent again after a lost answer it is there once.
 */
export const uploadAttachment = (
  workspaceId: string,
  id: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) =>
  uploadWithProgress<Attachment>(
    `/workspaces/${workspaceId}/attachments?id=${id}`,
    file,
    onProgress,
    signal,
  );

/** Refused, it says of which file. */
export const notAttached = (name: string, error: unknown) => {
  const why = error instanceof Error ? error.message : t('Fehler');
  const said = t('„{{name}}“ nicht angehängt: {{why}}', { name, why });
  return error instanceof ApiError
    ? new ApiError(error.status, error.code, said, error.mailCheck, error.fromProxy)
    : new Error(said);
};

/**
 * A file put on something with the server out of reach: its bytes wait in this browser, what it is
 * on waits for it – the message names it (`unsent.ts`).
 */
const attachmentKept = unsentChange<{ workspaceId: string }, Attachment, Attachment>({
  name: 'attachment',
  over: [],
  scope: () => 'attachments',
  idOf: ({ id }) => id,
  fileOf: ({ id }) => id,
  // It may be all there is of it (a recording): what it is on brings it once more.
  keepsRefused: true,
  send: async ({ args: { workspaceId }, input: { id, name } }) => {
    const file = await unsentFile(id);
    return uploadAttachment(workspaceId, id, file, () => {}).catch((error: unknown) => {
      throw notAttached(name, error);
    });
  },
  // What it is on shows it (`attachmentUrl`).
  show: () => {},
  settle: () => {},
});

export function useKeepAttachment(workspaceId: string) {
  const { mutate } = useUnsent(attachmentKept, { workspaceId });
  return useCallback(
    async (id: string, file: File): Promise<Attachment> => {
      if (!canFileWait(file)) throw tooBigToWait();
      await keepUnsentFile(id, file);
      const type = file.type || 'application/octet-stream';
      const attachment = { id, name: file.name || t('Datei'), type, size: file.size };
      mutate({ ...attachment });
      return attachment;
    },
    [mutate],
  );
}

/** Takes a waiting file off again – gone on the server too (never awaited by the field). */
export const dropAttachment = (id: string) =>
  withdrawUnsent(id)
    ? Promise.resolve()
    : apiRequest<void>(`/attachments/${id}`, { method: 'DELETE' }).catch(() => undefined);

/** Where a file put on something is shown (`download`: saved instead) – from here while it waits. */
export const attachmentUrl = (id: string, download = false) =>
  heldFileUrl(id) ?? `${API_PREFIX}${attachmentPath(id, download)}`;

/** A sent sound's whole file, held by the browser: it plays from there, never from the server. */
export const useSoundFile = ({ id, name, type }: Attachment, enabled: boolean) =>
  useQuery({
    queryKey: ['sound-file', id],
    // Typed as the sound it is – `apiFile` says no type.
    queryFn: async () =>
      heldFile(id) ?? new File([await apiFile(attachmentPath(id), name)], name, { type }),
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

/** `placeName`: as the place is called, until the server says it. */
type ChatFilePlaced = { attachmentId: string; place: SentFilePlace; placeName: string };
const chatFilePlace = unsentChange<{ workspaceId: string }, ChatFilePlaced>({
  name: 'chat-file-place',
  over: ['chat-files'],
  scope: ({ workspaceId }) => `chat-file-place ${workspaceId}`,
  send: ({ id, input: { attachmentId, place } }) =>
    api.post(`/chat/files/${attachmentId}/place`, { ...place, id }),
  show: (queryClient, { id, input: { attachmentId, place, placeName } }) =>
    queryClient.setQueriesData<SentFile[]>({ queryKey: chatFileKeys.all }, (files) =>
      files?.map((each) =>
        each.attachment.id === attachmentId
          ? {
              ...each,
              node: {
                id: each.node?.id ?? id,
                name: each.node?.name ?? each.attachment.name,
                parentId: place.parentId,
                place: placeName,
              },
            }
          : each,
      ),
    ),
  settle: (queryClient, { workspaceId }) => {
    void queryClient.invalidateQueries({ queryKey: chatFileKeys.all });
    void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
  },
});

/** „Verschieben“ / „Ablegen“: a chat's file to `place` – its row says so at once. */
export const usePlaceChatFile = (workspaceId: string) => useUnsent(chatFilePlace, { workspaceId });
