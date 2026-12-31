import { z } from 'zod';
import type { AccountAuthor, Author } from './model';
import type { CloudAreaColor } from './cloud';
import { MAX_MAIL_UPLOADS, mailUploadSchema, writtenMailHtml, type ChatMessageMail } from './mail';
import type { CallBrief } from './calls';
import { markupPlain } from './markup';
import { attachmentIdsSchema, madeIdSchema, type Attachment } from './attachments';

/*
 * The workspace's messages. People write to each other – in the channel every area
 * has, in further channels opened inside an area, in groups of a few and person to person – and
 * the agents one sees are conversations of their own (their chat, written to from here).
 * An area's channels are seen by whoever sees the area; a group or a direct conversation by its
 * people only.
 */

/**
 * `area`: the one every area has (named as the area is); `channel`: one more inside an area;
 * `group`: a few people, no area; `direct`: two people; `agent`: a chat with an agent (seen by
 * who sees the agent – its first chat has the agent's id, further ones are opened beside it).
 */
export const CHAT_CHANNEL_KINDS = ['area', 'channel', 'group', 'direct', 'agent'] as const;
export type ChatChannelKind = (typeof CHAT_CHANNEL_KINDS)[number];

export const MAX_MESSAGE_LENGTH = 8000;
export const MAX_CHAT_NAME = 60;
export const MAX_CHAT_TOPIC = 240;
/** People of one group, the caller included. */
export const MAX_CHAT_GROUP = 50;
/** Messages one page of a conversation brings. */
export const CHAT_PAGE = 60;

/** A channel's name as typed: lower case, words joined by „-“ („messe-2027“). */
export function channelName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_CHAT_NAME);
}

/** A conversation in the side bar. */
export interface ChatChannel {
  id: string;
  kind: ChatChannelKind;
  /** The area's (`area`, `channel`); `null` for groups and direct ones. */
  areaId: string | null;
  /** As shown: the area's name, the channel's, the group's – or the other person's. */
  name: string;
  topic: string;
  /** The other person (`direct`). */
  person: AccountAuthor | null;
  /** The people of a group or direct conversation, the caller included; empty for areas. */
  members: AccountAuthor[];
  /** Messages the caller has not read. */
  unread: number;
  /** Someone wrote the caller's name in one of those. */
  mentioned: boolean;
  /** The caller may write here (the workspace's viewers read along in an area's channels). */
  canWrite: boolean;
  /** The caller may rename it, change its topic, delete it (who opened it; an area's admins). */
  canManage: boolean;
  /**
   * The agents here: the conversation's own first (`own`, there once first
   * wanted), then those added („Agent hinzufügen“). Which may be added: {@link callableHere}.
   */
  agents: ChatChannelAgent[];
  /** When something was last written; the side bar's order within a section. */
  updatedAt: string;
  /**
   * Someone wrote here at least once: a direct chat counts as one only then – before, its person
   * stands among those without a chat (the user, 2026-12-21). Absent: as written.
   */
  written?: boolean;
  /**
   * The last message still there, under its name in „Team“ (the user, 2026-12-23) – groups and
   * direct ones only; `null`: none.
   */
  last?: ChatLastMessage | null;
  /** When the caller pinned it („Anpinnen“): it stands above the rest, the latest pinned first. */
  pinnedAt?: string | null;
  /** The caller muted it („Stummschalten“): no count on the app's icon, no notification. */
  muted?: boolean;
}

/** A conversation's last message as its row shows it: who, and the start of its words. */
export interface ChatLastMessage {
  id: string;
  /** The person who wrote it; `null`: an agent, the AI, or one who is gone. */
  userId: string | null;
  /** Theirs or the agent's name; `null` when the person is gone. */
  name: string | null;
  text: string;
}

