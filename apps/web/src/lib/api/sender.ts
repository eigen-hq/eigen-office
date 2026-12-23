import {
  API_PREFIX,
  AI_NAME,
  mentionsIn,
  messageLine,
  type AccountAuthor,
  type SenderReplyQuote,
  type SenderChannel,
  type SenderCreateGroup,
  type SenderEvent,
  type SenderHome,
  type SenderLastMessage,
  type Attachment,
  type SenderMessage,
  type SenderMessagePage,
  type SenderPin,
  type SenderScheduled,
  type SenderThread,
  type SenderUpdateChannel,
  type MailThread,
  type MailboxCover,
  type MailboxCovers,
} from '@slider/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { api, apiRequest } from '../api-client';
import { CLOUD_THREAD_PARAM } from '../routes';
import { cloudAgentKeys } from './cloud-agents';
import { emojiChanged } from './workspace-emoji';
import { mailChanged, mailKeys, updateMailLists } from './mail';
import { todosChanged } from './todos';
import { calendarChanged } from './calendar';

/*
 * „Sender“: the workspace's conversations. The side bar (`useSenderHome`) and an open
 * conversation (`useSenderMessages`) are kept up to date by the live stream (`useSenderLive`);
 * what one writes stands at once (`usePostSenderMessage`) and is swapped for the server's when
 * it comes back.
 */

/** Without the stream (it is down), the side bar asks again this often. */
const HOME_MS = 30_000;
/** A person writing says so this often at most. */
const TYPING_MS = 2500;
const RECONNECT_MS = 4000;

export const senderKeys = {
  all: (workspaceId: string) => ['sender', workspaceId] as const,
  home: (workspaceId: string) => ['sender', workspaceId, 'home'] as const,
  messages: (workspaceId: string, channelId: string) =>
    ['sender', workspaceId, 'messages', channelId] as const,
  /** The thread under a message, by that message. */
  thread: (workspaceId: string, rootId: string) =>
    ['sender', workspaceId, 'thread', rootId] as const,
  scheduled: (workspaceId: string, channelId: string) =>
    ['sender', workspaceId, 'scheduled', channelId] as const,
  covers: (workspaceId: string) => ['sender', workspaceId, 'people-covers'] as const,
};

/**
 * Each person's own picture by their id (the user, 2026-12-21): over the chat with them; one's own
 * set in the chat with oneself. None: the pencil (`DEFAULT_COVER`).
 */
export const usePeopleCovers = (workspaceId: string) =>
  useQuery({
    queryKey: senderKeys.covers(workspaceId),
    queryFn: () => api.get<MailboxCovers>(`/workspaces/${workspaceId}/member-covers`),
    enabled: workspaceId !== '',
    staleTime: 5 * 60_000,
  });

/**
 * One's own picture: a banner of ours, an upload, or none (`file` null) – a banner shown at once,
 * an upload once it is drawn, as an area's (`useSetCloudAreaCover`); refused, as it was.
 */
export function useSetOwnCover(workspaceId: string, userId: string) {
  const queryClient = useQueryClient();
  const key = senderKeys.covers(workspaceId);
  const put = (cover: MailboxCover | null) =>
    queryClient.setQueryData<MailboxCovers>(key, (covers = {}) => {
      const { [userId]: _, ...others } = covers;
      return cover ? { ...others, [userId]: cover } : others;
    });
  return useMutation({
    mutationFn: ({ file, preset }: { file: File | null; preset?: string }) => {
      const path = `/workspaces/${workspaceId}/me/cover`;
      if (!preset && !file) return apiRequest<void>(path, { method: 'DELETE' }).then(() => null);
      const form = new FormData();
      if (preset) form.append('preset', preset);
      else if (file) form.append('file', file);
      return apiRequest<MailboxCover>(path, { method: 'PUT', body: form });
    },
    onMutate: async ({ file, preset }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<MailboxCovers>(key);
      if (preset) put({ url: `/covers/${preset}-hell.webp`, dark: null, preset });
      else if (!file) put(null);
      return { before };
    },
    onSuccess: (cover) => put(cover),
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.before),
  });
}

type Pages = InfiniteData<SenderMessagePage, number | null>;

/** `enabled: false` (nothing typed yet) asks nothing; no workspace never asks. */
export function useSenderHome(workspaceId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: senderKeys.home(workspaceId),
    queryFn: () => api.get<SenderHome>(`/workspaces/${workspaceId}/sender`),
    refetchInterval: HOME_MS,
    enabled: enabled && workspaceId !== '',
  });
}

