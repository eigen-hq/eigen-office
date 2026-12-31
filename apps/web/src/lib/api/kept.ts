import type { KeptResponse } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { api } from '../api-client';
import { readJson, readString, writeJson } from '../storage';
import { orWait } from '../outbox';
import { useMe } from './me';
import { changeUnsent, startUnsent, unsentChange, waitingUnsent } from './unsent';

const keptKeys = { one: (userId: string, key: string) => ['kept', userId, key] as const };

/** What the server was asked for on this page: until then only this browser's older copy is known. */
const heard = new Set<string>();

/** A change on its way to the server; `left`: the page went meanwhile and has sent the outcome. */
interface Write<T> {
  change: (current: T) => T;
  left: boolean;
}

/** The latest value of a key, waiting for the server to be back. */
const keptLater = unsentChange<{ userId: string }, { key: string; value: unknown }>({
  name: 'kept',
  over: ['kept'],
  scope: ({ userId }) => `kept ${userId}`,
  send: ({ input: { key, value } }) => api.put<KeptResponse>(keptPath(key), { value }),
  show: (queryClient, { args: { userId }, input: { key, value } }) =>
    queryClient.setQueryData(keptKeys.one(userId, key), value),
  settle: () => {},
  undone: (queryClient, { args: { userId }, input: { key } }) =>
    void queryClient.invalidateQueries({ queryKey: keptKeys.one(userId, key) }),
});
const waitsFor = (key: string) =>
  waitingUnsent().find(
    (entry) => entry.kind === keptLater.name && (entry.input as { key: string }).key === key,
  );

const keptPath = (key: string) => `/me/kept/${encodeURIComponent(key)}`;

/**
 * What the account keeps under `key` (`packages/shared/src/kept.ts`) – the same on each of its
 * devices, the phone beside the computer among them. `local`: the name of this browser's copy
 * (per account), shown at once while the server is asked and kept in step with it. A change shows
 * at once and is sent behind it – applied to what the server keeps right then, so a change made on
 * the other device meanwhile (the phone beside the computer) is not overwritten. The server out of
 * reach, what shows here waits for it, as it is. The page left
 * (reloaded, closed) before that is through: what shows here goes at once, as it is.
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
  const ask = async () => {
    const { value } = await api.get<KeptResponse>(keptPath(key));
    heard.add(queryKey.join());
    return value;
  };
  const query = useQuery({
    queryKey,
    queryFn: () => ask(),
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
    mutationFn: (write: Write<T>) => {
      const later = () => {
        const value: unknown = queryClient.getQueryData(queryKey);
        const waits = waitsFor(key);
        // One waiting already says this instead.
        if (!waits || !changeUnsent(waits.id, { value }))
          startUnsent(queryClient, keptLater, { userId: userId! }, { key, value }).catch(() => {});
        return Promise.resolve(value);
      };
      if (waitsFor(key)) return later();
      return orWait(async () => {
        const now = await ask();
        // Back from the browser's cache: the page has sent it as it left, not once more.
        if (write.left) return now;
        return (await api.put<KeptResponse>(keptPath(key), { value: write.change(read(now)) }))
          .value;
      }, later);
    },
    onSuccess: (value) => {
      // Another change still on its way shows its own value till it is through.
      if (queryClient.isMutating({ mutationKey }) > 1) return;
      queryClient.setQueryData(queryKey, value);
    },
    // Refused (a value too big): what the server keeps comes back.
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
    const write: Write<T> = { change, left: false };
    const leave = () => {
      if (!heard.has(queryKey.join())) return;
      write.left = true;
      const value = read(queryClient.getQueryData(queryKey));
      void api.put(keptPath(key), { value }, { keepalive: true }).catch(() => {});
    };
    window.addEventListener('pagehide', leave);
    return send
      .mutateAsync(write)
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => window.removeEventListener('pagehide', leave));
  };
  return [value, set];
}