/** A message in one short line: its words without marks, else the files on it. */
export function messageLine(message: {
  text: string;
  attachments?: readonly { name: string }[] | undefined;
  mail?: { subject: string } | null | undefined;
}): string {
  const files = message.attachments ?? [];
  const words =
    [message.mail?.subject, markupPlain(message.text)].filter(Boolean).join(': ') ||
    (files.length > 0
      ? `${files.length === 1 ? 'Datei' : 'Dateien'}: ${files.map((file) => file.name).join(', ')}`
      : '');
  const line = words.replace(/\s+/g, ' ').trim();
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/** A group's name: its own, else the first names of its other people. */
export const groupName = (name: string, others: readonly { name: string }[]) =>
  name || others.map((each) => each.name.split(' ')[0]).join(', ') || 'Gruppe';

export interface ChatChannelAgent {
  id: string;
  title: string;
  /** Its owner. */
  userId: string;
  shared: boolean;
  /** The area it stands in; `null`: none. */
  areaId: string | null;
  /** The group or direct conversation whose own it is; `null`: none's. */
  conversationId: string | null;
  /**
   * The conversation's own agent, not one added: shared with everyone who sees the
   * conversation – an area's with its people, in all its channels.
   */
  own?: boolean;
}

/**
 * The title a conversation's own agent is stored with, and what new agents' names start from –
 * shown is `conversationAgentName`.
 */
export const CONVERSATION_AGENT_TAG = 'Agent';

/**
 * Whether one may add this agent here – of the agents one sees: in an
 * area's channels that area's shared ones (in the workspace's own area, the workspace's), in a
 * group or a direct conversation those of every area one is in; one's own everywhere. A group's or
 * a direct conversation's own only there: it is of its people.
 */
export const callableHere = (
  agent: {
    userId: string;
    shared: boolean;
    areaId: string | null;
    conversationId?: string | null;
  },
  here: { id?: string; kind: ChatChannelKind; areaId: string | null; root: boolean },
  me: string,
): boolean =>
  agent.conversationId
    ? agent.conversationId === here.id
    : agent.userId === me ||
      here.kind === 'group' ||
      here.kind === 'direct' ||
      (agent.shared && (agent.areaId === here.areaId || (here.root && agent.areaId === null)));

/** A new agent's name here: „Agent“, or „Agent 2“, … where that is taken. */
export function newAgentTitle(taken: Iterable<string>): string {
  const names = new Set([...taken].map((name) => name.trim().toLowerCase()));
  let title = CONVERSATION_AGENT_TAG;
  for (let n = 2; names.has(title.toLowerCase()); n++) title = `${CONVERSATION_AGENT_TAG} ${n}`;
  return title;
}

/** An area in the chats' side bar, its channels under it. */
export interface ChatArea {
  id: string;
  parentId: string | null;
  name: string;
  color: CloudAreaColor;
  root: boolean;
  /** Its own channel first, then the others by name. */
  channels: ChatChannel[];
}

/** An agent as a conversation of its own. */
export interface ChatAgent {
  id: string;
  title: string;
  owner: Author;
  /** Where it belongs, as `CloudAgentSummary`'s: its area, and whether it is given to others. */
  areaId: string | null;
  shared: boolean;
  /** Answers the caller has not read. */
  unread: number;
  updatedAt: string;
  /** When the caller pinned it, as a conversation's `pinnedAt`. */
  pinnedAt?: string | null;
  /** The caller may delete it (its owner, an admin) – as `CloudAgentSummary.canDelete`. */
  canDelete?: boolean;
}

/** Everything the side bar shows. */
export interface ChatHome {
  areas: ChatArea[];
  groups: ChatChannel[];
  direct: ChatChannel[];
  agents: ChatAgent[];
  /** Everyone of the workspace, to start a conversation or a group with. */
  people: AccountAuthor[];
  /** By person without one: the id a direct conversation with them gets – known before there is one. */
  directIds?: Record<string, string>;
}

/**
 * What counts on the app's icon: what was written to one in a group or directly, a channel
 * where one was named, an agent's answers – as Slack does, not every channel's chatter. A muted
 * conversation („Stummschalten“) counts only where one was named. On top what waits in „Post“
 * (`mails`) and „Aufgaben“ (`todos`), as the side bar counts it (the user, 2026-12-27) – not
 * one's own drafts, they would never let it go.
 */
export function badgeCount(home: ChatHome, mails: number, todos: number): number {
  const channels = home.areas.flatMap((area) => area.channels);
  return (
    [...home.groups, ...home.direct].reduce(
      (sum, each) => sum + (each.muted ? Number(each.mentioned) : each.unread),
      0,
    ) +
    channels.filter((each) => each.mentioned).length +
    home.agents.reduce((sum, each) => sum + each.unread, 0) +
    mails +
    todos
  );
}

/** Someone's emoji on a message. */
export interface ChatReaction {
  /** The emoji itself ({@link isEmoji}), or one of the workspace's own as `:name:`. */
  kind: string;
  author: AccountAuthor;
}

export interface ChatMessage {
  id: string;
  seq: number;
  /** A person; `null` when an agent wrote it or the person is gone. */
  author: AccountAuthor | null;
  /** The agent that wrote it. */
  agent: { id: string; title: string } | null;
  /** The workspace's AI wrote it, asked in the conversation (⌘↵): shown under its name. */
  ai?: boolean;
  /** An AI or a mail wrote it, whoever's name it carries: its addresses stay plain links. */
  plainLinks?: boolean;
  /** It came as a mail (a colleague's, to a mailbox here): its subject. */
  mail?: ChatMessageMail | null;
  text: string;
  /** Files put on it, under its words. */
  attachments?: Attachment[];
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  /** A call in the conversation, over: shown as one entry that opens its page. */
  call?: CallBrief | null;
  /** Emoji people put under it, one each, the oldest first. */
  reactions?: ChatReaction[];
  /** „Antworten“: the message it answers, quoted above it. */
  replyTo?: ChatReplyQuote | null;
  /** Passed on from another conversation („Weiterleiten“): said above its words. */
  forwarded?: boolean;
  /** „Anpinnen“: stands above the conversation for everyone in it – since when, by whom. */
  pinned?: ChatMessagePin;
  /** „Im Thread antworten“: the message whose thread it stands in – beside the list, not in it. */
  threadId?: string;
  /** Its own thread: how many answered there, the latest when, who. */
  thread?: ChatThreadSummary;
}

export interface ChatThreadSummary {
  count: number;
  lastAt: string;
  /** Who answered, the first first. */
  people: AccountAuthor[];
}

interface ChatMessagePin {
  at: string;
  /** Who pinned it; `null` when the person is gone. */
  by: string | null;
}

/** A message found by the side bar's search, in any conversation one sees (newest first). */
export interface ChatMessageHit {
  channelId: string;
  messageId: string;
  /** Who wrote it; `null` when the person is gone. */
  name: string | null;
  /** The words around the match. */
  text: string;
  createdAt: string;
  /** It stands in this message's thread. */
  threadId?: string;
}

/** The message another answers, as quoted above it: who, and the start of its words. */
export interface ChatReplyQuote {
  id: string;
  /** A person's or an agent's name; `null` when the person is gone. */
  name: string | null;
  /** Its words, cut short; empty when only files were on it. */
  text: string;
  /** Deleted since: „Nachricht gelöscht“ instead. */
  deleted: boolean;
}

export interface ChatMessagePage {
  channel: ChatChannel;
  messages: ChatMessage[];
  /** Older ones are there: ask with `before` = the first's seq. */
  more: boolean;
  /** What the caller had read before opening it – the „Neu“ line stands after it. */
  readSeq: number;
  /** Up to where the others here have read, by their id: „Gelesen“ under one's last message. */
  reads: Record<string, number>;
  /** The pinned ones, the latest pinned first – with the latest page alone, however old they are. */
  pins: ChatMessage[];
  /** The conversation's last message, one in a thread too: having it open reads up to there. */
  lastSeq: number;
  /**
   * Messages with answers in their thread the caller has not read, the latest first – with the
   * latest page alone: the message itself may stand far up.
   */
  newThreads: ChatMessage[];
}

/** A message's thread: it, and what was answered there (the latest `MAX_CHAT_THREAD`). */
export interface ChatThread {
  channelId: string;
  root: ChatMessage;
  messages: ChatMessage[];
}
export const MAX_CHAT_THREAD = 500;

/** What the live stream of a workspace's chats says. */
export type ChatEvent =
  | { type: 'message'; channelId: string; message: ChatMessage }
  | { type: 'changed'; channelId: string; message: ChatMessage }
  | { type: 'typing'; channelId: string; author: AccountAuthor }
  /** Someone read a conversation up to `seq`: „Gelesen“ under what one wrote. */
  | { type: 'read'; channelId: string; userId: string; seq: number }
  | { type: 'channels' }
  /**
   * One of the workspace's own emoji came, went (`deleted`: its name) with its reactions, or has
   * another name (`renamed`), its reactions with it.
   */
  | { type: 'emoji'; deleted?: string; renamed?: { from: string; to: string } }
  | { type: 'agent'; agentId: string }
  /** Mail conversations changed (a mail came, one was read): the list is fetched anew. */
  | { type: 'mail'; threadId: string | null }
  /** To-dos one sees changed (one's own, an area's): the lists are fetched anew. */
  | { type: 'todos' }
  /** Calendars or events one sees changed: the calendar is fetched anew. */
  | { type: 'calendar' }
  /** One's planned messages of a conversation changed (planned, sent, refused): fetched anew. */
  | { type: 'scheduled'; channelId: string };

/**
 * The chats' start („Neuigkeiten“): a conversation with something unread – an area's channel, a
 * group, a direct one, an agent's answers, a mail conversation – with its latest unread line.
 */
export interface ChatUnreadItem {
  kind: 'channel' | 'agent' | 'mail';
  id: string;
  /** Where a channel opens (`kind` channel). */
  channelKind: ChatChannelKind | null;
  areaId: string | null;
  name: string;
  unread: number;
  /** Someone wrote the caller's name in one of those. */
  mentioned: boolean;
  /** The latest unread line: who wrote it (a person's or agent's name; none for a mail's sender
   * line), its words, when. */
  last: { who: string | null; text: string; at: string } | null;
}

export interface ChatUnread {
  items: ChatUnreadItem[];
}

export const chatEditSchema = z.object({
  text: z.string().trim().min(1, 'Schreib etwas.').max(MAX_MESSAGE_LENGTH),
});

/** A message: words, files put on it (`attachments`) – or both; one of them at least. */
export const chatPostSchema = chatEditSchema.extend({
  text: z.string().trim().max(MAX_MESSAGE_LENGTH),
  attachments: attachmentIdsSchema,
  /** „Antworten“: a message of the same conversation. */
  replyTo: z.string().min(1).optional(),
  /** „Im Thread antworten“: the message of the same conversation whose thread it goes to. */
  threadId: z.string().min(1).optional(),
});

/**
 * Sent from the app: under an id of the sender's making, so one sent again – the answer to the
 * first try never came – stands there once.
 */
export const chatSendSchema = chatPostSchema.extend({ id: z.uuid().optional() });

/**
 * „Weiterleiten“ a message one sees into another conversation: its words as they read (an
 * agent's without its marks), its files go along by themselves.
 */
export const chatForwardSchema = z.object({
  /** The new message's, as {@link chatSendSchema}'s. */
  id: z.uuid().optional(),
  channelId: z.string().min(1),
  text: z.string().trim().max(MAX_MESSAGE_LENGTH),
});

/** „Als Aufgabe festlegen“: the to-do's id, the app's own – sent again, it is there once. */
export const chatTodoSchema = z.object({ id: z.uuid() });

/** Longest ahead a message is planned („Später senden“): a year. */
export const MAX_SCHEDULE_DAYS = 365;

/**
 * A message planned to go later („Später senden“, a right click on „Senden“) – seen by who planned
 * it alone, above their field, until it goes. Then it is posted as if sent that moment: every
 * check again, agents named in it start.
 */
export interface ChatScheduled {
  id: string;
  channelId: string;
  text: string;
  attachments: Attachment[];
  replyTo: string | null;
  sendAt: string;
  /** `failed`: refused when due – `error` says why; kept until sent again or deleted. */
  state: 'waiting' | 'sending' | 'failed';
  error: string | null;
  /** Planned by one's agent: it goes in the agent's name. */
  agent: { id: string; title: string } | null;
}

/** „Später senden“: a message as `chatSendSchema`, and when it goes. */
export const chatScheduleSchema = chatSendSchema.extend({
  sendAt: z.iso.datetime({ offset: true }),
});

export const chatCreateGroupSchema = z.object({
  /** The app's own: made again after a lost answer, it is there once. */
  id: madeIdSchema.optional(),
  name: z.string().trim().max(MAX_CHAT_NAME).default(''),
  userIds: z.array(z.string().min(1)).min(1, 'Wähle mindestens eine Person.').max(MAX_CHAT_GROUP),
});
export type ChatCreateGroup = z.input<typeof chatCreateGroupSchema>;

export const chatCreateDirectSchema = z.object({ userId: z.string().min(1) });

export const chatUpdateChannelSchema = z.object({
  name: z.string().max(MAX_CHAT_NAME).optional(),
  topic: z.string().trim().max(MAX_CHAT_TOPIC).optional(),
});
export type ChatUpdateChannel = z.input<typeof chatUpdateChannelSchema>;

/** „Agent hinzufügen“: one of the agents one may call here, or (none named) a new one. */
export const chatAddAgentSchema = z.object({ agentId: z.string().min(1).max(100).optional() });

export const chatReadSchema = z.object({ seq: z.number().int().min(0) });

/**
 * „Anpinnen“ / „Lösen“ a chat or a mail for oneself: a conversation (`channel`), an agent, a mail
 * conversation (`mail`). Pinned ones stand at the top of their list, the latest pinned first.
 */
/** `mail-message`: one mail of a conversation, pinned alone (a row per mail in Post). */
const CHAT_PIN_KINDS = ['channel', 'agent', 'mail', 'mail-message'] as const;
export type ChatPinKind = (typeof CHAT_PIN_KINDS)[number];
export const chatPinSchema = z.object({
  kind: z.enum(CHAT_PIN_KINDS),
  id: z.string().min(1).max(100),
  pinned: z.boolean(),
});
export type ChatPin = z.infer<typeof chatPinSchema>;

/** A browser's Web Push subscription (`PushSubscription.toJSON()`), to tell while no tab is open. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2000).startsWith('https://'),
  keys: z.object({ p256dh: z.string().min(80).max(200), auth: z.string().min(16).max(100) }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/** „Stummschalten“ / „Laut schalten“ a conversation, for the caller alone. */
export const chatMuteSchema = z.object({ muted: z.boolean() });

/**
 * A single emoji and nothing else. By Unicode's properties, not by a list: a browser may know
 * newer emoji than the server.
 */
export function isEmoji(text: string): boolean {
  return (
    text.length <= 32 &&
    /^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u.test(text) &&
    // Digits, joiners and skin tones alone are parts of one, no emoji.
    /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(text) &&
    [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)].length === 1
  );
}

