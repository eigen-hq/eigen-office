import {
  API_PREFIX,
  AI_NAME,
  groupName,
  mentionsIn,
  messageLine,
  type AccountAuthor,
  type ChatReplyQuote,
  type ChatChannel,
  type ChatCreateGroup,
  type ChatEvent,
  type ChatHome,
  type ChatLastMessage,
  type Attachment,
  type ChatMessage,
  type ChatMessagePage,
  type ChatPin,
  type ChatScheduled,
  type ChatThread,
  type ChatUpdateChannel,
  type CloudAgentDetail,
  type CloudAgentMessage,
  type MeResponse,
  type MailThread,
  type MailboxCover,
  type MailboxCovers,
} from '@slider/shared';
import {
  replaceEqualDeep,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { ApiError, api, unreachableError } from '../api-client';
import {
  coverFileOf,
  keepCover,
  sendCoverSet,
  shownCover,
  type CoverInput,
  type CoverSet,
} from './cloud';
import { CLOUD_THREAD_PARAM } from '../routes';
import { cloudAgentKeys, markWritten } from './cloud-agents';
import { queryKeys } from './keys';
import { emojiChanged } from './workspace-emoji';
import { mailChanged, mailKeys, updateMailLists } from './mail';
import { todosChanged } from './todos';
import { calendarChanged } from './calendar';
import {
  changeUnsent,
  discardWithFiles,
  maybeSent,
  goneIsDone,
  heldList,
  isRestored,
  startUnsent,
  unsentChange,
  unsentKind,
  useUnsent,
  waitingUnsent,
  withdrawUnsent,
} from './unsent';
import { draftOf, setDraft } from '../drafts';
import type { Unsent } from '../kept-unsent';
import { orWait } from '../outbox';
import { showToast } from '../toast';

/*
 * The workspace's conversations. The side bar (`useChatHome`) and an open
 * conversation (`useChatMessages`) are kept up to date by the live stream (`useChatLive`);
 * what one writes stands at once (`usePostChatMessage`) and is swapped for the server's when
 * it comes back.
 */

/** Without the stream (it is down), the side bar asks again this often. */
const HOME_MS = 30_000;
/** A person writing says so this often at most. */
const TYPING_MS = 2500;
const RECONNECT_MS = 4000;

export const chatKeys = {
  all: (workspaceId: string) => ['chat', workspaceId] as const,
  home: (workspaceId: string) => ['chat', workspaceId, 'home'] as const,
  messages: (workspaceId: string, channelId: string) =>
    ['chat', workspaceId, 'messages', channelId] as const,
  /** The thread under a message, by that message. */
  thread: (workspaceId: string, rootId: string) => ['chat', workspaceId, 'thread', rootId] as const,
  scheduled: (workspaceId: string, channelId: string) =>
    ['chat', workspaceId, 'scheduled', channelId] as const,
  covers: (workspaceId: string) => ['chat', workspaceId, 'people-covers'] as const,
};

/**
 * Each person's own picture by their id (the user, 2026-12-21): over the chat with them; one's own
 * set in „Einstellungen › Profil“ or in the chat with oneself (`useOwnCover`). None: the default (`DEFAULT_COVER`).
 */
export const usePeopleCovers = (workspaceId: string) =>
  useQuery({
    queryKey: chatKeys.covers(workspaceId),
    queryFn: () => api.get<MailboxCovers>(`/workspaces/${workspaceId}/member-covers`),
    enabled: workspaceId !== '',
    staleTime: 5 * 60_000,
  });

const putOwnCover = (
  queryClient: QueryClient,
  { workspaceId, userId }: OwnCoverArgs,
  coverOf: (was: MailboxCover | null) => MailboxCover | null,
) =>
  queryClient.setQueryData<MailboxCovers>(chatKeys.covers(workspaceId), (covers = {}) => {
    const { [userId]: was, ...others } = covers;
    const cover = coverOf(was ?? null);
    return cover ? { ...others, [userId]: cover } : others;
  });

interface OwnCoverArgs {
  workspaceId: string;
  userId: string;
}
const ownCover = unsentChange<OwnCoverArgs, CoverSet, MailboxCover | null>({
  name: 'own-cover',
  over: ['chat'],
  scope: ({ workspaceId }) => `own-cover:${workspaceId}`,
  fileOf: (input) => coverFileOf(input),
  send: ({ args: { workspaceId }, input }) =>
    sendCoverSet(`/workspaces/${workspaceId}/me/cover`, input),
  show: (queryClient, { args, input }) =>
    putOwnCover(queryClient, args, (was) => shownCover(input, was)),
  placed: (queryClient, { args }, cover) => putOwnCover(queryClient, args, () => cover),
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: chatKeys.covers(workspaceId) }),
});

/** One's own picture: a banner of ours, an upload, or none (`file` null) – as an area's (`useSetCloudAreaCover`). */
export function useSetOwnCover(workspaceId: string, userId: string) {
  const { mutateAsync } = useUnsent(ownCover, { workspaceId, userId });
  return useCallback(
    async (input: Omit<CoverInput, 'id'>) =>
      void (await mutateAsync(await keepCover({ id: userId, ...input }))),
    [mutateAsync, userId],
  );
}

type Pages = InfiniteData<ChatMessagePage, number | null>;

/** No workspace never asks. */
export function useChatHome(workspaceId: string) {
  return useQuery({
    queryKey: chatKeys.home(workspaceId),
    queryFn: () => api.get<ChatHome>(`/workspaces/${workspaceId}/chat`),
    refetchInterval: HOME_MS,
    enabled: workspaceId !== '',
  });
}

/** A conversation, the latest page first; older ones come with `fetchNextPage`. No channel never asks. */
export function useChatMessages(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: chatKeys.messages(workspaceId, channelId),
    queryFn: async ({ pageParam }) => {
      const page = await api.get<ChatMessagePage>(
        `/chat/channels/${channelId}/messages${pageParam === null ? '' : `?before=${pageParam}`}`,
      );
      if (pageParam !== null) return withChanges(page, page.messages);
      // Asked again (the stream was gone): an open chat has read up to its end, so the server
      // names no answers from before – those not opened yet stay named.
      const shown = new URLSearchParams(window.location.search).get(CLOUD_THREAD_PARAM);
      const kept = queryClient.getQueryData<Pages>(chatKeys.messages(workspaceId, channelId));
      const before = kept?.pages[0]?.newThreads ?? [];
      const newThreads = [
        ...page.newThreads,
        ...before.filter((each) => !page.newThreads.some((now) => now.id === each.id)),
      ].filter((each) => each.id !== shown);
      return { ...withChanges(page, withUnsent(page.messages, channelId)), newThreads };
    },
    meta: {
      withWaiting: (data) => {
        const { pages, ...kept } = data as Pages;
        return {
          ...kept,
          pages: pages.map((page, index) =>
            withChanges(page, withUnsent(page.messages, index === 0 ? channelId : null)),
          ),
        };
      },
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => (last.more ? (last.messages[0]?.seq ?? null) : null),
    // The stream keeps it current; asked again only when one comes back to it.
    staleTime: Infinity,
    structuralSharing: olderBelow,
    enabled: channelId !== '',
  });
}

