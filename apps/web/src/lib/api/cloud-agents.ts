import {
  AI_NAME,
  agentOrderTitle,
  type AccountAuthor,
  type Author,
  type Attachment,
  type CloudAgentChat,
  type CloudHome,
  type MeResponse,
  type CloudAgentDetail,
  type CloudAgentOrdered,
  type CloudAgentFile,
  type CloudAgentFileContent,
  type CloudAgentSummary,
  type ChatHome,
} from '@slider/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, unreachableError } from '../api-client';
import { cloudKeys } from './cloud';
import { chatKeys, withUnsentAgent } from './chat';
import { queryKeys } from './keys';
import { filesWait, goneIsDone, startUnsent, unsentChange, useUnsent } from './unsent';
import { t } from '../i18n';
import { orWait } from '../outbox';

/**
 * „Agenten“ in Cloud: each with its chats – its owner's, or everyone's in the workspace once
 * shared. Its page asks again every moment: who else is there and who is writing. Their keys live
 * under the workspace's `['cloud', id]`, so a change to the files refreshes them too.
 */

/** How often the list is asked anew. */
const LIST_MS = 30_000;
/** How often an open agent is asked who else is there; the asking says one is there oneself. */
const HERE_MS = 3000;
/** A person writing says so this often at most. */
const TYPING_MS = 2000;

export const cloudAgentKeys = {
  list: (workspaceId: string) => [...cloudKeys.all(workspaceId), 'agents'] as const,
  one: (workspaceId: string, agentId: string) =>
    [...cloudKeys.all(workspaceId), 'agents', agentId] as const,
  /** The agent with the messages of one of its orders – under `one`, asked anew with it. */
  chat: (workspaceId: string, agentId: string, chatId: string) =>
    [...cloudKeys.all(workspaceId), 'agents', agentId, 'chat', chatId] as const,
  file: (workspaceId: string, agentId: string, fileId: string) =>
    [...cloudKeys.all(workspaceId), 'agents', agentId, 'file', fileId] as const,
};

/** The workspace's agents (their summaries: not light). */
export function useCloudAgents(workspaceId: string) {
  return useQuery({
    queryKey: cloudAgentKeys.list(workspaceId),
    queryFn: () => api.get<CloudAgentSummary[]>(`/workspaces/${workspaceId}/cloud/agents`),
    enabled: !!workspaceId,
    refetchInterval: LIST_MS,
  });
}

/** Where the agent is kept as seen from `chatId`: its first chat's, or an order's. */
const seenFrom = (workspaceId: string, agentId: string, chatId?: string | null) =>
  chatId && chatId !== agentId
    ? cloudAgentKeys.chat(workspaceId, agentId, chatId)
    : cloudAgentKeys.one(workspaceId, agentId);

/** Changes the agent wherever it is kept – with its first chat and with each order open since. */
function updateAgent(
  queryClient: QueryClient,
  workspaceId: string,
  agentId: string,
  change: (agent: CloudAgentDetail) => CloudAgentDetail,
) {
  const key = cloudAgentKeys.one(workspaceId, agentId);
  queryClient.setQueriesData<CloudAgentDetail>(
    { queryKey: key, predicate: (query) => query.queryKey[key.length] !== 'file' },
    (agent) => agent && change(agent),
  );
}

/** An agent – `chatId`: with the messages of that order too (its first chat's always come). */
export function useCloudAgent(workspaceId: string, agentId: string | null, chatId?: string | null) {
  return useQuery({
    queryKey: seenFrom(workspaceId, agentId ?? '', chatId),
    queryFn: async () =>
      withUnsentAgent(
        await api.get<CloudAgentDetail>(
          `/cloud/agents/${agentId}${chatId && chatId !== agentId ? `?chat=${encodeURIComponent(chatId)}` : ''}`,
        ),
      ),
    meta: { withWaiting: (data: unknown) => withUnsentAgent(data as CloudAgentDetail) },
    enabled: agentId !== null,
    refetchInterval: HERE_MS,
  });
}