/** How many emoji a text is made of and nothing else; 0 with anything else in it. */
export function emojiCount(text: string): number {
  // Longer is no greeting of a few emoji; not worth taking apart.
  if (text.length === 0 || text.length > 200) return 0;
  const parts = [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)]
    .map((part) => part.segment)
    .filter((part) => part.trim() !== '');
  return parts.every(isEmoji) ? parts.length : 0;
}

/*
 * The workspace's own emoji: pictures its members add, written `:name:` – in a message's text and
 * as a reaction. Without one of that name (deleted) the words stand as written.
 */

/** One of the workspace's own emoji. */
export interface WorkspaceEmoji {
  name: string;
  /** What it was called before: messages written then still show it. None: a list kept from before there were any. */
  former?: string[];
  /** A link that runs out after hours: the list is asked again before. */
  url: string;
  /** Who added it; `null`: the account is gone. */
  by: string | null;
  /** The caller may delete it and name it anew: their own, or as admin. */
  canDelete: boolean;
}

/** `PATCH /workspaces/:id/emoji/:name`: another name. */
export const workspaceEmojiRenameSchema = z.object({ name: z.string() });

export const MAX_WORKSPACE_EMOJI = 200;
export const MAX_EMOJI_NAME = 32;
const EMOJI_NAME = '(?=[0-9-]*\\p{Ll})[\\p{Ll}0-9-]{2,32}';

