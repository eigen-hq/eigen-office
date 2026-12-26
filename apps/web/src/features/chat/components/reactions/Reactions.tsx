import type { ReactionState } from './reaction-state';
import { EmojiMark } from '@/components/own-emoji';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/**
 * A message's reactions, a row of their own in its box under the words (the user, 2026-12-26): each
 * emoji with how many chose it, a press adds one's own.
 */
export function ReactionChips({ state }: { state: ReactionState }) {
  const { mine, canReact, toggle, groups } = state;
  if (groups.length === 0) return null;
  return (
    <div role="group" aria-label="Reaktionen" className="flex flex-wrap gap-1 pt-1.5">
      {groups.map(({ emoji, authors }) => {
        const title = `${emoji} ${authors.map((author) => author.name).join(', ')}`;
        const ariaLabel = `${emoji} (${authors.length})`;
        const content = (
          <>
            <span aria-hidden>
              <EmojiMark emoji={emoji} />
            </span>
            <span className="tabular-nums">{authors.length}</span>
          </>
        );
        // One who can't react sees who did: a badge, its title naming them.
        if (!canReact)
          return (
            <Badge key={emoji} variant="outline" role="img" aria-label={ariaLabel} title={title}>
              {content}
            </Badge>
          );
        const picked = mine.has(emoji);
        return (
          <Button
            key={emoji}
            size="xs"
            // The bubble's ground is `secondary`'s: the picked one would not be seen on it.
            variant={picked ? 'default' : 'outline'}
            aria-pressed={picked}
            aria-label={ariaLabel}
            title={title}
            onPress={() => toggle(emoji)}
          >
            {content}
          </Button>
        );
      })}
    </div>
  );
}
