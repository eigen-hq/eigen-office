import type { KeptResponse } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { api } from '../api-client';
import { readJson, readString, writeJson } from '../storage';
import { useMe } from './me';

const keptKeys = { one: (userId: string, key: string) => ['kept', userId, key] as const };

const keptPath = (key: string) => `/me/kept/${encodeURIComponent(key)}`;

/**
 * What the account keeps under `key` (`packages/shared/src/kept.ts`) – the same on each of its
 * devices, the phone beside the computer among them. `local`: the name of this browser's copy
 * (per account), shown at once while the server is asked and kept in step with it. A change shows
 * at once and is sent behind it – applied to what the server keeps right then, so a change made on
 * the other device meanwhile (the phone beside the computer) is not overwritten.
 */
export function useKept<T>(
  key: string,
  local: string,
  parse: (value: unknown) => T,
  fallback: T,
): [T, (change: (current: T) => T) => Promise<void>] {
  const queryClient = useQueryClient();
  const userId = useMe().data?.user?.id ?? null;
  const own = userId ? `${local}:${userId}` : null;
  const queryKey = keptKeys.one(userId ?? '', key);
  const query = useQuery({
    queryKey,
    queryFn: async () => (await api.get<KeptResponse>(keptPath(key))).value,
    enabled: userId !== null,
    initialData: () =>
      own && readString(own) !== null ? readJson<unknown>(own, (value) => value, null) : undefined,
    // This browser's copy is shown, never trusted: the server is asked at once.
    initialDataUpdatedAt: 0,
  });
  const read = (value: unknown): T => {
    if (value === null || value === undefined) return fallback;
    try {
      return parse(value);
    } catch {
      return fallback;
    }
  };
  const mutationKey = ['kept-write', ...queryKey];
  const send = useMutation({
    mutationKey,
    scope: { id: `kept:${key}` },
    // One after the other (`scope`), each on what the server keeps by then.
    mutationFn: async (change: (current: T) => T) => {
      const now = read((await api.get<KeptResponse>(keptPath(key))).value);
      return (await api.put<KeptResponse>(keptPath(key), { value: change(now) })).value;
    },
    onSuccess: (value) => {
      // Another change still on its way shows its own value till it is through.
      if (queryClient.isMutating({ mutationKey }) > 1) return;
      queryClient.setQueryData(queryKey, value);
    },
    // Refused (a value too big, offline): what the server keeps comes back.
    onError: () => void queryClient.invalidateQueries({ queryKey }),
  });
  const fetched = query.isFetched && !query.isError;
  const data = query.data;
  useEffect(() => {
    if (own && fetched && data !== null && data !== undefined) writeJson(own, data);
  }, [own, fetched, data]);
  // `parse` and `fallback` are the caller's constants.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => read(data), [data]);
  const set = (change: (current: T) => T) => {
    // An answer still on its way is older than this: it must not overwrite it.
    void queryClient.cancelQueries({ queryKey });
    const next = change(read(queryClient.getQueryData(queryKey)));
    queryClient.setQueryData(queryKey, next);
    if (own) writeJson(own, next);
    // Settled once the server has it (or refused it): a page about to leave waits for it.
    return send.mutateAsync(change).then(
      () => undefined,
      () => undefined,
    );
  };
  return [value, set];
}