/** Small letters, digits and „-“, at least one letter (`10:30:15` holds none). */
export const isEmojiName = (name: string): boolean => new RegExp(`^${EMOJI_NAME}$`, 'u').test(name);

/** What someone typed (or a file's name) as an emoji's name – maybe still too short. */
export const emojiNameOf = (typed: string): string =>
  typed
    .normalize('NFC')
    .toLocaleLowerCase('de')
    .replace(/[^\p{Ll}0-9]+/gu, '-')
    .slice(0, MAX_EMOJI_NAME)
    .replace(/^-+|-+$/g, '');

/** `:name:` in a text, the name as its group – only a known name is one of the workspace's own. */
export const ownEmojiPattern = (): RegExp => new RegExp(`:(${EMOJI_NAME}):`, 'gu');

/** The name in a reaction that is one of the workspace's own (`:name:`), else `null`. */
export function ownEmojiName(kind: string): string | null {
  const name = kind.length > 2 && kind.startsWith(':') && kind.endsWith(':') && kind.slice(1, -1);
  return name && isEmojiName(name) ? name : null;
}

/** One's reaction on a message, any emoji, put on it or taken back (`on`) – several may stand beside each other. */
const chatReactionSchema = z
  .string()
  .refine((kind) => isEmoji(kind) || ownEmojiName(kind) !== null, 'Das ist kein Emoji.');
