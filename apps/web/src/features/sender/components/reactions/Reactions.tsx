import { COMMENT_REACTIONS } from '@slider/shared';
import { cn } from '@/lib/utils';
import type { ReactionState } from './reaction-state';
import { REACTION_LABELS } from './reaction-labels';
import { ReactionGlyph } from './ReactionGlyph';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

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
  const kinds = COMMENT_REACTIONS.filter((kind) => (all && canReact) || byKind(kind).length > 0);
  if (kinds.length === 0) return null;

  return (
    <div role="group" aria-label="Reaktionen" className={cn('flex flex-wrap gap-1', className)}>
      {kinds.map((kind) => {
        const authors = byKind(kind);
        const label = REACTION_LABELS[kind];
        const names = authors.map((author) => author.name).join(', ');
        const title = names ? `${label}: ${names}` : label;
        const ariaLabel = `${label}${authors.length > 0 ? ` (${authors.length})` : ''}`;
        const content = (
          <>
            <ReactionGlyph kind={kind} />
            {authors.length > 0 && <span className="font-mono tabular-nums">{authors.length}</span>}
          </>
        );
        // One who can't react sees who did: a badge, its title naming them.
        if (!canReact)
          return (
            <Badge key={kind} variant="outline" role="img" aria-label={ariaLabel} title={title}>
              {content}
            </Badge>
          );
        const picked = mine === kind;
        return (
          <Button
            key={kind}
            // shadcn's variants: picked secondary, others' outline, none yet ghost.
            variant={picked ? 'secondary' : authors.length > 0 ? 'outline' : 'ghost'}
            aria-pressed={picked}
            aria-label={ariaLabel}
            title={title}
            onPress={() => toggle(kind)}
            // Cards open their thread on a click anywhere else.
            onClick={(event) => event.stopPropagation()}
            className="relative z-10"
          >
            {content}
          </Button>
        );
      })}
    </div>
  );
}