/** A desk file's text – asked for when it is opened. */
export function useCloudAgentFile(workspaceId: string, agentId: string, fileId: string | null) {
  return useQuery({
    queryKey: cloudAgentKeys.file(workspaceId, agentId, fileId ?? ''),
    queryFn: () => api.get<CloudAgentFileContent>(`/cloud/agents/${agentId}/files/${fileId}`),
    enabled: fileId !== null,
  });
}

/*
 * What one does to agents and with them, kept until the server has it (`unsent.ts`). What makes one
 * – an agent, an order's chat – goes at once where there is a connection, for its page opens; out of
 * reach it is made here, under the id it gets.
 */
interface InWorkspace {
  workspaceId: string;
}
const agentLine = ({ workspaceId }: InWorkspace) => `cloud-agents ${workspaceId}`;
const settleAgents = (queryClient: QueryClient, { workspaceId }: InWorkspace) =>
  refetchAgents(queryClient, workspaceId);

/** An agent with nothing said to it yet, as its lists and its page have it. */
interface AgentMade {
  id: string;
  title: string;
  owner: Author;
  /** One's own (`own`), or one a person names – else made for the one order in it. */
  as: 'own' | 'named' | 'order';
}
const newAgent = ({ id, title, owner, as }: AgentMade, at: number): CloudAgentDetail => {
  const now = new Date(at).toISOString();
  return {
    id,
    title,
    summary: null,
    owner,
    shared: false,
    areaId: null,
    conversation: null,
    others: { people: [], count: 0 },
    mine: true,
    canWrite: true,
    canDelete: true,
    openFiles: 0,
    memoryFiles: 0,
    desk: [],
    standing: as === 'own' ? 'own' : null,
    named: as !== 'order',
    orders: [],
    createdAt: now,
    updatedAt: now,
    instructions: '',
    memories: [],
    chats: [{ id, title, startedBy: owner, readSeq: 0, messages: [], typing: [] }],
    here: [],
    files: [],
  };
};

/** One not on the server yet: in the lists, and its page to open. */
function showNewAgent(queryClient: QueryClient, workspaceId: string, agent: CloudAgentDetail) {
  queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
    !list || list.some((each) => each.id === agent.id) ? list : [agent, ...list],
  );
  queryClient.setQueryData<ChatHome>(chatKeys.home(workspaceId), (home) =>
    !home || home.agents.some((each) => each.id === agent.id)
      ? home
      : {
          ...home,
          agents: [
            {
              id: agent.id,
              title: agent.title,
              owner: agent.owner,
              areaId: agent.areaId,
              shared: agent.shared,
              unread: 0,
              updatedAt: agent.updatedAt,
            },
            ...home.agents,
          ],
        },
  );
  queryClient.setQueryData<CloudAgentDetail>(
    cloudAgentKeys.one(workspaceId, agent.id),
    (known) => known ?? withUnsentAgent(agent),
  );
}

const sendAgentMade = (workspaceId: string, { id, title, as }: AgentMade) =>
  as === 'own'
    ? api.post<CloudAgentDetail>(`/workspaces/${workspaceId}/cloud/agents/own`)
    : api.post<CloudAgentDetail>(`/workspaces/${workspaceId}/cloud/agents/named`, { id, title });

const agentMake = unsentChange<InWorkspace, AgentMade, CloudAgentDetail>({
  name: 'agent-make',
  over: ['cloud', 'chat'],
  scope: agentLine,
  idOf: ({ id }) => id,
  send: ({ args, input }) => sendAgentMade(args.workspaceId, input),
  show: (queryClient, { at, args: { workspaceId }, input }) =>
    showNewAgent(queryClient, workspaceId, newAgent(input, at)),
  settle: settleAgents,
});

