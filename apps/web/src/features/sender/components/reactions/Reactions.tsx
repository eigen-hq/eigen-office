import { COMMENT_REACTIONS, type CommentReactionKind } from '@slider/shared';
import { useState, type CSSProperties, type MouseEvent } from 'react';
import { Button } from '@/ui';
import { cn } from '@/lib/utils';
import type { ReactionState } from './reaction-state';
import { REACTION_COLORS, REACTION_LABELS } from './reaction-labels';
import { ReactionGlyph } from './ReactionGlyph';

/**
 * Toggles one's own reaction; picking it (not taking it back) bumps `burst`, which plays the
 * glyph's animation once.
 */
function useBurstToggle(
  toggle: (kind: CommentReactionKind) => void,
  mine: CommentReactionKind | null,
) {
  const [burst, setBurst] = useState<{ kind: CommentReactionKind; count: number } | null>(null);
  const pick = (event: MouseEvent, kind: CommentReactionKind) => {
    // Cards open their thread on a click anywhere else.
    event.stopPropagation();
    if (mine !== kind) setBurst((last) => ({ kind, count: (last?.count ?? 0) + 1 }));
    toggle(kind);
  };
  const burstOf = (kind: CommentReactionKind) => (burst?.kind === kind ? burst.count : 0);
  return { pick, burstOf };
}

/** The chips for reactions held elsewhere (`reactionState`) – a document's comment (Writer). */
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
            variant="ghost"
            size="sm"
            aria-pressed={picked}
            aria-label={`${label}${authors.length > 0 ? ` (${authors.length})` : ''}`}
            title={names ? `${label}: ${names}` : label}
            disabled={!canReact}
            onClick={(event) => pick(event, kind)}
            style={{ '--reaction': REACTION_COLORS[kind] } as CSSProperties}
            className={cn(
              'group/reaction relative z-(--z-raised) inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-[background-color,color,box-shadow,transform] duration-150 enabled:active:scale-95',
              // shadcn's button: its svg size, its faded disabled – the glyph keeps its own, a chip
              // one can't press still names who reacted (title).
              "disabled:pointer-events-auto disabled:opacity-100 [&_svg:not([class*='size-'])]:size-full",
              picked
                ? 'bg-[color-mix(in_srgb,var(--reaction)_16%,transparent)] text-fg ring-hairline-strong'
                : authors.length > 0
                  ? 'text-fg-subtle ring-hairline-strong enabled:hover:bg-hover enabled:hover:text-fg'
                  : // Not picked by anyone yet: quiet until hovered.
                    'text-fg-subtle enabled:hover:bg-hover enabled:hover:text-fg enabled:hover:ring-hairline-strong',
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
