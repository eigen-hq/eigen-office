import type { AccountAuthor, SenderReaction } from '@slider/shared';

/** The emoji at hand without the picker – those of WhatsApp and Teams. */
export const QUICK_REACTIONS = [
  { emoji: '👍', label: 'Daumen hoch' },
  { emoji: '❤️', label: 'Herz' },
  { emoji: '😂', label: 'Lachen' },
  { emoji: '😮', label: 'Staunen' },
  { emoji: '😢', label: 'Traurig' },
  { emoji: '🙏', label: 'Danke' },
] as const;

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
  reactions: readonly SenderReaction[],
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