/** What one writes to an agent: words, and the files put on them. */
interface AgentInput {
  text: string;
  attachments?: Attachment[];
}
/** An order: `id` its chat's – where it makes its agent (`fresh`) that one's too. */
interface AgentOrder extends AgentInput {
  id: string;
  messageId: string;
  agentId: string;
  fresh: boolean;
  author: Author;
}
const sendOrder = async (
  workspaceId: string,
  { id, messageId, agentId, fresh, text, attachments = [] }: AgentOrder,
): Promise<CloudAgentOrdered> => {
  const said = { id, messageId, text, attachments: attachments.map((one) => one.id) };
  if (!fresh) return api.post<CloudAgentOrdered>(`/cloud/agents/${agentId}/orders`, said);
  const agent = await api.post<CloudAgentDetail>(`/workspaces/${workspaceId}/cloud/agents`, said);
  return { agent, chatId: agent.id };
};

const agentOrder = unsentChange<InWorkspace, AgentOrder, CloudAgentOrdered>({
  name: 'agent-order',
  over: ['cloud', 'chat'],
  scope: agentLine,
  idOf: ({ id }) => id,
  send: ({ args, input }) => sendOrder(args.workspaceId, input),
  show: (queryClient, { at, args: { workspaceId }, input }) => {
    const { id, messageId, agentId, fresh, text, attachments = [], author } = input;
    const updatedAt = new Date(at).toISOString();
    const title = agentOrderTitle(text) || (fresh ? 'Agent' : t('Auftrag'));
    const chat: CloudAgentChat = {
      id,
      title,
      startedBy: author,
      readSeq: 1,
      messages: [
        {
          id: messageId,
          seq: 1,
          author: author as AccountAuthor,
          agent: null,
          text,
          attachments,
          createdAt: updatedAt,
          editedAt: null,
          deleted: false,
          replyTo: null,
          role: 'user',
          state: null,
          error: null,
        },
      ],
      typing: [],
    };
    if (fresh) {
      const agent = newAgent({ id, title, owner: author, as: 'order' }, at);
      showNewAgent(queryClient, workspaceId, { ...agent, chats: [chat] });
      return;
    }
    const ordered = <T extends CloudAgentSummary>(agent: T): T =>
      agent.orders.some((each) => each.id === id)
        ? agent
        : {
            ...agent,
            updatedAt,
            orders: [
              { id, title, from: null, state: 'open', said: null, updatedAt },
              ...agent.orders,
            ],
          };
    const known = queryClient
      .getQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId))
      ?.find((each) => each.id === agentId);
    queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
      list?.map((agent) => (agent.id === agentId ? ordered(agent) : agent)),
    );
    updateAgent(queryClient, workspaceId, agentId, ordered);
    // Its own page: the agent with this chat in it.
    queryClient.setQueryData<CloudAgentDetail>(
      cloudAgentKeys.chat(workspaceId, agentId, id),
      (open) => {
        if (open?.chats.some((each) => each.id === id)) return open;
        const agent: CloudAgentDetail | undefined =
          open ??
          queryClient.getQueryData<CloudAgentDetail>(cloudAgentKeys.one(workspaceId, agentId)) ??
          (known && {
            ...known,
            instructions: '',
            memories: [],
            chats: [],
            here: [],
            files: [],
          });
        return agent && withUnsentAgent({ ...ordered(agent), chats: [...agent.chats, chat] });
      },
    );
  },
  settle: settleAgents,
});

/** Who is signed in, as an agent's owner. */
const meOf = (queryClient: QueryClient) =>
  queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author;

/** One made here for want of a connection. */
function makeAgentLater(queryClient: QueryClient, workspaceId: string, made: AgentMade) {
  startUnsent(queryClient, agentMake, { workspaceId }, made).catch(() => {});
  return newAgent(made, Date.now());
}

/** One's own agent as it will be – its id is known before there is one. */
function ownAgent(queryClient: QueryClient, workspaceId: string): AgentMade | null {
  const owner = meOf(queryClient);
  const id = queryClient.getQueryData<CloudHome>(cloudKeys.home(workspaceId))?.agentIds?.own;
  return owner && id ? { id, title: AI_NAME, owner, as: 'own' } : null;
}

