import { COMMENT_REACTIONS, type CommentReaction, type CommentReactionKind } from '@slider/shared';
import { ReactionGlyph } from './ReactionGlyph';
import { REACTION_LABELS } from './reaction-labels';
import { type MenuAction } from '@/components/action-menu';

export interface ReactionState {
  mine: CommentReactionKind | null;
  canReact: boolean;
  toggle: (kind: CommentReactionKind) => void;
  byKind: (kind: CommentReactionKind) => CommentReaction['author'][];
}

/**
 * Reactions as the chips and menus take them – a slide's comment and a document's (Writer) alike:
 * the same kind again takes one's own back (`send(null)`), another one replaces it.
 */
export function reactionState(
  reactions: readonly CommentReaction[],
  myId: string,
  canReact: boolean,
  send: (kind: CommentReactionKind | null) => void,
): ReactionState {
  const mine = reactions.find((reaction) => reaction.author.id === myId)?.kind ?? null;
  return {
    mine,
    canReact,
    toggle: (picked) => send(mine === picked ? null : picked),
    byKind: (kind) =>
      reactions.filter((reaction) => reaction.kind === kind).map((reaction) => reaction.author),
  };
}

/** The reactions as entries of the comment's ⋯ / context menu. */
export function reactionMenuActions({ mine, canReact, toggle }: ReactionState): MenuAction[] {
  if (!canReact) return [];
  return COMMENT_REACTIONS.map((kind) => ({
    label: mine === kind ? `${REACTION_LABELS[kind]} zurücknehmen` : REACTION_LABELS[kind],
    icon: <ReactionGlyph kind={kind} active={mine === kind} size={18} className="text-fg-subtle" />,
    onSelect: () => toggle(kind),
  }));
}