/**
 * Older ones come in under the pages as they are now: TanStack puts them under those it began to ask
 * with – a message sent or come meanwhile was gone again.
 */
function olderBelow(before: unknown, after: unknown): unknown {
  const [now, next] = [before, after] as (Pages | undefined)[];
  const older = next?.pages.at(-1);
  if (!now || !next || !older || next.pages.length !== now.pages.length + 1)
    return replaceEqualDeep(before, after);
  return { ...next, pages: [...now.pages, older] };
}

/** Every message of the pages in order, the oldest first. */
export const messagesOf = (
  data: InfiniteData<ChatMessagePage, unknown> | undefined,
): ChatMessage[] => (data ? [...data.pages].reverse().flatMap((page) => page.messages) : []);

/** The pinned ones with this one as it is now: in, changed or out – the latest pinned first. */
function withPin(pins: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const others = pins.filter((each) => each.id !== message.id);
  if (!message.pinned || message.deleted) return others.length === pins.length ? pins : others;
  return [...others, message].sort((a, b) =>
    (b.pinned?.at ?? '').localeCompare(a.pinned?.at ?? ''),
  );
}

/** A message's thread, beside its conversation. */
export function useChatThread(workspaceId: string, rootId: string | null) {
  return useQuery({ ...threadQuery(workspaceId, rootId ?? ''), enabled: rootId !== null });
}

function threadQuery(workspaceId: string, rootId: string) {
  const withWaiting = (thread: ChatThread): ChatThread => ({
    ...thread,
    root: withChange(thread.root),
    messages: withUnsent(thread.messages, thread.channelId, rootId),
  });
  return {
    queryKey: chatKeys.thread(workspaceId, rootId),
    queryFn: async () => withWaiting(await api.get<ChatThread>(`/chat/messages/${rootId}/thread`)),
    meta: { withWaiting: (data: unknown) => withWaiting(data as ChatThread) },
    // The stream keeps it current, as the conversation.
    staleTime: Infinity,
  };
}

/** The thread is open: its answers are no news above the conversation any more. */
export function useSeenChatThread(workspaceId: string) {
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
  change: (list: ChatMessage[]) => ChatMessage[],
) {
  queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, channelId), (data) => {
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
  const kept = queryClient.getQueryData<Pages>(chatKeys.messages(workspaceId, channelId));
  if (!kept) return;
  const root =
    messagesOf(kept).find((each) => each.id === rootId) ??
    (await queryClient.fetchQuery(threadQuery(workspaceId, rootId)).then(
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
  message: ChatMessage,
  replaces?: string,
) {
  queryClient.setQueryData<ChatThread>(chatKeys.thread(workspaceId, rootId), (thread) => {
    if (!thread) return thread;
    const known = (each: ChatMessage) => each.id === message.id || each.id === replaces;
    return {
      ...thread,
      messages: thread.messages.some(known)
        ? thread.messages.map((each) => (known(each) ? message : each))
        : [...thread.messages, message],
    };
  });
}

/** Takes every reaction of a kind out of the conversations kept: its emoji was deleted. */
export const dropReactions = (queryClient: QueryClient, workspaceId: string, kind: string) =>
  changeReactions(queryClient, workspaceId, kind, null);

/** Those made with one emoji are with another now (an own one named anew) – `to` `null`: gone. */
export function changeReactions(
  queryClient: QueryClient,
  workspaceId: string,
  kind: string,
  to: string | null,
) {
  const has = (message: ChatMessage) => message.reactions?.some((each) => each.kind === kind);
  const changed = (message: ChatMessage): ChatMessage =>
    has(message)
      ? {
          ...message,
          reactions: message.reactions?.flatMap((each) =>
            each.kind !== kind ? each : to === null ? [] : { ...each, kind: to },
          ),
        }
      : message;
  // `undefined`: none in there, left as it is.
  queryClient.setQueriesData<Pages>({ queryKey: ['chat', workspaceId, 'messages'] }, (data) =>
    data?.pages.some((page) => page.messages.some(has) || page.pins.some(has))
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            messages: page.messages.map(changed),
            pins: page.pins.map(changed),
          })),
        }
      : undefined,
  );
  queryClient.setQueriesData<ChatThread>({ queryKey: ['chat', workspaceId, 'thread'] }, (thread) =>
    thread && [thread.root, ...thread.messages].some(has)
      ? { ...thread, root: changed(thread.root), messages: thread.messages.map(changed) }
      : undefined,
  );
}

/** A message as an agent's chat has it: what only that knows of it stays. */
const asAgents = (message: ChatMessage, was?: CloudAgentMessage): CloudAgentMessage => ({
  role: was?.role ?? (message.agent ? 'assistant' : 'user'),
  state: was?.state ?? null,
  error: was?.error ?? null,
  ...message,
});

/** An agent as its page shows it: with one's own on its way, and what is being done to the others. */
export const withUnsentAgent = (agent: CloudAgentDetail): CloudAgentDetail => ({
  ...agent,
  chats: agent.chats.map((chat) => ({
    ...chat,
    messages: withUnsent(chat.messages, chat.id).map((each) => asAgents(each)),
  })),
});

/** Changes the messages of an agent's chat, wherever that is kept. */
function patchAgentChat(
  queryClient: QueryClient,
  workspaceId: string,
  chatId: string,
  change: (messages: CloudAgentMessage[]) => CloudAgentMessage[],
) {
  const list = cloudAgentKeys.list(workspaceId);
  queryClient.setQueriesData<CloudAgentDetail>(
    {
      queryKey: list,
      predicate: ({ queryKey }) =>
        queryKey.length > list.length && queryKey[list.length + 1] !== 'file',
    },
    (agent) =>
      agent?.chats.some((chat) => chat.id === chatId)
        ? {
            ...agent,
            chats: agent.chats.map((chat) =>
              chat.id === chatId ? { ...chat, messages: change(chat.messages) } : chat,
            ),
          }
        : agent,
  );
}