function giveOrder(
  queryClient: QueryClient,
  workspaceId: string,
  order: AgentOrder,
): Promise<CloudAgentOrdered> {
  startUnsent(queryClient, agentOrder, { workspaceId }, order).catch(() => {});
  const agent = newAgent(
    { id: order.agentId, title: '', owner: order.author, as: 'order' },
    Date.now(),
  );
  return Promise.resolve({ agent, chatId: order.id });
}

/** An order sent now – or kept: the server out of reach, or a file of it waiting here still. */
const orBehind = <T>(order: AgentOrder, send: () => Promise<T>, wait: () => Promise<T>) =>
  filesWait(order.attachments) ? wait() : orWait(send, wait);

/** A new agent with its order: its owner's alone, in no area. */
export function useOrderCloudAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AgentInput) => {
      const id = crypto.randomUUID();
      const author = meOf(queryClient);
      if (!author) throw unreachableError();
      const order = {
        ...input,
        id,
        agentId: id,
        messageId: crypto.randomUUID(),
        fresh: true,
        author,
      };
      const { agent } = await orBehind(
        order,
        async () => {
          const given = await sendOrder(workspaceId, order);
          queryClient.setQueryData(cloudAgentKeys.one(workspaceId, id), given.agent);
          showNewAgent(queryClient, workspaceId, given.agent);
          refetchAgents(queryClient, workspaceId);
          return given;
        },
        () => giveOrder(queryClient, workspaceId, order),
      );
      return agent;
    },
  });
}

/** The agent as the lists now have it: in its place, or new at their start. */
function keepInList(queryClient: QueryClient, workspaceId: string, agent: CloudAgentDetail) {
  queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
    list?.some((each) => each.id === agent.id)
      ? list.map((each) => (each.id === agent.id ? agent : each))
      : list && [agent, ...list],
  );
  refetchAgents(queryClient, workspaceId);
}

/** Makes one now, there then in every list – or keeps it until the server is back. */
const makeAgent = (queryClient: QueryClient, workspaceId: string, made: AgentMade) =>
  orWait(
    async () => {
      const agent = await sendAgentMade(workspaceId, made);
      queryClient.setQueryData(cloudAgentKeys.one(workspaceId, agent.id), agent);
      keepInList(queryClient, workspaceId, agent);
      return agent;
    },
    () => Promise.resolve(makeAgentLater(queryClient, workspaceId, made)),
  );

/** One's own agent opened for the first time: made, then there in every list. */
export function useStandingAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const made = ownAgent(queryClient, workspaceId);
      if (!made) throw unreachableError();
      return makeAgent(queryClient, workspaceId, made);
    },
  });
}

/** „Neuer Agent“: one the person names, theirs alone – there in every list as it is made. */
export function useNamedCloudAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => {
      const owner = meOf(queryClient);
      if (!owner) throw unreachableError();
      const id = crypto.randomUUID();
      return makeAgent(queryClient, workspaceId, { id, title, owner, as: 'named' });
    },
  });
}

/** „Auftrag“: something to do, given to an agent – in a chat of its own there. */
export function useOrderStandingAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      agentId,
      ...input
    }: AgentInput & {
      /** The agent; none: one's own, made for it. */
      agentId?: string | undefined;
    }) => {
      const author = meOf(queryClient);
      const own = agentId ? null : ownAgent(queryClient, workspaceId);
      const to = agentId ?? own?.id;
      if (!author || !to) throw unreachableError();
      const order = {
        ...input,
        id: crypto.randomUUID(),
        agentId: to,
        messageId: crypto.randomUUID(),
        fresh: false,
        author,
      };
      return orBehind(
        order,
        async () => {
          if (own) await sendAgentMade(workspaceId, own);
          const given = await sendOrder(workspaceId, order);
          queryClient.setQueryData(cloudAgentKeys.chat(workspaceId, to, given.chatId), given.agent);
          keepInList(queryClient, workspaceId, given.agent);
          return given;
        },
        () => {
          if (own) makeAgentLater(queryClient, workspaceId, own);
          return giveOrder(queryClient, workspaceId, order);
        },
      );
    },
  });
}

