import type { MeResponse, UpdateMeInput } from '@slider/shared';
import { useQuery } from '@tanstack/react-query';
import { api, isStoredAnswer, pageIsFor } from '../api-client';
import { sawVersion } from '../app-version';
import { queryKeys } from './keys';
import { unsentChange, useUnsent } from './unsent';

export const useMe = () =>
  useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      const me = await api.get<MeResponse>('/me');
      pageIsFor(me.user?.id ?? null);
      // From the offline store it may name a release long gone.
      if (!isStoredAnswer(me)) sawVersion(me.version);
      return me;
    },
    staleTime: Infinity,
    // Back in the tab: pick up a role change, a removal or a session ended elsewhere (the
    // 401 then goes to the login, see `app/query-client.ts`).
    refetchOnWindowFocus: 'always',
  });

/**
 * The viewer's own colour (Einstellungen), from what `/me` already brought – never asks itself,
 * so it is safe anywhere; `undefined` until `/me` is in.
 */
export const useOwnColor = () =>
  useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api.get<MeResponse>('/me'),
    enabled: false,
    select: (me) => me.viewer.author.color,
  }).data;

const meChange = unsentChange<null, UpdateMeInput, MeResponse>({
  name: 'me',
  over: ['me'],
  scope: () => 'me',
  send: ({ input }) => api.patch<MeResponse>('/me', input),
  show: (queryClient, { input }) => {
    const { name, color } = input;
    queryClient.setQueryData<MeResponse>(
      queryKeys.me,
      (me) =>
        me && {
          ...me,
          user: me.user && { ...me.user, ...input },
          viewer: {
            ...me.viewer,
            author: {
              ...me.viewer.author,
              ...(name !== undefined && { name }),
              ...(color !== undefined && { color }),
            },
          },
        },
    );
  },
  placed: (queryClient, { input }, me) => {
    queryClient.setQueryData(queryKeys.me, me);
    // One's private calendar is in one's colour (`calendarKeys`, every workspace's).
    if (input.color !== undefined) void queryClient.invalidateQueries({ queryKey: ['calendar'] });
    // One's own „Profil“ in a chat shows the new name, phone, birthday.
    if (input.name !== undefined || input.phone !== undefined || input.birthday !== undefined)
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'workspaces' && query.queryKey[2] === 'people',
      });
  },
  // The answer kept for offline (`public/sw.js`) is the one to this question.
  settle: (queryClient) => void queryClient.invalidateQueries({ queryKey: queryKeys.me }),
});

/** Changes the viewer's own (name, colour, „Dateiendungen zeigen“ …): shown everywhere at once. */
export const useUpdateMe = () => useUnsent(meChange, null);
