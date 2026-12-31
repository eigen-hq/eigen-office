import { z } from 'zod';
import type { ChatAnswerState } from './cloud-chat';
import type { Author } from './model';
import { attachmentIdsSchema, madeIdSchema } from './attachments';
import { MAX_MESSAGE_LENGTH, type ChatMessage } from './chat';

/*
 * „Agenten“ in Cloud: named, with a picture, „Anweisungen“, a memory („Gedächtnis“) and chats, kept
 * on the server – their owner's alone until shared with an area or the workspace; then everyone
 * there sees who else is there and writes along. One stands for a place (a person, an area, the
 * workspace, a conversation) or is made for one thing, and is given to-dos and conversations. They
 * do nothing yet: what is written to one is kept, nothing answers. What agents did before stays to
 * be seen – their answers, and what they made on their desk („Schreibtisch“).
 */

export const cloudAgentInputSchema = z.object({
  /** The message's, the app's own: sent again after a lost answer, it stands there once. */
  id: z.uuid().optional(),
  /** May stay empty where files are put on it. */
  text: z.string().trim().max(MAX_MESSAGE_LENGTH, 'Die Nachricht ist zu lang.'),
  /** Files put on it (`@slider/shared` attachments). */
  attachments: attachmentIdsSchema,
  /** Which of the agent's chats; left out: its first. */
  chatId: z.string().min(1).max(100).optional(),
  /** „Antworten“: a message of that chat, quoted above it. */
  replyTo: z.string().min(1).max(100).optional(),
});
/** One of an agent's chats (left out: its first) – to say one is typing there. */
export const cloudAgentChatRefSchema = z.object({ chatId: z.string().min(1).max(100).optional() });
/**
 * `PATCH /cloud/agents/:id`: where it stands (`areaId`: in an area, or in none) and who sees it
 * – its owner alone, or (`shared`) everyone who sees that area, in none the workspace.
 */
export const cloudAgentShareSchema = z.object({
  shared: z.boolean(),
  areaId: z.string().min(1).max(100).nullable().optional(),
});
/** What something given to an agent is called: how it begins. */
export function agentOrderTitle(text: string): string {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}
/** An agent's name: what its chat is about, as a heading. */
export const CLOUD_AGENT_TITLE_MAX = 60;
/** A file of an agent's memory („Gedächtnis“), on its page: everyone who works with it sees it. */
export interface CloudAgentMemory {
  /** Under `/memories`, e.g. `/memories/team.md`. */
  path: string;
  content: string;
  /** Who changed it last; `null`: gone. */
  updatedBy: string | null;
  updatedAt: string;
}

/** Characters of one file of an agent's memory. */
export const MAX_CLOUD_AGENT_MEMORY_FILE = 20_000;

/** A person changes a file of an agent's memory; an empty text deletes it. */
export const cloudAgentMemorySchema = z.object({
  path: z.string().trim().min(1).max(200),
  content: z.string().max(MAX_CLOUD_AGENT_MEMORY_FILE),
});

/** The most an agent's „Anweisungen“ may say. */
export const MAX_CLOUD_AGENT_INSTRUCTIONS = 8000;
export const cloudAgentInstructionsSchema = z.object({
  instructions: z.string().trim().max(MAX_CLOUD_AGENT_INSTRUCTIONS),
});

/** `PATCH /cloud/agents/:id/title`: its owner names it. */
export const cloudAgentTitleSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Gib dem Agenten einen Namen.')
    .max(CLOUD_AGENT_TITLE_MAX, `Höchstens ${CLOUD_AGENT_TITLE_MAX} Zeichen.`),
});
/** `POST /workspaces/:id/cloud/agents/named`: `id` the app's own – made again, it is there once. */
export const cloudAgentNamedSchema = cloudAgentTitleSchema.extend({ id: madeIdSchema.optional() });
/**
 * `POST /workspaces/:id/cloud/agents`: the order, the area the new agent stands in and whether it
 * is given to that area's people (in none the workspace's) – an order written in an area or the
 * workspace is theirs from the start, one under „Agenten“ › „Meine“ its owner's alone.
 */
export const cloudAgentOrderSchema = cloudAgentInputSchema
  .pick({ text: true, attachments: true })
  .extend({
    /** The new agent's and its first message's, as {@link cloudAgentInputSchema}'s. */
    id: madeIdSchema.optional(),
    messageId: z.uuid().optional(),
    areaId: z.string().min(1).max(100).nullable().optional(),
    shared: z.boolean().optional(),
  });