/** Written to: the latest first at once in the side bars (the chats' home) and on its card. */
export function markWritten(queryClient: QueryClient, workspaceId: string, agentId: string) {
  const updatedAt = new Date().toISOString();
  queryClient.setQueryData<ChatHome>(
    chatKeys.home(workspaceId),
    (home) =>
      home && {
        ...home,
        agents: home.agents.map((each) => (each.id === agentId ? { ...each, updatedAt } : each)),
      },
  );
  queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
    list?.map((each) => (each.id === agentId ? { ...each, updatedAt } : each)),
  );
}

const typingAt = new Map<string, number>();
/** Says that one is writing in a chat – the others see it for a moment. Nothing waits for it. */
export function tellTypingInCloudAgent(agentId: string, chatId: string) {
  const now = Date.now();
  if (now - (typingAt.get(chatId) ?? 0) < TYPING_MS) return;
  typingAt.set(chatId, now);
  void api.post<void>(`/cloud/agents/${agentId}/typing`, { chatId }).catch(() => {});
}

/**
 * Whose one's agent is – one's own, the workspace's (`shared`) or an area's (`areaId`) – shown
 * at once.
 */
export function useShareCloudAgent(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      agentId,
      shared,
      areaId,
    }: {
      agentId: string;
      shared: boolean;
      areaId: string | null;
    }) => api.patch<void>(`/cloud/agents/${agentId}`, { shared, areaId }),
    onMutate: ({ agentId, shared, areaId }) => {
      queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
        list?.map((agent) => (agent.id === agentId ? { ...agent, shared, areaId } : agent)),
      );
      updateAgent(queryClient, workspaceId, agentId, (agent) => ({ ...agent, shared, areaId }));
    },
    onSettled: (_data, _error, { agentId }) => {
      void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.one(workspaceId, agentId) });
    },
  });
}

/** What its owner says of it (`title`, `instructions`), or a file of its memory – empty: deleted. */
type AgentChange = { id: string } & (
  { title: string } | { instructions: string } | { memory: { path: string; content: string } }
);
const agentChange = unsentChange<InWorkspace, AgentChange>({
  name: 'agent-change',
  over: ['cloud', 'chat'],
  scope: agentLine,
  send: ({ input }) => {
    const path = `/cloud/agents/${input.id}`;
    if ('title' in input) return api.patch<void>(`${path}/title`, { title: input.title });
    if ('memory' in input) return goneIsDone(api.put<void>(`${path}/memories`, input.memory));
    return api.put<void>(`${path}/instructions`, { instructions: input.instructions });
  },
  show: (queryClient, { args: { workspaceId }, input }) => {
    if ('title' in input) {
      const named = { title: input.title, named: true };
      queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
        list?.map((agent) => (agent.id === input.id ? { ...agent, ...named } : agent)),
      );
      queryClient.setQueryData<ChatHome>(
        chatKeys.home(workspaceId),
        (home) =>
          home && {
            ...home,
            agents: home.agents.map((each) =>
              each.id === input.id ? { ...each, title: input.title } : each,
            ),
          },
      );
      updateAgent(queryClient, workspaceId, input.id, (agent) => ({ ...agent, ...named }));
    } else if ('memory' in input) {
      const { path, content } = input.memory;
      updateAgent(queryClient, workspaceId, input.id, (agent) => ({
        ...agent,
        memories: content.trim()
          ? agent.memories.map((each) => (each.path === path ? { ...each, content } : each))
          : agent.memories.filter((each) => each.path !== path),
      }));
    } else {
      const { instructions } = input;
      updateAgent(queryClient, workspaceId, input.id, (agent) => ({ ...agent, instructions }));
    }
  },
  // How many files its memory has the list knows: asked before it is shared.
  settle: settleAgents,
});

