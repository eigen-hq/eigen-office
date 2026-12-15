import type { SenderUnread } from '@slider/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api-client';
import { senderKeys } from './sender';

/*
 * What is unread (the side bars' count): asked anew when `stamp` changes – what the side bar's counts and the mails say (something came in,
 * something was read); meanwhile the last answer stays on screen.
 */

export function useSenderUnread(workspaceId: string, stamp: string | null) {
  return useQuery({
    queryKey: [...senderKeys.all(workspaceId), 'unread', stamp],
    queryFn: () => api.get<SenderUnread>(`/workspaces/${workspaceId}/sender/unread`),
    enabled: stamp !== null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });
}