/** Takes a message (a pending one, one there twice) out of the conversation and its threads. */
function dropMessage(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  gone: (message: ChatMessage) => boolean,
) {
  queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, channelId), (data) =>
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
  queryClient.setQueriesData<ChatThread>({ queryKey: ['chat', workspaceId, 'thread'] }, (thread) =>
    thread?.messages.some(gone)
      ? { ...thread, messages: thread.messages.filter((each) => !gone(each)) }
      : thread,
  );
  patchAgentChat(queryClient, workspaceId, channelId, (messages) =>
    messages.filter((each) => !gone(each)),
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
  came: ChatMessage,
  replaces?: string,
) {
  // One's own changes still waiting stay on it, whatever comes meanwhile.
  const message = withChange(came);
  const { threadId } = message;
  if (replaces) sentAs.set(message.id, replaces);
  patchAgentChat(queryClient, workspaceId, channelId, (messages) => {
    const known = (each: ChatMessage) => each.id === message.id || each.id === replaces;
    return messages.some(known)
      ? messages.map((each) => (known(each) ? asAgents(message, each) : each))
      : [...messages, asAgents(message)];
  });
  if (threadId) placeInThread(queryClient, workspaceId, threadId, message, replaces);
  else
    queryClient.setQueryData<ChatThread>(
      chatKeys.thread(workspaceId, message.id),
      (thread) => thread && { ...thread, root: message },
    );
  queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, channelId), (data) => {
    if (!data) return data;
    const lastSeq = (page: ChatMessagePage) =>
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
export const isPending = (message: ChatMessage) => message.id.startsWith(PENDING);

/** The `pending:` id a message sent here had, by its own. */
const sentAs = new Map<string, string>();
/** Its row's key: the same before and after it is sent, so it fades instead of being drawn anew. */
export const messageKey = (message: ChatMessage) => sentAs.get(message.id) ?? message.id;

/**
 * One's messages that could not be sent, by their `pending:` id: they stay in the list with why
 * („Nicht gesendet“) – „Erneut senden“ or „Löschen“ – instead of vanishing. Kept with it
 * (`lib/api/unsent.ts`), so they are still there after a reload.
 */
interface FailedSend {
  reason: string;
  text: string;
  attachments: Attachment[];
  replyTo?: ChatReplyQuote;
  threadId?: string;
  forward?: Forwarded;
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
const inChannel = (channelId: string, what: string) => ['chat-channel', channelId, what];

interface PostArgs {
  workspaceId: string;
  channelId: string;
  me: AccountAuthor;
  /** Whose chat it is, where it is an agent's. */
  agentId?: string;
}
/** „Weiterleiten“: a message, or one's mail (`threadId`), passed on with its files. */
export interface Forwarded {
  messageId: string;
  threadId?: string;
}
interface PostInput {
  text: string;
  attachments?: Attachment[];
  /** Its row's until it is sent; without `pending:` it is the message's own (`newPendingId`). */
  pendingId: string;
  /** „Antworten“: the message answered, quoted above it at once. */
  replyTo?: ChatReplyQuote;
  /** „Im Thread antworten“: under this message. */
  threadId?: string;
  forward?: Forwarded;
}

/** A message on its way: out of reach, it goes once the server is back – after a reload too. */
const chatPost = unsentKind<PostArgs, PostInput, ChatMessage>({
  name: 'chat-post',
  scope: ({ channelId }) => `chat ${channelId}`,
  idOf: ({ pendingId }) => pendingId.slice(PENDING.length),
  send: async (entry) => {
    const { id, args, input } = entry;
    const { channelId, agentId } = args;
    const { text, attachments = [], replyTo, threadId, forward } = input;
    if (forward)
      return api.post<ChatMessage>(
        forward.threadId
          ? `/mail/threads/${forward.threadId}/messages/${forward.messageId}/chat`
          : `/chat/messages/${forward.messageId}/forward`,
        { id, channelId, text },
      );
    const said = {
      id,
      text,
      attachments: attachments.map((one) => one.id),
      ...(replyTo ? { replyTo: replyTo.id } : {}),
      ...(threadId ? { threadId } : {}),
    };
    if (!agentId) return api.post<ChatMessage>(`/chat/channels/${channelId}/messages`, said);
    const { chats } = await api.post<CloudAgentDetail>(`/cloud/agents/${agentId}/messages`, {
      ...said,
      chatId: channelId,
    });
    return (
      chats.find((chat) => chat.id === channelId)?.messages.find((each) => each.id === id) ?? {
        ...pendingMessage(entry),
        id,
      }
    );
  },
  show: (queryClient, entry) => {
    const { args, input, refused } = entry;
    // Sent again: on its way once more.
    setFailed(input.pendingId, refused === undefined ? null : failedSend(input, refused));
    placeMessage(queryClient, args.workspaceId, args.channelId, pendingMessage(entry));
    if (args.agentId) markWritten(queryClient, args.workspaceId, args.agentId);
  },
  sent: (queryClient, { args: { workspaceId, channelId }, input }, message) => {
    // The stream may have brought it already: then the pending one simply goes.
    dropMessage(queryClient, workspaceId, channelId, (each) => each.id === message.id);
    placeMessage(queryClient, workspaceId, channelId, message, input.pendingId);
    bumpChannel(queryClient, workspaceId, channelId, message);
  },
  refused: (_queryClient, { input }, error) =>
    setFailed(input.pendingId, failedSend(input, error.message)),
  keepsRefused: true,
});

const failedSend = (
  { text, attachments = [], replyTo, threadId, forward }: PostInput,
  reason: string,
): FailedSend => ({ reason, text, attachments, replyTo, threadId, forward });

const pendingMessage = ({ args, input, at }: Unsent<PostArgs, PostInput>): ChatMessage => ({
  id: input.pendingId,
  seq: Number.MAX_SAFE_INTEGER,
  author: args.me,
  agent: null,
  text: input.text,
  attachments: input.attachments,
  createdAt: new Date(at).toISOString(),
  editedAt: null,
  deleted: false,
  replyTo: input.replyTo ?? null,
  ...(input.threadId ? { threadId: input.threadId } : {}),
  ...(input.forward ? { forwarded: true } : {}),
});

/**
 * The server's messages with one's own still on their way or refused („Erneut senden“) under
 * them – of the conversation, or of the thread under `rootId`; none for `null`. One the server
 * has already, its answer lost, is not there twice.
 */
function withUnsent(
  messages: ChatMessage[],
  channelId: string | null,
  rootId?: string,
): ChatMessage[] {
  const sent = messages.filter((each) => !isPending(each));
  const waiting = waitingUnsent()
    .filter((entry): entry is Unsent<PostArgs, PostInput> => entry.kind === chatPost.name)
    .filter(
      ({ id, args, input }) =>
        args.channelId === channelId &&
        input.threadId === rootId &&
        !sent.some((each) => each.id === id),
    )
    .map(pendingMessage);
  return [...sent, ...waiting].map(withChange);
}

/** `agentId`: into a chat with that agent. */
export const usePostChatMessage = (
  workspaceId: string,
  channelId: string,
  me: AccountAuthor,
  agentId?: string,
) => useUnsent(chatPost, { workspaceId, channelId, me, ...(agentId && { agentId }) });

/** „Weiterleiten“: a message or a mail into another conversation, by its words as they read. */
export function useForwardToChat(workspaceId: string, me: AccountAuthor) {
  const queryClient = useQueryClient();
  return (
    channelId: string,
    input: { text: string; attachments: Attachment[]; forward: Forwarded },
  ) =>
    // Refused, it stands there with why.
    void startUnsent(
      queryClient,
      chatPost,
      { workspaceId, channelId, me },
      { ...input, pendingId: newPendingId() },
    ).catch(() => {});
}

/*
 * „Später senden“: one's planned messages of a conversation, above its field – seen by oneself
 * alone, an agent's too. Planned, sent at once or deleted, the line shows it at once; the stream
 * (`scheduled`) brings what another tab, an agent or the server's round changed.
 */
export function useChatScheduled(workspaceId: string, channelId: string) {
  return useQuery({
    queryKey: chatKeys.scheduled(workspaceId, channelId),
    queryFn: () => api.get<ChatScheduled[]>(`/chat/channels/${channelId}/scheduled`),
  });
}

const byTime = (a: ChatScheduled, b: ChatScheduled) => a.sendAt.localeCompare(b.sendAt);

/** In the conversation's own line: what is planned goes to the server before it is taken back. */
const chatLine = ({ channelId }: ChangeArgs) => `chat ${channelId}`;

function patchScheduled(
  queryClient: QueryClient,
  { workspaceId, channelId }: ChangeArgs,
  change: (list: ChatScheduled[]) => ChatScheduled[],
) {
  const key = chatKeys.scheduled(workspaceId, channelId);
  const list = heldList<ChatScheduled>(queryClient, key);
  if (list) queryClient.setQueryData(key, change(list));
}
const settleScheduled = (queryClient: QueryClient, { workspaceId, channelId }: ChangeArgs) =>
  void queryClient.invalidateQueries({ queryKey: chatKeys.scheduled(workspaceId, channelId) });

interface PlanInput {
  /** The message's own, from the start. */
  id: string;
  text: string;
  attachments: Attachment[];
  replyTo?: string | undefined;
  sendAt: string;
}

const chatPlan = unsentChange<ChangeArgs, PlanInput, ChatScheduled>({
  name: 'chat-plan',
  over: ['chat'],
  scope: chatLine,
  idOf: ({ id }) => id,
  send: ({ args: { channelId }, input: { attachments, ...input } }) =>
    api.post<ChatScheduled>(`/chat/channels/${channelId}/scheduled`, {
      ...input,
      attachments: attachments.map((one) => one.id),
    }),
  show: (queryClient, { args, input: { replyTo, ...input } }) =>
    patchScheduled(queryClient, args, (list) =>
      list.some((one) => one.id === input.id)
        ? list
        : [
            ...list,
            {
              ...input,
              channelId: args.channelId,
              replyTo: replyTo ?? null,
              state: 'waiting' as const,
              error: null,
              agent: null,
            },
          ].sort(byTime),
    ),
  placed: (queryClient, { args }, planned) =>
    patchScheduled(queryClient, args, (list) =>
      list.map((one) => (one.id === planned.id ? planned : one)).sort(byTime),
    ),
  settle: settleScheduled,
  undone: (_queryClient, { id, args: { workspaceId, channelId }, input: { text } }) => {
    // Refused after a reload: the field it was typed into is gone, so its words are the draft.
    if (!isRestored(id) || !text) return;
    const standing = draftOf(channelId).trim();
    setDraft(channelId, standing ? `${standing}\n${text}` : text, {
      kind: 'conversation',
      workspaceId,
    });
  },
});

export const useScheduleChatMessage = (workspaceId: string, channelId: string) =>
  useUnsent(chatPlan, { workspaceId, channelId });

const chatUnplan = unsentChange<ChangeArgs, { id: string }>({
  name: 'chat-unplan',
  over: ['chat'],
  scope: chatLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/chat/scheduled/${id}`)),
  show: (queryClient, { args, input: { id } }) =>
    patchScheduled(queryClient, args, (list) => list.filter((one) => one.id !== id)),
  settle: settleScheduled,
});

/**
 * „Löschen“, „Bearbeiten“: gone at once. One still waiting here does not go any more – asked of
 * the server all the same: it may have it, only its answer lost.
 */
export function useDeleteChatScheduled(workspaceId: string, channelId: string) {
  const { mutate } = useUnsent(chatUnplan, { workspaceId, channelId });
  return ({ id }: Pick<ChatScheduled, 'id'>) => {
    withdrawUnsent(id);
    mutate({ id });
  };
}

const chatPlanSend = unsentChange<ChangeArgs, { id: string }>({
  name: 'chat-plan-send',
  over: ['chat'],
  scope: chatLine,
  // Not there any more: sent the first time, the answer lost, or by the server's own round.
  send: ({ input: { id } }) => goneIsDone(api.post<void>(`/chat/scheduled/${id}/send`, {})),
  // In sight („Wird gesendet …“) until it is out.
  show: (queryClient, { args, input: { id } }) =>
    patchScheduled(queryClient, args, (list) =>
      list.map((one) => (one.id === id ? { ...one, state: 'sending' as const, error: null } : one)),
    ),
  placed: (queryClient, { args, input: { id } }) =>
    patchScheduled(queryClient, args, (list) => list.filter((one) => one.id !== id)),
  settle: settleScheduled,
});

/** „Jetzt senden“, „Erneut senden“: refused, it stands there again with why. */
export const useSendChatScheduledNow = (workspaceId: string, channelId: string) =>
  useUnsent(chatPlanSend, { workspaceId, channelId });

/** „Löschen“ on a message that was not sent: it goes, from this browser alone. */
export function useDiscardFailedSend(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return (pendingId: string) => {
    discardWithFiles(pendingId.slice(PENDING.length));
    setFailed(pendingId, null);
    dropMessage(queryClient, workspaceId, channelId, (each) => each.id === pendingId);
  };
}

/*
 * What one does to a message – edited, reacted to, pinned, deleted: shown at once and kept until
 * the server has it, as a message itself, and behind it in the same line.
 */
interface ChangeArgs {
  workspaceId: string;
  channelId: string;
}
/** `id`: the message's own – also of one still waiting itself. */
type MessageChange = { id: string };
type MessageEdit = MessageChange & { text: string };
type MessageReaction = MessageChange & { kind: string; on: boolean; me: AccountAuthor };
type MessagePin = MessageChange & { pinned: boolean; by: string };

const ownId = (id: string) => (id.startsWith(PENDING) ? id.slice(PENDING.length) : id);

/** By kind: the message with the change on it. Laid on it twice it is the same. */
const CHANGES: Record<string, (message: ChatMessage, input: never, at: number) => ChatMessage> = {
  'chat-edit': (message, { text }: MessageEdit, at) => ({
    ...message,
    text,
    editedAt: new Date(at).toISOString(),
  }),
  'chat-react': (message, { kind, on, me }: MessageReaction) => {
    const reactions = message.reactions ?? [];
    const mine = reactions.some((each) => each.kind === kind && each.author.id === me.id);
    if (mine === on) return message;
    return {
      ...message,
      reactions: on
        ? [...reactions, { kind, author: me }]
        : reactions.filter((each) => each.kind !== kind || each.author.id !== me.id),
    };
  },
  'chat-pin': (message, { pinned, by }: MessagePin, at) =>
    Boolean(message.pinned) === pinned
      ? message
      : { ...message, pinned: pinned ? { at: new Date(at).toISOString(), by } : undefined },
  'chat-delete': (message) => ({
    ...message,
    text: '',
    attachments: [],
    pinned: undefined,
    deleted: true,
  }),
};

const changesOf = (id: string) =>
  waitingUnsent().filter(
    (entry) => entry.kind in CHANGES && (entry.input as MessageChange).id === ownId(id),
  );

/** The message with what waits to be done to it. */
const withChange = (message: ChatMessage): ChatMessage =>
  changesOf(message.id).reduce(
    (now, { kind, input, at }) => (now.deleted ? now : CHANGES[kind]!(now, input as never, at)),
    message,
  );

/** A page of the server's with `messages` (what waits is on them already): its pins as they say. */
const withChanges = (page: ChatMessagePage, messages: ChatMessage[]): ChatMessagePage => {
  const now = messages.map(withChange);
  return {
    ...page,
    messages: now,
    pins: now
      .filter((each) => changesOf(each.id).length > 0)
      .reduce(
        withPin,
        page.pins.map(withChange).filter((each) => each.pinned && !each.deleted),
      ),
  };
};

/** The message as it is kept: in its conversation, above it, or in a thread. */
const keptMessage = (
  queryClient: QueryClient,
  { workspaceId, channelId }: ChangeArgs,
  id: string,
) => {
  const is = (each: ChatMessage) => ownId(each.id) === id;
  const data = queryClient.getQueryData<Pages>(chatKeys.messages(workspaceId, channelId));
  return (
    messagesOf(data).find(is) ??
    data?.pages[0]?.pins.find(is) ??
    queryClient
      .getQueriesData<ChatThread>({ queryKey: ['chat', workspaceId, 'thread'] })
      .flatMap(([, thread]) => (thread ? [thread.root, ...thread.messages] : []))
      .find(is) ??
    queryClient
      .getQueriesData<CloudAgentDetail>({ queryKey: cloudAgentKeys.list(workspaceId) })
      .flatMap(([, agent]) => (agent && 'chats' in agent ? agent.chats : []))
      .flatMap((chat) => (chat.id === channelId ? chat.messages : []))
      .find(is)
  );
};

const changeKind = <Input extends MessageChange>(
  name: string,
  send: (input: Input) => Promise<ChatMessage | null>,
) =>
  unsentKind<ChangeArgs, Input, ChatMessage | null>({
    name,
    scope: ({ channelId }) => `chat ${channelId}`,
    send: ({ input }) => send(input),
    show: (queryClient, { args, input }) => {
      const message = keptMessage(queryClient, args, input.id);
      if (message) placeMessage(queryClient, args.workspaceId, args.channelId, message);
    },
    sent: (queryClient, { args }, message) => {
      if (message) placeMessage(queryClient, args.workspaceId, args.channelId, message);
    },
    refused: (queryClient, { args: { workspaceId, channelId } }, error) => {
      // Said here: after a reload nobody else is there to.
      showToast(error.message, 'danger');
      // As the server has it.
      void queryClient.invalidateQueries({ queryKey: chatKeys.messages(workspaceId, channelId) });
      void queryClient.invalidateQueries({ queryKey: ['chat', workspaceId, 'thread'] });
      void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
    },
  });

const pathOf = (id: string) => `/chat/messages/${encodeURIComponent(id)}`;
const chatEdit = changeKind<MessageEdit>('chat-edit', ({ id, text }) =>
  api.patch<ChatMessage>(pathOf(id), { text }),
);
const chatReact = changeKind<MessageReaction>('chat-react', ({ id, kind, on }) =>
  api.put<ChatMessage>(`${pathOf(id)}/reaction`, { kind, on }),
);
const chatPin = changeKind<MessagePin>('chat-pin', ({ id, pinned }) =>
  api.put<ChatMessage>(`${pathOf(id)}/pin`, { pinned }),
);
const chatDelete = changeKind<MessageChange>('chat-delete', ({ id }) =>
  api.delete<ChatMessage>(pathOf(id)).catch((error: unknown) => {
    // Deleted already (its answer got lost, or someone else did).
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }),
);

/** One's messages of a conversation (an agent's chat too) changed – one that waits itself is changed before it goes. */
export function useChangeChatMessage(workspaceId: string, channelId: string, me: AccountAuthor) {
  const queryClient = useQueryClient();
  const args = { workspaceId, channelId };
  const { mutate: edit } = useUnsent(chatEdit, args);
  const { mutate: react } = useUnsent(chatReact, args);
  const { mutate: pin } = useUnsent(chatPin, args);
  const { mutate: remove } = useUnsent(chatDelete, args);
  return {
    edit: (message: ChatMessage, text: string) => {
      const id = ownId(message.id);
      // Sent already perhaps, only its answer lost: as it was then, the change goes behind it.
      const waits =
        isPending(message) && !maybeSent(id) && changeUnsent<PostArgs, PostInput>(id, { text });
      if (waits) placeMessage(queryClient, workspaceId, channelId, pendingMessage(waits));
      else edit({ id, text });
    },
    react: (message: ChatMessage, kind: string, on: boolean) =>
      react({ id: ownId(message.id), kind, on, me }),
    pin: (message: ChatMessage) =>
      pin({ id: ownId(message.id), pinned: !message.pinned, by: me.name }),
    remove: (message: ChatMessage) => {
      const id = ownId(message.id);
      const waits = isPending(message) && withdrawUnsent(id);
      if (waits) dropMessage(queryClient, workspaceId, channelId, (each) => each.id === message.id);
      if (!waits || waits.tried) remove({ id });
    },
  };
}

export const newPendingId = () => `${PENDING}${crypto.randomUUID()}`;

/** Someone read a kept conversation up to `seq`: „Gelesen“ under one's last message. */
function placeRead(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  userId: string,
  seq: number,
) {
  queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, channelId), (data) => {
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
  change: (channel: ChatChannel) => ChatChannel,
) {
  queryClient.setQueryData<ChatHome>(chatKeys.home(workspaceId), (home) => {
    if (!home) return home;
    const each = (list: ChatChannel[]) =>
      list.map((channel) => (channel.id === channelId ? change(channel) : channel));
    return {
      ...home,
      areas: home.areas.map((area) => ({ ...area, channels: each(area.channels) })),
      groups: each(home.groups),
      direct: each(home.direct),
    };
  });
}

/** A message as its conversation's last one – as the server gives it (`ChatChannel.last`). */
const asLast = (message: ChatMessage): ChatLastMessage => ({
  id: message.id,
  userId: message.agent || message.ai ? null : (message.author?.id ?? null),
  name: message.ai ? AI_NAME : (message.agent?.title ?? message.author?.name ?? null),
  text: messageLine(message),
});

function bumpChannel(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
  message: ChatMessage,
) {
  // Written in: a direct chat now counts as one (`ChatChannel.written`).
  patchChannel(queryClient, workspaceId, channelId, (channel) => ({
    ...channel,
    updatedAt: message.createdAt,
    written: true,
    last: asLast(message),
  }));
}

const readAt = new Map<string, number>();
/** „Als ungelesen markieren“: up to where each conversation stood then. */
const newAgainAt = new Map<string, number>();

/** Out of reach longer than this, more may have been written: the counts are asked for anew. */
const LATE_MS = 5000;

/** Read up to `seq`, or new again (`unread`) – by hand (`marked`), or by looking at it. */
type ReadInput = { id: string; seq: number; unread: boolean; marked: boolean };
const chatRead = unsentChange<{ workspaceId: string }, ReadInput>({
  name: 'chat-read',
  over: ['chat'],
  scope: ({ workspaceId }) => `chat-read ${workspaceId}`,
  send: ({ input: { id, seq, unread } }) =>
    unread
      ? api.put<void>(`/chat/channels/${id}/unread`, {})
      : api.post<void>(`/chat/channels/${id}/read`, { seq }),
  show: (queryClient, { args: { workspaceId }, input: { id, seq, unread } }) => {
    patchChannel(queryClient, workspaceId, id, (channel) =>
      unread
        ? { ...channel, unread: Math.max(1, channel.unread) }
        : channel.unread === 0 && !channel.mentioned
          ? channel
          : { ...channel, unread: 0, mentioned: false },
    );
    if (unread) return;
    // The kept page too: opened again, its „Neu“ line stands after what was read now – not
    // after what was read when it was first loaded (it is not asked again: `staleTime`).
    queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, id), (data) => {
      const first = data?.pages[0];
      const upTo = first && Math.min(seq, first.lastSeq);
      if (!data || !first || upTo === undefined || first.readSeq >= upTo) return data;
      return { ...data, pages: [{ ...first, readSeq: upTo }, ...data.pages.slice(1)] };
    });
  },
  placed: (queryClient, { at, args: { workspaceId }, input: { id, marked } }) => {
    if (marked || Date.now() - at > LATE_MS)
      void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
    // Opened again: the „Neu“ line where it now stands.
    if (marked)
      void queryClient.invalidateQueries({ queryKey: chatKeys.messages(workspaceId, id) });
  },
  settle: () => {},
  undone: (queryClient, { args: { workspaceId }, input: { id } }) => {
    readAt.delete(id);
    void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
  },
  quiet: ({ marked }) => !marked,
});

/** One waiting for the same conversation says the latest instead of another beside it. */
const readAnew = (input: ReadInput) => {
  const waits = waitingUnsent().find(
    (entry) => entry.kind === chatRead.name && (entry.input as ReadInput).id === input.id,
  );
  return waits ? changeUnsent<{ workspaceId: string }, ReadInput>(waits.id, input) : null;
};

/**
 * The caller read a conversation up to `seq`: its count goes at once. Only the tab coming `back`
 * to it, nothing written since: one marked unread while open stays so.
 */
export function useReadChatChannel(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(chatRead, { workspaceId });
  return useCallback(
    (channelId: string, seq: number, back = false) => {
      if (back && (newAgainAt.get(channelId) ?? 0) >= seq) return;
      newAgainAt.delete(channelId);
      const input = { id: channelId, seq, unread: false, marked: false };
      if ((readAt.get(channelId) ?? 0) >= seq) {
        // Told already; a list from before may show it as new still.
        chatRead.show(queryClient, { args: { workspaceId }, input } as Unsent<
          { workspaceId: string },
          ReadInput
        >);
        return;
      }
      readAt.set(channelId, seq);
      const waits = readAnew(input);
      if (waits) chatRead.show(queryClient, waits);
      else mutate(input);
    },
    [queryClient, workspaceId, mutate],
  );
}

const typingAt = new Map<string, number>();
/** Says that one is writing – the others see it for a moment. Nothing waits for it. */
export function tellTypingInChat(channelId: string) {
  const now = Date.now();
  if (now - (typingAt.get(channelId) ?? 0) < TYPING_MS) return;
  typingAt.set(channelId, now);
  void api.post(`/chat/channels/${channelId}/typing`, {}).catch(() => {});
}

/**
 * A conversation made without a connection – a group, or the first words to someone: there at once
 * and written in; what is written goes after it. `name`: as typed (`channel.name` as it is shown).
 */
type ChannelMade = { id: string; name: string; userIds: string[]; channel: ChatChannel };
const makeChannel = (
  workspaceId: string,
  {
    id,
    name,
    userIds,
    channel,
  }: Pick<ChannelMade, 'id' | 'name' | 'userIds'> & {
    channel: Pick<ChatChannel, 'kind'>;
  },
) =>
  channel.kind === 'direct'
    ? api.post<ChatChannel>(`/workspaces/${workspaceId}/chat/direct`, { userId: userIds[0] })
    : api.post<ChatChannel>(`/workspaces/${workspaceId}/chat/groups`, { id, name, userIds });

const chatMake = unsentChange<{ workspaceId: string }, ChannelMade, ChatChannel>({
  name: 'chat-make',
  over: ['chat'],
  scope: ({ workspaceId }) => `chat-make ${workspaceId}`,
  idOf: ({ id }) => id,
  send: ({ args: { workspaceId }, input }) => makeChannel(workspaceId, input),
  show: (queryClient, { args: { workspaceId }, input: { channel } }) => {
    const list = channel.kind === 'direct' ? 'direct' : 'groups';
    queryClient.setQueryData<ChatHome>(chatKeys.home(workspaceId), (home) =>
      !home || home[list].some((each) => each.id === channel.id)
        ? home
        : { ...home, [list]: [channel, ...home[list]] },
    );
    const key = chatKeys.messages(workspaceId, channel.id);
    if (queryClient.getQueryData(key)) return;
    const page: ChatMessagePage = {
      channel,
      messages: [],
      more: false,
      readSeq: 0,
      reads: {},
      pins: [],
      lastSeq: 0,
      newThreads: [],
    };
    queryClient.setQueryData<Pages>(key, {
      pages: [{ ...page, messages: withUnsent([], channel.id) }],
      pageParams: [null],
    });
  },
  placed: (queryClient, { args: { workspaceId } }, channel) => {
    channelCame(queryClient, workspaceId, channel);
    void queryClient.invalidateQueries({ queryKey: chatKeys.messages(workspaceId, channel.id) });
  },
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) }),
});

/** Makes a conversation: now, or – the server out of reach – as soon as it is back. */
function useMakeChannel<Input>(
  workspaceId: string,
  /** What is made of it, by the workspace as it is known here; `null`: not without a connection. */
  made: (input: Input, home: ChatHome, me: AccountAuthor) => ChannelMade | null,
  first: (input: Input) => Pick<ChannelMade, 'name' | 'userIds'> & { kind: ChatChannel['kind'] },
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => {
      const { kind, ...said } = first(input);
      const home = queryClient.getQueryData<ChatHome>(chatKeys.home(workspaceId));
      const me = queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author;
      const here = home && me ? made(input, home, me as AccountAuthor) : null;
      return orWait(
        () =>
          makeChannel(workspaceId, here ?? { ...said, id: crypto.randomUUID(), channel: { kind } }),
        () => {
          if (!here) return Promise.reject(unreachableError());
          startUnsent(queryClient, chatMake, { workspaceId }, here).catch(() => {});
          return Promise.resolve(here.channel);
        },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) }),
  });
}

/** A conversation as it is before anyone said anything in it. */
const newChannel = (
  channel: Pick<ChatChannel, 'id' | 'kind' | 'name' | 'person' | 'members' | 'canManage'>,
): ChatChannel => ({
  areaId: null,
  topic: '',
  unread: 0,
  mentioned: false,
  canWrite: true,
  agents: [],
  updatedAt: new Date().toISOString(),
  written: false,
  last: null,
  ...channel,
});

export const useCreateChatGroup = (workspaceId: string) =>
  useMakeChannel(
    workspaceId,
    ({ name = '', userIds }: ChatCreateGroup, home, me) => {
      const others = home.people.filter(({ id }) => userIds.includes(id) && id !== me.id);
      const id = crypto.randomUUID();
      return {
        id,
        name,
        userIds,
        channel: newChannel({
          id,
          kind: 'group',
          name: groupName(name.trim(), others),
          person: null,
          members: [me, ...others],
          canManage: true,
        }),
      };
    },
    ({ name = '', userIds }) => ({ kind: 'group', name, userIds }),
  );

export const useOpenChatDirect = (workspaceId: string) =>
  useMakeChannel(
    workspaceId,
    (userId: string, home, me) => {
      const person = home.people.find((each) => each.id === userId);
      const id = home.directIds?.[userId];
      if (!person || !id) return null;
      const own = userId === me.id;
      return {
        id,
        name: '',
        userIds: [userId],
        channel: newChannel({
          id,
          kind: 'direct',
          name: own ? `${person.name} (Du)` : person.name,
          person,
          members: own ? [me] : [me, person],
          canManage: false,
        }),
      };
    },
    (userId) => ({ kind: 'direct', name: '', userIds: [userId] }),
  );

const homeLine = ({ workspaceId }: { workspaceId: string }) => `chat-home ${workspaceId}`;
const settleHome = (queryClient: QueryClient, { workspaceId }: { workspaceId: string }) =>
  void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
/** Refused: every conversation as the server has it. */
const chatAnew = (
  queryClient: QueryClient,
  { args: { workspaceId } }: { args: { workspaceId: string } },
) => void queryClient.invalidateQueries({ queryKey: chatKeys.all(workspaceId) });

/** Changes a conversation in the side bar and on its page. */
function patchEverywhere(
  queryClient: QueryClient,
  workspaceId: string,
  id: string,
  change: (channel: ChatChannel) => ChatChannel,
) {
  patchChannel(queryClient, workspaceId, id, change);
  queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, id), (data) =>
    data
      ? { ...data, pages: data.pages.map((page) => ({ ...page, channel: change(page.channel) })) }
      : data,
  );
}

const chatChange = unsentChange<
  { workspaceId: string },
  ChatUpdateChannel & { id: string },
  ChatChannel
>({
  name: 'chat-change',
  over: ['chat'],
  scope: homeLine,
  send: ({ input: { id, ...change } }) => api.patch<ChatChannel>(`/chat/channels/${id}`, change),
  show: (queryClient, { args: { workspaceId }, input: { id, name, topic } }) =>
    patchEverywhere(queryClient, workspaceId, id, (channel) => ({
      ...channel,
      ...(name !== undefined ? { name } : {}),
      ...(topic !== undefined ? { topic } : {}),
    })),
  placed: (queryClient, { args: { workspaceId } }, channel) =>
    channelCame(queryClient, workspaceId, channel),
  settle: settleHome,
  undone: chatAnew,
});

/** A conversation's name or topic. */
export const useUpdateChatChannel = (workspaceId: string) => useUnsent(chatChange, { workspaceId });

/** The server's copy of a conversation, into the side bar and its page. */
const channelCame = (queryClient: QueryClient, workspaceId: string, channel: ChatChannel) =>
  patchEverywhere(queryClient, workspaceId, channel.id, () => channel);

const chatAgentGone = unsentChange<{ workspaceId: string }, { id: string; agentId: string }>({
  name: 'chat-agent-gone',
  over: ['chat'],
  scope: homeLine,
  send: ({ input: { id, agentId } }) =>
    goneIsDone(api.delete(`/chat/channels/${id}/agents/${agentId}`)),
  show: (queryClient, { args: { workspaceId }, input: { id, agentId } }) =>
    patchEverywhere(queryClient, workspaceId, id, (channel) => ({
      ...channel,
      agents: channel.agents.filter((each) => each.id !== agentId),
    })),
  settle: settleHome,
  undone: chatAnew,
});

/** „Entfernen“: an added agent goes out of the conversation at once – it stays. */
export const useRemoveChatAgent = (workspaceId: string) =>
  useUnsent(chatAgentGone, { workspaceId });

/** Loosened: back at its place; pinned: on top of its list. */
function placePin(
  queryClient: QueryClient,
  workspaceId: string,
  { kind, id }: Pick<ChatPin, 'kind' | 'id'>,
  pinnedAt: string | null,
) {
  if (kind === 'channel') {
    patchChannel(queryClient, workspaceId, id, (channel) => ({ ...channel, pinnedAt }));
  } else if (kind === 'agent') {
    queryClient.setQueryData<ChatHome>(
      chatKeys.home(workspaceId),
      (home) =>
        home && {
          ...home,
          agents: home.agents.map((each) => (each.id === id ? { ...each, pinnedAt } : each)),
        },
    );
  } else if (kind === 'mail-message') {
    // One mail of a conversation (a row per mail): its row alone – and the open mail's menu.
    updateMailLists(queryClient, workspaceId, (list) =>
      list.map((each) => (each.messageId === id ? { ...each, pinnedAt } : each)),
    );
    queryClient.setQueriesData<MailThread>(
      { queryKey: mailKeys.openThreads(workspaceId) },
      (thread) =>
        thread?.messages.some((each) => each.id === id)
          ? {
              ...thread,
              messages: thread.messages.map((each) =>
                each.id === id ? { ...each, pinnedAt } : each,
              ),
            }
          : thread,
    );
  } else {
    // A conversation of mails in the side bar.
    updateMailLists(queryClient, workspaceId, (list) =>
      list.map((each) => (each.id === id && !each.messageId ? { ...each, pinnedAt } : each)),
    );
  }
}

const listPin = unsentChange<{ workspaceId: string }, ChatPin, { pinnedAt: string | null }>({
  name: 'list-pin',
  over: ['chat', 'mail'],
  scope: ({ workspaceId }) => `list-pin ${workspaceId}`,
  send: ({ input }) => api.post<{ pinnedAt: string | null }>('/chat/pins', input),
  show: (queryClient, { at, args: { workspaceId }, input }) =>
    placePin(queryClient, workspaceId, input, input.pinned ? new Date(at).toISOString() : null),
  // Loosened again meanwhile: that is laid over it.
  placed: (queryClient, { args: { workspaceId }, input }, { pinnedAt }) =>
    placePin(queryClient, workspaceId, input, pinnedAt),
  settle: () => {},
  undone: (queryClient, { args: { workspaceId }, input: { kind } }) =>
    void queryClient.invalidateQueries({
      queryKey:
        kind === 'mail' || kind === 'mail-message'
          ? mailKeys.threads(workspaceId)
          : chatKeys.home(workspaceId),
    }),
});

/**
 * „Anpinnen“ / „Lösen“ a chat (a conversation, an agent) or a mail: it moves to the top of its
 * list – or back – at once; refused, it goes back and says why.
 */
export const usePinChat = (workspaceId: string) => useUnsent(listPin, { workspaceId });

const chatMute = unsentChange<{ workspaceId: string }, { id: string; muted: boolean }>({
  name: 'chat-mute',
  over: ['chat'],
  scope: ({ workspaceId }) => `chat-mute ${workspaceId}`,
  send: ({ input: { id, muted } }) =>
    api.put<{ muted: boolean }>(`/chat/channels/${id}/muted`, { muted }),
  show: (queryClient, { args: { workspaceId }, input: { id, muted } }) => {
    patchChannel(queryClient, workspaceId, id, (channel) => ({ ...channel, muted }));
    // The open conversation's menu says it too.
    queryClient.setQueryData<Pages>(chatKeys.messages(workspaceId, id), (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({ ...page, channel: { ...page.channel, muted } })),
          }
        : data,
    );
  },
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) }),
  undone: (queryClient, { args: { workspaceId }, input: { id } }) =>
    void queryClient.invalidateQueries({ queryKey: chatKeys.messages(workspaceId, id) }),
});

/** „Stummschalten“ / „Laut schalten“: at once in the side bar; a refusal puts it back. */
export const useMuteChatChannel = (workspaceId: string) => useUnsent(chatMute, { workspaceId });

/**
 * „Als ungelesen markieren“ (its last message by someone else new again) or „Als gelesen
 * markieren“: the side bar shows it at once.
 */
export function useMarkChatChannel(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(chatRead, { workspaceId });
  return (id: string, unread: boolean) => {
    // Read again later: told to the server anew.
    readAt.delete(id);
    const stood = queryClient.getQueryData<Pages>(chatKeys.messages(workspaceId, id))?.pages[0];
    if (unread && stood) newAgainAt.set(id, stood.lastSeq);
    else newAgainAt.delete(id);
    // All there is by then, where it was never opened here.
    const input = { id, unread, seq: stood?.lastSeq ?? 2 ** 31 - 1, marked: true };
    const waits = readAnew(input);
    if (waits) chatRead.show(queryClient, waits);
    else mutate(input);
  };
}

const chatGone = unsentChange<{ workspaceId: string }, { id: string; leave: boolean }>({
  name: 'chat-gone',
  over: ['chat'],
  scope: homeLine,
  send: ({ input: { id, leave } }) =>
    goneIsDone(api.delete(`/chat/channels/${id}${leave ? '/members/me' : ''}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) => {
    const others = (list: ChatChannel[]) => list.filter((each) => each.id !== id);
    queryClient.setQueryData<ChatHome>(
      chatKeys.home(workspaceId),
      (home) =>
        home && {
          ...home,
          areas: home.areas.map((area) => ({ ...area, channels: others(area.channels) })),
          groups: others(home.groups),
        },
    );
  },
  settle: settleHome,
});

/** A channel deleted, or a group left (`leave`): gone from the side bar at once. */
export const useDropChatChannel = (workspaceId: string) => useUnsent(chatGone, { workspaceId });

export function useAddToChatGroup(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'add'),
    mutationFn: (userIds: string[]) =>
      api.post<ChatChannel>(`/chat/channels/${channelId}/members`, { userIds }),
    onSuccess: (channel) => channelCame(queryClient, workspaceId, channel),
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) }),
  });
}