/** „Umbenennen“, „Anweisungen“ and „Gedächtnis“ – at once in its lists and on its page. */
export const useChangeCloudAgent = (workspaceId: string) => useUnsent(agentChange, { workspaceId });

const agentGone = unsentChange<InWorkspace, { id: string }>({
  name: 'agent-delete',
  over: ['cloud', 'chat'],
  scope: agentLine,
  send: ({ input: { id } }) => goneIsDone(api.delete(`/cloud/agents/${id}`)),
  show: (queryClient, { args: { workspaceId }, input: { id } }) => {
    queryClient.setQueryData<CloudAgentSummary[]>(cloudAgentKeys.list(workspaceId), (list) =>
      list?.filter((agent) => agent.id !== id),
    );
    queryClient.setQueryData<ChatHome>(
      chatKeys.home(workspaceId),
      (home) => home && { ...home, agents: home.agents.filter((each) => each.id !== id) },
    );
  },
  settle: settleAgents,
});

/** Deleted: gone from Cloud's list and the bar (its chats) at once. */
export const useDeleteCloudAgent = (workspaceId: string) => useUnsent(agentGone, { workspaceId });

function refetchAgents(queryClient: QueryClient, workspaceId: string) {
  void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: chatKeys.home(workspaceId) });
}

/** The desk file as it now is, written into the open agent at once. */
const patchDesk = (
  queryClient: QueryClient,
  workspaceId: string,
  agentId: string,
  file: CloudAgentFile,
) =>
  updateAgent(queryClient, workspaceId, agentId, (agent) => {
    const files = agent.files.map((each) => (each.id === file.id ? file : each));
    const open = files.filter((each) => each.status === 'open');
    return {
      ...agent,
      files,
      openFiles: open.length,
      desk: open.slice(0, 3).map(({ id, name, kind, nodeId, thumbnailUrl }) => ({
        id,
        name,
        kind,
        nodeId,
        thumbnailUrl,
      })),
    };
  });

/** „Übernehmen“: what lies on the desk happens – every list of the files asks again. */
export function useTakeCloudAgentFile(workspaceId: string, agentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) =>
      api.post<{ file: CloudAgentFile }>(`/cloud/agents/${agentId}/files/${fileId}/take`),
    onSuccess: ({ file }) => {
      patchDesk(queryClient, workspaceId, agentId, file);
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
    },
  });
}

/** „Alle übernehmen“: the whole desk at once; what could not be done comes back by name. */
export function useTakeCloudAgentDesk(workspaceId: string, agentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ taken: number; failed: { name: string; message: string }[] }>(
        `/cloud/agents/${agentId}/take`,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) }),
  });
}

const deskAside = unsentChange<
  InWorkspace,
  { agentId: string; file: CloudAgentFile; aside: boolean },
  CloudAgentFile
>({
  name: 'agent-file-aside',
  over: ['cloud'],
  scope: agentLine,
  send: ({ input: { agentId, file, aside } }) =>
    api.patch<CloudAgentFile>(`/cloud/agents/${agentId}/files/${file.id}`, { aside }),
  show: (queryClient, { args: { workspaceId }, input: { agentId, file, aside } }) =>
    patchDesk(queryClient, workspaceId, agentId, {
      ...file,
      status: aside ? 'discarded' : 'open',
      undoable: false,
    }),
  placed: (queryClient, { args: { workspaceId }, input: { agentId } }, file) =>
    patchDesk(queryClient, workspaceId, agentId, file),
  // Taken back, the files are as before: every list of them asks again.
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) }),
});

/** „Verwerfen“ and back: shown at once. */
export const useSetCloudAgentFileAside = (workspaceId: string) =>
  useUnsent(deskAside, { workspaceId });