/** A conversation, the latest page first; older ones come with `fetchNextPage`. */
export function useSenderMessages(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: senderKeys.messages(workspaceId, channelId),
    queryFn: async ({ pageParam }) => {
      const page = await api.get<SenderMessagePage>(
        `/sender/channels/${channelId}/messages${pageParam === null ? '' : `?before=${pageParam}`}`,
      );
      if (pageParam !== null) return page;
      // Asked again (the stream was gone): an open chat has read up to its end, so the server
      // names no answers from before – those not opened yet stay named.
      const shown = new URLSearchParams(window.location.search).get(CLOUD_THREAD_PARAM);
      const kept = queryClient.getQueryData<Pages>(senderKeys.messages(workspaceId, channelId));
      const before = kept?.pages[0]?.newThreads ?? [];
      const newThreads = [
        ...page.newThreads,
        ...before.filter((each) => !page.newThreads.some((now) => now.id === each.id)),
      ].filter((each) => each.id !== shown);
      // One's own still on their way or refused („Erneut senden“) are not the server's yet.
      const waiting = messagesOf(kept).filter(isPending);
      return { ...page, messages: [...page.messages, ...waiting], newThreads };
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => (last.more ? (last.messages[0]?.seq ?? null) : null),
    // The stream keeps it current; asked again only when one comes back to it.
    staleTime: Infinity,
  });
}

/** Every message of the pages in order, the oldest first. */
export const messagesOf = (
  data: InfiniteData<SenderMessagePage, unknown> | undefined,
): SenderMessage[] => (data ? [...data.pages].reverse().flatMap((page) => page.messages) : []);

/** The pinned ones with this one as it is now: in, changed or out – the latest pinned first. */
function withPin(pins: SenderMessage[], message: SenderMessage): SenderMessage[] {
  const others = pins.filter((each) => each.id !== message.id);
  if (!message.pinned || message.deleted) return others.length === pins.length ? pins : others;
  return [...others, message].sort((a, b) =>
    (b.pinned?.at ?? '').localeCompare(a.pinned?.at ?? ''),
  );
}

/** A message's thread, beside its conversation. */
export function useSenderThread(workspaceId: string, rootId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = senderKeys.thread(workspaceId, rootId ?? '');
  return useQuery({
    queryKey,
    queryFn: async () => {
      const thread = await api.get<SenderThread>(`/sender/messages/${rootId}/thread`);
      const waiting = (queryClient.getQueryData<SenderThread>(queryKey)?.messages ?? []).filter(
        isPending,
      );
      return { ...thread, messages: [...thread.messages, ...waiting] };
    },
    enabled: rootId !== null,
    // The stream keeps it current, as the conversation.
    staleTime: Infinity,
  });
}

/** The thread is open: its answers are no news above the conversation any more. */
export function useSeenSenderThread(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (channelId: string, rootId: string) =>
      patchNewThreads(queryClient, workspaceId, channelId, (list) =>
        list.some((each) => each.id === rootId) ? list.filter((each) => each.id !== rootId) : list,
      ),
    [queryClient, workspaceId],
  );
}

function patchNewThreads(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  change: (list: SenderMessage[]) => SenderMessage[],
) {
  queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) => {
    const first = data?.pages[0];
    if (!data || !first) return data;
    const newThreads = change(first.newThreads);
    if (newThreads === first.newThreads) return data;
    return { ...data, pages: [{ ...first, newThreads }, ...data.pages.slice(1)] };
  });
}

/** Someone answered in a thread not open: said above the conversation, wherever its message is. */
async function threadAnswered(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  rootId: string,
) {
  if (new URLSearchParams(window.location.search).get(CLOUD_THREAD_PARAM) === rootId) return;
  const kept = queryClient.getQueryData<Pages>(senderKeys.messages(workspaceId, channelId));
  if (!kept) return;
  const root =
    messagesOf(kept).find((each) => each.id === rootId) ??
    (await queryClient
      .fetchQuery({
        queryKey: senderKeys.thread(workspaceId, rootId),
        queryFn: () => api.get<SenderThread>(`/sender/messages/${rootId}/thread`),
        staleTime: Infinity,
      })
      .then(
        (thread) => thread.root,
        () => null,
      ));
  if (root)
    patchNewThreads(queryClient, workspaceId, channelId, (list) => [
      root,
      ...list.filter((each) => each.id !== rootId),
    ]);
}

/** Into its thread, where that is kept: a new one at the end, a known one in its place. */
function placeInThread(
  queryClient: QueryClient,
  workspaceId: string,
  rootId: string,
  message: SenderMessage,
  replaces?: string,
) {
  queryClient.setQueryData<SenderThread>(senderKeys.thread(workspaceId, rootId), (thread) => {
    if (!thread) return thread;
    const known = (each: SenderMessage) => each.id === message.id || each.id === replaces;
    return {
      ...thread,
      messages: thread.messages.some(known)
        ? thread.messages.map((each) => (known(each) ? message : each))
        : [...thread.messages, message],
    };
  });
}

/** Takes every reaction of a kind out of the conversations kept: its emoji was deleted. */
export function dropReactions(queryClient: QueryClient, workspaceId: string, kind: string) {
  const has = (message: SenderMessage) => message.reactions?.some((each) => each.kind === kind);
  const without = (message: SenderMessage): SenderMessage =>
    has(message)
      ? { ...message, reactions: message.reactions?.filter((each) => each.kind !== kind) }
      : message;
  // `undefined`: none in there, left as it is.
  queryClient.setQueriesData<Pages>({ queryKey: ['sender', workspaceId, 'messages'] }, (data) =>
    data?.pages.some((page) => page.messages.some(has) || page.pins.some(has))
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            messages: page.messages.map(without),
            pins: page.pins.map(without),
          })),
        }
      : undefined,
  );
  queryClient.setQueriesData<SenderThread>(
    { queryKey: ['sender', workspaceId, 'thread'] },
    (thread) =>
      thread && [thread.root, ...thread.messages].some(has)
        ? { ...thread, root: without(thread.root), messages: thread.messages.map(without) }
        : undefined,
  );
}