export const chatReactSchema = z.object({ kind: chatReactionSchema, on: z.boolean() });

/** „Anpinnen“ / „Lösen“ on a message. */
export const chatPinMessageSchema = z.object({ pinned: z.boolean() });

/** The people whose name a text carries after „@“ – the first name will do. */
export function mentionsIn(text: string, people: Iterable<AccountAuthor>): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const person of people) {
    const full = person.name.trim().toLowerCase();
    const first = full.split(/\s+/)[0] ?? '';
    if ([full, first].some((name) => named(lower, name))) found.push(person.id);
  }
  return found;
}

/** „@alle“: everyone in the conversation is named – as if each one's name stood there. */
export const EVERYONE_TAG = 'alle';
export const mentionsAll = (text: string): boolean => named(text.toLowerCase(), EVERYONE_TAG);

/**
 * What may not stand right before the „@“ of a mention (a regex character class's inside, `u`
 * flag): a letter, digit, `.`, `_`, `-` or `+` – there the @ is a mail address's („info@anna.de“).
 * The web's highlighting (`MessageText`) uses the same.
 */
export const MENTION_NOT_AFTER = String.raw`\p{L}\p{N}._+-`;
const NOT_AFTER = new RegExp(`[${MENTION_NOT_AFTER}]`, 'u');

