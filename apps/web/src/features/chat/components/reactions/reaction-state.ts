import type { AccountAuthor, ChatReaction } from '@slider/shared';
import { t } from '@/lib/i18n';

/** The emoji at hand without the picker – the user's choice (2026-12-24). */
export const QUICK_REACTIONS = [
  { emoji: '👍', label: t('Daumen hoch') },
  { emoji: '❤️', label: t('Herz') },
  { emoji: '😂', label: t('Lachen') },
  { emoji: '🚀', label: t('Rakete') },
  { emoji: '✅', label: t('Haken') },
  { emoji: '❌', label: t('Kreuz') },
] as const;

/** Those of them beside a message under the pointer (the user, 2026-12-26). */
export const REACTIONS_BESIDE = QUICK_REACTIONS.filter(({ emoji }) =>
  ['👍', '😂', '🚀'].includes(emoji),
);

export interface ReactionState {
  /** One's own, any number of them. */
  mine: ReadonlySet<string>;
  canReact: boolean;
  toggle: (emoji: string) => void;
  /** Each emoji once, the first used first, with who chose it. */
  groups: { emoji: string; authors: AccountAuthor[] }[];
}

/**
 * Reactions as the chips and menus take them – a message's (`MessageList`): the same emoji again
 * takes one's own back (`on: false`), another one comes beside it (the user, 2026-12-26).
 */
export function reactionState(
  reactions: readonly ChatReaction[],
  myId: string,
  canReact: boolean,
  send: (emoji: string, on: boolean) => void,
): ReactionState {
  const mine = new Set(
    reactions.filter((each) => each.author.id === myId).map((each) => each.kind),
  );
  const groups = new Map<string, AccountAuthor[]>();
  for (const { kind, author } of reactions) groups.set(kind, [...(groups.get(kind) ?? []), author]);
  return {
    mine,
    canReact,
    toggle: (picked) => send(picked, !mine.has(picked)),
    groups: [...groups].map(([emoji, authors]) => ({ emoji, authors })),
  };
}