/** Takes a message (a pending one, one there twice) out of the conversation and its threads. */
function dropMessage(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  gone: (message: SenderMessage) => boolean,
) {
  queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            messages: page.messages.filter((each) => !gone(each)),
          })),
        }
      : data,
  );
  queryClient.setQueriesData<SenderThread>(
    { queryKey: ['sender', workspaceId, 'thread'] },
    (thread) =>
      thread?.messages.some(gone)
        ? { ...thread, messages: thread.messages.filter((each) => !gone(each)) }
        : thread,
  );
}

/**
 * Puts a message into the open conversation – a new one at the end, a known one in its place; one
 * in a thread into that.
 */
function placeMessage(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  message: SenderMessage,
  replaces?: string,
) {
  const { threadId } = message;
  if (threadId) placeInThread(queryClient, workspaceId, threadId, message, replaces);
  else
    queryClient.setQueryData<SenderThread>(
      senderKeys.thread(workspaceId, message.id),
      (thread) => thread && { ...thread, root: message },
    );
  queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) => {
    if (!data) return data;
    const lastSeq = (page: SenderMessagePage) =>
      isPending(message) ? page.lastSeq : Math.max(page.lastSeq, message.seq);
    if (threadId)
      return {
        ...data,
        pages: data.pages.map((page, index) =>
          index === 0 ? { ...page, lastSeq: lastSeq(page) } : page,
        ),
      };
    let found = false;
    const pages = data.pages.map((page, index) => ({
      ...page,
      ...(index === 0 && { pins: withPin(page.pins, message), lastSeq: lastSeq(page) }),
      messages: page.messages.map((each) => {
        if (each.id !== message.id && each.id !== replaces) return each;
        found = true;
        return message;
      }),
    }));
    if (!found) {
      const [latest, ...older] = pages;
      if (!latest) return data;
      // One of the older ones not loaded yet (pinned, reacted to): it comes with them.
      const oldest = pages.at(-1);
      if (oldest?.more && message.seq < (oldest.messages[0]?.seq ?? 0)) return { ...data, pages };
      // Already there by the stream while one's own came back: once only.
      return {
        ...data,
        pages: [{ ...latest, messages: [...latest.messages, message] }, ...older],
      };
    }
    return { ...data, pages };
  });
}

const PENDING = 'pending:';
export const isPending = (message: SenderMessage) => message.id.startsWith(PENDING);

/** What one writes stands at once; refused, it goes again and the text comes back. */
/**
 * One's messages that could not be sent, by their `pending:` id: they stay in the list with why
 * („Nicht gesendet“) – „Erneut senden“ or „Löschen“ – instead of vanishing. This tab's alone.
 */
interface FailedSend {
  reason: string;
  text: string;
  attachments: Attachment[];
  replyTo?: SenderReplyQuote;
  /** Sent with ⌘↵: asked again, the AI is asked again. */
  askAi?: boolean;
  threadId?: string;
}
const failedSends = new Map<string, FailedSend>();
const failedListeners = new Set<() => void>();
let failedVersion = 0;
function setFailed(pendingId: string, failed: FailedSend | null) {
  if (failed) failedSends.set(pendingId, failed);
  else if (!failedSends.delete(pendingId)) return;
  failedVersion += 1;
  for (const listener of failedListeners) listener();
}

/** Why a message of one's own was not sent, by id; `undefined` – it was, or is on its way. */
export function useFailedSends(): (id: string) => FailedSend | undefined {
  useSyncExternalStore(
    (listener) => {
      failedListeners.add(listener);
      return () => failedListeners.delete(listener);
    },
    () => failedVersion,
  );
  return (id) => failedSends.get(id);
}

/**
 * A change of one conversation: under its own key, so one still on its way when another
 * conversation is opened stays its own – TanStack hands a pending mutation the hook's new options
 * otherwise, and a message sent in A was placed (offline: sent) in B.
 */
const inChannel = (channelId: string, what: string) => ['sender-channel', channelId, what];

