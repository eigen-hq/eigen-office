import type { ChatAgent, ChatChannel, ChatHome } from '@slider/shared';

export const byLatest = <T extends { updatedAt: string }>(list: readonly T[]) =>
  [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** Every conversation outside the areas – people, groups and agents – the latest first. */
export const chatsOf = (home: ChatHome | undefined): (ChatChannel | ChatAgent)[] =>
  byLatest<ChatChannel | ChatAgent>([
    ...(home?.groups ?? []),
    ...(home?.direct ?? []),
    ...(home?.agents ?? []),
  ]);