/** `@name` in `lower` (lower case), not in a mail address nor as the start of a longer word. */
function named(lower: string, name: string): boolean {
  if (!name) return false;
  const at = `@${name}`;
  let from = lower.indexOf(at);
  while (from !== -1) {
    const before = lower.charAt(from - 1);
    const after = lower.charAt(from + at.length);
    if ((!before || !NOT_AFTER.test(before)) && (!after || !/[\p{L}\p{N}]/u.test(after)))
      return true;
    from = lower.indexOf(at, from + 1);
  }
  return false;
}

// ── Drafts: what one wrote and did not send, kept for one's account on every device ─────────

/** A draft's words at most – a mail's (`MAX_MAIL_TEXT`), the longest field one writes in. */
export const MAX_DRAFT_TEXT = 100_000;
/** Drafts one person keeps in one workspace at most. */
export const MAX_DRAFTS = 300;

const draftName = z.string().max(500);
const draftId = z.string().min(1).max(200);

/**
 * Where a draft goes – the workspace aside, which its place says: a chat
 * (the key is its id), a mail's answer, an agent's chat, a new agent's order (in an area, or
 * none), a new mail (from which mailbox, to whom, its subject – its words are the draft's text).
 * Names are kept with it for „Entwürfe“: a mail or an area is not in the side bar's data.
 */
const chatDraftTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('conversation') }),
  z.object({
    kind: z.literal('mail'),
    threadId: draftId,
    name: draftName,
    /** Files put on the reply, waiting for it (`MailUpload`). */
    uploads: z.array(mailUploadSchema).max(MAX_MAIL_UPLOADS).default([]),
    /** Its subject as typed (none: the conversation's with „Re:“). */
    subject: z.string().max(500).optional(),
    /** The signature picked for it (`SignatureChoice`): `null` none; not there, the mailbox's. */
    signatureId: z.string().max(100).nullable().optional(),
    /** `false`: „Antworten“ picked – to its sender only, not to everyone on it. */
    all: z.boolean().optional(),
    /** Whom it goes to, as set by hand (none: as „Allen antworten“ picks). */
    recipients: z
      .object({
        to: z.array(z.string().max(320)).max(100),
        cc: z.array(z.string().max(320)).max(100),
        bcc: z.array(z.string().max(320)).max(100),
      })
      .optional(),
  }),
  z.object({
    kind: z.literal('agent'),
    agentId: draftId,
    chatId: draftId,
    name: draftName,
    chat: draftName.nullable(),
  }),
  z.object({
    kind: z.literal('agent-new'),
    areaId: draftId.nullable().default(null),
    area: draftName.nullable().default(null),
  }),
  z.object({
    kind: z.literal('mail-new'),
    accountId: z.string().max(200),
    to: z.string().max(5000),
    cc: z.string().max(5000).default(''),
    bcc: z.string().max(5000).default(''),
    subject: z.string().max(500),
    /** Passed on: that mail's attachments go along. */
    forward: z.object({ threadId: draftId, messageId: draftId }).nullable().default(null),
    uploads: z.array(mailUploadSchema).max(MAX_MAIL_UPLOADS).default([]),
    /** The signature picked for it (`SignatureChoice`): `null` none; not there, the mailbox's. */
    signatureId: z.string().max(100).nullable().optional(),
  }),
]);
export type ChatDraftTarget = z.input<typeof chatDraftTargetSchema>;

/** A draft's key: a conversation's id, or `mail:…`, `agent:…`, `agent-new:…`, `mail-new:…`. */
export const chatDraftKeySchema = z.string().regex(/^[\w:-]{1,300}$/);

/** A draft kept (`PUT /workspaces/:id/drafts/:key`): the newer one wins (`at`). */
export const chatDraftInputSchema = z.object({
  text: z.string().max(MAX_DRAFT_TEXT),
  /** A mail's words with fonts, colours and places (`MailSend.html`) – `text` the same plain. */
  html: writtenMailHtml.nullable().optional(),
  target: chatDraftTargetSchema,
  /** When it was written – the server never takes one from its future. */
  at: z.iso.datetime(),
});

/** One's draft as the server keeps it. */
export interface ChatDraft {
  key: string;
  text: string;
  /** A mail's words with fonts, colours and places; `null`: `text` alone. */
  html: string | null;
  target: ChatDraftTarget;
  at: string;
}

/**
 * A web address's card or chip in written text (`services/link-previews.ts`): what the page says of
 * itself (its `og:` tags, else its title), read by Slider's server. `image`: a picture of it is
 * kept ({@link linkPreviewPaths}`.image`).
 */
export interface LinkPreview {
  /** The address as written in the message. */
  url: string;
  title: string;
  description: string | null;
  /** The site's name, else its host. */
  site: string;
  /**
   * The page's picture: `wide` a banner over the card (a page's usual 1200 × 630), `small` one
   * beside its words (a logo, an avatar – square or small pictures blur stretched as a banner).
   */
  image: 'wide' | 'small' | null;
  /** The site's icon is kept ({@link linkPreviewPaths}`.icon`, a PNG); absent in older cards. */
  icon?: boolean;
}

/** Where a link's card, its picture and its site's icon are asked for (under `API_PREFIX`). */
export const linkPreviewPaths = {
  of: (workspaceId: string, url: string) =>
    `/workspaces/${workspaceId}/link-preview?url=${encodeURIComponent(url)}`,
  image: (workspaceId: string, url: string) =>
    `/workspaces/${workspaceId}/link-preview/image?url=${encodeURIComponent(url)}`,
  icon: (workspaceId: string, url: string) =>
    `/workspaces/${workspaceId}/link-preview/icon?url=${encodeURIComponent(url)}`,
};
