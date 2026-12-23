import type {
  MailThreadSummary,
  ChatAgent,
  ChatChannel,
  ChatMessage,
  ChatPinKind,
} from '@slider/shared';

/**
 * „Anpinnen“ (as Cloud's folders): pinned ones first, the latest pinned on
 * top (Slack, WhatsApp, Apple Mail); the rest in the order they came.
 */
export function pinnedFirst<T extends { pinnedAt?: string | null }>(list: readonly T[]): T[] {
  const pinned = list
    .filter((each) => each.pinnedAt)
    .sort((a, b) => (b.pinnedAt ?? '').localeCompare(a.pinnedAt ?? ''));
  return pinned.length === 0 ? [...list] : [...pinned, ...list.filter((each) => !each.pinnedAt)];
}

/** What a chat is, to pin it: a conversation, an agent or a mail conversation (`isMailChat`). */
export const pinKindOf = (chat: ChatChannel | ChatAgent | MailThreadSummary): ChatPinKind =>
  'snippet' in chat ? 'mail' : 'title' in chat ? 'agent' : 'channel';

const latestFirst = (a: ChatMessage, b: ChatMessage) =>
  (b.pinned?.at ?? '').localeCompare(a.pinned?.at ?? '');

/** The pinned ones among a chat's messages (an agent's chat has them all), the latest first. */
export const pinnedOf = (messages: readonly ChatMessage[]) =>
  messages.filter((each) => each.pinned && !each.deleted).sort(latestFirst);
