import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import {
  agentOrderTitle,
  AI_NAME,
  API_PREFIX,
  cloudExtension,
  cloudFileType,
  cloudPaths,
  CONVERSATION_AGENT_TAG,
  groupName,
  isWriterMarkdown,
  MAX_AGENT_PEOPLE,
  MAX_CLOUD_AGENT_ORDERS,
  type Author,
  type CloudAgentChat,
  type CloudAgentDetail,
  type CloudAgentFile,
  type CloudAgentFileContent,
  type CloudAgentMessage,
  type CloudAgentOrder,
  type CloudAgentOrdered,
  type CloudAgentOrderState,
  type CloudAgentStanding,
  type CloudAgentSummary,
  type CloudBatchResult,
  type Viewer,
} from '@slider/shared';
import { textWithPlainLinks } from '@slider/shared/page';
import { ownerAuthor } from '../authors';
import { requireDeckAccess } from '../auth/access';
import {
  chatChannels,
  chatMembers,
  chatMessages,
  cloudAgentFiles,
  cloudAgents,
  cloudNodes,
  decks,
  slideVersions,
  users,
  workspaceMembers,
  type CloudAgentFileRow,
  type CloudAgentRow,
  type CloudAreaRow,
  type CloudNodeRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, forbidden, notFound } from '../http/errors';
import { claimAttachments, deleteAttachments } from './attachments';
import {
  agentChat,
  agentChatsOf,
  agentChatsWhere,
  agentMessagesWhere,
  dropAgentChats,
  keepAgentMessage,
  openAgentChat,
  type AgentChatRow,
} from './agent-chats';
import { fileChatFiles } from './chat-files';
import {
  cloudContext,
  createFolder,
  loadNode,
  mimeOf,
  moveNodes,
  ownPlaceName,
  placeNames,
  renameNode,
  restoreNodes,
  restoreVersion,
  storeUpload,
  trashNodes,
  uploadSource,
  versionToServe,
} from './cloud';
import { areaAccessIn, areasWithPeople, requireArea, type CloudCtx } from './cloud/context';
import { odsFromCsv } from './ods';
import { fileUrl } from '../storage/file-urls';
import { deleteDeck, trashDeck } from './decks';
import { atLeast } from './workspaces/roles';
import { forgetMemory, keepMemory, memoriesOf, memoryCounts } from './agent-memory';
import { areaAgentId, ownAgentId } from './agent-ids';
import { placeAgent, placeAgents, type AgentConversation, type PlacedAgent } from './agent-place';
import { dropAgentPicture } from './agent-pictures';
import { agentChatDtos, announceAgent, readAgentHere } from './chat';

/*
 * „Agenten“ (`cloud-agents.ts` in shared): kept with their chats (`agent-chats.ts`: the first, and
 * those opened beside it), their name, picture, „Anweisungen“ and memory – their owner's alone
 * until shared; then every member writes along. They do nothing yet: what is written to one is
 * kept (`write`) and nothing answers. What agents did before still lies on their desk
 * (`cloud_agent_files`) – taken over, put aside or taken back by their person, with their rights.
 */

/** A text file larger than this is not read. */
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

/** Who has an agent open (its page asks every moment) and who is writing where – nothing stored. */
interface Here {
  author: Author;
  at: number;
  typingIn: string | null;
  typingAt: number;
}
const here = new Map<string, Map<string, Here>>();
const HERE_MS = 12_000;
const TYPING_MS = 5_000;

function touchHere(deps: AppDeps, agentId: string, author: Author, typingIn?: string) {
  const now = deps.clock.now().getTime();
  let people = here.get(agentId);
  if (!people) {
    people = new Map();
    here.set(agentId, people);
  }
  const before = people.get(author.id);
  people.set(author.id, {
    author,
    at: now,
    typingIn: typingIn ?? before?.typingIn ?? null,
    typingAt: typingIn ? now : (before?.typingAt ?? 0),
  });
  for (const [id, each] of people) if (now - each.at > HERE_MS) people.delete(id);
  // Agents nobody looks at anymore would keep their last visitors forever.
  if (here.size > 500) {
    for (const [id, others] of here) {
      if ([...others.values()].every((each) => now - each.at > HERE_MS)) here.delete(id);
    }
  }
}

const agentNotFound = () => notFound('Diesen Agenten gibt es nicht.');
const NOT_YOURS = 'Das kann nur, wer den Agenten beauftragt hat.';

/**
 * Whether a person sees an agent: their own private one always; a conversation's own its people,
 * its owner too only while in it; a shared one in an area only
 * while they see that area, its owner too (out of it, they no longer read what the area's people
 * did with it); in none, the workspace's.
 */
export const seesAgent = (ctx: CloudCtx, userId: string, row: PlacedAgent) =>
  row.conversation
    ? row.conversation.people.has(userId)
    : (row.userId === userId && !row.shared) ||
      ((row.userId === userId || row.shared) &&
        (!row.areaId || Boolean(ctx.areas.get(row.areaId)?.access)));

/**
 * The agent, for its owner – and for everyone who sees its area, or, shared without one, for
 * every member of its workspace (404 otherwise).
 */
export async function agentFor(
  deps: AppDeps,
  userId: string,
  agentId: string,
): Promise<PlacedAgent> {
  const [found] = await deps.db.select().from(cloudAgents).where(eq(cloudAgents.id, agentId));
  if (!found) throw agentNotFound();
  const row = await placeAgent(deps.db, found);
  try {
    const ctx = await cloudContext(deps.db, row.workspaceId, userId);
    if (!seesAgent(ctx, userId, row)) throw agentNotFound();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw agentNotFound();
    throw error;
  }
  return row;
}

/** The agent, for the person who gave its order. */
export async function ownAgent(
  deps: AppDeps,
  userId: string,
  agentId: string,
): Promise<PlacedAgent> {
  const row = await agentFor(deps, userId, agentId);
  if (row.userId !== userId) throw forbidden(NOT_YOURS);
  return row;
}

/**
 * The pictures of the presentations on a desk: each one's first slide that shows, as its lists
 * have it – a link to the picture, by the presentation's id.
 */
async function coversOf(
  deps: AppDeps,
  rows: readonly { deckId: string | null }[],
): Promise<Map<string, string>> {
  const deckIds = rows.flatMap((row) => (row.deckId ? [row.deckId] : []));
  if (deckIds.length === 0) return new Map();
  const covers = await deps.db
    .selectDistinctOn([decks.id], { deckId: decks.id, key: slideVersions.thumbnailKey })
    .from(decks)
    .innerJoin(slideVersions, eq(slideVersions.revisionId, decks.currentRevisionId))
    .where(and(inArray(decks.id, deckIds), eq(slideVersions.hidden, false)))
    .orderBy(decks.id, asc(slideVersions.position));
  return new Map(covers.map((each) => [each.deckId, fileUrl(each.key)]));
}

/**
 * The small pictures of the files a desk is about, by the file's id – where one is drawn
 * (pictures and PDFs draw theirs on asking). A link to it: who may not see the file gets none.
 */
