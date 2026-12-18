import { COMMENT_REACTIONS, type CommentReactionKind } from '@slider/shared';
import { useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import type { ReactionState } from './reaction-state';
import { REACTION_COLORS, REACTION_LABELS } from './reaction-labels';
import { ReactionGlyph } from './ReactionGlyph';
import { Button } from '@/components/ui/button';

/**
 * Toggles one's own reaction; picking it (not taking it back) bumps `burst`, which plays the
 * glyph's animation once.
 */
function useBurstToggle(
  toggle: (kind: CommentReactionKind) => void,
  mine: CommentReactionKind | null,
) {
  const [burst, setBurst] = useState<{ kind: CommentReactionKind; count: number } | null>(null);
  const pick = (kind: CommentReactionKind) => {
    if (mine !== kind) setBurst((last) => ({ kind, count: (last?.count ?? 0) + 1 }));
    toggle(kind);
  };
  const burstOf = (kind: CommentReactionKind) => (burst?.kind === kind ? burst.count : 0);
  return { pick, burstOf };
}

/** The chips for reactions held elsewhere (`reactionState`) – a message's (`MessageList`). */
export function ReactionChipsOf({
  state: { mine, canReact, toggle, byKind },
  all = false,
  className,
}: {
  state: ReactionState;
  all?: boolean;
  className?: string;
}) {
  const { pick, burstOf } = useBurstToggle(toggle, mine);
  const kinds = COMMENT_REACTIONS.filter((kind) => (all && canReact) || byKind(kind).length > 0);
  if (kinds.length === 0) return null;

  return (
    <div role="group" aria-label="Reaktionen" className={cn('flex flex-wrap gap-1', className)}>
      {kinds.map((kind) => {
        const authors = byKind(kind);
        const label = REACTION_LABELS[kind];
        const names = authors.map((author) => author.name).join(', ');
        const picked = mine === kind;
        return (
          <Button
            key={kind}
            // shadcn's variants: picked secondary, others' outline, none yet ghost.
            variant={picked ? 'secondary' : authors.length > 0 ? 'outline' : 'ghost'}
            aria-pressed={picked}
            aria-label={`${label}${authors.length > 0 ? ` (${authors.length})` : ''}`}
            title={names ? `${label}: ${names}` : label}
            isDisabled={!canReact}
            onPress={() => pick(kind)}
            // Cards open their thread on a click anywhere else.
            onClick={(event) => event.stopPropagation()}
            style={{ '--reaction': REACTION_COLORS[kind] } as CSSProperties}
            className={cn(
              'group/reaction relative z-(--z-raised)',
              // Behaviour: a chip one can't press still names who reacted (its title on hover);
              // the glyph keeps its own size (shadcn's button would make its parts 16px).
              "disabled:pointer-events-auto disabled:opacity-100 [&_svg:not([class*='size-'])]:size-full",
              !canReact && 'cursor-default',
            )}
          >
            <ReactionGlyph
              kind={kind}
              active={picked}
              burst={burstOf(kind)}
              size={20}
              className="transition-transform duration-300 group-enabled/reaction:group-hover/reaction:-rotate-6 group-enabled/reaction:group-hover/reaction:scale-110"
            />
            {authors.length > 0 && (
              // The count pops when it changes.
              <span key={authors.length} className="tabular-nums motion-safe:animate-pop-in">
                {authors.length}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