export function usePostSenderMessage(workspaceId: string, channelId: string, me: AccountAuthor) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'post'),
    mutationFn: ({
      text,
      attachments = [],
      replyTo,
      askAi,
      threadId,
    }: {
      text: string;
      attachments?: Attachment[];
      pendingId: string;
      /** „Antworten“: the message answered, quoted above it at once. */
      replyTo?: SenderReplyQuote;
      /** ⌘↵: the workspace's AI answers it in the conversation. */
      askAi?: boolean;
      /** „Im Thread antworten“: under this message. */
      threadId?: string;
    }) =>
      api.post<SenderMessage>(`/sender/channels/${channelId}/messages`, {
        text,
        attachments: attachments.map((one) => one.id),
        ...(replyTo ? { replyTo: replyTo.id } : {}),
        ...(askAi ? { askAi: true } : {}),
        ...(threadId ? { threadId } : {}),
      }),
    onMutate: ({ text, attachments, pendingId, replyTo, threadId }) => {
      // Sent again: on its way once more.
      setFailed(pendingId, null);
      placeMessage(queryClient, workspaceId, channelId, {
        id: pendingId,
        seq: Number.MAX_SAFE_INTEGER,
        author: me,
        agent: null,
        text,
        attachments,
        createdAt: new Date().toISOString(),
        editedAt: null,
        deleted: false,
        replyTo: replyTo ?? null,
        ...(threadId ? { threadId } : {}),
      });
    },
    onSuccess: (message, { pendingId }) => {
      // The stream may have brought it already: then the pending one simply goes.
      dropMessage(queryClient, workspaceId, channelId, (each) => each.id === message.id);
      placeMessage(queryClient, workspaceId, channelId, message, pendingId);
      bumpChannel(queryClient, workspaceId, channelId, message);
    },
    onError: (error, { pendingId, text, attachments = [], replyTo, askAi, threadId }) =>
      setFailed(pendingId, {
        reason: error.message,
        text,
        attachments,
        replyTo,
        askAi,
        threadId,
      }),
  });
}

/*
 * „Später senden“: one's planned messages of a conversation, above its field – seen by oneself
 * alone, an agent's too. Planned, sent at once or deleted, the line shows it at once; the stream
 * (`scheduled`) brings what another tab, an agent or the server's round changed.
 */
export function useSenderScheduled(workspaceId: string, channelId: string) {
  return useQuery({
    queryKey: senderKeys.scheduled(workspaceId, channelId),
    queryFn: () => api.get<SenderScheduled[]>(`/sender/channels/${channelId}/scheduled`),
  });
}

function patchScheduled(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  change: (list: SenderScheduled[]) => SenderScheduled[],
) {
  queryClient.setQueryData<SenderScheduled[]>(
    senderKeys.scheduled(workspaceId, channelId),
    (list) => change(list ?? []),
  );
}

const byTime = (a: SenderScheduled, b: SenderScheduled) => a.sendAt.localeCompare(b.sendAt);

export function useScheduleSenderMessage(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'schedule'),
    mutationFn: ({
      text,
      attachments,
      replyTo,
      sendAt,
    }: {
      text: string;
      attachments: Attachment[];
      replyTo?: string;
      sendAt: Date;
      pendingId: string;
    }) =>
      api.post<SenderScheduled>(`/sender/channels/${channelId}/scheduled`, {
        text,
        attachments: attachments.map((one) => one.id),
        ...(replyTo ? { replyTo } : {}),
        sendAt: sendAt.toISOString(),
      }),
    onMutate: ({ text, attachments, replyTo, sendAt, pendingId }) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        [
          ...list,
          {
            id: pendingId,
            channelId,
            text,
            attachments,
            replyTo: replyTo ?? null,
            sendAt: sendAt.toISOString(),
            state: 'waiting' as const,
            error: null,
            agent: null,
          },
        ].sort(byTime),
      ),
    onSuccess: (planned, { pendingId }) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        [...list.filter((one) => one.id !== pendingId && one.id !== planned.id), planned].sort(
          byTime,
        ),
      ),
    onError: (_error, { pendingId }) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        list.filter((one) => one.id !== pendingId),
      ),
  });
}

/** „Löschen“, „Bearbeiten“ (what it was comes back, to be put into the field): gone at once. */
export function useDeleteSenderScheduled(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'unplan'),
    mutationFn: (planned: SenderScheduled) =>
      api.delete<SenderScheduled>(`/sender/scheduled/${planned.id}`),
    onMutate: (planned) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        list.filter((one) => one.id !== planned.id),
      ),
    onError: (_error, planned) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        [...list.filter((one) => one.id !== planned.id), planned].sort(byTime),
      ),
  });
}

/** „Jetzt senden“, „Erneut senden“: out of the line at once; refused, back with why. */
export function useSendSenderScheduledNow(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'send-planned'),
    mutationFn: (planned: SenderScheduled) =>
      api.post<void>(`/sender/scheduled/${planned.id}/send`, {}),
    onMutate: (planned) =>
      patchScheduled(queryClient, workspaceId, channelId, (list) =>
        list.filter((one) => one.id !== planned.id),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: senderKeys.scheduled(workspaceId, channelId) }),
  });
}

/** „Löschen“ on a message that was not sent: it goes, from this tab alone. */
export function useDiscardFailedSend(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return (pendingId: string) => {
    setFailed(pendingId, null);
    dropMessage(queryClient, workspaceId, channelId, (each) => each.id === pendingId);
  };
}

export const newPendingId = () => `${PENDING}${crypto.randomUUID()}`;

/**
 * Where a changed message is shown at once: the conversation's pages – or, for a chat with an
 * agent, the agent's own (`placeAgentMessage`).
 */
export type PlaceMessage = (message: SenderMessage) => void;

