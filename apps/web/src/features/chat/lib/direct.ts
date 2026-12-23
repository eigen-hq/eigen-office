import type { ChatAgent, ChatChannel, ChatHome } from '@slider/shared';

export const byLatest = <T extends { updatedAt: string }>(list: readonly T[]) =>
  [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** People and groups one writes with, the latest first. */
const directOf = (home: ChatHome | undefined): ChatChannel[] =>
  byLatest([...(home?.groups ?? []), ...(home?.direct ?? [])]);

/** Every conversation outside the areas – people, groups and agents – the latest first. */
export const chatsOf = (home: ChatHome | undefined): (ChatChannel | ChatAgent)[] =>
  byLatest<ChatChannel | ChatAgent>([...directOf(home), ...(home?.agents ?? [])]);