/** „Entfernen“: someone out of a group, by who manages it. */
export function useRemoveFromChatGroup(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: inChannel(channelId, 'remove'),
    mutationFn: (userId: string) =>
      api.delete<ChatChannel>(`/chat/channels/${channelId}/members/${userId}`),
    onSuccess: (channel) => channelCame(queryClient, workspaceId, channel),
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) }),
  });
}

/** One's own message still on its way that this is: its `pending:` id. */
const onItsWay = ({ id }: ChatMessage): string | undefined =>
  waitingUnsent().some((entry) => entry.id === id) ? `${PENDING}${id}` : undefined;

/**
 * The workspace's live stream while the app is open: new and changed messages go into the
 * conversations kept, counts into the side bar; typing goes to `onTyping`.
 */
export function useChatLive(
  workspaceId: string,
  {
    openChannel,
    me,
    onTyping,
    onMessage,
  }: {
    /** The conversation on screen: new messages there are read, not counted. */
    openChannel: () => string | null;
    /** One's own messages (from another tab or device) are not counted. */
    me: () => AccountAuthor | null;
    onTyping: (channelId: string, author: AccountAuthor) => void;
    /** A new message, once the side bar counts it; `open`: it came into the one on screen. */
    onMessage: (channelId: string, message: ChatMessage, open: boolean) => void;
  },
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let source: EventSource | null = null;
    let timer = 0;
    let closed = false;
    let down = false;
    const onEvent = (event: ChatEvent) => {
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
            mine ? onItsWay(event.message) : undefined,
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
          if (!queryClient.getQueryData(chatKeys.home(workspaceId)))
            void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
          break;
        }
        case 'changed':
          placeMessage(queryClient, workspaceId, event.channelId, event.message);
          // Deleted: was it the chat's last, it is no chat any more (`ChatChannel.written`).
          if (event.message.deleted)
            void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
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
        case 'channels':
          void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
          break;
        // An agent came, went or changed (here, in another tab, by someone sharing it).
        case 'agent':
          void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
          void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
          break;
        case 'emoji':
          void emojiChanged(queryClient, workspaceId);
          if (event.deleted) dropReactions(queryClient, workspaceId, `:${event.deleted}:`);
          if (event.renamed)
            changeReactions(
              queryClient,
              workspaceId,
              `:${event.renamed.from}:`,
              `:${event.renamed.to}:`,
            );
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
            queryKey: chatKeys.scheduled(workspaceId, event.channelId),
          });
          break;
      }
    };
    const open = () => {
      const stream = new EventSource(`${API_PREFIX}/workspaces/${workspaceId}/chat/live`, {
        withCredentials: true,
      });
      source = stream;
      stream.addEventListener('open', () => {
        if (!down) return;
        down = false;
        // Back after a gap: what was said meanwhile comes by asking.
        void queryClient.invalidateQueries({ queryKey: chatKeys.all(workspaceId) });
        void emojiChanged(queryClient, workspaceId);
        // What else this stream tells of: to-dos, the calendar, the agents.
        todosChanged(queryClient, workspaceId);
        calendarChanged(queryClient, workspaceId);
        void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
      });
      stream.addEventListener('chat', (message) => {
        onEvent(JSON.parse((message as MessageEvent<string>).data) as ChatEvent);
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
    // The callbacks (`me`, `onMessage` …) are read when an event comes, not when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, queryClient]);
}