function usePlace(workspaceId: string, channelId: string, place?: PlaceMessage): PlaceMessage {
  const queryClient = useQueryClient();
  return place ?? ((message) => placeMessage(queryClient, workspaceId, channelId, message));
}

export function useEditSenderMessage(workspaceId: string, channelId: string, place?: PlaceMessage) {
  const put = usePlace(workspaceId, channelId, place);
  return useMutation({
    mutationKey: inChannel(channelId, 'edit'),
    mutationFn: ({ id, text }: { id: string; text: string; before: SenderMessage }) =>
      api.patch<SenderMessage>(`/sender/messages/${id}`, { text }),
    onMutate: ({ before, text }) => put({ ...before, text, editedAt: new Date().toISOString() }),
    onSuccess: (message) => put(message),
    onError: (_error, { before }) => put(before),
  });
}

/** 👍 / 👎 / egal on a message, or taken back (`null`): shown at once, put back if refused. */
export function useReactSenderMessage(
  workspaceId: string,
  channelId: string,
  me: AccountAuthor,
  place?: PlaceMessage,
) {
  const put = usePlace(workspaceId, channelId, place);
  return useMutation({
    mutationKey: inChannel(channelId, 'react'),
    mutationFn: ({ before, kind }: { before: SenderMessage; kind: string | null }) =>
      api.put<SenderMessage>(`/sender/messages/${before.id}/reaction`, { kind }),
    onMutate: ({ before, kind }) => {
      const others = (before.reactions ?? []).filter((each) => each.author.id !== me.id);
      put({ ...before, reactions: kind ? [...others, { kind, author: me }] : others });
    },
    onSuccess: (message) => put(message),
    onError: (_error, { before }) => put(before),
  });
}

/** „Anpinnen“ / „Lösen“ on a message, for everyone there: shown at once, put back if refused. */
export function usePinSenderMessage(
  workspaceId: string,
  channelId: string,
  me: AccountAuthor,
  place?: PlaceMessage,
) {
  const put = usePlace(workspaceId, channelId, place);
  return useMutation({
    mutationKey: inChannel(channelId, 'pin'),
    mutationFn: (before: SenderMessage) =>
      api.put<SenderMessage>(`/sender/messages/${before.id}/pin`, { pinned: !before.pinned }),
    onMutate: (before) =>
      put({
        ...before,
        pinned: before.pinned ? undefined : { at: new Date().toISOString(), by: me.name },
      }),
    // `pinned` named even where it is gone: an agent's chat merges it into what stands there.
    onSuccess: (message) => put({ ...message, pinned: message.pinned }),
    onError: (_error, before) => put({ ...before, pinned: before.pinned }),
  });
}

export function useDeleteSenderMessage(
  workspaceId: string,
  channelId: string,
  place?: PlaceMessage,
) {
  const put = usePlace(workspaceId, channelId, place);
  return useMutation({
    mutationKey: inChannel(channelId, 'delete'),
    mutationFn: (before: SenderMessage) =>
      api.delete(`/sender/messages/${before.id}`).then(() => before),
    onMutate: (before) => put({ ...before, text: '', attachments: [], deleted: true }),
    onError: (_error, before) => put(before),
  });
}

/** „Weiterleiten“: a message into another conversation, by its words as they read. */
export const useForwardSenderMessage = () =>
  useMutation({
    mutationFn: ({ id, channelId, text }: { id: string; channelId: string; text: string }) =>
      api.post<SenderMessage>(`/sender/messages/${id}/forward`, { channelId, text }),
  });

/** Someone read a kept conversation up to `seq`: „Gelesen“ under one's last message. */
function placeRead(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  userId: string,
  seq: number,
) {
  queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) => {
    const first = data?.pages[0];
    if (!data || !first || (first.reads[userId] ?? 0) >= seq) return data;
    return {
      ...data,
      pages: [{ ...first, reads: { ...first.reads, [userId]: seq } }, ...data.pages.slice(1)],
    };
  });
}

/** Sets a conversation's count in the side bar (`unread`) and moves it up when written in. */
function patchChannel(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  change: (channel: SenderChannel) => SenderChannel,
) {
  queryClient.setQueryData<SenderHome>(senderKeys.home(workspaceId), (home) => {
    if (!home) return home;
    const each = (list: SenderChannel[]) =>
      list.map((channel) => (channel.id === channelId ? change(channel) : channel));
    return {
      ...home,
      areas: home.areas.map((area) => ({ ...area, channels: each(area.channels) })),
      groups: each(home.groups),
      direct: each(home.direct),
    };
  });
}

/** A message as its conversation's last one – as the server gives it (`SenderChannel.last`). */
const asLast = (message: SenderMessage): SenderLastMessage => ({
  id: message.id,
  userId: message.agent || message.ai ? null : (message.author?.id ?? null),
  name: message.ai ? AI_NAME : (message.agent?.title ?? message.author?.name ?? null),
  text: messageLine(message),
});