/** `POST /cloud/agents/:id/orders`: something to do, in a chat of its own with that agent. */
export const cloudAgentNewOrderSchema = cloudAgentInputSchema
  .pick({ text: true, attachments: true })
  .extend({
    /** The new chat's and its first message's, as {@link cloudAgentInputSchema}'s. */
    id: madeIdSchema.optional(),
    messageId: z.uuid().optional(),
  });
/** `POST /workspaces/:id/cloud/agents/standing`: an area's agent (the workspace's: its root area's). */
export const cloudAgentStandingSchema = z.object({ areaId: z.string().min(1).max(100) });
/** The agent with the order's chat (`chatId`) and its messages. */
export interface CloudAgentOrdered {
  agent: CloudAgentDetail;
  chatId: string;
}

/** When an order repeated by itself, as kept in the database from before. */
export interface CloudAgentRepeatRule {
  every: 'day' | 'weekdays' | 'week';
  /** `HH:MM`, 24 hours. */
  at: string;
  /** Of `week`: the day, `0` Sunday to `6` Saturday. */
  day?: number;
  /** An IANA time zone („Europe/Berlin“). */
  zone: string;
}
/** What an agent asked to be confirmed, as kept in the database from before. */
export type CloudAgentAskState = 'open' | 'done' | 'cancelled' | 'failed';
/** What an agent watched, as kept in the database from before. */
export interface CloudAgentWatch {
  id: string;
  on: 'area' | 'folder' | 'file' | 'people';
  targetId: string;
  name: string;
  text: string;
  quiet?: number;
  until?: string;
  since?: string;
}

/**
 * What lies on the desk: a new file or another version of one that is there, a new folder, a
 * file or folder to be moved, renamed or deleted, a new presentation, or the agent's changed
 * copy of one (`deck-change`).
 */
export type CloudAgentFileKind =
  'new' | 'change' | 'folder' | 'move' | 'rename' | 'delete' | 'deck' | 'deck-change';
/**
 * `taken`: done – an agent does what it does at once, in the files and presentations
 * themselves. `discarded`: taken back by its person. `open`: from before that, when things
 * waited on the desk to be taken over.
 */
export type CloudAgentFileStatus = 'open' | 'taken' | 'discarded';
/**
 * What it takes to take a thing back: the version a changed file had before and the one the
 * agent made, where a moved thing lay, the changes Slider's AI made to a presentation's slides.
 * A new name's old one is the row's `content`; a new thing and a deleted one need nothing.
 */
export interface CloudAgentUndo {
  from?: string | null;
  to?: string | null;
  parentId?: string | null;
  areaId?: string | null;
  proposals?: string[];
}

export interface CloudAgentFile {
  id: string;
  name: string;
  kind: CloudAgentFileKind;
  status: CloudAgentFileStatus;
  /** Where it goes when taken over, in words („Mein Bereich“, „Vertrieb › Angebote“). */
  where: string;
  /** What it is called now – of what is to be renamed, and of a changed presentation. */
  from: string | null;
  /** The file or folder it is about (gone meanwhile: `null`), or what it became. */
  nodeId: string | null;
  /** The presentation to look at: the new one, or the agent's copy. */
  deckId: string | null;
  /** Its person can take it back („Zurücknehmen“): done by the agent, and there is a way back. */
  undoable: boolean;
  /**
   * Its picture: that presentation's first slide (for the agent's person), or the small picture
   * of the file it is about, once drawn – a link whoever may see the file can load. `null`: none.
   */
  thumbnailUrl: string | null;
  updatedAt: string;
}

/**
 * A message in an agent's chat: a chat message (its chat is a conversation, kind `agent`) –
 * shown by the same list, reacted to, answered, changed as any – and what only an agent's has.
 */
export interface CloudAgentMessage extends ChatMessage {
  role: 'user' | 'assistant';
  /** The agent's: how its answer ended; `null` for a person's. */
  state: ChatAnswerState | null;
  error: string | null;
}

/** One chat of an agent: everyone the agent is shared with sees all of them. */
export interface CloudAgentChat {
  /** The first chat has the agent's id. */
  id: string;
  title: string;
  startedBy: Author;
  /** How far the viewer had read it when asked: the „Neu“ line stands after it. */
  readSeq: number;
  messages: CloudAgentMessage[];
  /** Who else is writing a message here right now. */
  typing: Author[];
}