async function picturesOf(
  deps: AppDeps,
  rows: readonly { nodeId: string | null }[],
): Promise<Map<string, string>> {
  const nodeIds = [...new Set(rows.flatMap((row) => (row.nodeId ? [row.nodeId] : [])))];
  if (nodeIds.length === 0) return new Map();
  const files = await deps.db
    .select({
      id: cloudNodes.id,
      name: cloudNodes.name,
      thumbnail: cloudNodes.thumbnail,
      versionId: cloudNodes.currentVersionId,
    })
    .from(cloudNodes)
    .where(
      and(
        inArray(cloudNodes.id, nodeIds),
        eq(cloudNodes.kind, 'file'),
        isNull(cloudNodes.deletedAt),
      ),
    );
  return new Map(
    files
      .filter(
        (file) => file.thumbnail === 'ready' || ['image', 'pdf'].includes(cloudFileType(file.name)),
      )
      .map((file) => [file.id, `${API_PREFIX}${cloudPaths.thumbnail(file.id, file.versionId)}`]),
  );
}

/** As much of an answer as a card shows. */
const MAX_SUMMARY = 240;

/**
 * An answer's beginning in plain words: what it names as links by their names, no marks of
 * Markdown, one line – `null` for an empty one.
 */
export function summaryOf(text: string): string | null {
  const plain = text
    .replace(/\[\[(?:file|folder|area|presentation):[0-9a-f-]{36}\|([^\]\n]+)\]\]/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+[.)]|>)\s+/gm, '')
    .replace(/[*_`]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return null;
  return plain.length > MAX_SUMMARY ? `${plain.slice(0, MAX_SUMMARY).trimEnd()}…` : plain;
}

async function summaries(
  deps: AppDeps,
  userId: string,
  rows: readonly PlacedAgent[],
): Promise<CloudAgentSummary[]> {
  const [first] = rows;
  if (!first) return [];
  const ctx = await cloudContext(deps.db, first.workspaceId, userId);
  const { role } = ctx;
  const ids = rows.map((row) => row.id);
  // An area's own (`@Agent` in its channels) – the workspace's is its root area's.
  const placed = new Set(
    (
      await deps.db
        .selectDistinct({ agentId: chatChannels.agentId })
        .from(chatChannels)
        .where(
          and(inArray(chatChannels.agentId, ids), inArray(chatChannels.kind, ['area', 'channel'])),
        )
    ).map((each) => each.agentId),
  );
  const standingOf = (row: PlacedAgent): CloudAgentStanding | null => {
    if (row.conversation) return 'conversation';
    if (row.userId === userId && row.id === ownAgentId(row.workspaceId, userId)) return 'own';
    if (!row.shared || !row.areaId || !placed.has(row.id)) return null;
    return ctx.areas.get(row.areaId)?.row.root ? 'workspace' : 'area';
  };
  // Who can use each: asked for once, whatever is shared how often.
  const members = rows.some((row) => row.shared)
    ? await deps.db
        .select({ user: users, role: workspaceMembers.role })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(eq(workspaceMembers.workspaceId, first.workspaceId))
        .orderBy(asc(users.name))
    : [];
  const inAreas = rows.some((row) => row.shared && row.areaId)
    ? await areasWithPeople(deps.db, first.workspaceId)
    : null;
  const others = members.filter((each) => each.user.id !== userId);
  const othersIn = (row: PlacedAgent) => {
    if (!row.shared) return [];
    const { conversation, areaId } = row;
    if (conversation) return others.filter(({ user }) => conversation.people.has(user.id));
    return areaId && inAreas
      ? others.filter(({ user, role: theirs }) =>
          areaAccessIn(inAreas.rows, areaId, theirs, user.id, inAreas.isMember(user.id)),
        )
      : others;
  };
  const othersOf = (row: PlacedAgent) => {
    const all = othersIn(row);
    return {
      people: all.slice(0, MAX_AGENT_PEOPLE).map(({ user }) => ownerAuthor(user)),
      count: all.length,
    };
  };
  /** As the conversation is called to the caller: a group's name, else its people. */
  const conversationName = ({ kind, name, people }: AgentConversation) => {
    const named = others.filter(({ user }) => people.has(user.id)).map(({ user }) => user);
    return kind === 'direct' ? (named[0]?.name ?? 'Nicht mehr da') : groupName(name, named);
  };
  // Its orders: every chat but the first, the latest first.
  const orderChats = (
    await agentChatsWhere(
      deps.db,
      and(inArray(chatChannels.agentId, ids), ne(chatChannels.id, chatChannels.agentId)),
    )
  ).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const unnamed = orderChats.filter((chat) => !chat.title).map((chat) => chat.id);
  const began = new Map(
    unnamed.length
      ? (
          await agentMessagesWhere(
            deps.db,
            and(inArray(chatMessages.channelId, unnamed), eq(chatMessages.seq, 1)),
          )
        ).map((each) => [each.chatId, each.text])
      : [],
  );
  const owners = await deps.db
    .select()
    .from(users)
    .where(inArray(users.id, [...new Set(rows.map((row) => row.userId))]));
  const open = await deps.db
    .select({
      id: cloudAgentFiles.id,
      agentId: cloudAgentFiles.agentId,
      name: cloudAgentFiles.name,
      kind: cloudAgentFiles.kind,
      nodeId: cloudAgentFiles.nodeId,
      deckId: cloudAgentFiles.deckId,
      updatedAt: cloudAgentFiles.updatedAt,
    })
    .from(cloudAgentFiles)
    .where(and(inArray(cloudAgentFiles.agentId, ids), ne(cloudAgentFiles.status, 'discarded')))
    .orderBy(asc(cloudAgentFiles.createdAt));
  // The latest first; what was put there in one go keeps its order.
  open.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  // A presentation on a desk is its person's alone until taken over: its picture is for them.
  const mine = new Set(rows.filter((row) => row.userId === userId).map((row) => row.id));
  const shown = (agentId: string) => open.filter((each) => each.agentId === agentId).slice(0, 3);
  const coverOf = await coversOf(
    deps,
    rows.filter((row) => mine.has(row.id)).flatMap((row) => shown(row.id)),
  );
  const pictureOf = await picturesOf(
    deps,
    rows.flatMap((row) => shown(row.id)),
  );
  // The last word in each of its chats: a person's, nothing answered it yet.
  const last = await agentMessagesWhere(
    deps.db,
    and(inArray(chatChannels.agentId, ids), eq(chatMessages.seq, chatChannels.lastSeq)),
  );
  const memoryFiles = await memoryCounts(deps, ids);
  const lastIn = new Map(last.map((each) => [each.chatId, each]));
  const orderOf = (chat: AgentChatRow): CloudAgentOrder => {
    const answer = lastIn.get(chat.id);
    const state: CloudAgentOrderState =
      answer?.role === 'assistant' ? (answer.state ?? 'done') : 'open';
    return {
      id: chat.id,
      title: chat.title ?? (agentOrderTitle(began.get(chat.id) ?? '') || 'Auftrag'),
      from: chat.from,
      state,
      said: answer?.role === 'assistant' ? summaryOf(answer.text || answer.error || '') : null,
      updatedAt: chat.updatedAt.toISOString(),
    };
  };
  /** What it said last, for its card: its first chat's answer before another's. */
  const lastAnswer = (agentId: string) => {
    const answers = last.filter((each) => each.agentId === agentId && each.role === 'assistant');
    return answers.find((each) => each.chatId === agentId) ?? answers[0];
  };
  const saidLast = (agentId: string) => {
    const answer = lastAnswer(agentId);
    // A call with it: its entry, not what it remembers of it.
    if (answer?.callId) return 'Anruf';
    return answer ? summaryOf(answer.text || answer.error || '') : null;
  };
  /** That answer did not end well. */
  const endedOf = (agentId: string) => {
    const state = lastAnswer(agentId)?.state;
    return state === 'failed' || state === 'stopped' ? state : null;
  };
  return rows.flatMap((row) => {
    const owner = owners.find((each) => each.id === row.userId);
    if (!owner) return [];
    return [
      {
        id: row.id,
        title: row.title,
        summary: saidLast(row.id),
        owner: ownerAuthor(owner),
        shared: row.shared,
        areaId: row.areaId,
        conversation: row.conversation && {
          id: row.conversation.id,
          kind: row.conversation.kind,
          name: conversationName(row.conversation),
        },
        others: othersOf(row),
        mine: row.userId === userId,
        canDelete: row.userId === userId || role === 'admin',
        canWrite: atLeast(role, 'member'),
        ended: endedOf(row.id),
        openFiles: open.filter((each) => each.agentId === row.id).length,
        memoryFiles: memoryFiles.get(row.id) ?? 0,
        desk: shown(row.id).map(({ id, name, kind, nodeId, deckId }) => ({
          id,
          name,
          kind,
          nodeId,
          thumbnailUrl: coverOf.get(deckId ?? '') ?? pictureOf.get(nodeId ?? '') ?? null,
        })),
        standing: standingOf(row),
        named: row.named,
        orders: orderChats
          .filter((chat) => chat.agentId === row.id)
          .slice(0, MAX_CLOUD_AGENT_ORDERS)
          .map(orderOf),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
    ];
  });
}

/**
 * The caller's agents, those shared with the workspace and those of the areas and conversations
 * the caller sees, the latest first.
 */
export async function listCloudAgents(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<CloudAgentSummary[]> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(cloudAgents)
    .where(
      and(
        eq(cloudAgents.workspaceId, workspaceId),
        or(
          eq(cloudAgents.shared, true),
          eq(cloudAgents.userId, userId),
          // Their groups' and direct conversations' own.
          inArray(
            cloudAgents.id,
            deps.db
              .select({ id: sql<string>`${chatChannels.agentId}` })
              .from(chatChannels)
              .innerJoin(chatMembers, eq(chatMembers.channelId, chatChannels.id))
              .where(
                and(
                  eq(chatMembers.userId, userId),
                  inArray(chatChannels.kind, ['group', 'direct']),
                  isNotNull(chatChannels.agentId),
                ),
              ),
          ),
        ),
      ),
    )
    .orderBy(desc(cloudAgents.updatedAt))
    .limit(400);
  const placed = await placeAgents(deps.db, rows);
  return summaries(deps, userId, placed.filter((row) => seesAgent(ctx, userId, row)).slice(0, 200));
}

const GONE = 'Nicht mehr da';
/** What lies on the desk as a text to read. */
const isText = (file: CloudAgentFileRow) => file.kind === 'new' || file.kind === 'change';

/** Where a desk item goes or lies, in words – as the person who gave the order sees it. */
async function whereOf(
  deps: AppDeps,
  agent: CloudAgentRow,
  file: CloudAgentFileRow,
  areas: ReadonlyMap<string, string>,
  desk: ReadonlyMap<string, CloudAgentFileRow>,
  /** What the order's person's own area is called. */
  own: string,
): Promise<string> {
  /** The path to a node (`inside`: with it, as a place to put things). */
  const pathOf = async (nodeId: string, inside: boolean) => {
    try {
      const loaded = await loadNode(deps, agent.userId, nodeId);
      // The folders above it, the nearest first.
      const above = [...loaded.chain].reverse().map((each) => each.name);
      const names = inside ? [...above, loaded.node.name] : above;
      const top = loaded.node.areaId ? (areas.get(loaded.node.areaId) ?? 'Bereich') : own;
      return [top, ...names].join(' › ');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return GONE;
    }
  };
  switch (file.kind) {
    case 'deck':
    case 'deck-change':
      return 'Präsentationen';
    case 'delete':
      if (file.status === 'taken') return 'Gelöscht';
      return file.nodeId ? pathOf(file.nodeId, false) : GONE;
    case 'change':
    case 'rename':
      return file.nodeId ? pathOf(file.nodeId, false) : GONE;
    case 'new':
    case 'folder':
    case 'move': {
      if (file.kind !== 'move' && file.status === 'taken' && file.nodeId)
        return pathOf(file.nodeId, false);
      if (file.deskParentId) {
        const parent = desk.get(file.deskParentId);
        if (!parent) return GONE;
        return `${await whereOf(deps, agent, parent, areas, desk, own)} › ${parent.name}`;
      }
      if (file.parentId) return pathOf(file.parentId, true);
      return file.areaId ? (areas.get(file.areaId) ?? GONE) : own;
    }
  }
}

async function deskOf(deps: AppDeps, agentId: string): Promise<CloudAgentFileRow[]> {
  return deps.db
    .select()
    .from(cloudAgentFiles)
    .where(eq(cloudAgentFiles.agentId, agentId))
    .orderBy(asc(cloudAgentFiles.createdAt));
}

async function fileDtos(
  deps: AppDeps,
  agent: CloudAgentRow,
  rows: readonly CloudAgentFileRow[],
  all?: readonly CloudAgentFileRow[],
  /** With its presentations' pictures: those are their person's alone until taken over. */
  pictures = true,
): Promise<CloudAgentFile[]> {
  if (rows.length === 0) return [];
  const coverOf = await coversOf(deps, pictures ? rows : []);
  const pictureOf = await picturesOf(deps, rows);
  const ctx = await cloudContext(deps.db, agent.workspaceId, agent.userId);
  const areas = placeNames(ctx);
  const desk = new Map((all ?? (await deskOf(deps, agent.id))).map((row) => [row.id, row]));
  const list: CloudAgentFile[] = [];
  for (const row of rows) {
    list.push({
      id: row.id,
      name: row.name,
      kind: row.kind,
      status: row.status,
      where: await whereOf(deps, agent, row, areas, desk, ownPlaceName(ctx)),
      // A rename keeps what the thing was called when it was put on the desk.
      from: row.kind === 'rename' ? row.content : null,
      nodeId: row.nodeId,
      deckId: row.deckId,
      undoable: row.status === 'taken' && row.undo !== null,
      thumbnailUrl: coverOf.get(row.deckId ?? '') ?? pictureOf.get(row.nodeId ?? '') ?? null,
      updatedAt: row.updatedAt.toISOString(),
    });
  }
  return list;
}

/** Things of its desk an agent's page lists, the latest. */
const DESK_SHOWN = 60;

/** What a chat is called: its name, the agent's for the first, else how it began. */
const chatTitle = (agent: CloudAgentRow, chat: AgentChatRow, first: string | undefined) =>
  chat.title ?? (chat.id === agent.id ? agent.title : agentOrderTitle(first ?? '') || 'Neuer Chat');

/**
 * The agent with its chats and desk; asking says the caller is there (the page asks on). Messages
 * come with its first chat and `chatId`'s alone: an agent that stands for a place has many orders.
 */
export async function getCloudAgent(
  deps: AppDeps,
  author: Author,
  agentId: string,
  chatId?: string,
): Promise<CloudAgentDetail> {
  const userId = author.id;
  const row = await agentFor(deps, userId, agentId);
  const [summary] = await summaries(deps, userId, [row]);
  if (!summary) throw agentNotFound();
  touchHere(deps, row.id, author);
  const chatRows = await agentChatsOf(deps.db, row.id);
  const chatIds = chatRows.map((chat) => chat.id);
  const opened = chatIds.filter((each) => each === row.id || each === chatId);
  // How far the viewer had read, for the „Neu“ line – then, open, its answers are read (in
  // the chats' side bar too).
  const reads = chatIds.length
    ? await deps.db
        .select({ channelId: chatMembers.channelId, readSeq: chatMembers.readSeq })
        .from(chatMembers)
        .where(and(inArray(chatMembers.channelId, chatIds), eq(chatMembers.userId, userId)))
    : [];
  await readAgentHere(deps, userId, row);
  // Of the others how they began (their name) and their last word (how they stand).
  const kept = await agentMessagesWhere(
    deps.db,
    and(
      eq(chatChannels.agentId, row.id),
      or(
        opened.length ? inArray(chatMessages.channelId, opened) : undefined,
        eq(chatMessages.seq, 1),
        eq(chatMessages.seq, chatChannels.lastSeq),
      ),
    ),
  );
  // As any conversation's messages are shown: reactions, the message each answers, calls.
  const shown = new Map(
    (
      await agentChatDtos(
        deps,
        row.workspaceId,
        opened.length
          ? await deps.db.select().from(chatMessages).where(inArray(chatMessages.channelId, opened))
          : [],
      )
    ).map((each) => [each.id, each]),
  );
  const people = await deps.db
    .select()
    .from(users)
    .where(
      inArray(users.id, [
        ...new Set([
          row.userId,
          ...chatRows.flatMap((each) => (each.userId ? [each.userId] : [])),
          ...kept.flatMap((each) => (each.userId ? [each.userId] : [])),
        ]),
      ]),
    );
  const authorOf = (id: string | null) => {
    const found = people.find((each) => each.id === (id ?? row.userId));
    return found ? ownerAuthor(found) : summary.owner;
  };
  const titles = new Map(
    chatRows.map((chat) => [
      chat.id,
      chatTitle(
        row,
        chat,
        kept.find((each) => each.chatId === chat.id && each.role === 'user')?.text,
      ),
    ]),
  );
  const now = deps.clock.now().getTime();
  const there = [...(here.get(row.id)?.values() ?? [])].filter(
    (each) => each.author.id !== userId && now - each.at <= HERE_MS,
  );
  const chats: CloudAgentChat[] = chatRows.map((chat) => {
    const messages: CloudAgentMessage[] = kept
      .filter((each) => each.chatId === chat.id)
      .flatMap((each) => {
        const dto = shown.get(each.id);
        if (!dto) return [];
        return [
          {
            ...dto,
            role: each.role,
            state: each.role === 'assistant' ? (each.state ?? 'done') : null,
            error: each.error,
          },
        ];
      });
    return {
      id: chat.id,
      title: titles.get(chat.id) ?? 'Chat',
      startedBy: authorOf(chat.userId),
      readSeq: reads.find((each) => each.channelId === chat.id)?.readSeq ?? 0,
      messages,
      typing: there
        .filter((each) => each.typingIn === chat.id && now - each.typingAt <= TYPING_MS)
        .map((each) => each.author),
    };
  });
  const desk = await deskOf(deps, row.id);
  // The page asks every moment: the latest, and what still waits there.
  const files = desk.filter(
    (each, index) => each.status === 'open' || index >= desk.length - DESK_SHOWN,
  );
  return {
    ...summary,
    instructions: row.instructions,
    memories: await memoriesOf(deps, row.id),
    chats,
    here: there.map((each) => each.author),
    files: await fileDtos(deps, row, files, desk, row.userId === userId),
  };
}

/** The caller is writing a message in one of the agent's chats: the others see it for a moment. */
export async function typingInCloudAgent(
  deps: AppDeps,
  author: Author,
  agentId: string,
  chatId: string | undefined,
) {
  const row = await agentFor(deps, author.id, agentId);
  touchHere(deps, row.id, author, chatId ?? row.id);
}

/** What a person writes to an agent. */
interface Written {
  /** The message's, the app's own. */
  messageId?: string | undefined;
  text: string;
  /** Files the person put on it. */
  attachmentIds?: readonly string[];
  /** „Antworten“: a message of the chat. */
  replyTo?: string;
}

/**
 * Keeps a person's message in one of the agent's chats, for everyone to see who reads it.
 * Nothing answers it: an agent does nothing by itself yet – what it is to do starts here.
 */
async function write(
  deps: AppDeps,
  viewer: Viewer,
  agent: PlacedAgent,
  chat: AgentChatRow,
  { messageId, text, attachmentIds = [], replyTo }: Written,
) {
  if (!text.trim() && attachmentIds.length === 0) throw badRequest('Schreib etwas.');
  const userId = viewer.author.id;
  if (replyTo) {
    const [answered] = await agentMessagesWhere(
      deps.db,
      and(eq(chatMessages.id, replyTo), eq(chatMessages.channelId, chat.id)),
    );
    if (!answered || answered.deleted) throw badRequest('Diese Nachricht gibt es nicht (mehr).');
  }
  const now = deps.clock.now();
  const files = await claimAttachments(deps.db, now, userId, agent.workspaceId, attachmentIds);
  await keepAgentMessage(deps.db, chat, now, {
    id: messageId,
    userId,
    text,
    attachments: files,
    replyTo,
  });
  await deps.db.update(cloudAgents).set({ updatedAt: now }).where(eq(cloudAgents.id, agent.id));
  // An area's agent's into the area; one's own (also one standing in an area) into one's own.
  await fileChatFiles(deps, userId, agent.workspaceId, agent.shared ? agent.areaId : null, files);
  await announceAgent(deps, agent);
}

/** A new agent with what it is to do as its first message. */
export async function createCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  order: Written & {
    /** The app's own. */
    id?: string | undefined;
    areaId?: string | null;
    /** Given to its area's people (in none the workspace's) from the start, not its owner's alone. */
    shared?: boolean;
  },
): Promise<CloudAgentDetail> {
  const userId = viewer.author.id;
  const { areaId = null, shared = false } = order;
  if (order.id && (await isThere(deps, order.id))) return ownMade(deps, viewer, order.id);
  await membersWork(deps, workspaceId, userId);
  if (areaId) await areaToWorkIn(deps, workspaceId, userId, areaId);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(cloudAgents)
    .values({
      id: order.id ?? crypto.randomUUID(),
      workspaceId,
      userId,
      areaId,
      shared,
      title: agentOrderTitle(order.text) || 'Agent',
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!row) throw new Error('Cloud agent insert returned nothing');
  try {
    // Its first chat has its id.
    const chat = await openAgentChat(deps.db, row, { id: row.id, userId, at: now });
    await write(deps, viewer, { ...row, conversation: null }, chat, order);
  } catch (error) {
    // Nothing kept in its chat yet: no files on it.
    await dropAgentChats(deps.db, eq(chatChannels.agentId, row.id));
    await deps.db.delete(cloudAgents).where(eq(cloudAgents.id, row.id));
    throw error;
  }
  return getCloudAgent(deps, viewer.author, row.id);
}

/** A new agent without an order yet, its chat empty. Same rights as `createCloudAgent`. */
export async function createIdleCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  title: string,
  areaId: string | null = null,
  /** One's own agent (`ownCloudAgent`): its id, its name kept. */
  own?: { id: string },
): Promise<CloudAgentDetail> {
  const userId = viewer.author.id;
  await membersWork(deps, workspaceId, userId);
  if (areaId) await areaToWorkIn(deps, workspaceId, userId, areaId);
  const now = deps.clock.now();
  const id = own?.id ?? crypto.randomUUID();
  await deps.db.transaction(async (tx) => {
    const made = await tx
      .insert(cloudAgents)
      .values({
        id,
        workspaceId,
        userId,
        areaId,
        title,
        named: !!own,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: cloudAgents.id });
    // Made at the same moment elsewhere (one's own, asked twice): that one stands.
    if (made.length > 0) await openAgentChat(tx, { id, workspaceId }, { id, userId, at: now });
  });
  return getCloudAgent(deps, viewer.author, id);
}

/**
 * One's own agent in a workspace: named as the AI, the same one every time
 * (its id from workspace and person). Made when first wanted; deleted, the next is new.
 */
export async function ownCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
): Promise<CloudAgentDetail> {
  const id = ownAgentId(workspaceId, viewer.author.id);
  const [found] = await deps.db
    .select({ id: cloudAgents.id })
    .from(cloudAgents)
    .where(and(eq(cloudAgents.id, id), eq(cloudAgents.userId, viewer.author.id)));
  if (found) return getCloudAgent(deps, viewer.author, id);
  return createIdleCloudAgent(deps, viewer, workspaceId, AI_NAME, null, { id });
}

/** An agent by the id the app gave it: made already, the answer lost. */
const isThere = async (deps: AppDeps, id: string) =>
  (await deps.db.select({ id: cloudAgents.id }).from(cloudAgents).where(eq(cloudAgents.id, id)))
    .length > 0;

/** The caller's own one made before under this id – nobody else's. */
async function ownMade(deps: AppDeps, viewer: Viewer, id: string): Promise<CloudAgentDetail> {
  const { userId } = await agentFor(deps, viewer.author.id, id);
  if (userId !== viewer.author.id) throw agentNotFound();
  return getCloudAgent(deps, viewer.author, id);
}

/** Who only looks or comments (`viewer`, `reviewer`) reads along; members and admins write. */
async function membersWork(deps: AppDeps, workspaceId: string, userId: string) {
  const { role } = await cloudContext(deps.db, workspaceId, userId);
  if (!atLeast(role, 'member')) {
    throw forbidden('Agenten beauftragen Mitglieder und Admins des Workspace.');
  }
}

/** An agent goes into an area by who may change things there – as a file does. */
async function areaToWorkIn(deps: AppDeps, workspaceId: string, userId: string, areaId: string) {
  requireArea(await cloudContext(deps.db, workspaceId, userId), areaId, 'edit');
}

/**
 * An area's own agent, made when first wanted there: shared with
 * everyone who sees the area, in it, by who wanted it first.
 */
export const makeAreaAgent = (
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  areaId: string,
): Promise<CloudAgentRow> =>
  makeConversationAgent(deps, viewer, workspaceId, {
    id: areaAgentId(areaId),
    title: CONVERSATION_AGENT_TAG,
    shared: true,
    areaId,
  });

/**
 * A new agent with nothing said to it yet: a conversation's or an area's own, or one a person
 * names.
 */
export async function makeConversationAgent(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  made: {
    /** Its id, while no other agent has it. */
    id?: string;
    title: string;
    shared: boolean;
    areaId: string | null;
    /** A person gave it its name. */
    named?: boolean;
  },
): Promise<CloudAgentRow> {
  const userId = viewer.author.id;
  await membersWork(deps, workspaceId, userId);
  const now = deps.clock.now();
  const insert = (id: string) =>
    deps.db
      .insert(cloudAgents)
      .values({
        id,
        workspaceId,
        userId,
        areaId: made.areaId,
        shared: made.shared,
        title: made.title,
        named: made.named ?? false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();
  const [wanted] = made.id ? await insert(made.id) : [];
  const row = wanted ?? (await insert(crypto.randomUUID()))[0];
  if (!row) throw new Error('Cloud agent insert returned nothing');
  await openAgentChat(deps.db, row, { id: row.id, userId, at: now });
  await announceAgent(deps, row);
  return row;
}

/**
 * „Neuer Agent“: one the person names and keeps – theirs alone, in no area.
 */
export async function namedCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  title: string,
  id?: string,
): Promise<CloudAgentDetail> {
  if (id && (await isThere(deps, id))) return ownMade(deps, viewer, id);
  const row = await makeConversationAgent(deps, viewer, workspaceId, {
    ...(id && { id }),
    title,
    shared: false,
    areaId: null,
    named: true,
  });
  return getCloudAgent(deps, viewer.author, row.id);
}

/** A conversation's own agent – an area's, a group's, a direct one's: it holds it (chat.ts). */
async function isConversationAgent(
  deps: AppDeps,
  agent: Pick<CloudAgentRow, 'id'>,
): Promise<boolean> {
  const [held] = await deps.db
    .select({ id: chatChannels.id })
    .from(chatChannels)
    .where(and(eq(chatChannels.agentId, agent.id), ne(chatChannels.kind, 'agent')))
    .limit(1);
  return !!held;
}

/**
 * An order („Auftrag“): a chat of its own with an agent that is there already. Refused, nothing
 * of it is kept.
 */
export async function orderCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  agentId: string,
  /** `id`: the new chat's, the app's own. */
  { id, ...order }: Written & { id?: string | undefined },
): Promise<CloudAgentOrdered> {
  const row = await agentFor(deps, viewer.author.id, agentId);
  await membersWork(deps, row.workspaceId, viewer.author.id);
  // Given already, the answer lost.
  const [known] = id ? await agentChatsWhere(deps.db, eq(chatChannels.id, id)) : [];
  if (known) {
    if (known.agentId !== row.id || known.userId !== viewer.author.id)
      throw notFound('Diesen Chat gibt es nicht.');
    return { agent: await getCloudAgent(deps, viewer.author, row.id, known.id), chatId: known.id };
  }
  const chat = await openAgentChat(deps.db, row, {
    ...(id && { id }),
    userId: viewer.author.id,
    at: deps.clock.now(),
  });
  try {
    await write(deps, viewer, row, chat, order);
  } catch (error) {
    await dropAgentChats(deps.db, eq(chatChannels.id, chat.id));
    throw error;
  }
  return { agent: await getCloudAgent(deps, viewer.author, row.id, chat.id), chatId: chat.id };
}

/** Another message in one of the agent's chats (left out: the first). */
export async function messageCloudAgent(
  deps: AppDeps,
  viewer: Viewer,
  agentId: string,
  message: Written & { chatId?: string },
): Promise<CloudAgentDetail> {
  const row = await agentFor(deps, viewer.author.id, agentId);
  await membersWork(deps, row.workspaceId, viewer.author.id);
  const chat = await agentChat(deps.db, row, message.chatId);
  // Said already, the answer lost.
  const [known] = message.messageId
    ? await agentMessagesWhere(deps.db, eq(chatMessages.id, message.messageId))
    : [];
  if (known && (known.chatId !== chat.id || known.userId !== viewer.author.id))
    throw notFound('Diese Nachricht gibt es nicht (mehr).');
  if (!known) await write(deps, viewer, row, chat, message);
  return getCloudAgent(deps, viewer.author, row.id, message.chatId);
}

/** Its owner names it („Umbenennen“). */
export async function renameCloudAgent(
  deps: AppDeps,
  userId: string,
  agentId: string,
  title: string,
) {
  const row = await ownAgent(deps, userId, agentId);
  const [named] = await deps.db
    .update(cloudAgents)
    .set({ title, named: true })
    .where(eq(cloudAgents.id, row.id))
    .returning();
  if (named) await announceAgent(deps, named);
}

/** Someone who works with the agent changes its memory on its page (an empty text deletes). */
export async function rememberCloudAgent(
  deps: AppDeps,
  userId: string,
  agentId: string,
  path: string,
  content: string,
) {
  const row = await agentFor(deps, userId, agentId);
  await membersWork(deps, row.workspaceId, userId);
  await keepMemory(deps, row.id, userId, path, content);
}

/** Its owner sets how the agent is to work („Anweisungen“). */
export async function instructCloudAgent(
  deps: AppDeps,
  userId: string,
  agentId: string,
  instructions: string,
) {
  const row = await ownAgent(deps, userId, agentId);
  await deps.db.update(cloudAgents).set({ instructions }).where(eq(cloudAgents.id, row.id));
}

/** Its owner shares the agent with the workspace or an area's people – or takes that back. */
export async function shareCloudAgent(
  deps: AppDeps,
  userId: string,
  agentId: string,
  shared: boolean,
  areaId: string | null = null,
) {
  const row = await ownAgent(deps, userId, agentId);
  // A conversation's own stays with its people, an area's (`@Agent` in its channels) with the area:
  // moved or kept to its owner, what was said there would go along with it.
  if (row.conversation)
    throw badRequest('Das ist der Agent dieser Unterhaltung – er bleibt mit ihren Leuten geteilt.');
  if ((!shared || areaId !== row.areaId) && (await isConversationAgent(deps, row)))
    throw badRequest('Das ist der Agent des Bereichs – er bleibt mit dem Bereich geteilt.');
  if (areaId && areaId !== row.areaId) await areaToWorkIn(deps, row.workspaceId, userId, areaId);
  // Read by fewer (its owner alone, another area's people): others' chats are gone with it.
  const fewer = row.shared && (!shared || (areaId !== null && areaId !== row.areaId));
  // Its memory was its owner's alone: it starts empty for those who now work with it – the menu
  // asks first.
  const opening = !row.shared && shared;
  await deps.db.transaction(async (tx) => {
    // In an area `shared` means that area's people, in none the workspace's.
    await tx.update(cloudAgents).set({ shared, areaId }).where(eq(cloudAgents.id, row.id));
    if (opening) await forgetMemory(tx, row.id);
  });
  if (fewer) await forgetOthers(deps, row);
  // Gone from the side bars of who read it before, there in those of who reads it now.
  await announceAgent(deps, row, { ...row, shared, areaId });
}

/** Deletes the agent with its chat and its desk – its owner, or an admin of the workspace. */
export async function deleteCloudAgent(deps: AppDeps, userId: string, agentId: string) {
  const row = await agentFor(deps, userId, agentId);
  if (row.userId !== userId) {
    const ctx = await cloudContext(deps.db, row.workspaceId, userId);
    if (ctx.role !== 'admin') throw forbidden(NOT_YOURS);
  }
  await dropAgent(deps, row);
}

/**
 * The agent read by fewer than before (kept to its owner, moved to another area): what others
 * told it and it did for them is not for who reads it now. A chat someone else opened or wrote in
 * goes with its messages – who wrote a message is kept, not whom an answer was for – the first
 * chat, which
 * stays, only loses its messages; a note left from a chat that goes goes too. On the desk only
 * what its owner may open themselves stays: what it made or changed for others stays where it
 * is, theirs. Nobody else's in it: nothing changes.
 */
async function forgetOthers(deps: AppDeps, row: PlacedAgent) {
  // What others kept in its memory goes with them; its owner's stays.
  await forgetMemory(deps.db, row.id, row.userId);
  const [chats, writers] = await Promise.all([
    agentChatsOf(deps.db, row.id),
    agentMessagesWhere(
      deps.db,
      and(
        eq(chatChannels.agentId, row.id),
        isNull(chatMessages.agentId),
        isNotNull(chatMessages.userId),
        ne(chatMessages.userId, row.userId),
      ),
    ),
  ]);
  const written = new Set(writers.map((each) => each.chatId));
  const gone = chats
    .filter((chat) => chat.userId !== row.userId || written.has(chat.id))
    .map((chat) => chat.id);
  if (gone.length === 0) return;
  const forgotten = await deps.db
    .delete(chatMessages)
    .where(inArray(chatMessages.channelId, gone))
    .returning({ attachments: chatMessages.attachments });
  // Their files go with them.
  await deleteAttachments(
    deps,
    forgotten.flatMap((each) => each.attachments ?? []),
  );
  const dropped = gone.filter((id) => id !== row.id);
  if (dropped.length > 0)
    await deps.db.delete(chatChannels).where(inArray(chatChannels.id, dropped));
  // The first chat starts anew – and how far who read it read.
  if (gone.includes(row.id)) {
    await deps.db.update(chatChannels).set({ lastSeq: 0 }).where(eq(chatChannels.id, row.id));
    await deps.db.delete(chatMembers).where(eq(chatMembers.channelId, row.id));
  }
  const [owner] = await deps.db.select().from(users).where(eq(users.id, row.userId));
  const viewer: Viewer | null = owner ? { kind: 'owner', author: ownerAuthor(owner) } : null;
  const opens = async (file: CloudAgentFileRow) => {
    if (!viewer) return false;
    if (file.deckId)
      return requireDeckAccess(deps, viewer, file.deckId, 'view').then(
        () => true,
        () => false,
      );
    if (!file.nodeId) return false;
    for (const deleted of [false, true])
      if (
        await loadNode(deps, row.userId, file.nodeId, 'view', { deleted }).then(
          () => true,
          () => false,
        )
      )
        return true;
    return false;
  };
  const strange: string[] = [];
  for (const file of await deskOf(deps, row.id)) if (!(await opens(file))) strange.push(file.id);
  if (strange.length > 0)
    await deps.db.delete(cloudAgentFiles).where(inArray(cloudAgentFiles.id, strange));
}

async function dropAgent(deps: AppDeps, row: CloudAgentRow) {
  // What it did stays as it is. From before, when things waited on the desk: a new presentation
  // not taken over goes into the trash, a work copy for good – never a presentation it changed
  // itself (`undo`, or no original it was copied from).
  for (const file of await deskOf(deps, row.id)) {
    if (!file.deckId || file.status === 'taken' || file.undo !== null) continue;
    if (file.kind === 'deck') await trashDeck(deps, file.deckId, row.userId);
    else if (file.originalDeckId) await deleteDeck(deps, file.deckId);
  }
  // Its chats go with it, the files in them too.
  const files = await dropAgentChats(deps.db, eq(chatChannels.agentId, row.id));
  await deps.db.delete(cloudAgents).where(eq(cloudAgents.id, row.id));
  await deleteAttachments(deps, files);
  await dropAgentPicture(deps, row);
  await announceAgent(deps, row);
}

/**
 * A group gone – deleted, or its last person left (`people`: who was in it then): its own agent is
 * its owner's alone from now on, without what others told it. An owner who had left the group
 * does not get back what was said since: it goes with it.
 */
export async function releaseConversationAgent(
  deps: AppDeps,
  agentId: string | null,
  people: ReadonlySet<string>,
) {
  if (!agentId) return;
  const [row] = await deps.db.select().from(cloudAgents).where(eq(cloudAgents.id, agentId));
  if (!row) return;
  const agent = await placeAgent(deps.db, row);
  if (!people.has(agent.userId)) return dropAgent(deps, agent);
  await forgetOthers(deps, agent);
  await announceAgent(deps, agent);
}

/**
 * An area going (`deleteArea`): its agents become their owners' alone again – without the area,
 * `shared` would mean the whole workspace – but only what the owner may read right then. A
 * shared one whose owner no longer sees the area goes: what the area's people told it and it did
 * for them is not theirs to read.
 */
export async function releaseAreaAgents(deps: AppDeps, area: CloudAreaRow) {
  const agents = await placeAgents(
    deps.db,
    await deps.db.select().from(cloudAgents).where(eq(cloudAgents.areaId, area.id)),
  );
  const kept: PlacedAgent[] = [];
  const { rows, isMember } = await areasWithPeople(deps.db, area.workspaceId);
  // As it stands now (`area`: its row after the change).
  rows.set(area.id, area);
  for (const agent of agents) {
    const [member] = await deps.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, area.workspaceId),
          eq(workspaceMembers.userId, agent.userId),
        ),
      );
    if (
      agent.shared &&
      (!member || !areaAccessIn(rows, area.id, member.role, agent.userId, isMember(agent.userId)))
    )
      await dropAgent(deps, agent);
    // Its owner's alone from now on: others' work in it goes.
    else if (agent.shared) {
      await forgetOthers(deps, agent);
      kept.push(agent);
    }
  }
  await deps.db.update(cloudAgents).set({ shared: false }).where(eq(cloudAgents.areaId, area.id));
  // Out of the side bars of the area's people (the area is still there to say who they are).
  for (const agent of kept) await announceAgent(deps, agent);
}

async function deskFile(deps: AppDeps, agent: CloudAgentRow, fileId: string) {
  const [file] = await deps.db
    .select()
    .from(cloudAgentFiles)
    .where(and(eq(cloudAgentFiles.id, fileId), eq(cloudAgentFiles.agentId, agent.id)));
  if (!file) throw notFound('Das liegt nicht auf dem Schreibtisch.');
  return file;
}

/** A file's text as it stands; `null`: too long to read. */
async function textNow(deps: AppDeps, node: CloudNodeRow): Promise<string | null> {
  const version = await versionToServe(deps, node);
  if (version.sizeBytes > MAX_TEXT_BYTES) return null;
  const bytes = await deps.storage.get(version.storageKey);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/**
 * A desk file's text, for whoever sees the agent – and beside a change the original's, only when
 * the caller may see that file themselves.
 */
export async function readCloudAgentFile(
  deps: AppDeps,
  userId: string,
  agentId: string,
  fileId: string,
): Promise<CloudAgentFileContent> {
  const agent = await agentFor(deps, userId, agentId);
  const file = await deskFile(deps, agent, fileId);
  if (!isText(file)) throw badRequest('Das ist keine Datei zum Lesen.');
  let original: string | null = null;
  if (file.kind === 'change' && file.nodeId && file.status === 'open') {
    try {
      original = await textNow(deps, (await loadNode(deps, userId, file.nodeId)).node);
    } catch (error) {
      // Gone, or not the caller's to see.
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return { name: file.name, content: file.content, original };
}

const TAKEN = 'Das ist schon übernommen.';

/**
 * A desk file's bytes: its text – or, written as CSV, the sheet it is to be. A page's addresses
 * not in it `before` become links (`textWithPlainLinks`).
 */
async function bytesOf(file: CloudAgentFileRow, before = ''): Promise<Uint8Array> {
  if (cloudExtension(file.name) === 'ods') return odsFromCsv(file.content);
  return new TextEncoder().encode(
    isWriterMarkdown(file.name) ? textWithPlainLinks(file.content, before) : file.content,
  );
}

/** The file or folder a desk entry is about; gone by now it is refused. */
function nodeOf(file: CloudAgentFileRow): string {
  if (!file.nodeId) throw badRequest(`„${file.name}“ ist nicht mehr da.`);
  return file.nodeId;
}

/** Refuses when the one file asked for was skipped. */
function went({ skipped: [skipped] }: Pick<CloudBatchResult, 'skipped'>): void {
  if (skipped) throw badRequest(`„${skipped.name}“: ${skipped.reason}`);
}

/**
 * Carries out one thing on the desk – as the person who gave the order, with their rights as
 * they are now. A folder on the desk it is to go into is made first.
 */
async function carryOut(
  deps: AppDeps,
  viewer: Viewer,
  agent: CloudAgentRow,
  file: CloudAgentFileRow,
): Promise<CloudAgentFileRow> {
  const userId = viewer.author.id;
  const { workspaceId } = agent;
  /** Where to, in the files. */
  const into = async (): Promise<{ parentId?: string; areaId?: string }> => {
    if (file.deskParentId) {
      let [folder] = await deps.db
        .select()
        .from(cloudAgentFiles)
        .where(eq(cloudAgentFiles.id, file.deskParentId));
      if (folder?.status === 'discarded')
        throw badRequest(`Der Ordner „${folder.name}“ dazu ist verworfen.`);
      if (folder?.status === 'open') folder = await carryOut(deps, viewer, agent, folder);
      if (!folder?.nodeId) throw badRequest('Der Ordner dazu ist nicht mehr da.');
      return { parentId: folder.nodeId };
    }
    return {
      ...(file.parentId ? { parentId: file.parentId } : {}),
      ...(file.areaId ? { areaId: file.areaId } : {}),
    };
  };
  let nodeId = file.nodeId;
  switch (file.kind) {
    case 'new':
    case 'change': {
      const loaded =
        file.kind === 'change' ? await loadNode(deps, userId, nodeOf(file), 'edit') : null;
      const bytes = loaded
        ? await bytesOf(
            { ...file, name: loaded.node.name },
            (await textNow(deps, loaded.node)) ?? '',
          )
        : await bytesOf(file);
      const source = uploadSource(bytes, mimeOf(file.name));
      if (loaded) {
        await storeUpload(
          deps,
          userId,
          workspaceId,
          { name: loaded.node.name, nodeId: loaded.node.id },
          source,
        );
      } else {
        const { node } = await storeUpload(
          deps,
          userId,
          workspaceId,
          { name: file.name, keepBoth: true, ...(await into()) },
          source,
        );
        nodeId = node.id;
      }
      break;
    }
    case 'folder': {
      const node = await createFolder(deps, userId, workspaceId, {
        name: file.name,
        ...(await into()),
      });
      nodeId = node.id;
      break;
    }
    case 'move':
      went(await moveNodes(deps, userId, { ids: [nodeOf(file)], ...(await into()) }));
      break;
    case 'rename':
      await renameNode(deps, userId, nodeOf(file), file.name);
      break;
    case 'delete':
      went(await trashNodes(deps, userId, [nodeOf(file)]));
      break;
    case 'deck':
    case 'deck-change':
      // Presentations are plain files now: one from before is not carried over.
      throw badRequest(`„${file.name}“ lässt sich nicht mehr übernehmen.`);
  }
  const [taken] = await deps.db
    .update(cloudAgentFiles)
    .set({ status: 'taken', nodeId, updatedAt: deps.clock.now() })
    .where(eq(cloudAgentFiles.id, file.id))
    .returning();
  if (!taken) throw new Error('Cloud agent file update returned nothing');
  return taken;
}

/**
 * „Übernehmen“: one thing on the desk happens – a new file or folder goes where it was written
 * for, a change becomes the next version of its file (the one before stays among its versions),
 * a move, a new name or a delete is done.
 */
export async function takeCloudAgentFile(
  deps: AppDeps,
  viewer: Viewer,
  agentId: string,
  fileId: string,
): Promise<{ file: CloudAgentFile }> {
  const agent = await ownAgent(deps, viewer.author.id, agentId);
  const file = await deskFile(deps, agent, fileId);
  if (file.status === 'taken') throw badRequest(TAKEN);
  const [dto] = await fileDtos(deps, agent, [await carryOut(deps, viewer, agent, file)]);
  if (!dto) throw new Error('Cloud agent file not found after taking it over');
  return { file: dto };
}

/**
 * „Alle übernehmen“: all that lies on the desk, in the order it was put there. What cannot be
 * done stays on the desk and is said; the rest happens.
 */
export async function takeCloudAgentDesk(
  deps: AppDeps,
  viewer: Viewer,
  agentId: string,
): Promise<{ taken: number; failed: { name: string; message: string }[] }> {
  const agent = await ownAgent(deps, viewer.author.id, agentId);
  let taken = 0;
  const failed: { name: string; message: string }[] = [];
  for (const { id: fileId } of await deskOf(deps, agent.id)) {
    // Read again: a folder may have been made on the way, for what goes into it.
    const [file] = await deps.db
      .select()
      .from(cloudAgentFiles)
      .where(eq(cloudAgentFiles.id, fileId));
    if (file?.status !== 'open') continue;
    try {
      await carryOut(deps, viewer, agent, file);
      taken += 1;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failed.push({ name: file.name, message: error.message });
    }
  }
  return { taken, failed };
}

/**
 * Takes back what the agent did, as its person: a new file, folder or presentation goes into
 * the trash, a deleted thing comes back, a moved one goes where it lay, a renamed one gets its
 * name again, a changed file its version from before – unless someone changed it since.
 */
async function takeBack(deps: AppDeps, viewer: Viewer, file: CloudAgentFileRow) {
  const userId = viewer.author.id;
  const undo = file.undo ?? {};
  switch (file.kind) {
    case 'new':
    case 'folder':
      went(await trashNodes(deps, userId, [nodeOf(file)]));
      break;
    case 'delete':
      went(await restoreNodes(deps, userId, [nodeOf(file)]));
      break;
    case 'rename':
      await renameNode(deps, userId, nodeOf(file), file.content);
      break;
    case 'move':
      went(
        await moveNodes(deps, userId, {
          ids: [nodeOf(file)],
          ...(undo.parentId
            ? { parentId: undo.parentId }
            : undo.areaId
              ? { areaId: undo.areaId }
              : {}),
        }),
      );
      break;
    case 'change': {
      const { node } = await loadNode(deps, userId, nodeOf(file), 'edit');
      if (!undo.from) throw badRequest('Die Version davor gibt es nicht mehr.');
      // Someone wrote on after the agent: their work is not thrown away with its.
      if (node.currentVersionId !== undo.to)
        throw badRequest(
          `„${node.name}“ wurde danach geändert. Frühere Versionen stehen in den Details der Datei.`,
        );
      await restoreVersion(deps, userId, undo.from);
      break;
    }
    case 'deck': {
      if (!file.deckId) throw badRequest(`„${file.name}“ ist nicht mehr da.`);
      await requireDeckAccess(deps, viewer, file.deckId, 'own');
      await trashDeck(deps, file.deckId, userId);
      break;
    }
    case 'deck-change':
      // Presentations are plain files now: what the AI changed on their slides stays.
      throw badRequest('Hier ist nichts mehr zurückzunehmen.');
  }
}

/**
 * „Zurücknehmen“: what the agent did is undone, by its person. For a thing from before, that
 * still waits on the desk: puts it aside („Verwerfen“), or back onto the desk.
 */
export async function setCloudAgentFileAside(
  deps: AppDeps,
  viewer: Viewer,
  agentId: string,
  fileId: string,
  aside: boolean,
): Promise<CloudAgentFile> {
  const agent = await ownAgent(deps, viewer.author.id, agentId);
  const file = await deskFile(deps, agent, fileId);
  if (file.undo !== null) {
    if (!aside || file.status !== 'taken') throw badRequest('Das ist schon zurückgenommen.');
    await takeBack(deps, viewer, file);
  } else if (file.status === 'taken') throw badRequest(TAKEN);
  const [row] = await deps.db
    .update(cloudAgentFiles)
    .set({ status: aside ? 'discarded' : 'open', updatedAt: deps.clock.now() })
    .where(eq(cloudAgentFiles.id, file.id))
    .returning();
  const [dto] = await fileDtos(deps, agent, row ? [row] : []);
  if (!dto) throw new Error('Cloud agent file update returned nothing');
  return dto;
}