function bumpChannel(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  message: SenderMessage,
) {
  // Written in: a direct chat now counts as one (`SenderChannel.written`).
  patchChannel(queryClient, workspaceId, channelId, (channel) => ({
    ...channel,
    updatedAt: message.createdAt,
    written: true,
    last: asLast(message),
  }));
}

const readAt = new Map<string, number>();
/** The caller read a conversation up to `seq`: its count goes at once. */
export function useReadSenderChannel(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (channelId: string, seq: number) => {
      patchChannel(queryClient, workspaceId, channelId, (channel) =>
        channel.unread === 0 && !channel.mentioned
          ? channel
          : { ...channel, unread: 0, mentioned: false },
      );
      // The kept page too: opened again, its „Neu“ line stands after what was read now – not
      // after what was read when it was first loaded (it is not asked again: `staleTime`).
      queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) => {
        const first = data?.pages[0];
        if (!data || !first || first.readSeq >= seq) return data;
        return { ...data, pages: [{ ...first, readSeq: seq }, ...data.pages.slice(1)] };
      });
      if ((readAt.get(channelId) ?? 0) >= seq) return;
      readAt.set(channelId, seq);
      void api.post(`/sender/channels/${channelId}/read`, { seq }).catch(() => {
        readAt.delete(channelId);
      });
    },
    [queryClient, workspaceId],
  );
}

const typingAt = new Map<string, number>();
/** Says that one is writing – the others see it for a moment. Nothing waits for it. */
export function tellTypingInSender(channelId: string) {
  const now = Date.now();
  if (now - (typingAt.get(channelId) ?? 0) < TYPING_MS) return;
  typingAt.set(channelId, now);
  void api.post(`/sender/channels/${channelId}/typing`, {}).catch(() => {});
}

function useHomeChange<TInput, TResult>(
  workspaceId: string,
  run: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) }),
  });
}

export const useCreateSenderGroup = (workspaceId: string) =>
  useHomeChange(workspaceId, (input: SenderCreateGroup) =>
    api.post<SenderChannel>(`/workspaces/${workspaceId}/sender/groups`, input),
  );

export const useOpenSenderDirect = (workspaceId: string) =>
  useHomeChange(workspaceId, (userId: string) =>
    api.post<SenderChannel>(`/workspaces/${workspaceId}/sender/direct`, { userId }),
  );

export function useUpdateSenderChannel(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'update'),
    mutationFn: (input: SenderUpdateChannel) =>
      api.patch<SenderChannel>(`/sender/channels/${channelId}`, input),
    onMutate: (input) =>
      patchChannel(queryClient, workspaceId, channelId, (channel) => ({
        ...channel,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.topic !== undefined ? { topic: input.topic } : {}),
      })),
    onSuccess: (channel) => channelCame(queryClient, workspaceId, channel),
    onError: () => queryClient.invalidateQueries({ queryKey: senderKeys.all(workspaceId) }),
  });
}

/** The server's copy of a conversation, into the side bar and its page. */
function channelCame(queryClient: QueryClient, workspaceId: string, channel: SenderChannel) {
  patchChannel(queryClient, workspaceId, channel.id, () => channel);
  queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channel.id), (data) =>
    data ? { ...data, pages: data.pages.map((page) => ({ ...page, channel })) } : data,
  );
}

/** „Entfernen“: an added agent goes out of the conversation at once – it stays. */
export function useRemoveSenderAgent(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'remove-agent'),
    mutationFn: (agentId: string) =>
      apiRequest<SenderChannel>(`/sender/channels/${channelId}/agents/${agentId}`, {
        method: 'DELETE',
      }),
    onMutate: (agentId) =>
      patchChannel(queryClient, workspaceId, channelId, (channel) => ({
        ...channel,
        agents: channel.agents.filter((each) => each.id !== agentId),
      })),
    onSuccess: (channel) => channelCame(queryClient, workspaceId, channel),
    onError: () => queryClient.invalidateQueries({ queryKey: senderKeys.all(workspaceId) }),
  });
}

/**
 * „Anpinnen“ / „Lösen“ a chat (a conversation, an agent) or a mail: it moves to the top of its
 * list – or back – at once; refused, it goes back and the caller says why.
 */
