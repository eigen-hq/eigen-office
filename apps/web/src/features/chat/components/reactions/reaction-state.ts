import type { AccountAuthor, ChatReaction } from '@slider/shared';

/** The emoji at hand without the picker – the user's choice (2026-12-24). */
export const QUICK_REACTIONS = [
  { emoji: '👍', label: 'Daumen hoch' },
  { emoji: '❤️', label: 'Herz' },
  { emoji: '😂', label: 'Lachen' },
  { emoji: '🚀', label: 'Rakete' },
  { emoji: '✅', label: 'Haken' },
  { emoji: '❌', label: 'Kreuz' },
] as const;

/** Those of them beside a message under the pointer (the user, 2026-12-26). */
export const REACTIONS_BESIDE = QUICK_REACTIONS.filter(({ emoji }) =>
  ['👍', '😂', '🚀'].includes(emoji),
);

export interface ReactionState {
  mine: string | null;
  canReact: boolean;
  toggle: (emoji: string) => void;
  /** Each emoji once, the first used first, with who chose it. */
  groups: { emoji: string; authors: AccountAuthor[] }[];
}

/**
 * Reactions as the chips and menus take them – a message's (`MessageList`): the same emoji again
 * takes one's own back (`send(null)`), another one replaces it.
 */
export function reactionState(
  reactions: readonly ChatReaction[],
  myId: string,
  canReact: boolean,
  send: (emoji: string | null) => void,
): ReactionState {
  const mine = reactions.find((reaction) => reaction.author.id === myId)?.kind ?? null;
  const groups = new Map<string, AccountAuthor[]>();
  for (const { kind, author } of reactions) groups.set(kind, [...(groups.get(kind) ?? []), author]);
  return {
    mine,
    canReact,
    toggle: (picked) => send(mine === picked ? null : picked),
    groups: [...groups].map(([emoji, authors]) => ({ emoji, authors })),
  };
}