/**
 * An order („Auftrag“) is a chat of its own with an agent that is there already – not a new agent.
 * Where it came from; `null`: a person wrote it.
 */
export type CloudAgentOrderFrom =
  { kind: 'todo'; todoId: string; number: number } | { kind: 'call' } | { kind: 'app' };
/** `open`: given, not answered; the others as its last answer ended. */
export type CloudAgentOrderState = 'open' | ChatAnswerState;
export interface CloudAgentOrder {
  /** Its chat (`CloudAgentChat.id`), never the agent's first. */
  id: string;
  title: string;
  from: CloudAgentOrderFrom | null;
  state: CloudAgentOrderState;
  /** How its last answer begins. */
  said: string | null;
  updatedAt: string;
}
/** Orders an agent's summary carries, the latest first. */
export const MAX_CLOUD_AGENT_ORDERS = 50;

/**
 * The agents that stand for a place – few, and they stay: one's own, an area's, the workspace's, a
 * group's or a direct conversation's.
 * An order goes to one of them; what it learnt there it knows for the next.
 */
export type CloudAgentStanding = 'own' | 'area' | 'workspace' | 'conversation';

/** What a conversation's own agent is called: a group's as the group, a direct one's by whom with. */
export const conversationAgentName = (conversation: { kind: 'group' | 'direct'; name: string }) =>
  conversation.kind === 'direct' ? `Agent mit ${conversation.name}` : conversation.name;

/** People named on who can use an agent; the others are counted. */
export const MAX_AGENT_PEOPLE = 5;

export interface CloudAgentSummary {
  id: string;
  /** The start of its order. */
  title: string;
  /** The beginning of what it said last, in plain words – `null` while it has said nothing. */
  summary: string | null;
  /** Whose it is. */
  owner: Author;
  /**
   * Others read along and give it work – its conversation's or its area's people, with neither the
   * workspace; otherwise its owner only.
   */
  shared: boolean;
  /** The area it stands in; `null`: none. */
  areaId: string | null;
  /** The group or direct conversation whose own it is, as the caller reads its name. */
  conversation: { id: string; kind: 'group' | 'direct'; name: string } | null;
  /**
   * Who else can use it: the first {@link MAX_AGENT_PEOPLE} by name and how many there are –
   * without the caller. None: the caller alone.
   */
  others: { people: Author[]; count: number };
  /** The caller's own: only they share it and take its files over. */
  mine: boolean;
  /** The caller may write to it and open chats in it: members and admins who see it. */
  canWrite: boolean;
  /** The caller may delete it: their own, or they are an admin of the workspace. */
  canDelete: boolean;
  /** Its last answer (the one `summary` shows) failed or was stopped; `null`: done, or none yet. */
  ended?: 'failed' | 'stopped' | null;
  /** Things lying on its desk, not yet taken over. */
  openFiles: number;
  /** Files in its memory („Gedächtnis“) – shared, it starts without them (asked first). */
  memoryFiles: number;
  /** The first of them, as put there – what the agent made or changed, to see at a glance. */
  desk: Pick<CloudAgentFile, 'id' | 'name' | 'kind' | 'nodeId' | 'thumbnailUrl'>[];
  /** It stands for a place; `null`: one made for one thing. */
  standing: CloudAgentStanding | null;
  /** A person gave it its name – a standing one without is called as its place. */
  named: boolean;
  /** What it was given beside its first chat, the latest first. */
  orders: CloudAgentOrder[];
  createdAt: string;
  updatedAt: string;
}

export interface CloudAgentDetail extends CloudAgentSummary {
  /** How its owner wants it to work („Anweisungen“). */
  instructions: string;
  /** What it keeps across its chats („Gedächtnis“) – one for everyone who works with it. */
  memories: CloudAgentMemory[];
  /**
   * Its chats, the first first – with the messages of the first and of the one asked for
   * (`?chat=`); the others' are left out, there may be many.
   */
  chats: CloudAgentChat[];
  /** Who else has the agent open right now. */
  here: Author[];
  files: CloudAgentFile[];
}

/** A desk file's text – and, for a change, the original's as it is now. */
export interface CloudAgentFileContent {
  name: string;
  content: string;
  original: string | null;
}