export function usePinSender(workspaceId: string) {
  const queryClient = useQueryClient();
  const place = ({ kind, id }: SenderPin, pinnedAt: string | null) => {
    if (kind === 'channel') {
      patchChannel(queryClient, workspaceId, id, (channel) => ({ ...channel, pinnedAt }));
    } else if (kind === 'agent') {
      queryClient.setQueryData<SenderHome>(
        senderKeys.home(workspaceId),
        (home) =>
          home && {
            ...home,
            agents: home.agents.map((each) => (each.id === id ? { ...each, pinnedAt } : each)),
          },
      );
    } else if (kind === 'mail-message') {
      // One mail of a conversation (a row per mail): its row alone.
      updateMailLists(queryClient, workspaceId, (list) =>
        list.map((each) => (each.messageId === id ? { ...each, pinnedAt } : each)),
      );
    } else {
      updateMailLists(queryClient, workspaceId, (list) =>
        list.map((each) =>
          each.id === id
            ? { ...each, pinnedAt, ...(each.messageId && { threadPinnedAt: pinnedAt }) }
            : each,
        ),
      );
      // The open mail's menu says it too.
      queryClient.setQueryData<MailThread>(
        mailKeys.thread(workspaceId, id),
        (thread) => thread && { ...thread, pinnedAt },
      );
    }
  };
  const listOf = (input: SenderPin) =>
    input.kind === 'mail' || input.kind === 'mail-message'
      ? mailKeys.threads(workspaceId)
      : senderKeys.home(workspaceId);
  const mutationKey = ['sender-pin', workspaceId];
  return useMutation({
    mutationKey,
    // One after another, in the order picked: the last one stays on the server too.
    scope: { id: `sender-pin:${workspaceId}` },
    mutationFn: (input: SenderPin) => api.post<{ pinnedAt: string | null }>('/sender/pins', input),
    onMutate: async (input) => {
      // A list on its way from before the pin would put the row back where it was.
      await queryClient.cancelQueries({ queryKey: listOf(input) });
      place(input, input.pinned ? new Date().toISOString() : null);
    },
    // Pinned and loosened again at once: the first answer would undo the second pick.
    onSuccess: ({ pinnedAt }, input) => {
      if (queryClient.isMutating({ mutationKey }) > 1) return;
      place(input, pinnedAt);
    },
    onError: (_error, input) => void queryClient.invalidateQueries({ queryKey: listOf(input) }),
  });
}

/** „Stummschalten“ / „Laut schalten“: at once in the side bar; a refusal puts it back. */
export function useMuteSenderChannel(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `sender-mute:${workspaceId}` },
    mutationFn: ({ id, muted }: { id: string; muted: boolean }) =>
      api.put<{ muted: boolean }>(`/sender/channels/${id}/muted`, { muted }),
    onMutate: async ({ id, muted }) => {
      await queryClient.cancelQueries({ queryKey: senderKeys.home(workspaceId) });
      patchChannel(queryClient, workspaceId, id, (channel) => ({ ...channel, muted }));
      // The open conversation's menu says it too.
      queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, id), (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({ ...page, channel: { ...page.channel, muted } })),
            }
          : data,
      );
    },
    onError: (_error, { id }) => {
      void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: senderKeys.messages(workspaceId, id) });
    },
  });
}

/**
 * „Als ungelesen markieren“ (its last message by someone else new again) or „Als gelesen
 * markieren“: the side bar shows it at once.
 */
export function useMarkSenderChannel(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, unread }: { id: string; unread: boolean }) =>
      unread
        ? api.put<void>(`/sender/channels/${id}/unread`, {})
        : api.post<void>(`/sender/channels/${id}/read`, { seq: 2 ** 31 - 1 }),
    onMutate: ({ id, unread }) => {
      // Read again later: told to the server anew.
      readAt.delete(id);
      patchChannel(queryClient, workspaceId, id, (channel) => ({
        ...channel,
        unread: unread ? Math.max(1, channel.unread) : 0,
        mentioned: unread && channel.mentioned,
      }));
    },
    onSettled: (_data, _error, { id }) => {
      void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
      // Opened again: the „Neu“ line where it now stands.
      void queryClient.invalidateQueries({ queryKey: senderKeys.messages(workspaceId, id) });
    },
  });
}

export const useDeleteSenderChannel = (workspaceId: string) =>
  useHomeChange(workspaceId, (channelId: string) => api.delete(`/sender/channels/${channelId}`));

export const useLeaveSenderGroup = (workspaceId: string) =>
  useHomeChange(workspaceId, (channelId: string) =>
    api.delete(`/sender/channels/${channelId}/members/me`),
  );

export function useAddToSenderGroup(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'add'),
    mutationFn: (userIds: string[]) =>
      api.post<SenderChannel>(`/sender/channels/${channelId}/members`, { userIds }),
    onSuccess: (channel) =>
      queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) =>
        data ? { ...data, pages: data.pages.map((page) => ({ ...page, channel })) } : data,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) }),
  });
}

/** „Entfernen“: someone out of a group, by who manages it. */
export function useRemoveFromSenderGroup(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'remove'),
    mutationFn: (userId: string) =>
      api.delete<SenderChannel>(`/sender/channels/${channelId}/members/${userId}`),
    onSuccess: (channel) =>
      queryClient.setQueryData<Pages>(senderKeys.messages(workspaceId, channelId), (data) =>
        data ? { ...data, pages: data.pages.map((page) => ({ ...page, channel })) } : data,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) }),
  });
}

/** One's own message still on its way that this is, by its words: its `pending:` id. */
function onItsWay(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  { threadId, text }: SenderMessage,
): string | undefined {
  const list = threadId
    ? queryClient.getQueryData<SenderThread>(senderKeys.thread(workspaceId, threadId))?.messages
    : messagesOf(queryClient.getQueryData<Pages>(senderKeys.messages(workspaceId, channelId)));
  return list?.find((each) => isPending(each) && !failedSends.has(each.id) && each.text === text)
    ?.id;
}

/**
 * The workspace's live stream while Sender is open: new and changed messages go into the
 * conversations kept, counts into the side bar; typing goes to `onTyping`.
 */
export function useSenderLive(
  workspaceId: string,
  {
    openChannel,
    me,
    onTyping,
    onThinking,
    onMessage,
  }: {
    /** The conversation on screen: new messages there are read, not counted. */
    openChannel: () => string | null;
    /** One's own messages (from another tab or device) are not counted. */
    me: () => AccountAuthor | null;
    onTyping: (channelId: string, author: AccountAuthor) => void;
    /** The workspace's AI works on an answer in a conversation (`on`), or stopped. */
    onThinking?: (channelId: string, on: boolean) => void;
    /** A new message, once the side bar counts it; `open`: it came into the one on screen. */
    onMessage: (channelId: string, message: SenderMessage, open: boolean) => void;
  },
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let source: EventSource | null = null;
    let timer = 0;
    let closed = false;
    let down = false;
    const onEvent = (event: SenderEvent) => {
      switch (event.type) {
        case 'message': {
          const self = me();
          const mine = !event.message.agent && event.message.author?.id === self?.id;
          // One's own, here before the answer to sending it: in the place of the one on its way.
          placeMessage(
            queryClient,
            workspaceId,
            event.channelId,
            event.message,
            mine ? onItsWay(queryClient, workspaceId, event.channelId, event.message) : undefined,
          );
          // Who writes has read what stood there.
          if (event.message.author && !event.message.agent && !event.message.ai)
            placeRead(
              queryClient,
              workspaceId,
              event.channelId,
              event.message.author.id,
              event.message.seq,
            );
          const open = openChannel() === event.channelId && document.visibilityState === 'visible';
          if (event.message.threadId && !mine)
            void threadAnswered(queryClient, workspaceId, event.channelId, event.message.threadId);
          // Passed on, its names call no one.
          const named =
            !!self && !event.message.forwarded && mentionsIn(event.message.text, [self]).length > 0;
          patchChannel(queryClient, workspaceId, event.channelId, (channel) => ({
            ...channel,
            updatedAt: event.message.createdAt,
            written: true,
            last: asLast(event.message),
            unread: open || mine ? 0 : channel.unread + 1,
            mentioned: open || mine ? false : channel.mentioned || named,
          }));
          onMessage(event.channelId, event.message, open);
          if (!queryClient.getQueryData(senderKeys.home(workspaceId)))
            void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
          break;
        }
        case 'changed':
          placeMessage(queryClient, workspaceId, event.channelId, event.message);
          // Deleted: was it the chat's last, it is no chat any more (`SenderChannel.written`).
          if (event.message.deleted)
            void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
          // Edited: was it the chat's last, its row says so.
          else
            patchChannel(queryClient, workspaceId, event.channelId, (channel) =>
              channel.last?.id === event.message.id
                ? { ...channel, last: asLast(event.message) }
                : channel,
            );
          break;
        case 'read':
          placeRead(queryClient, workspaceId, event.channelId, event.userId, event.seq);
          break;
        case 'typing':
          onTyping(event.channelId, event.author);
          break;
        case 'thinking':
          onThinking?.(event.channelId, event.on);
          break;
        case 'channels':
          void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
          break;
        // An agent came, went or changed (here, in another tab, by someone sharing it).
        case 'agent':
          void queryClient.invalidateQueries({ queryKey: senderKeys.home(workspaceId) });
          void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
          break;
        case 'emoji':
          void emojiChanged(queryClient, workspaceId);
          if (event.deleted) dropReactions(queryClient, workspaceId, `:${event.deleted}:`);
          break;
        case 'mail':
          mailChanged(queryClient, workspaceId, event.threadId);
          break;
        case 'todos':
          todosChanged(queryClient, workspaceId);
          break;
        case 'calendar':
          calendarChanged(queryClient, workspaceId);
          break;
        case 'scheduled':
          void queryClient.invalidateQueries({
            queryKey: senderKeys.scheduled(workspaceId, event.channelId),
          });
          break;
      }
    };
    const open = () => {
      const stream = new EventSource(`${API_PREFIX}/workspaces/${workspaceId}/sender/live`, {
        withCredentials: true,
      });
      source = stream;
      stream.addEventListener('open', () => {
        if (!down) return;
        down = false;
        // Back after a gap: what was said meanwhile comes by asking.
        void queryClient.invalidateQueries({ queryKey: senderKeys.all(workspaceId) });
        void emojiChanged(queryClient, workspaceId);
        // What else this stream tells of: to-dos, the calendar, the agents.
        todosChanged(queryClient, workspaceId);
        calendarChanged(queryClient, workspaceId);
        void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
      });
      stream.addEventListener('sender', (message) => {
        onEvent(JSON.parse((message as MessageEvent<string>).data) as SenderEvent);
      });
      stream.addEventListener('error', () => {
        down = true;
        if (stream.readyState === EventSource.CLOSED && !closed) {
          timer = window.setTimeout(open, RECONNECT_MS);
        }
      });
    };
    open();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      source?.close();
    };
    // `openChannel` and `onTyping` are read when an event comes, not when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, queryClient]);
}
